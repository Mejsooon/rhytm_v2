"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { BLAD_ZAPISU } from "@/features/pages/messages";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import type { Area } from "./model";
import { areaInputSchema, areaUndoSchema, idSchema, ZAJETY_OBSZAR } from "./schemas";

const BRAK_OBSZARU = "Nie znaleziono obszaru.";

async function zaloguj() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function odswiez() {
  for (const adres of ["/projekty", "/kalendarz", "/dzis", "/ustawienia/kosz"]) revalidatePath(adres);
  revalidatePath("/projekty/[id]", "page");
}

// Nowy obszar idzie na koniec listy. „Cofnij” zmiany = saveArea z `before`, nowego = deleteArea(id, null).
export async function saveArea(i: { id: string | null; name: string }): Promise<ActionResult & { id?: string; before?: Area }> {
  const { supabase, userId } = await zaloguj();
  const parsed = areaInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const { id, name } = parsed.data;

  if (id === null) {
    const { data: ostatni, error: bladPozycji } = await supabase.from("project_areas").select("position").eq("user_id", userId).order("position", { ascending: false }).limit(1).maybeSingle();
    if (bladPozycji) return { ok: false, message: BLAD_ZAPISU };
    const { data, error } = await supabase
      .from("project_areas")
      .insert({ user_id: userId, name, position: (ostatni?.position ?? -1) + 1 })
      .select("id")
      .single();
    if (error || !data) return { ok: false, message: error?.code === "23505" ? ZAJETY_OBSZAR : BLAD_ZAPISU };
    odswiez();
    return { ok: true, id: data.id };
  }

  const { data: stary, error: bladOdczytu } = await supabase.from("project_areas").select("id, name").eq("id", id).eq("user_id", userId).maybeSingle();
  if (bladOdczytu) return { ok: false, message: BLAD_ZAPISU };
  if (!stary) return { ok: false, message: BRAK_OBSZARU };
  const { data, error } = await supabase.from("project_areas").update({ name }).eq("id", id).eq("user_id", userId).select("id").maybeSingle();
  if (error) return { ok: false, message: error.code === "23505" ? ZAJETY_OBSZAR : BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_OBSZARU };
  odswiez();
  return { ok: true, id, before: { id: stary.id, name: stary.name } };
}

// to: dokąd przenieść projekty; null tylko przy obszarze bez żywych projektów
export async function deleteArea(id: string, to: string | null): Promise<ActionResult & { undo?: Json }> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_OBSZARU };
  if (to !== null) {
    // Baza odrzuci zły cel dopiero przy przenoszeniu projektu; pusty ostatni obszar usunęłaby bez słowa
    if (to === id || !idSchema.safeParse(to).success) return { ok: false, message: "Wybierz obszar z listy." };
    const cel = await supabase.from("project_areas").select("id").eq("id", to).eq("user_id", userId).maybeSingle();
    if (cel.error) return { ok: false, message: BLAD_ZAPISU };
    if (!cel.data) return { ok: false, message: "Wybierz obszar z listy." };
  }
  const { data, error } = await supabase.rpc("delete_project_area", { p_id: id, p_to: to });
  if (error) {
    const komunikaty: Record<string, string> = {
      area_not_found: BRAK_OBSZARU,
      area_not_empty: "Ten obszar ma projekty. Wybierz, dokąd je przenieść.",
      last_area: "Ostatniego obszaru nie da się usunąć.",
    };
    return { ok: false, message: komunikaty[error.message] ?? BLAD_ZAPISU };
  }
  odswiez();
  return { ok: true, undo: data };
}

export async function undoDeleteArea(undo: Json): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  const parsed = areaUndoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_delete_project_area", { p_undo: undo });
  // Nazwa zajęta w międzyczasie
  if (error) return { ok: false, message: error.code === "23505" ? `Nie można cofnąć: obszar „${parsed.data.area.name}” już jest.` : BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}
