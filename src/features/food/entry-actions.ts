"use server";

import { addDays } from "@/features/calendar/view-range";
import type { ActionResult } from "@/lib/action-result";
import type { Json } from "@/types/database";
import { BLAD_ZAPISU, ensureProducts, odswiez, zaloguj, type Saved } from "./food-db";
import { loadCatalog, loadEntries, loadFoodProfile, toEntryRow } from "./load-food";
import { applyOps, foodIndex, MAKS_DNI_WSTECZ, MAKS_TYGODNI_W_PRZOD, weekDays, type EntryOp } from "./model";
import { entriesUndoSchema, idSchema, opsSchema, shoppingSchema, type EntriesUndo } from "./schemas";
import type { ShoppingState } from "./shopping";

// Każda zmiana talerza i planu: dodanie, odhaczenie, ilość, przeniesienie, kopia i usunięcie. Całość albo nic.
export async function changeEntries(ops: EntryOp[]): Promise<Saved<EntriesUndo>> {
  const { supabase, userId } = await zaloguj();
  const parsed = opsSchema.safeParse(ops);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };

  const id = await ensureProducts(supabase, userId, parsed.data.flatMap((o) => (o.op === "add" && o.productId ? [o.productId] : [])));
  if (!id) return { ok: false, message: BLAD_ZAPISU };
  const zmiany = parsed.data.map((o) => (o.op === "add" && o.productId ? { ...o, productId: id.get(o.productId) ?? o.productId } : o)) as EntryOp[];

  try {
    const { today, weekStart } = await loadFoodProfile(supabase, userId);
    const [katalog, entries] = await Promise.all([
      loadCatalog(supabase, userId),
      loadEntries(supabase, userId, addDays(today, -MAKS_DNI_WSTECZ), weekDays(today, weekStart, MAKS_TYGODNI_W_PRZOD)[6]),
    ]);
    // Nowa pozycja tylko z żywego przepisu albo produktu
    const zywe = foodIndex({ ...katalog, gone: { products: [], recipes: [] } });
    if (zmiany.some((o) => o.op === "add" && !(o.recipeId ? zywe.recipes.has(o.recipeId) : zywe.products.has(o.productId ?? ""))))
      return { ok: false, message: "Tego przepisu albo produktu już nie ma." };
    const w = applyOps(entries, zmiany, { today, weekStart, index: foodIndex(katalog), now: new Date().toISOString(), newId: () => crypto.randomUUID() });
    if (!w.ok) return w;
    return await zapisz(supabase, w.upsert.map(toEntryRow), w.remove);
  } catch {
    return { ok: false, message: BLAD_ZAPISU };
  }
}

async function zapisz(supabase: Awaited<ReturnType<typeof zaloguj>>["supabase"], upsert: EntriesUndo["upsert"], remove: string[]): Promise<Saved<EntriesUndo>> {
  const { data, error } = await supabase.rpc("food_apply_entries", { p_upsert: upsert as unknown as Json, p_delete: remove });
  if (error) return { ok: false, message: BLAD_ZAPISU };
  const { before, added } = data as unknown as { before: EntriesUndo["upsert"]; added: string[] };
  odswiez();
  return { ok: true, undo: { upsert: before, remove: added } };
}

export async function undoEntries(undo: EntriesUndo): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  const parsed = entriesUndoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const w = await zapisz(supabase, parsed.data.upsert, parsed.data.remove);
  return w.ok ? { ok: true } : w;
}

// „Mam w domu” i „Kupione”. boughtQty: ile potrzeba w chwili zakupu; 0 = odznaczone.
export async function setShopping(wybrany: string, change: { atHome?: boolean; boughtQty?: number }): Promise<Saved<ShoppingState>> {
  const { supabase, userId } = await zaloguj();
  const parsed = shoppingSchema.safeParse(change);
  const mapa = await ensureProducts(supabase, userId, [wybrany]);
  const productId = mapa?.get(wybrany) ?? wybrany;
  if (!parsed.success || !mapa || !idSchema.safeParse(productId).success) return { ok: false, message: BLAD_ZAPISU };
  const { data: stary, error } = await supabase.from("food_shopping").select("*").eq("user_id", userId).eq("product_id", productId).maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  const undo = { productId, atHome: stary?.at_home ?? false, boughtQty: stary?.bought_qty ?? 0, boughtAt: stary?.bought_at ?? null };
  const { atHome = undo.atHome, boughtQty } = parsed.data;
  return (await wpiszZakup(supabase, {
    productId,
    atHome,
    boughtQty: boughtQty ?? undo.boughtQty,
    boughtAt: boughtQty === undefined ? undo.boughtAt : boughtQty > 0 ? new Date().toISOString() : null,
  }))
    ? { ok: true, undo }
    : { ok: false, message: BLAD_ZAPISU };
}

async function wpiszZakup(supabase: Awaited<ReturnType<typeof zaloguj>>["supabase"], s: ShoppingState): Promise<boolean> {
  const { error } = await supabase
    .from("food_shopping")
    .upsert({ product_id: s.productId, at_home: s.atHome, bought_qty: s.boughtQty, bought_at: s.boughtAt }, { onConflict: "user_id,product_id" });
  if (!error) odswiez();
  return !error;
}

export async function undoShopping(s: ShoppingState): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  const dobre = idSchema.safeParse(s.productId).success && Number.isFinite(s.boughtQty) && s.boughtQty >= 0 && (s.boughtAt === null || !Number.isNaN(Date.parse(s.boughtAt)));
  return dobre && (await wpiszZakup(supabase, s)) ? { ok: true } : { ok: false, message: BLAD_ZAPISU };
}
