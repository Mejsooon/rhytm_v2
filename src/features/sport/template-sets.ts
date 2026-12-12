// Serie siłowni wspólne dla akcji planu i niezrobionego treningu (bez "use server": to nie są akcje).
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import type { TemplateItemRow } from "./model";

// Puste serie z pozycji szablonu (poprzednie wyniki pokazuje kolumna „Poprzednio”) i przerwy ćwiczeń.
// Ćwiczenie powtórzone w szablonie bierzemy raz (numer serii jest unikalny w sesji). false = nie udało się.
export async function serieZSzablonu(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessionId: string,
  templateId: string,
): Promise<boolean> {
  const { data: pozycje, error: bladPozycji } = await supabase
    .from("workout_template_items")
    .select("*")
    .eq("template_id", templateId)
    .eq("user_id", userId)
    .order("position", { ascending: true });
  if (bladPozycji) return false;
  const pierwsze = ((pozycje ?? []) as TemplateItemRow[]).filter(
    (p, i, wszystkie) => wszystkie.findIndex((x) => x.exercise_id === p.exercise_id) === i,
  );
  if (pierwsze.length > 0) {
    const { error } = await supabase.from("gym_sets").insert(
      pierwsze.flatMap((p) =>
        Array.from({ length: p.sets_count }, (_, i) => ({
          user_id: userId,
          session_id: sessionId,
          exercise_id: p.exercise_id,
          exercise_position: p.position,
          set_no: i + 1,
          weight_kg: null,
          reps: null,
          done: false,
        })),
      ),
    );
    if (error) return false;
  }
  // Przerwa należy do ćwiczenia — przepisujemy ją z szablonu (błąd nie cofa treningu)
  for (const p of pierwsze) {
    await supabase.from("exercises").update({ rest_s: p.rest_s }).eq("id", p.exercise_id).eq("user_id", userId);
  }
  return true;
}

// Niezrobione wystąpienie szablonu zapisujemy bez serii, więc przy powrocie do planu dostaje puste serie
// szablonu. Wołane przed zdjęciem skipped_at: po błędzie trening zostaje niezrobiony. false = nie udało się.
export async function serieDoPlanu(
  supabase: SupabaseClient<Database>,
  userId: string,
  sesja: { id: string; template_id: string | null; skipped_at: string | null },
): Promise<boolean> {
  if (!sesja.skipped_at || !sesja.template_id) return true;
  const { data, error } = await supabase
    .from("gym_sets")
    .select("id")
    .eq("session_id", sesja.id)
    .eq("user_id", userId)
    .limit(1);
  if (error) return false;
  return data?.length ? true : serieZSzablonu(supabase, userId, sesja.id, sesja.template_id);
}

// Które z podanych sesji mają choć jedną serię z wpisaną wartością; null = błąd odczytu
export async function sesjeZWpisanymi(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessionIds: string[],
): Promise<Set<string> | null> {
  if (sessionIds.length === 0) return new Set();
  const { data, error } = await supabase
    .from("gym_sets")
    .select("session_id, done, weight_kg, reps, duration_s, distance_km")
    .in("session_id", sessionIds)
    .eq("user_id", userId);
  if (error) return null;
  return new Set(
    (data ?? [])
      .filter((s) => s.done || [s.weight_kg, s.reps, s.duration_s, s.distance_km].some((v) => v != null))
      .map((s) => s.session_id),
  );
}
