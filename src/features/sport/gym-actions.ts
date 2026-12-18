"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { z } from "zod";

import { minutesNow } from "@/features/calendar/load-calendar";
import { addDays } from "@/features/calendar/view-range";
import { isFutureDay } from "@/features/today/away-clock";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import { notifyRecords } from "./gym-records";
import { gymMet, metKcal } from "./kcal";
import { FUTURE_ERROR, DEFAULT_REST_S, estimateMinutes, INTERRUPTED_CHANGE, seriesTarget, templateOccurrences } from "./model";
import { gymLogInputSchema, gymLogSaveSchema, idSchema } from "./schemas";
import { setsForPlan, setsFromTemplate, sessionsWithValues } from "./template-sets";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const NO_WORKOUT = "Nie znaleziono treningu.";
const NO_TEMPLATE = "Nie znaleziono szablonu.";
const ALREADY_DONE = "Ten trening jest już zapisany jako zrobiony.";
const EMPTY_TITLE = "Trening siłowy";

// saved: the workout is already saved as completed, only the cleanup or the template failed
export type GymSaveResult = { ok: true; id: string } | { ok: false; message: string; field?: "date"; saved?: true };

const plusMinutes = (local: string, min: number) =>
  new Date(Date.parse(`${local}Z`) + min * 60000).toISOString().slice(0, 19);

async function signedIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function refresh() {
  revalidatePath("/sport");
  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  revalidatePath("/sport/trening/[id]", "page");
}

