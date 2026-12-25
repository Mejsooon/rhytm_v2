import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import type { SetType } from "./model";
import { exerciseIdsByName } from "./template-sets";

export type WorkoutExercise = { name: string; sets: { reps: number | null; kg: number | null; seconds: number | null; km: number | null; type?: SetType }[] };

// All the sets of a workout at once. New exercises join the library. false = not saved.
// shortcut: an error between the two writes leaves the workout without sets; the caller puts the old ones back
export async function replaceWorkoutSets(supabase: SupabaseClient<Database>, userId: string, sessionId: string, exercises: WorkoutExercise[], isDone: boolean): Promise<boolean> {
  const ids = await exerciseIdsByName(supabase, userId, exercises.map((e) => e.name));
  if (!ids) return false;
  const { error } = await supabase.from("gym_sets").delete().eq("session_id", sessionId).eq("user_id", userId);
  if (error) return false;
  const rows = exercises.flatMap(({ name, sets }, position) =>
    sets.map((s, i) => ({
      user_id: userId,
      session_id: sessionId,
      exercise_id: ids.get(name.toLowerCase())!,
      exercise_position: position + 1,
      set_no: i + 1,
      set_type: s.type ?? "N",
      weight_kg: s.kg,
      // A planned set has no result yet
      reps: isDone ? s.reps : null,
      duration_s: isDone ? s.seconds : null,
      distance_km: isDone ? s.km : null,
      done: isDone,
    })),
  );
  const { error: insertError } = await supabase.from("gym_sets").insert(rows);
  return !insertError;
}
