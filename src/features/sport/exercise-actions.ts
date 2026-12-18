"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { fromLibrary, isLibrary } from "./library";
import { EXERCISE_KINDS, isBodyweightKind, kindOf } from "./model";
import { exerciseInputSchema, exerciseTargetSchema, idSchema } from "./schemas";
import { exerciseIdsByName } from "./template-sets";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const NO_EXERCISE = "Nie znaleziono ćwiczenia.";
const NAME_TAKEN = "Takie ćwiczenie już jest.";

export type ExerciseInput = z.input<typeof exerciseInputSchema>;
// `field` points at the dialog field that shows the error; `targets`: set targets of templates from before the change
// of measurement, for undo
export type ExerciseTargets = { id: string; repsText: string }[];
export type ExerciseResult = { ok: true; id: string; targets?: ExerciseTargets } | { ok: false; message: string; field?: "name" };

async function signedIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function refresh() {
  revalidatePath("/sport", "layout");
}

// A new, custom (without `id` = new) or built-in exercise. A built-in one changes only its rest and note, and the
// user's row is created at the first change.
export async function saveExercise(input: ExerciseInput): Promise<ExerciseResult> {
  const { supabase, userId } = await signedIn();
  const parsed = exerciseInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  const values = parsed.data;
  const meta = {
    ...(values.restS !== undefined && { rest_s: values.restS }),
    ...(values.note !== undefined && { note: values.note.trim() || null }),
  };

  let oldRow: { name: string; kind: string | null; bodyweight: boolean } | null = null;
  if (values.id) {
    const { data, error } = await supabase.from("exercises").select("name, kind, bodyweight").eq("id", values.id).eq("user_id", userId).maybeSingle();
    if (error) return { ok: false, message: SAVE_ERROR };
    if (!data) return { ok: false, message: NO_EXERCISE };
    oldRow = data;
  }

  // `targets` come from undoing a change of measurement: after it a custom exercise may have become built-in
  if (oldRow ? isLibrary(oldRow) && !values.targets : fromLibrary(values.name)) {
    const id = values.id ?? (await exerciseIdsByName(supabase, userId, [values.name]))?.get(values.name.toLowerCase());
    if (!id) return { ok: false, message: SAVE_ERROR };
    if (Object.keys(meta).length > 0) {
      const { error } = await supabase.from("exercises").update(meta).eq("id", id).eq("user_id", userId);
      if (error) return { ok: false, message: SAVE_ERROR };
    }
    refresh();
    return { ok: true, id };
  }
  if (oldRow?.name.toLowerCase() !== values.name.toLowerCase() && fromLibrary(values.name)) return { ok: false, message: NAME_TAKEN, field: "name" };

  const fields = {
    name: values.name,
    kind: values.kind,
    bodyweight: isBodyweightKind(values.kind),
    muscle_group: values.group,
    equipment: values.equipment || null,
    ...meta,
  };
  if (!values.id || !oldRow) {
    const { data: inserted, error } = await supabase
      .from("exercises")
      .insert({ ...fields, user_id: userId })
      .select("id")
      .single();
    if (error || !inserted) return error?.code === "23505" ? { ok: false, message: NAME_TAKEN, field: "name" } : { ok: false, message: SAVE_ERROR };
    refresh();
    return { ok: true, id: inserted.id };
  }

  const kindChanged = kindOf(oldRow) !== values.kind;
  let oldTargets: ExerciseTargets = [];
  // false = one of them was not saved
  const saveTargets = async (targets: ExerciseTargets) => {
    for (const c of targets) {
      const { error } = await supabase.from("workout_template_items").update({ reps_text: c.repsText }).eq("id", c.id).eq("exercise_id", values.id!).eq("user_id", userId);
      if (error) return false;
    }
    return true;
  };
  // The exercise goes last: after an error it still has the old measurement, so a retry does the whole change again
  if (kindChanged) {
    const [sets, others, items] = await Promise.all([
      supabase.from("gym_sets").select("id").eq("exercise_id", values.id).eq("user_id", userId).eq("done", true).limit(1),
      supabase.from("exercises").select("name").eq("user_id", userId).neq("id", values.id),
      supabase.from("workout_template_items").select("id, reps_text").eq("exercise_id", values.id).eq("user_id", userId),
    ]);
    if (sets.error || others.error || items.error) return { ok: false, message: SAVE_ERROR };
    if (sets.data?.length) return { ok: false, message: "Masz już zapisane serie tego ćwiczenia, więc sposobu mierzenia nie zmienisz." };
    if ((others.data ?? []).some((e) => e.name.toLowerCase() === values.name.toLowerCase())) return { ok: false, message: NAME_TAKEN, field: "name" };

    // A weight without a result (such as 60 kg) means nothing when measured by time
    const { error: setsError } = await supabase
      .from("gym_sets")
      .update({ weight_kg: null, reps: null, duration_s: null, distance_km: null })
      .eq("exercise_id", values.id)
      .eq("user_id", userId)
      .eq("done", false);
    if (setsError) return { ok: false, message: SAVE_ERROR };
    // "8–10" is not a target for a plank: templates get the default target of the new measurement, and undo gives back
    // the former ones
    if (EXERCISE_KINDS[kindOf(oldRow)].target !== EXERCISE_KINDS[values.kind].target) {
      oldTargets = (items.data ?? []).map((p) => ({ id: p.id, repsText: p.reps_text }));
      const newTargets = oldTargets.map(({ id }) => values.targets?.find((t) => t.id === id) ?? { id, repsText: EXERCISE_KINDS[values.kind].targetStart });
      if (!(await saveTargets(newTargets))) {
        await saveTargets(oldTargets);
        return { ok: false, message: SAVE_ERROR };
      }
    }
  }
  const { error } = await supabase.from("exercises").update(fields).eq("id", values.id).eq("user_id", userId);
  if (error) {
    await saveTargets(oldTargets);
    return error.code === "23505" ? { ok: false, message: NAME_TAKEN, field: "name" } : { ok: false, message: SAVE_ERROR };
  }
  refresh();
  return { ok: true, id: values.id, ...(kindChanged && { targets: oldTargets }) };
}

