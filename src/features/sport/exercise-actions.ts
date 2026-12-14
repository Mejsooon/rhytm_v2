"use server";

// Strona „Ćwiczenia” i okno ćwiczenia: zapis, ukrywanie i usuwanie nieużytych własnych.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { fromLibrary, isLibrary } from "./library";
import { EXERCISE_KINDS, isBodyweightKind, kindOf } from "./model";
import { exerciseInputSchema, exerciseTargetSchema, idSchema } from "./schemas";
import { exerciseIdsByName } from "./template-sets";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const BRAK_CWICZENIA = "Nie znaleziono ćwiczenia.";
const ZAJETA_NAZWA = "Takie ćwiczenie już jest.";

export type ExerciseInput = z.input<typeof exerciseInputSchema>;
// `field` wskazuje pole okna, przy którym pokazać błąd; `targets`: cele serii z szablonów sprzed zmiany pomiaru, do „Cofnij”
export type ExerciseTargets = { id: string; repsText: string }[];
export type ExerciseResult = { ok: true; id: string; targets?: ExerciseTargets } | { ok: false; message: string; field?: "name" };

async function zalogowany() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function odswiez() {
  revalidatePath("/sport", "layout");
}

// Nowe ćwiczenie, własne (bez `id` = nowe) albo gotowe. W gotowym zmieniają się tylko przerwa i notatka,
// a wiersz użytkownika powstaje przy pierwszej zmianie.
export async function saveExercise(input: ExerciseInput): Promise<ExerciseResult> {
  const { supabase, userId } = await zalogowany();
  const parsed = exerciseInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const dane = parsed.data;
  const meta = {
    ...(dane.restS !== undefined && { rest_s: dane.restS }),
    ...(dane.note !== undefined && { note: dane.note.trim() || null }),
  };

  let stare: { name: string; kind: string | null; bodyweight: boolean } | null = null;
  if (dane.id) {
    const { data, error } = await supabase.from("exercises").select("name, kind, bodyweight").eq("id", dane.id).eq("user_id", userId).maybeSingle();
    if (error) return { ok: false, message: BLAD_ZAPISU };
    if (!data) return { ok: false, message: BRAK_CWICZENIA };
    stare = data;
  }

  // `targets` przychodzą z „Cofnij” zmiany pomiaru: po niej własne ćwiczenie mogło się stać gotowe
  if (stare ? isLibrary(stare) && !dane.targets : fromLibrary(dane.name)) {
    const id = dane.id ?? (await exerciseIdsByName(supabase, userId, [dane.name]))?.get(dane.name.toLowerCase());
    if (!id) return { ok: false, message: BLAD_ZAPISU };
    if (Object.keys(meta).length > 0) {
      const { error } = await supabase.from("exercises").update(meta).eq("id", id).eq("user_id", userId);
      if (error) return { ok: false, message: BLAD_ZAPISU };
    }
    odswiez();
    return { ok: true, id };
  }
  if (stare?.name.toLowerCase() !== dane.name.toLowerCase() && fromLibrary(dane.name)) return { ok: false, message: ZAJETA_NAZWA, field: "name" };

  const pola = {
    name: dane.name,
    kind: dane.kind,
    bodyweight: isBodyweightKind(dane.kind),
    muscle_group: dane.group,
    equipment: dane.equipment || null,
    ...meta,
  };
  if (!dane.id || !stare) {
    const { data: nowe, error } = await supabase
      .from("exercises")
      .insert({ ...pola, user_id: userId })
      .select("id")
      .single();
    if (error || !nowe) return error?.code === "23505" ? { ok: false, message: ZAJETA_NAZWA, field: "name" } : { ok: false, message: BLAD_ZAPISU };
    odswiez();
    return { ok: true, id: nowe.id };
  }

  const zmianaPomiaru = kindOf(stare) !== dane.kind;
  let stareCele: ExerciseTargets = [];
  // Cele serii szablonów po kolei; false = któryś się nie zapisał
  const zapiszCele = async (cele: ExerciseTargets) => {
    for (const c of cele) {
      const { error } = await supabase.from("workout_template_items").update({ reps_text: c.repsText }).eq("id", c.id).eq("exercise_id", dane.id!).eq("user_id", userId);
      if (error) return false;
    }
    return true;
  };
  // Ćwiczenie na końcu: po błędzie ma jeszcze stary pomiar, więc ponowny zapis robi całą zmianę od nowa
  if (zmianaPomiaru) {
    const [serie, inne, pozycje] = await Promise.all([
      supabase.from("gym_sets").select("id").eq("exercise_id", dane.id).eq("user_id", userId).eq("done", true).limit(1),
      supabase.from("exercises").select("name").eq("user_id", userId).neq("id", dane.id),
      supabase.from("workout_template_items").select("id, reps_text").eq("exercise_id", dane.id).eq("user_id", userId),
    ]);
    if (serie.error || inne.error || pozycje.error) return { ok: false, message: BLAD_ZAPISU };
    if (serie.data?.length) return { ok: false, message: "Masz już zapisane serie tego ćwiczenia, więc sposobu mierzenia nie zmienisz." };
    if ((inne.data ?? []).some((e) => e.name.toLowerCase() === dane.name.toLowerCase())) return { ok: false, message: ZAJETA_NAZWA, field: "name" };

    // Sam ciężar bez wyniku (np. 60 kg) nic nie znaczy przy mierzeniu czasem
    const { error: bladSerii } = await supabase
      .from("gym_sets")
      .update({ weight_kg: null, reps: null, duration_s: null, distance_km: null })
      .eq("exercise_id", dane.id)
      .eq("user_id", userId)
      .eq("done", false);
    if (bladSerii) return { ok: false, message: BLAD_ZAPISU };
    // „8–10” nie jest celem deski: szablony dostają domyślny cel nowego pomiaru, a „Cofnij” oddaje dawne
    if (EXERCISE_KINDS[kindOf(stare)].cel !== EXERCISE_KINDS[dane.kind].cel) {
      stareCele = (pozycje.data ?? []).map((p) => ({ id: p.id, repsText: p.reps_text }));
      const nowe = stareCele.map(({ id }) => dane.targets?.find((t) => t.id === id) ?? { id, repsText: EXERCISE_KINDS[dane.kind].celStart });
      if (!(await zapiszCele(nowe))) {
        await zapiszCele(stareCele);
        return { ok: false, message: BLAD_ZAPISU };
      }
    }
  }
  const { error } = await supabase.from("exercises").update(pola).eq("id", dane.id).eq("user_id", userId);
  if (error) {
    await zapiszCele(stareCele);
    return error.code === "23505" ? { ok: false, message: ZAJETA_NAZWA, field: "name" } : { ok: false, message: BLAD_ZAPISU };
  }
  odswiez();
  return { ok: true, id: dane.id, ...(zmianaPomiaru && { targets: stareCele }) };
}