// Opens a draft log: empty, from a template or from its occurrence (occurrenceDate). Returns the session id.
export async function openGymLog(input: z.input<typeof gymLogInputSchema>): Promise<ActionResult> {
  const { supabase, userId } = await signedIn();
  const parsed = gymLogInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  const values = parsed.data;

  let title = EMPTY_TITLE;
  let durationMin = estimateMinutes([]);
  if (values.templateId) {
    const [templateRes, itemsRes] = await Promise.all([
      supabase.from("workout_templates").select("name").eq("id", values.templateId).eq("user_id", userId).maybeSingle(),
      supabase.from("workout_template_items").select("sets_count, rest_s").eq("template_id", values.templateId).eq("user_id", userId),
    ]);
    if (templateRes.error || itemsRes.error) return { ok: false, message: SAVE_ERROR };
    if (!templateRes.data) return { ok: false, message: NO_TEMPLATE };
    title = templateRes.data.name;
    durationMin = estimateMinutes(itemsRes.data ?? []);
  }

  // Without a start time the workout has just ended (so right after midnight it started the previous day)
  let start = `${values.date}T${values.start}:00`;
  if (!values.start) {
    const { data: profile, error } = await supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
    if (error) return { ok: false, message: SAVE_ERROR };
    start = plusMinutes(`${values.date}T00:00:00`, minutesNow(safeTimezone(profile?.timezone)) - durationMin);
  }
  const schedule = { start_local: start, end_local: plusMinutes(start, durationMin) };

  // A log without an occurrence: an abandoned empty draft of the same template instead of another one (null = insert a
  // new one)
  async function reuseEmptyDraft(): Promise<ActionResult | null> {
    // shortcut: after the template is edited the draft still has the old exercises; rebuild the sets when it gets in
    // the way
    const drafts = supabase.from("sport_sessions").select("id, title").eq("user_id", userId).eq("type", "gym").eq("draft", true);
    const { data, error } = await (values.templateId ? drafts.eq("template_id", values.templateId) : drafts.is("template_id", null));
    if (error) return { ok: false, message: SAVE_ERROR };
    const filled = await sessionsWithValues(supabase, userId, (data ?? []).map((s) => s.id));
    if (!filled) return { ok: false, message: SAVE_ERROR };
    const empty = (data ?? []).find((s) => !filled.has(s.id));
    if (empty) {
      const { data: updated, error: updateError } = await supabase
        .from("sport_sessions")
        .update({ ...schedule, title, template_date: null })
        .eq("id", empty.id)
        .eq("user_id", userId)
        .eq("draft", true)
        .select("id");
      if (updateError) return { ok: false, message: SAVE_ERROR };
      if (updated?.length) {
        // A draft left by a deleted template (it has its title) still has its exercises; those added to an empty
        // workout stay, like a set entered at this moment in another tab
        if (!values.templateId && empty.title !== EMPTY_TITLE) {
          const { error: setsError } = await supabase
            .from("gym_sets")
            .delete()
            .eq("session_id", empty.id)
            .eq("user_id", userId)
            .eq("done", false);
          if (setsError) return { ok: false, message: SAVE_ERROR };
        }
        refresh();
        return { ok: true, id: empty.id };
      }
    }
    return null;
  }

  if (!values.occurrenceDate) {
    if (values.templateId) {
      // An unfinished workout of this template instead of a second one beside it: otherwise the plan would stay missed.
      // First the one on that day (also moved or copied), then the plan of that day moved elsewhere.
      const { data: open, error: dayError } = await supabase
        .from("sport_sessions")
        .select("id, template_id, start_local, skipped_at, draft")
        .eq("user_id", userId)
        .eq("template_id", values.templateId)
        .eq("completed", false)
        .or(`template_date.eq.${values.date},and(start_local.gte.${values.date},start_local.lt.${addDays(values.date, 1)})`)
        .order("start_local", { ascending: true });
      if (dayError) return { ok: false, message: SAVE_ERROR };
      const filled = await sessionsWithValues(supabase, userId, (open ?? []).filter((s) => s.draft).map((s) => s.id));
      if (!filled) return { ok: false, message: SAVE_ERROR };
      // An abandoned empty draft only when there is nothing else
      const occupied = (open ?? []).filter((s) => !s.draft || filled.has(s.id));
      const candidates = occupied.length > 0 ? occupied : (open ?? []);
      const onDay = candidates.filter((s) => s.start_local.slice(0, 10) === values.date);
      const dayMatch = onDay.find((s) => !s.skipped_at) ?? onDay[0] ?? candidates[0];
      if (dayMatch) {
        if (!(await setsForPlan(supabase, userId, dayMatch))) return { ok: false, message: SAVE_ERROR };
        if (dayMatch.draft && !filled.has(dayMatch.id)) {
          // An empty draft from a few hours ago gets a new schedule, the plan day stays
          const { error: scheduleError } = await supabase.from("sport_sessions").update(schedule).eq("id", dayMatch.id).eq("user_id", userId).eq("draft", true);
          if (scheduleError) return { ok: false, message: SAVE_ERROR };
          refresh();
        }
        return { ok: true, id: dayMatch.id };
      }
    }
    const reused = await reuseEmptyDraft();
    if (reused) return reused;
  }

  const insert = (planDay: string | null) =>
    supabase
      .from("sport_sessions")
      .insert({ user_id: userId, type: "gym", title, draft: true, template_id: values.templateId ?? null, template_date: planDay, ...schedule })
      .select("id")
      .single();
  let { data: inserted, error } = await insert(values.occurrenceDate ?? null);
  if (error?.code === "23505" && values.templateId && values.occurrenceDate) {
    const { data: existing, error: readError } = await supabase
      .from("sport_sessions")
      .select("id, template_id, skipped_at, draft, completed")
      .eq("user_id", userId)
      .eq("template_id", values.templateId)
      .eq("template_date", values.occurrenceDate)
      .maybeSingle();
    if (readError || !existing) return { ok: false, message: SAVE_ERROR };
    if (!existing.draft && existing.completed) {
      // A completed workout of this occurrence stays; the second one that day is a separate log without a plan day
      const reused = await reuseEmptyDraft();
      if (reused) return reused;
      ({ data: inserted, error } = await insert(null));
    } else {
      if (!(await setsForPlan(supabase, userId, existing))) return { ok: false, message: SAVE_ERROR };
      return { ok: true, id: existing.id };
    }
  }
  if (error || !inserted) return { ok: false, message: SAVE_ERROR };

  if (values.templateId && !(await setsFromTemplate(supabase, userId, inserted.id, values.templateId))) {
    await supabase.from("sport_sessions").delete().eq("id", inserted.id).eq("user_id", userId).eq("draft", true);
    return { ok: false, message: SAVE_ERROR };
  }
  refresh();
  return { ok: true, id: inserted.id };
}

