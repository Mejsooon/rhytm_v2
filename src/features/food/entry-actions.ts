"use server";

import { addDays } from "@/features/calendar/view-range";
import type { ActionResult } from "@/lib/action-result";
import type { Json } from "@/types/database";
import { SAVE_ERROR, ensureProducts, refresh, authenticate, type Saved } from "./food-db";
import { loadCatalog, loadEntries, loadFoodProfile, toEntryRow } from "./load-food";
import { applyOps, foodIndex, MAX_DAYS_BACK, MAX_WEEKS_AHEAD, weekDays, type EntryOp } from "./model";
import { entriesUndoSchema, idSchema, opsSchema, shoppingSchema, type EntriesUndo } from "./schemas";
import type { ShoppingState } from "./shopping";

// Every plate and plan change: add, tick, amount, move, copy and delete. All or nothing.
export async function changeEntries(ops: EntryOp[]): Promise<Saved<EntriesUndo>> {
  const { supabase, userId } = await authenticate();
  const parsed = opsSchema.safeParse(ops);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };

  const id = await ensureProducts(supabase, userId, parsed.data.flatMap((o) => (o.op === "add" && o.productId ? [o.productId] : [])));
  if (!id) return { ok: false, message: SAVE_ERROR };
  const changes = parsed.data.map((o) => (o.op === "add" && o.productId ? { ...o, productId: id.get(o.productId) ?? o.productId } : o)) as EntryOp[];

  try {
    const { today, weekStart } = await loadFoodProfile(supabase, userId);
    const [catalog, entries] = await Promise.all([
      loadCatalog(supabase, userId),
      loadEntries(supabase, userId, addDays(today, -MAX_DAYS_BACK), weekDays(today, weekStart, MAX_WEEKS_AHEAD)[6]),
    ]);
    // A new entry only from a live recipe or product
    const live = foodIndex({ ...catalog, gone: { products: [], recipes: [] } });
    if (changes.some((o) => o.op === "add" && !(o.recipeId ? live.recipes.has(o.recipeId) : live.products.has(o.productId ?? ""))))
      return { ok: false, message: "Tego przepisu albo produktu już nie ma." };
    const result = applyOps(entries, changes, { today, weekStart, index: foodIndex(catalog), now: new Date().toISOString(), newId: () => crypto.randomUUID() });
    if (!result.ok) return result;
    return await save(supabase, result.upsert.map(toEntryRow), result.remove);
  } catch {
    return { ok: false, message: SAVE_ERROR };
  }
}

async function save(supabase: Awaited<ReturnType<typeof authenticate>>["supabase"], upsert: EntriesUndo["upsert"], remove: string[]): Promise<Saved<EntriesUndo>> {
  const { data, error } = await supabase.rpc("food_apply_entries", { p_upsert: upsert as unknown as Json, p_delete: remove });
  if (error) return { ok: false, message: SAVE_ERROR };
  const { before, added } = data as unknown as { before: EntriesUndo["upsert"]; added: string[] };
  refresh();
  return { ok: true, undo: { upsert: before, remove: added } };
}

export async function undoEntries(undo: EntriesUndo): Promise<ActionResult> {
  const { supabase } = await authenticate();
  const parsed = entriesUndoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const result = await save(supabase, parsed.data.upsert, parsed.data.remove);
  return result.ok ? { ok: true } : result;
}

// "Mam w domu" and "Kupione". boughtQty: the amount needed at purchase time; 0 = unticked.
export async function setShopping(selected: string, change: { atHome?: boolean; boughtQty?: number }): Promise<Saved<ShoppingState>> {
  const { supabase, userId } = await authenticate();
  const parsed = shoppingSchema.safeParse(change);
  const idMap = await ensureProducts(supabase, userId, [selected]);
  const productId = idMap?.get(selected) ?? selected;
  if (!parsed.success || !idMap || !idSchema.safeParse(productId).success) return { ok: false, message: SAVE_ERROR };
  const { data: previous, error } = await supabase.from("food_shopping").select("*").eq("user_id", userId).eq("product_id", productId).maybeSingle();
  if (error) return { ok: false, message: SAVE_ERROR };
  const undo = { productId, atHome: previous?.at_home ?? false, boughtQty: previous?.bought_qty ?? 0, boughtAt: previous?.bought_at ?? null };
  const { atHome = undo.atHome, boughtQty } = parsed.data;
  return (await writePurchase(supabase, {
    productId,
    atHome,
    boughtQty: boughtQty ?? undo.boughtQty,
    boughtAt: boughtQty === undefined ? undo.boughtAt : boughtQty > 0 ? new Date().toISOString() : null,
  }))
    ? { ok: true, undo }
    : { ok: false, message: SAVE_ERROR };
}

async function writePurchase(supabase: Awaited<ReturnType<typeof authenticate>>["supabase"], s: ShoppingState): Promise<boolean> {
  const { error } = await supabase
    .from("food_shopping")
    .upsert({ product_id: s.productId, at_home: s.atHome, bought_qty: s.boughtQty, bought_at: s.boughtAt }, { onConflict: "user_id,product_id" });
  if (!error) refresh();
  return !error;
}

export async function undoShopping(s: ShoppingState): Promise<ActionResult> {
  const { supabase } = await authenticate();
  const valid = idSchema.safeParse(s.productId).success && Number.isFinite(s.boughtQty) && s.boughtQty >= 0 && (s.boughtAt === null || !Number.isNaN(Date.parse(s.boughtAt)));
  return valid && (await writePurchase(supabase, s)) ? { ok: true } : { ok: false, message: SAVE_ERROR };
}
