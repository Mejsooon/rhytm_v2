// No "use server": these are not actions
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import { fromLibrary } from "./library";
import { estimateMinutes, type TemplateItemRow } from "./model";

// Ids of the user's exercises by name regardless of case (key: lower(name)). Missing ones are created (muscle group and
// bodyweight flag from the library); null on an error.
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
  const result = new Map<string, string>();
  for (const e of data ?? []) result.set(e.name.toLowerCase(), e.id);

  for (const name of names) {
    const key = name.toLowerCase();
    if (result.has(key)) continue;
    const libraryExercise = fromLibrary(name);
    const { data: inserted, error: insertError } = await supabase
      .from("exercises")
      .insert({
        user_id: userId,
        name,
        muscle_group: libraryExercise?.group ?? null,
        bodyweight: libraryExercise?.bodyweight ?? false,
        kind: libraryExercise?.kind ?? null,
        equipment: libraryExercise?.equipment ?? null,
      })
      .select("id")
      .single();
    if (inserted) {
      result.set(key, inserted.id);
      continue;
    }
    // A parallel save has already created this exercise (unique lower(name)): read it and compare names in JS (without
    // an ilike pattern, where % _ * would be wildcards)
    if (insertError?.code !== "23505") return null;
    const { data: retried, error: rereadError } = await supabase
      .from("exercises")
      .select("id, name")
      .eq("user_id", userId);
    if (rereadError) return null;
    const existing = (retried ?? []).find(
      (e) => e.name.toLowerCase() === key,
    );
    if (!existing) return null;
    result.set(key, existing.id);
  }
  return result;
}

// The same estimate as in templateOccurrences; null = read error
export async function templateDuration(supabase: SupabaseClient<Database>, userId: string, templateId: string): Promise<number | null> {
  const { data, error } = await supabase.from("workout_template_items").select("sets_count, rest_s").eq("template_id", templateId).eq("user_id", userId);
  return error ? null : estimateMinutes(data ?? []);
}

// Empty sets from template items (the previous results are in the "Poprzednio" column) and the rest of exercises that
// have none. An exercise repeated in the template is taken once (the set number is unique in a session). false =
// failed.
export async function setsFromTemplate(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessionId: string,
  templateId: string,
): Promise<boolean> {
  const { data: items, error: itemsError } = await supabase
    .from("workout_template_items")
    .select("*")
    .eq("template_id", templateId)
    .eq("user_id", userId)
    .order("position", { ascending: true });
  if (itemsError) return false;
  const firstItems = ((items ?? []) as TemplateItemRow[]).filter(
    (p, i, all) => all.findIndex((x) => x.exercise_id === p.exercise_id) === i,
  );
  if (firstItems.length > 0) {
    const { error } = await supabase.from("gym_sets").insert(
      firstItems.flatMap((p) =>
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
  // The rest set by the user stays (an error does not revert the workout)
  for (const p of firstItems) {
    await supabase.from("exercises").update({ rest_s: p.rest_s }).eq("id", p.exercise_id).eq("user_id", userId).is("rest_s", null);
  }
  return true;
}

// A missed template occurrence is saved without sets, so when it returns to the plan it gets the empty sets of the
// template. Called before skipped_at is cleared: after an error the workout stays missed. false = failed.
export async function setsForPlan(
  supabase: SupabaseClient<Database>,
  userId: string,
  session: { id: string; template_id: string | null; skipped_at: string | null },
): Promise<boolean> {
  if (!session.skipped_at || !session.template_id) return true;
  const { data, error } = await supabase
    .from("gym_sets")
    .select("id")
    .eq("session_id", session.id)
    .eq("user_id", userId)
    .limit(1);
  if (error) return false;
  return data?.length ? true : setsFromTemplate(supabase, userId, session.id, session.template_id);
}

// Which of the given sessions have at least one set with an entered value; null = read error.
// weightCounts false: a weight alone is no result, because a made plan writes it into the empty sets
export async function sessionsWithValues(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessionIds: string[],
  weightCounts = true,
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
      .filter((s) => s.done || [weightCounts ? s.weight_kg : null, s.reps, s.duration_s, s.distance_km].some((v) => v != null))
      .map((s) => s.session_id),
  );
}