// The screen asks about filled sets before calling this
export async function switchDraftTemplate(id: string, templateId: string | null): Promise<ActionResult> {
  const { supabase, userId } = await signedIn();
  if (!idSchema.safeParse(id).success || !idSchema.nullable().safeParse(templateId).success)
    return { ok: false, message: SAVE_ERROR };

  const { data: session, error } = await supabase
    .from("sport_sessions")
    .select("template_id, draft, start_local")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!session) return { ok: false, message: NO_WORKOUT };
  if (!session.draft) return { ok: false, message: "Szablon można zmienić tylko w niezapisanym wpisie." };
  const { data: items, error: itemsError } = templateId
    ? await supabase.from("workout_template_items").select("exercise_id, sets_count, rest_s").eq("template_id", templateId).eq("user_id", userId)
    : { data: [], error: null };
  if (itemsError) return { ok: false, message: SAVE_ERROR };
  const sameTemplate = session.template_id === templateId;
  if (sameTemplate) {
    // After an interrupted change the draft has the old template and the sets of the new one: then rebuild them
    // although the choice is the same
    const { data: sets, error: setsError } = await supabase.from("gym_sets").select("exercise_id").eq("session_id", id).eq("user_id", userId);
    if (setsError) return { ok: false, message: SAVE_ERROR };
    const inDraft = new Set((sets ?? []).map((s) => s.exercise_id));
    const inTemplate = new Set((items ?? []).map((p) => p.exercise_id));
    if (inDraft.size === inTemplate.size && [...inDraft].every((e) => inTemplate.has(e))) return { ok: true, id };
  }

  let title = EMPTY_TITLE;
  if (templateId) {
    const { data: template, error: templateError } = await supabase
      .from("workout_templates")
      .select("name")
      .eq("id", templateId)
      .eq("user_id", userId)
      .maybeSingle();
    if (templateError) return { ok: false, message: SAVE_ERROR };
    if (!template) return { ok: false, message: NO_TEMPLATE };
    title = template.name;
  }

  // The session goes last: after an error the draft still has the old template, so a retry does everything again.
  // shortcut: a save in another tab between the check and the deletion loses its sets; move to a database function when
  // it happens
  const { error: deleteError } = await supabase.from("gym_sets").delete().eq("session_id", id).eq("user_id", userId);
  if (deleteError) return { ok: false, message: SAVE_ERROR };
  if (templateId && !(await setsFromTemplate(supabase, userId, id, templateId))) {
    // The sets in the database already differ from the screen
    refresh();
    return { ok: false, message: INTERRUPTED_CHANGE };
  }
  const { data: updated, error: updateError } = await supabase
    .from("sport_sessions")
    .update({
      title,
      template_id: templateId,
      end_local: plusMinutes(session.start_local.slice(0, 19), estimateMinutes(items ?? [])),
      ...(!sameTemplate && { template_date: null }),
    })
    .eq("id", id)
    .eq("user_id", userId)
    .eq("draft", true)
    .select("id");
  refresh();
  if (updateError || !updated?.length) return { ok: false, message: INTERRUPTED_CHANGE };
  return { ok: true, id };
}

