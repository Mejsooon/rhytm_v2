"use server";

import { limitResult } from "@/features/plan/limits";
import type { ActionResult } from "@/lib/action-result";
import type { Json } from "@/types/database";
import { SAVE_ERROR, ensureProducts, refresh, authenticate, type Saved } from "./food-db";
import { loadCatalog, loadFoodProfile } from "./load-food";
import { foodIndex, itemGrams, type Meal } from "./model";
import { idSchema, recipeInputSchema, recipeUndoSchema, type EntryRow, type RecipeInput, type RecipeUndo } from "./schemas";

const RECIPE_NOT_FOUND = "Nie znaleziono przepisu.";
const NAME_TAKEN = "Taki przepis już jest w bazie.";
const BAD_AMOUNT = "Ilość każdego składnika: od 1 do 2000 g (także po przeliczeniu miary).";

// Previous content; null = the recipe was created in this action
export type RecipeSaveUndo = { id: string; before: RecipeInput | null };

export async function saveRecipe(id: string | null, input: RecipeInput): Promise<(Saved<RecipeSaveUndo> & { id?: string })> {
  const { supabase, userId } = await authenticate();
  if (id !== null && !idSchema.safeParse(id).success) return { ok: false, message: RECIPE_NOT_FOUND };
  const parsed = recipeInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  const p = parsed.data;

  const idMap = await ensureProducts(supabase, userId, p.items.map((i) => i.productId));
  if (!idMap) return { ok: false, message: SAVE_ERROR };
  const items = p.items.map((i) => ({ ...i, productId: idMap.get(i.productId) ?? i.productId }));
  if (new Set(items.map((i) => i.productId)).size < items.length) return { ok: false, message: "Ten sam składnik jest na liście dwa razy." };

  let previous;
  try {
    const catalog = await loadCatalog(supabase, userId);
    const { products } = foodIndex({ ...catalog, gone: { products: [], recipes: [] } });
    if (items.some((i) => !products.has(i.productId))) return { ok: false, message: "Jednego ze składników nie ma już w bazie." };
    if (items.some((i) => (i.inMeasure && !products.get(i.productId)!.measure) || itemGrams(i, products) < 1 || itemGrams(i, products) > 2000)) return { ok: false, message: BAD_AMOUNT };
    previous = catalog.recipes.find((r) => r.id === id);
  } catch {
    return { ok: false, message: SAVE_ERROR };
  }
  if (id && !previous) return { ok: false, message: RECIPE_NOT_FOUND };

  const { data, error } = await supabase.rpc("save_food_recipe", {
    p_id: id,
    p_recipe: { name: p.name, meal: p.meal, time_min: p.timeMin, servings: p.servings, steps: p.steps },
    p_items: items.map((i) => ({ product_id: i.productId, qty: i.qty, in_measure: i.inMeasure })) as Json,
  });
  if (error) return limitResult(error) ?? { ok: false, message: error.code === "23505" ? NAME_TAKEN : error.code === "P0002" ? RECIPE_NOT_FOUND : SAVE_ERROR };
  refresh();
  return {
    ok: true,
    id: data,
    undo: { id: data, before: previous ? { name: previous.name, meal: previous.meal as Meal, timeMin: previous.timeMin, servings: previous.servings, steps: previous.steps, items: previous.items } : null },
  };
}

export async function undoSaveRecipe(u: RecipeSaveUndo): Promise<ActionResult> {
  if (u.before) {
    const result = await saveRecipe(u.id, u.before);
    return result.ok ? { ok: true } : result;
  }
  // To the Trash, because the recipe may already be in the plan
  const result = await deleteRecipe(u.id);
  return result.ok ? { ok: true } : result;
}

export async function toggleFavorite(id: string, on: boolean): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success || typeof on !== "boolean") return { ok: false, message: RECIPE_NOT_FOUND };
  const { data, error } = await supabase.from("food_recipes").update({ favorite: on }).eq("id", id).eq("user_id", userId).is("deleted_at", null).select("id");
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!data.length) return { ok: false, message: RECIPE_NOT_FOUND };
  refresh();
  return { ok: true };
}

// To the Trash together with uneaten entries from today; `removed`: how many there were
export async function deleteRecipe(id: string): Promise<Saved<RecipeUndo> & { removed?: number }> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: RECIPE_NOT_FOUND };
  const profile = await loadFoodProfile(supabase, userId).catch(() => null);
  if (!profile) return { ok: false, message: SAVE_ERROR };
  const { data, error } = await supabase.rpc("delete_food_recipe", { p_id: id, p_from: profile.today });
  if (error) return { ok: false, message: error.code === "P0002" ? RECIPE_NOT_FOUND : SAVE_ERROR };
  const entries = data as unknown as EntryRow[];
  refresh(true);
  return { ok: true, undo: { id, entries }, removed: entries.length };
}

export async function undoDeleteRecipe(u: RecipeUndo): Promise<ActionResult> {
  const { supabase } = await authenticate();
  const parsed = recipeUndoSchema.safeParse(u);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const { error } = await supabase.rpc("undo_delete_food_recipe", { p_id: parsed.data.id, p_entries: parsed.data.entries as unknown as Json });
  if (error) return limitResult(error) ?? { ok: false, message: error.code === "23505" ? NAME_TAKEN : error.code === "P0002" ? RECIPE_NOT_FOUND : SAVE_ERROR };
  refresh(true);
  return { ok: true };
}

// The recipe comes back from the Trash alone, without its plan entries
export async function restoreRecipe(id: string): Promise<ActionResult> {
  return undoDeleteRecipe({ id, entries: [] });
}

export async function deleteRecipeForever(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: RECIPE_NOT_FOUND };
  const { error } = await supabase.from("food_recipes").delete().eq("id", id).eq("user_id", userId);
  if (error) return { ok: false, message: SAVE_ERROR };
  refresh(true);
  return { ok: true };
}
