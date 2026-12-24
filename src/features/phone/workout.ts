import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { saveTemplate } from "@/features/sport/actions";
import { type GymSaveResult, saveGymLog } from "@/features/sport/gym-actions";
import { seriesTarget } from "@/features/sport/model";
import { replaceWorkoutSets } from "@/features/sport/replace-sets";
import { exerciseNameSchema, gymLogSaveSchema, idSchema, setPatchSchema, sportTargetSchema, templateNameSchema } from "@/features/sport/schemas";
import { exerciseIdsByName, sessionsWithValues } from "@/features/sport/template-sets";
import type { Database } from "@/types/database";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const NO_WORKOUT = "Nie znaleziono treningu.";

const { weight_kg, reps, duration_s, distance_km, set_type } = setPatchSchema.shape;
const setSchema = z
  .strictObject({ type: set_type.unwrap(), kg: weight_kg.unwrap(), reps: reps.unwrap(), seconds: duration_s.unwrap(), km: distance_km.unwrap() })
  .refine((set) => Boolean(set.reps || set.seconds || set.km), "Wpisz wynik serii.");

// A whole workout from the gym. `id` is made on the phone, so the same one sent again is not saved twice.
export const workoutSchema = z.strictObject({
  id: idSchema,
  // A finished workout with changed sets
  isEdit: z.boolean(),
  // The planned workout it was started from
  plan: sportTargetSchema.nullable(),
  templateId: idSchema.nullable(),
  title: z.string().trim().min(1).max(80),
  log: gymLogSaveSchema,
  // Name of a template to make from this workout
  newTemplate: templateNameSchema.nullable(),
  // `id` null: an exercise from the library that this account has not used yet
  exercises: z
    .array(z.strictObject({ id: idSchema.nullable(), name: exerciseNameSchema, restS: z.number().int().min(0).max(1800), note: z.string().max(500).optional(), sets: z.array(setSchema).min(1).max(100) }))
    .min(1)
    .max(50),
});
export type PhoneWorkout = z.input<typeof workoutSchema>;
type Workout = z.output<typeof workoutSchema>;
type Client = SupabaseClient<Database>;

const failed: GymSaveResult = { ok: false, message: SAVE_ERROR };

export async function savePhoneWorkout(supabase: Client, userId: string, workout: Workout): Promise<GymSaveResult> {
  const { id, isEdit, log } = workout;
  const sessions = () => supabase.from("sport_sessions");
  const { data: saved, error } = await sessions().select("id, completed").eq("id", id).eq("user_id", userId).eq("type", "gym").maybeSingle();
  if (error) return failed;
  if (isEdit && !saved?.completed) return { ok: false, message: NO_WORKOUT };
  // Sent before, only the answer did not come back
  if (!isEdit && saved?.completed) return { ok: true, id };

  if (!saved) {
    const plan = await takePlan(supabase, userId, workout);
    if (plan === "failed" || (plan === "none" && !(await insertDraft(supabase, userId, workout)))) return failed;
  }

  // One may have been renamed since the phone read it
  const { data: rows, error: rowsError } = await supabase.from("exercises").select("id, name").eq("user_id", userId);
  if (rowsError) return failed;
  const names = new Map((rows ?? []).map((row) => [row.id, row.name]));
  const byName = new Map<string, Omit<Workout["exercises"][number], "id">>();
  for (const exercise of workout.exercises) {
    const name = (exercise.id && names.get(exercise.id)) || exercise.name;
    const same = byName.get(name.toLowerCase());
    if (same) same.sets.push(...exercise.sets);
    else byName.set(name.toLowerCase(), { ...exercise, name, sets: [...exercise.sets] });
  }
  const exercises = [...byName.values()];

  const { data: oldSets, error: oldError } = isEdit ? await supabase.from("gym_sets").select("*").eq("session_id", id).eq("user_id", userId) : { data: [], error: null };
  if (oldError) return failed;
  if (!(await replaceWorkoutSets(supabase, userId, id, exercises, true))) {
    if (oldSets?.length) await supabase.from("gym_sets").upsert(oldSets);
    return failed;
  }
  const noted = exercises.filter(({ note }) => note !== undefined);
  if (noted.length > 0) {
    const ids = await exerciseIdsByName(supabase, userId, noted.map(({ name }) => name));
    if (!ids) return failed;
    for (const { name, note } of noted) {
      const { error: noteError } = await supabase.from("exercises").update({ note: note!.trim() || null }).eq("id", ids.get(name.toLowerCase())!).eq("user_id", userId);
      if (noteError) return failed;
    }
  }

  const result = await saveGymLog(id, log);
  if (!result.ok || !workout.newTemplate) return result;
  const template = await saveTemplate({
    name: workout.newTemplate,
    weekdays: [],
    startTime: "18:00",
    items: exercises.map(({ name, restS, sets }) => {
      const working = sets.filter(({ type }) => type !== "W");
      const first = working[0] ?? sets[0];
      return { exerciseName: name, setsCount: Math.min(10, Math.max(1, working.length)), repsText: seriesTarget({ reps: first.reps, duration_s: first.seconds, distance_km: first.km }), restS };
    }),
  });
  return template.ok ? result : { ok: false, saved: true, message: "Trening jest zapisany, ale szablon nie powstał." };
}

// The plan becomes this workout, so it keeps its day in the plan. One that somebody filled on another device stays, and
// this workout is saved next to it.
async function takePlan(supabase: Client, userId: string, { id, plan, templateId, log }: Workout): Promise<"taken" | "none" | "failed"> {
  const target = plan ?? (templateId && { templateId, date: log.date });
  if (!target) return "none";
  const found = supabase.from("sport_sessions").select("id").eq("user_id", userId).eq("type", "gym").eq("completed", false);
  const { data, error } = await ("sessionId" in target ? found.eq("id", target.sessionId) : found.eq("template_id", target.templateId).eq("template_date", target.date)).maybeSingle();
  if (error) return "failed";
  if (!data) return "none";
  const filled = await sessionsWithValues(supabase, userId, [data.id], false);
  if (!filled) return "failed";
  if (filled.has(data.id)) return "none";
  // Its empty sets point at the old id
  const { error: setsError } = await supabase.from("gym_sets").delete().eq("session_id", data.id).eq("user_id", userId).eq("done", false);
  if (setsError) return "failed";
  const { data: taken, error: takeError } = await supabase.from("sport_sessions").update({ id }).eq("id", data.id).eq("user_id", userId).eq("completed", false).select("id");
  return takeError || !taken?.length ? "failed" : "taken";
}

async function insertDraft(supabase: Client, userId: string, { id, plan, templateId, title, log }: Workout): Promise<boolean> {
  // It may have been deleted since the phone read it
  const { data: template, error: templateError } = templateId ? await supabase.from("workout_templates").select("id").eq("id", templateId).eq("user_id", userId).maybeSingle() : { data: null, error: null };
  if (templateError) return false;
  const start = `${log.date}T${log.start}:00`;
  const insert = (template_date: string | null) =>
    supabase.from("sport_sessions").insert({ id, user_id: userId, type: "gym", title, draft: true, template_id: template?.id ?? null, template_date, start_local: start, end_local: new Date(Date.parse(`${start}Z`) + log.durationMin * 60_000).toISOString().slice(0, 19) });
  const day = template && plan && "date" in plan ? plan.date : null;
  const { error } = await insert(day);
  if (error?.code === "23505" && day) return !(await insert(null)).error;
  return !error;
}
