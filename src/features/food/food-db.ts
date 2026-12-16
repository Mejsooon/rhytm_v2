// Wspólne dla akcji Odżywiania: sesja, odświeżanie ekranów i produkty z biblioteki.
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { LimitKind } from "@/features/plan/limits";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { FOOD_LIBRARY } from "./library";

export const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
export type Saved<U> = { ok: true; undo: U } | { ok: false; message: string; limit?: LimitKind };

export async function zaloguj() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

export function odswiez(kosz = false) {
  revalidatePath("/odzywianie", "layout");
  revalidatePath("/dzis");
  if (kosz) revalidatePath("/ustawienia/kosz");
}

// „lib:<klucz>” → id produktu użytkownika. Produkt z biblioteki zapisuje się przy pierwszym użyciu; null = błąd.
export async function ensureProducts(supabase: SupabaseClient<Database>, userId: string, ids: string[]): Promise<Map<string, string> | null> {
  const wynik = new Map<string, string>();
  const wzory = [...new Set(ids)].filter((id) => id.startsWith("lib:")).map((id) => FOOD_LIBRARY.find((l) => `lib:${l.key}` === id));
  if (wzory.some((l) => !l)) return null;
  let brakuje = wzory.map((l) => l!);
  // Druga próba: produkt właśnie dodała inna karta albo użytkownik ma już własny o tej nazwie
  for (let proba = 0; proba < 2 && brakuje.length; proba++) {
    const { data, error } = await supabase.from("food_products").select("id, name, library_key").eq("user_id", userId).is("deleted_at", null).order("id").range(0, 999);
    if (error) return null;
    for (const l of brakuje) {
      const jest = data.find((p) => p.library_key === l.key) ?? data.find((p) => p.name.trim().toLowerCase() === l.name.toLowerCase());
      if (jest) wynik.set(`lib:${l.key}`, jest.id);
    }
    brakuje = brakuje.filter((l) => !wynik.has(`lib:${l.key}`));
    if (!brakuje.length) break;
    const { data: nowe, error: blad } = await supabase
      .from("food_products")
      .insert(brakuje.map((l) => ({ library_key: l.key, name: l.name, unit: l.unit, kcal: l.kcal, protein: l.p, fat: l.f, carbs: l.c, measure: l.measure, measure_weight: l.weight, aisle: l.aisle })))
      .select("id, library_key");
    if (blad && blad.code !== "23505") return null;
    for (const p of nowe ?? []) wynik.set(`lib:${p.library_key}`, p.id);
    brakuje = brakuje.filter((l) => !wynik.has(`lib:${l.key}`));
  }
  return brakuje.length ? null : wynik;
}