// Order: mark sets with a result, write the session once (completed together with its end), then empty sets, the
// template last. An error in the middle does not touch sets with values, and another save finishes the rest. Works on a
// completed workout too (edit).
export async function saveGymLog(id: string, d: z.input<typeof gymLogSaveSchema>): Promise<GymSaveResult> {
  const { supabase, userId } = await signedIn();
  if (!idSchema.safeParse(id).success) return { ok: false, message: SAVE_ERROR };
  const parsed = gymLogSaveSchema.safeParse(d);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  const data = parsed.data;
  const { data: profile, error: profileError } = await supabase.from("profiles").select("timezone, weight_kg").eq("user_id", userId).maybeSingle();
  if (profileError) return { ok: false, message: SAVE_ERROR };
  if (await isFutureDay(supabase, userId, data.date, safeTimezone(profile?.timezone))) return { ok: false, message: FUTURE_ERROR, field: "date" };

  // A set with a result but without done (old copies, only the time cleared next to a distance) would be lost together
  // with the empty ones
  const { error: markError } = await supabase
    .from("gym_sets")
    .update({ done: true })
    .eq("session_id", id)
    .eq("user_id", userId)
    .eq("done", false)
    .or("reps.gt.0,duration_s.gt.0,distance_km.gt.0");
  if (markError) return { ok: false, message: SAVE_ERROR };

  const [{ data: session, error }, { data: doneSets, error: setsError }] = await Promise.all([
    supabase
      .from("sport_sessions")
      .select("template_id, template_date, draft, completed, start_local, end_local, difficulty, kcal")
      .eq("id", id)
      .eq("user_id", userId)
      .eq("type", "gym")
      .maybeSingle(),
    supabase
      .from("gym_sets")
      .select("id, exercise_id, reps, duration_s, distance_km, set_type")
      .eq("session_id", id)
      .eq("user_id", userId)
      .eq("done", true)
      .order("exercise_position", { ascending: true })
      .order("set_no", { ascending: true }),
  ]);
  if (error || setsError) return { ok: false, message: SAVE_ERROR };
  if (!session) return { ok: false, message: NO_WORKOUT };
  if (!doneSets?.length) return { ok: false, message: "Wpisz przynajmniej jedną serię." };

  // A draft closes the plan day on which the workout took place, if the template has that day and it is free
  let planDay: string | undefined;
  if (session.draft && session.template_id && session.template_date !== data.date) {
    const [templateRes, skipsRes, othersRes] = await Promise.all([
      supabase.from("workout_templates").select("*").eq("id", session.template_id).eq("user_id", userId).maybeSingle(),
      supabase.from("template_skips").select("*").eq("template_id", session.template_id).eq("user_id", userId).eq("date", data.date),
      supabase
        .from("sport_sessions")
        .select("*")
        .eq("template_id", session.template_id)
        .eq("user_id", userId)
        .eq("template_date", data.date)
        .neq("id", id),
    ]);
    if (templateRes.error || skipsRes.error || othersRes.error) return { ok: false, message: SAVE_ERROR };
    // Another draft of that day takes it too (the template and day pair is unique), while templateOccurrences leaves
    // drafts out
    const others = (othersRes.data ?? []).map((s) => ({ ...s, draft: false }));
    if (templateRes.data && templateOccurrences([templateRes.data], [], skipsRes.data ?? [], others, data.date, data.date).length > 0)
      planDay = data.date;
  }

  const start = `${data.date}T${data.start}:00`;
  // Editing only the note or sets does not recalculate kcal of an old workout from today's weight
  const sameKcal =
    session.completed &&
    session.kcal !== null &&
    session.difficulty === data.difficulty &&
    session.end_local !== null &&
    Date.parse(`${session.end_local}Z`) - Date.parse(`${session.start_local}Z`) === data.durationMin * 60000;
  const kcal = sameKcal ? session.kcal : metKcal(gymMet(data.difficulty), data.durationMin * 60, profile?.weight_kg ?? null);
  const save = (isDone: boolean, day?: string) =>
    supabase
      .from("sport_sessions")
      .update({
        completed: true,
        draft: false,
        start_local: start,
        end_local: plusMinutes(start, data.durationMin),
        difficulty: data.difficulty,
        kcal,
        note: data.note,
        skipped_at: null,
        skip_reason: null,
        ...(day && { template_date: day }),
      })
      .eq("id", id)
      .eq("user_id", userId)
      .eq("type", "gym")
      .eq("completed", isDone)
      .select("id");
  let result = await save(session.completed, planDay);
  // Another session took the plan day in the meantime: the current one stays
  if (result.error?.code === "23505") result = await save(session.completed);
  // Only the save that finished the workout itself notifies about records and updates the last use
  const finishedHere = !session.completed && !result.error && Boolean(result.data?.length);
  // A second click or another tab finished the workout before us: the same fields once more
  if (!session.completed && !result.error && !finishedHere) result = await save(true);
  if (result.error) return { ok: false, message: SAVE_ERROR };
  if (!result.data?.length) return { ok: false, message: NO_WORKOUT };

  if (finishedHere) {
    after(() => notifyRecords(supabase, userId, id));
    if (session.template_id) {
      // Last use on the template card; an error here does not revert the workout
      await supabase
        .from("workout_templates")
        .update({ last_used_at: new Date().toISOString() })
        .eq("id", session.template_id)
        .eq("user_id", userId);
    }
  }
  refresh();
  revalidatePath("/sport/szablony");

  // The database checks the condition while deleting: a set filled a moment ago in another tab stays
  const { error: emptySetsError } = await supabase
    .from("gym_sets")
    .delete()
    .eq("session_id", id)
    .eq("user_id", userId)
    .eq("done", false);
  if (emptySetsError) return { ok: false, saved: true, message: "Trening jest zapisany, ale zostały puste serie. Spróbuj ponownie." };

  if (data.updateTemplate && session.template_id) {
    const templateId = session.template_id;
    const { data: oldItems, error: oldItemsError } = await supabase
      .from("workout_template_items")
      .select("*")
      .eq("template_id", templateId)
      .eq("user_id", userId)
      .order("position", { ascending: true });
    const newItems = [...new Set(doneSets.map((s) => s.exercise_id))].map((exerciseId, i) => {
      const oldItem = oldItems?.find((p) => p.exercise_id === exerciseId);
      const sets = doneSets.filter((s) => s.exercise_id === exerciseId);
      const workingSets = sets.filter((s) => s.set_type !== "W");
      return {
        // A new item takes the id of the first set, so a parallel or repeated save does not duplicate it
        id: oldItem?.id ?? sets[0].id,
        user_id: userId,
        template_id: templateId,
        exercise_id: exerciseId,
        position: i + 1,
        // An exercise with only a warm-up stays with one set (the database accepts 1–10)
        sets_count: Math.min(10, Math.max(1, workingSets.length)),
        reps_text: oldItem?.reps_text ?? seriesTarget(workingSets[0] ?? sets[0]),
        rest_s: oldItem?.rest_s ?? DEFAULT_REST_S,
      };
    });
    let templateError = oldItemsError;
    if (!templateError) ({ error: templateError } = await supabase.from("workout_template_items").upsert(newItems));
    // Spare items only after the new ones are saved: after an error the template is not left empty
    if (!templateError)
      ({ error: templateError } = await supabase
        .from("workout_template_items")
        .delete()
        .eq("template_id", templateId)
        .eq("user_id", userId)
        .not("id", "in", `(${newItems.map((p) => p.id).join(",")})`));
    revalidatePath("/sport/szablony/[id]", "page");
    if (templateError) return { ok: false, saved: true, message: "Trening jest zapisany, ale szablon się nie zmienił. Spróbuj ponownie." };
  }
  return { ok: true, id };
}

