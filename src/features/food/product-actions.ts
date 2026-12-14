"use server";

import type { ActionResult } from "@/lib/action-result";
import { BLAD_ZAPISU, odswiez, zaloguj, type Saved } from "./food-db";
import { FOOD_LIBRARY, guessAisle } from "./library";
import { toProduct } from "./load-food";
import { idSchema, productInputSchema, type ProductInput } from "./schemas";

const BRAK_PRODUKTU = "Nie znaleziono produktu.";
const ZAJETA_NAZWA = "Ten produkt już jest w bazie.";

// Poprzednie wartości; null = wiersz powstał w tej akcji (nowy produkt albo pierwsza zmiana z biblioteki)
export type ProductSaveUndo = { id: string; before: ProductInput | null };

// id: null = nowy, „lib:<klucz>” = poprawiony produkt z biblioteki, uuid = własny. `recipes`: ile przepisów się przeliczyło.
export async function saveProduct(wybrany: string | null, input: ProductInput): Promise<Saved<ProductSaveUndo> & { id?: string; recipes?: number }> {
  const { supabase, userId } = await zaloguj();
  const parsed = productInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const p = parsed.data;
  const wiersz = { name: p.name, unit: p.unit, kcal: p.kcal, protein: p.p, fat: p.f, carbs: p.c, measure: p.measure, measure_weight: p.weight };
  let id = wybrany;
  const wzor = id?.startsWith("lib:") ? FOOD_LIBRARY.find((l) => `lib:${l.key}` === id) : undefined;
  if (wzor) {
    // Produkt mógł już trafić do bazy (np. „do dziś” przed chwilą), a okno zna jeszcze klucz z biblioteki
    const { data, error } = await supabase.from("food_products").select("id").eq("user_id", userId).eq("library_key", wzor.key).is("deleted_at", null).maybeSingle();
    if (error) return { ok: false, message: BLAD_ZAPISU };
    if (data) id = data.id;
  }

  if (id === null || id.startsWith("lib:")) {
    if (id !== null && !wzor) return { ok: false, message: BRAK_PRODUKTU };
    // Biblioteka jest częścią listy, więc jej nazwy też są zajęte
    if (FOOD_LIBRARY.some((l) => l.key !== wzor?.key && l.name.toLowerCase() === p.name.toLowerCase())) return { ok: false, message: ZAJETA_NAZWA };
    const { data, error } = await supabase
      .from("food_products")
      .insert({ ...wiersz, library_key: wzor?.key ?? null, aisle: wzor?.aisle ?? guessAisle(p.name) })
      .select("id")
      .single();
    if (error) return { ok: false, message: error.code === "23505" ? ZAJETA_NAZWA : BLAD_ZAPISU };
    odswiez();
    return { ok: true, id: data.id, recipes: 0, undo: { id: data.id, before: null } };
  }

  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_PRODUKTU };
  const [staryRes, uzycieRes] = await Promise.all([
    supabase.from("food_products").select("*").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle(),
    // Także przepisy z Kosza: po przywróceniu składnik w mierze musi mieć swoją wagę
    supabase.from("food_recipe_items").select("in_measure, food_recipes!inner(deleted_at)").eq("product_id", id).eq("user_id", userId).range(0, 999),
  ]);
  if (staryRes.error || uzycieRes.error) return { ok: false, message: BLAD_ZAPISU };
  if (!staryRes.data) return { ok: false, message: BRAK_PRODUKTU };
  const wMierze = uzycieRes.data.filter((u) => u.in_measure).length;
  if (p.measure === null && wMierze) return { ok: false, message: `Tej miary używają przepisy (${wMierze}). Możesz ją zmienić na inną, ale nie usunąć.` };
  const { error } = await supabase
    .from("food_products")
    .update({ ...wiersz, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) return { ok: false, message: error.code === "23505" ? ZAJETA_NAZWA : BLAD_ZAPISU };
  odswiez();
  const stary = toProduct(staryRes.data);
  return {
    ok: true,
    id,
    recipes: uzycieRes.data.filter((u) => !u.food_recipes.deleted_at).length,
    undo: { id, before: { name: stary.name, unit: stary.unit, ...stary.per100, measure: stary.measure, weight: stary.weight } },
  };
}

export async function undoSaveProduct(u: ProductSaveUndo): Promise<ActionResult> {
  if (u.before) {
    const w = await saveProduct(u.id, u.before);
    return w.ok ? { ok: true } : w;
  }
  const w = await deleteProduct(u.id);
  return w.ok ? deleteProductForever(u.id) : w;
}

export async function deleteProduct(id: string): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_PRODUKTU };
  const { error } = await supabase.rpc("delete_food_product", { p_id: id });
  if (error) {
    if (error.code === "23503") return { ok: false, message: "Produkt jest w przepisie albo w planie. Najpierw usuń go stamtąd (także z przepisów w Koszu)." };
    return { ok: false, message: error.code === "P0002" ? BRAK_PRODUKTU : BLAD_ZAPISU };
  }
  odswiez(true);
  return { ok: true };
}

export async function restoreProduct(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_PRODUKTU };
  const { data, error } = await supabase.from("food_products").update({ deleted_at: null }).eq("id", id).eq("user_id", userId).not("deleted_at", "is", null).select("id");
  if (error) return { ok: false, message: error.code === "23505" ? ZAJETA_NAZWA : BLAD_ZAPISU };
  if (!data.length) return { ok: false, message: BRAK_PRODUKTU };
  odswiez(true);
  return { ok: true };
}

export async function deleteProductForever(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_PRODUKTU };
  const { error } = await supabase.from("food_products").delete().eq("id", id).eq("user_id", userId).not("deleted_at", "is", null);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  odswiez(true);
  return { ok: true };
}