// A built-in exercise without a row (`name`) gets one now
export async function setExerciseHidden(target: z.input<typeof exerciseTargetSchema>, hidden: boolean): Promise<ExerciseResult> {
  const { supabase, userId } = await signedIn();
  const parsedTarget = exerciseTargetSchema.safeParse(target);
  if (!parsedTarget.success || typeof hidden !== "boolean") return { ok: false, message: SAVE_ERROR };
  let id: string | undefined;
  if ("id" in parsedTarget.data) id = parsedTarget.data.id;
  else {
    if (!fromLibrary(parsedTarget.data.name)) return { ok: false, message: NO_EXERCISE };
    id = (await exerciseIdsByName(supabase, userId, [parsedTarget.data.name]))?.get(parsedTarget.data.name.toLowerCase());
  }
  if (!id) return { ok: false, message: SAVE_ERROR };

  const { data, error } = await supabase.from("exercises").update({ hidden }).eq("id", id).eq("user_id", userId).select("id");
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!data?.length) return { ok: false, message: NO_EXERCISE };
  refresh();
  return { ok: true, id };
}

// Only custom and unused ones: deleting the row would cascade to sets and template items
export async function deleteExercise(id: string): Promise<ActionResult> {
  const { supabase, userId } = await signedIn();
  if (!idSchema.safeParse(id).success) return { ok: false, message: SAVE_ERROR };

  const [exercise, sets, items] = await Promise.all([
    supabase.from("exercises").select("name, kind, bodyweight").eq("id", id).eq("user_id", userId).maybeSingle(),
    supabase.from("gym_sets").select("id").eq("exercise_id", id).eq("user_id", userId).limit(1),
    supabase.from("workout_template_items").select("id").eq("exercise_id", id).eq("user_id", userId).limit(1),
  ]);
  if (exercise.error || sets.error || items.error) return { ok: false, message: SAVE_ERROR };
  if (!exercise.data) return { ok: false, message: NO_EXERCISE };
  if (isLibrary(exercise.data)) return { ok: false, message: "Gotowe ćwiczenie możesz tylko ukryć." };
  if (sets.data?.length || items.data?.length) return { ok: false, message: "To ćwiczenie jest w treningu albo szablonie, więc możesz je tylko ukryć." };

  // shortcut: an exercise added to a workout between the check and the deletion disappears with its set; move to a
  // database function when it happens
  const { error } = await supabase.from("exercises").delete().eq("id", id).eq("user_id", userId);
  if (error) return { ok: false, message: SAVE_ERROR };
  refresh();
  return { ok: true };
}