// „Ukryj z wyboru” i „Przywróć”. Gotowe ćwiczenie bez wiersza (`name`) dostaje go teraz.
export async function setExerciseHidden(target: z.input<typeof exerciseTargetSchema>, hidden: boolean): Promise<ExerciseResult> {
  const { supabase, userId } = await zalogowany();
  const cel = exerciseTargetSchema.safeParse(target);
  if (!cel.success || typeof hidden !== "boolean") return { ok: false, message: BLAD_ZAPISU };
  let id: string | undefined;
  if ("id" in cel.data) id = cel.data.id;
  else {
    if (!fromLibrary(cel.data.name)) return { ok: false, message: BRAK_CWICZENIA };
    id = (await exerciseIdsByName(supabase, userId, [cel.data.name]))?.get(cel.data.name.toLowerCase());
  }
  if (!id) return { ok: false, message: BLAD_ZAPISU };

  const { data, error } = await supabase.from("exercises").update({ hidden }).eq("id", id).eq("user_id", userId).select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data?.length) return { ok: false, message: BRAK_CWICZENIA };
  odswiez();
  return { ok: true, id };
}

// Tylko własne i nigdzie nieużyte: usunięcie wiersza zabrałoby kaskadą serie i pozycje szablonów
export async function deleteExercise(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BLAD_ZAPISU };

  const [cwiczenie, serie, pozycje] = await Promise.all([
    supabase.from("exercises").select("name, kind, bodyweight").eq("id", id).eq("user_id", userId).maybeSingle(),
    supabase.from("gym_sets").select("id").eq("exercise_id", id).eq("user_id", userId).limit(1),
    supabase.from("workout_template_items").select("id").eq("exercise_id", id).eq("user_id", userId).limit(1),
  ]);
  if (cwiczenie.error || serie.error || pozycje.error) return { ok: false, message: BLAD_ZAPISU };
  if (!cwiczenie.data) return { ok: false, message: BRAK_CWICZENIA };
  if (isLibrary(cwiczenie.data)) return { ok: false, message: "Gotowe ćwiczenie możesz tylko ukryć." };
  if (serie.data?.length || pozycje.data?.length) return { ok: false, message: "To ćwiczenie jest w treningu albo szablonie, więc możesz je tylko ukryć." };

  // shortcut: ćwiczenie dodane do treningu między sprawdzeniem a usunięciem zniknie z serią; funkcja w bazie, gdy to się zdarzy
  const { error } = await supabase.from("exercises").delete().eq("id", id).eq("user_id", userId);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}
