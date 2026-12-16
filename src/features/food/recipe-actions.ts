"use server";

import { limitResult } from "@/features/plan/limits";
import type { ActionResult } from "@/lib/action-result";
import type { Json } from "@/types/database";
import { BLAD_ZAPISU, ensureProducts, odswiez, zaloguj, type Saved } from "./food-db";
import { loadCatalog, loadFoodProfile } from "./load-food";
import { foodIndex, itemGrams, type Meal } from "./model";
import { idSchema, recipeInputSchema, recipeUndoSchema, type EntryRow, type RecipeInput, type RecipeUndo } from "./schemas";

const BRAK_PRZEPISU = "Nie znaleziono przepisu.";
const ZAJETA_NAZWA = "Taki przepis już jest w bazie.";
const ZLA_ILOSC = "Ilość każdego składnika: od 1 do 2000 g (także po przeliczeniu miary).";

// Poprzednia treść; null = przepis powstał w tej akcji
export type RecipeSaveUndo = { id: string; before: RecipeInput | null };

export async function saveRecipe(id: string | null, input: RecipeInput): Promise<(Saved<RecipeSaveUndo> & { id?: string })> {
  const { supabase, userId } = await zaloguj();
  if (id !== null && !idSchema.safeParse(id).success) return { ok: false, message: BRAK_PRZEPISU };
  const parsed = recipeInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const p = parsed.data;

  const mapa = await ensureProducts(supabase, userId, p.items.map((i) => i.productId));
  if (!mapa) return { ok: false, message: BLAD_ZAPISU };
  const items = p.items.map((i) => ({ ...i, productId: mapa.get(i.productId) ?? i.productId }));
  if (new Set(items.map((i) => i.productId)).size < items.length) return { ok: false, message: "Ten sam składnik jest na liście dwa razy." };

  let stary;
  try {
    const katalog = await loadCatalog(supabase, userId);
    const { products } = foodIndex({ ...katalog, gone: { products: [], recipes: [] } });
    if (items.some((i) => !products.has(i.productId))) return { ok: false, message: "Jednego ze składników nie ma już w bazie." };
    if (items.some((i) => (i.inMeasure && !products.get(i.productId)!.measure) || itemGrams(i, products) < 1 || itemGrams(i, products) > 2000)) return { ok: false, message: ZLA_ILOSC };
    stary = katalog.recipes.find((r) => r.id === id);
  } catch {
    return { ok: false, message: BLAD_ZAPISU };
  }
  if (id && !stary) return { ok: false, message: BRAK_PRZEPISU };

  const { data, error } = await supabase.rpc("save_food_recipe", {
    p_id: id,
    p_recipe: { name: p.name, meal: p.meal, time_min: p.timeMin, servings: p.servings, steps: p.steps },
    p_items: items.map((i) => ({ product_id: i.productId, qty: i.qty, in_measure: i.inMeasure })) as Json,
  });
  if (error) return limitResult(error) ?? { ok: false, message: error.code === "23505" ? ZAJETA_NAZWA : error.code === "P0002" ? BRAK_PRZEPISU : BLAD_ZAPISU };
  odswiez();
  return {
    ok: true,
    id: data,
    undo: { id: data, before: stary ? { name: stary.name, meal: stary.meal as Meal, timeMin: stary.timeMin, servings: stary.servings, steps: stary.steps, items: stary.items } : null },
  };
}

export async function undoSaveRecipe(u: RecipeSaveUndo): Promise<ActionResult> {
  if (u.before) {
    const w = await saveRecipe(u.id, u.before);
    return w.ok ? { ok: true } : w;
  }
  // Do Kosza, bo przepis mógł już trafić do planu
  const w = await deleteRecipe(u.id);
  return w.ok ? { ok: true } : w;
}

export async function toggleFavorite(id: string, on: boolean): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success || typeof on !== "boolean") return { ok: false, message: BRAK_PRZEPISU };
  const { data, error } = await supabase.from("food_recipes").update({ favorite: on }).eq("id", id).eq("user_id", userId).is("deleted_at", null).select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data.length) return { ok: false, message: BRAK_PRZEPISU };
  odswiez();
  return { ok: true };
}

// Do Kosza razem z niezjedzonymi pozycjami od dziś; `removed`: ile ich było
export async function deleteRecipe(id: string): Promise<Saved<RecipeUndo> & { removed?: number }> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_PRZEPISU };
  const profil = await loadFoodProfile(supabase, userId).catch(() => null);
  if (!profil) return { ok: false, message: BLAD_ZAPISU };
  const { data, error } = await supabase.rpc("delete_food_recipe", { p_id: id, p_from: profil.today });
  if (error) return { ok: false, message: error.code === "P0002" ? BRAK_PRZEPISU : BLAD_ZAPISU };
  const entries = data as unknown as EntryRow[];
  odswiez(true);
  return { ok: true, undo: { id, entries }, removed: entries.length };
}

export async function undoDeleteRecipe(u: RecipeUndo): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  const parsed = recipeUndoSchema.safeParse(u);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_delete_food_recipe", { p_id: parsed.data.id, p_entries: parsed.data.entries as unknown as Json });
  if (error) return limitResult(error) ?? { ok: false, message: error.code === "23505" ? ZAJETA_NAZWA : error.code === "P0002" ? BRAK_PRZEPISU : BLAD_ZAPISU };
  odswiez(true);
  return { ok: true };
}

// Z Kosza wraca sam przepis, bez pozycji w planie
export async function restoreRecipe(id: string): Promise<ActionResult> {
  return undoDeleteRecipe({ id, entries: [] });
}

export async function deleteRecipeForever(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_PRZEPISU };
  const { error } = await supabase.from("food_recipes").delete().eq("id", id).eq("user_id", userId);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  odswiez(true);
  return { ok: true };
}
