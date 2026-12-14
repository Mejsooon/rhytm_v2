// Ćwiczenia po nazwie i serie siłowni wspólne dla akcji (bez "use server": to nie są akcje).
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import { fromLibrary } from "./library";
import { estimateMinutes, type TemplateItemRow } from "./model";

// Id ćwiczeń użytkownika po nazwie bez wielkości liter (klucz: lower(nazwa)).
// Brakujące są tworzone (grupa mięśni i flaga masy ciała z biblioteki); null przy błędzie.
export async function exerciseIdsByName(
  supabase: SupabaseClient<Database>,
  userId: string,
  names: string[],
): Promise<Map<string, string> | null> {
  const { data, error } = await supabase
    .from("exercises")
    .select("id, name")
    .eq("user_id", userId);
  if (error) return null;
  const wynik = new Map<string, string>();
  for (const e of data ?? []) wynik.set(e.name.toLowerCase(), e.id);

  for (const nazwa of names) {
    const klucz = nazwa.toLowerCase();
    if (wynik.has(klucz)) continue;
    const zBiblioteki = fromLibrary(nazwa);
    const { data: nowe, error: bladWstawienia } = await supabase
      .from("exercises")
      .insert({
        user_id: userId,
        name: nazwa,
        muscle_group: zBiblioteki?.group ?? null,
        bodyweight: zBiblioteki?.bodyweight ?? false,
        kind: zBiblioteki?.kind ?? null,
        equipment: zBiblioteki?.equipment ?? null,
      })
      .select("id")
      .single();
    if (nowe) {
      wynik.set(klucz, nowe.id);
      continue;
    }
    // Równoległy zapis utworzył już to ćwiczenie (unikalne lower(name)) — czytamy je,
    // porównując nazwy w JS (bez wzorca ilike, w którym % _ * byłyby symbolami wieloznacznymi)
    if (bladWstawienia?.code !== "23505") return null;
    const { data: ponownie, error: bladPonownie } = await supabase
      .from("exercises")
      .select("id, name")
      .eq("user_id", userId);
    if (bladPonownie) return null;
    const istniejace = (ponownie ?? []).find(
      (e) => e.name.toLowerCase() === klucz,
    );
    if (!istniejace) return null;
    wynik.set(klucz, istniejace.id);
  }
  return wynik;
}

// Szacowany czas treningu z szablonu, jak w templateOccurrences; null = błąd odczytu
export async function dlugoscSzablonu(supabase: SupabaseClient<Database>, userId: string, templateId: string): Promise<number | null> {
  const { data, error } = await supabase.from("workout_template_items").select("sets_count, rest_s").eq("template_id", templateId).eq("user_id", userId);
  return error ? null : estimateMinutes(data ?? []);
}

// Puste serie z pozycji szablonu (poprzednie wyniki pokazuje kolumna „Poprzednio”) i przerwa ćwiczeń, które swojej nie mają.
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
  // Przerwę ustawioną przez użytkownika zostawiamy (błąd nie cofa treningu)
  for (const p of pierwsze) {
    await supabase.from("exercises").update({ rest_s: p.rest_s }).eq("id", p.exercise_id).eq("user_id", userId).is("rest_s", null);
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
