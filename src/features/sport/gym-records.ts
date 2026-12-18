// No "use server": this is not an action
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import { loadSetsHistory } from "./load-sport";
import { effectiveKg, epley1rm, formatKg, isBodyweightKind, kindOf, recordSetIds } from "./model";

// Records like the badges in the summary (recordSetIds); the first result of an exercise is not a record. Best effort,
// called in after(): an old database without the function or a read error does not break saving the workout.
export async function notifyRecords(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessionId: string,
): Promise<void> {
  try {
    const [setsRes, profileRes] = await Promise.all([
      supabase.from("gym_sets").select("exercise_id").eq("session_id", sessionId).eq("user_id", userId),
      supabase.from("profiles").select("weight_kg").eq("user_id", userId).maybeSingle(),
    ]);
    if (setsRes.error) throw new Error(setsRes.error.message);
    if (profileRes.error) throw new Error(profileRes.error.message);
    const weightKg = profileRes.data?.weight_kg ?? null;
    const ids = [...new Set((setsRes.data ?? []).map((s) => s.exercise_id))];
    const history = await loadSetsHistory(supabase, userId, ids);
    const thisWorkout = history.find((h) => h.sessionId === sessionId)?.sets ?? [];
    const { data: exercises, error: exercisesError } = ids.length
      ? await supabase.from("exercises").select("id, name, kind, bodyweight").eq("user_id", userId).in("id", ids)
      : { data: [], error: null };
    if (exercisesError) throw new Error(exercisesError.message);
    for (const e of exercises ?? []) {
      const bw = isBodyweightKind(kindOf(e));
      const recordIds = recordSetIds(history, e.id, bw, weightKg);
      const record = thisWorkout.find((s) => recordIds.has(s.id));
      const kg = record ? effectiveKg(record.weight_kg, bw, weightKg) : null;
      if (!record || kg === null) continue;
      // An acronym or a capital inside the first word stays ("OHP", "CrossFit")
      const name = /\p{Lu}/u.test(e.name.split(" ")[0].slice(1)) ? e.name : e.name.charAt(0).toLocaleLowerCase("pl") + e.name.slice(1);
      const { error: rpcError } = await supabase.rpc("add_event_notification", {
        p_kind: "record",
        p_ref: `${sessionId}:${e.id}`,
        p_title: `Nowy rekord: ${name}`,
        // Estimated 1RM (Epley) as in the mockup and the workout summary; without reps only the weight
        p_body: record.reps
          ? `Sport · szacowany 1RM ${formatKg(epley1rm(kg, record.reps))} kg`
          : `Sport · ${formatKg(kg)} kg`,
        p_url: "/sport",
      });
      if (rpcError) console.error("add_event_notification (rekord):", rpcError.message);
    }
  } catch (e) {
    console.error("Powiadomienie o rekordzie:", e);
  }
}