// A draft disappears, a planned workout keeps its schedule and empty sets
export async function cancelGymLog(id: string): Promise<ActionResult> {
  const { supabase, userId } = await signedIn();
  if (!idSchema.safeParse(id).success) return { ok: false, message: SAVE_ERROR };

  const { data: session, error } = await supabase
    .from("sport_sessions")
    .select("template_id, draft, completed")
    .eq("id", id)
    .eq("user_id", userId)
    .eq("type", "gym")
    .maybeSingle();
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!session) return { ok: false, message: NO_WORKOUT };
  if (session.completed) {
    refresh();
    return { ok: false, message: ALREADY_DONE };
  }

  if (session.draft) {
    const { data: deleted, error: removeError } = await supabase
      .from("sport_sessions")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)
      .eq("draft", true)
      .select("id");
    if (removeError || !deleted?.length) return { ok: false, message: SAVE_ERROR };
  } else if (session.template_id) {
    // shortcut: a save in another tab between the check and the deletion loses its sets; move to a database function
    // when it happens
    const { error: deleteError } = await supabase.from("gym_sets").delete().eq("session_id", id).eq("user_id", userId);
    if (deleteError) return { ok: false, message: SAVE_ERROR };
    if (!(await setsFromTemplate(supabase, userId, id, session.template_id))) {
      refresh();
      return { ok: false, message: "Trening został w planie, ale bez serii. Spróbuj ponownie." };
    }
  } else {
    // Without a template there is nothing to rebuild the exercises from, so clear only the values
    const { error: clearError } = await supabase
      .from("gym_sets")
      .update({ weight_kg: null, reps: null, duration_s: null, distance_km: null, done: false })
      .eq("session_id", id)
      .eq("user_id", userId);
    if (clearError) return { ok: false, message: SAVE_ERROR };
  }

  refresh();
  return { ok: true };
}
