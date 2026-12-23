"use server";

import type { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import type { IsoDate } from "@/components/controls/calendar-math";
import { todayIso } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import { addDays } from "@/features/calendar/view-range";
import { isFutureDay } from "@/features/today/away-clock";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { runKcal } from "./kcal";
import { loadSportAll } from "./load-sport";
import {
  formatDuration,
  FUTURE_ERROR,
  DEFAULT_REST_S,
  RUN_KIND_LABEL,
  seriesTarget,
  sessionBefore,
  templateOccurrences,
  type Feeling,
  type RunKind,
  type SessionBefore,
  type SessionRow,
  type SkipRow,
  type TemplateItemRow,
  type TemplateRow,
} from "./model";
import { runRecords } from "./overview-model";
import {
  exerciseMetaSchema,
  exerciseNameSchema,
  gymPlanSchema,
  idSchema,
  isoDateSchema,
  runInputSchema,
  setIdsSchema,
  setPatchSchema,
  templateInputSchema,
  templateNameSchema,
} from "./schemas";
import { exerciseIdsByName, setsForPlan, setsFromTemplate, sessionsWithValues } from "./template-sets";
import { limitResult } from "@/features/plan/limits";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const NO_WORKOUT = "Nie znaleziono treningu.";
const NO_TEMPLATE = "Nie znaleziono szablonu.";
const NO_EXERCISE = "Nie znaleziono ćwiczenia.";
const NO_SET = "Nie znaleziono serii.";
const ITEMS_LOST_ERROR =
  "Nie udało się zapisać ćwiczeń szablonu ani przywrócić poprzednich. Dodaj je ponownie.";

export type RunInput = {
  id?: string;
  kind: RunKind;
  date: IsoDate;
  start: string; // "HH:MM"
  distanceKm: number | null;
  durationS: number | null;
  difficulty: number | null;
  note: string;
  showInCalendar: boolean;
  plannedMin: number | null; // length of the plan; ignored for a run with a duration
  feeling: Feeling | null;
};

// Like ActionResult, but a validation error points at a field of the run form
export type RunActionResult =
  | { ok: true; id?: string }
  | { ok: false; message: string; field?: keyof RunInput };

// before: null = the session was created now, otherwise its state before the schedule changed
export type GymPlanResult = { ok: true; id: string; before: SessionBefore } | { ok: false; message: string };

export type SetPatch = {
  weight_kg?: number | null;
  reps?: number | null;
  set_type?: "N" | "W" | "D" | "F";
  duration_s?: number | null;
  distance_km?: number | null;
};

export type TemplateInput = {
  id?: string;
  name: string;
  weekdays: number[];
  startTime: string; // "HH:MM"
  items: {
    exerciseName: string;
    setsCount: number;
    repsText: string;
    restS: number;
  }[];
};

const pad = (n: number) => String(n).padStart(2, "0");

// null on a query error: the action must then return an error instead of counting "today" in the server time zone
async function profileFor(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{ timezone: string; weightKg: number | null } | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("timezone, weight_kg")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return null;
  return {
    timezone: safeTimezone(data?.timezone),
    weightKg: data?.weight_kg ?? null,
  };
}

function revalidateSport() {
  revalidatePath("/sport");
  revalidatePath("/kalendarz");
}

export async function saveRun(input: RunInput): Promise<RunActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = runInputSchema.safeParse(input);
  if (!parsed.success) {
    const error = parsed.error.issues[0];
    return {
      ok: false,
      message: error?.message ?? SAVE_ERROR,
      field: error?.path[0] as keyof RunInput | undefined,
    };
  }
  const data = parsed.data;
  const profile = await profileFor(supabase, user.id);
  if (!profile) return { ok: false, message: SAVE_ERROR };
  if (data.durationS !== null && (await isFutureDay(supabase, user.id, data.date, profile.timezone))) return { ok: false, message: FUTURE_ERROR, field: "date" };

  // A run with a duration is completed (session completed = true, so lists of completed workouts need not read runs)
  const completed = data.durationS !== null;
  // Weight at the time of the run: editing a completed run keeps the saved one
  let weightKg: number | null = null;
  // Result before the edit: a record notification only when the edit improves it
  let previous: { distance_km: number | null; duration_s: number | null } | null = null;
  // The session before the edit comes back when the run data is not saved
  let oldSession = null;
  if (data.id) {
    const [sessionRes, runRes] = await Promise.all([
      supabase
        .from("sport_sessions")
        .select("title, start_local, end_local, note, completed, show_in_calendar, skipped_at, skip_reason")
        .eq("id", data.id)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("runs").select("weight_kg_snapshot, distance_km, duration_s").eq("session_id", data.id).maybeSingle(),
    ]);
    if (sessionRes.error || runRes.error) return { ok: false, message: SAVE_ERROR };
    oldSession = sessionRes.data;
    weightKg = runRes.data?.weight_kg_snapshot ?? null;
    previous = runRes.data;
  }

  const start = `${data.date}T${data.start}:00`;
  let durationS = data.durationS ?? (data.plannedMin !== null ? data.plannedMin * 60 : null);
  // Editing a plan without a given length keeps the length of the block, counted from the new start
  if (durationS === null && oldSession?.end_local && !oldSession.completed)
    durationS = (Date.parse(`${oldSession.end_local}Z`) - Date.parse(`${oldSession.start_local}Z`)) / 1000;
  const session = {
    title: RUN_KIND_LABEL[data.kind],
    start_local: start,
    end_local:
      durationS !== null ? new Date(Date.parse(`${start}Z`) + durationS * 1000).toISOString().slice(0, 19) : null,
    note: data.note,
    completed,
    show_in_calendar: data.showInCalendar,
    // A result or a new day clears the earlier missed state
    ...((completed || (oldSession && oldSession.start_local.slice(0, 10) !== data.date)) && { skipped_at: null, skip_reason: null }),
  };

  let sessionId: string;
  if (data.id) {
    const { data: updated, error } = await supabase
      .from("sport_sessions")
      .update(session)
      .eq("id", data.id)
      .eq("user_id", user.id)
      .eq("type", "run")
      .select("id");
    if (error) return { ok: false, message: SAVE_ERROR };
    if (!updated || updated.length === 0)
      return { ok: false, message: NO_WORKOUT };
    sessionId = data.id;
  } else {
    const { data: inserted, error } = await supabase
      .from("sport_sessions")
      .insert({ ...session, user_id: user.id, type: "run" })
      .select("id")
      .single();
    if (error || !inserted) return { ok: false, message: SAVE_ERROR };
    sessionId = inserted.id;
  }

  if (completed && weightKg === null) weightKg = profile.weightKg;
  if (!completed) weightKg = null;
  const run = {
    session_id: sessionId,
    user_id: user.id,
    kind: data.kind,
    distance_km: data.distanceKm,
    duration_s: data.durationS,
    difficulty: data.difficulty,
    feeling: data.feeling,
    weight_kg_snapshot: weightKg,
    // A plan has no result, so no kcal either
    kcal: completed ? runKcal(data.distanceKm, weightKg) : null,
  };

  if (data.id) {
    const { error } = await supabase
      .from("runs")
      .upsert(run, { onConflict: "session_id" });
    if (error) {
      if (oldSession)
        await supabase.from("sport_sessions").update(oldSession).eq("id", sessionId).eq("user_id", user.id);
      return { ok: false, message: SAVE_ERROR };
    }
  } else {
    const { error } = await supabase.from("runs").insert(run);
    if (error) {
      // A run session without run data must not stay
      await supabase.from("sport_sessions").delete().eq("id", sessionId);
      return { ok: false, message: SAVE_ERROR };
    }
  }

  // Run records as notifications, like the record card (runRecords): a record is a key whose result belongs to this
  // session, beats other runs and its own result before the edit, and which had an earlier result of another run. Ref
  // session:key, so the database does not repeat it on the same day. Best effort in after(): an old database without
  // the function or a read error does not break the save.
  if (completed) {
    after(async () => {
      try {
        const entries = await loadSportAll(supabase, user.id);
        const thisEntry = entries.find((i) => i.key === `s:${sessionId}`);
        if (!thisEntry) return;
        // This session goes last: on a tie the record stays with the older result
        const rest = entries.filter((i) => i !== thisEntry);
        const before = new Set(runRecords(rest, formatDuration).map((r) => r.key));
        // The version before the edit as a separate entry: a tie with it (no improvement) keeps the record there
        const oldEntry = previous && {
          ...thisEntry,
          key: "previous",
          distanceKm: previous.distance_km,
          durationS: previous.duration_s,
          planned: previous.duration_s === null,
        };
        for (const r of runRecords([...rest, ...(oldEntry ? [oldEntry] : []), thisEntry], formatDuration)) {
          if (r.itemKey !== thisEntry.key || !before.has(r.key)) continue;
          // An acronym or a capital inside the first word stays ("BJJ", "CrossFit")
          const name = /\p{Lu}/u.test(r.label.split(" ")[0].slice(1)) ? r.label : r.label.charAt(0).toLocaleLowerCase("pl") + r.label.slice(1);
          const { error: rpcError } = await supabase.rpc("add_event_notification", {
            p_kind: "record",
            p_ref: `${sessionId}:${r.key}`,
            p_title: `Nowy rekord: ${name}`,
            p_body: `Sport · ${r.value}`,
            p_url: "/sport",
          });
          if (rpcError) console.error("add_event_notification (rekord biegu):", rpcError.message);
        }
      } catch (e) {
        console.error("Powiadomienie o rekordzie biegu:", e);
      }
    });
  }

  revalidateSport();
  revalidatePath("/dzis");
  return { ok: true, id: sessionId };
}

// Changes the workout of a planned session. Sets with entered results are never deleted. null = fine.
async function changeWorkout(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  sessionId: string,
  templateId: string | null,
  date: string,
): Promise<string | null> {
  const { data: session, error } = await supabase
    .from("sport_sessions")
    .select("title, template_id, template_date, completed")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .eq("type", "gym")
    .maybeSingle();
  if (error) return SAVE_ERROR;
  if (!session || session.completed) return "Tego treningu nie można już zmienić.";
  if (session.template_id === templateId) return null;

  const filled = await sessionsWithValues(supabase, userId, [sessionId], false);
  if (!filled) return SAVE_ERROR;
  if (filled.size > 0) {
    return "Trening ma już wpisane serie. Zmień sam termin albo usuń go i zaplanuj nowy.";
  }

  let title = "Trening siłowy";
  if (templateId) {
    const { data: template, error: templateError } = await supabase
      .from("workout_templates")
      .select("name")
      .eq("id", templateId)
      .eq("user_id", userId)
      .maybeSingle();
    if (templateError) return SAVE_ERROR;
    if (!template) return NO_TEMPLATE;
    title = template.name;
  }

  const { error: updateError } = await supabase
    .from("sport_sessions")
    .update({ title, template_id: templateId, template_date: templateId ? date : null })
    .eq("id", sessionId)
    .eq("user_id", userId);
  if (updateError?.code === "23505") return "Ten szablon ma już trening tego dnia.";
  if (updateError) return SAVE_ERROR;

  const { error: deleteError } = await supabase
    .from("gym_sets")
    .delete()
    .eq("session_id", sessionId)
    .eq("user_id", userId);
  let failed = Boolean(deleteError) || (templateId !== null && !(await setsFromTemplate(supabase, userId, sessionId, templateId)));
  // The former template occurrence must not return to the calendar. The skip goes last: after an error the day does not
  // disappear from the plan
  if (!failed && session.template_id && session.template_date) {
    const { error: skipError } = await supabase
      .from("template_skips")
      .upsert(
        // trip_id null: a day skipped by a trip becomes the user's decision and does not return when the trip is
        // deleted
        { template_id: session.template_id, user_id: userId, date: session.template_date, trip_id: null },
        { onConflict: "template_id,date" },
      );
    failed = Boolean(skipError);
  }
  if (!failed) return null;
  // With the former template a retry does the whole change again
  await supabase
    .from("sport_sessions")
    .update({ title: session.title, template_id: session.template_id, template_date: session.template_date })
    .eq("id", sessionId)
    .eq("user_id", userId);
  return SAVE_ERROR;
}

export async function planGymSession(input: z.input<typeof gymPlanSchema>): Promise<GymPlanResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = gymPlanSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  const plan = parsed.data;

  const schedule = {
    start_local: `${plan.date}T${plan.start}:00`,
    end_local: `${plan.endDate ?? plan.date}T${plan.end}:00`,
    show_in_calendar: plan.showInCalendar,
    // A new schedule undoes an earlier skip and takes over the unfinished log of that day
    skipped_at: null,
    skip_reason: null,
    draft: false,
  };

  let id = plan.sessionId;
  if (!id) {
    let title = "Trening siłowy";
    if (plan.templateId) {
      const { data: template, error: templateError } = await supabase
        .from("workout_templates")
        .select("name")
        .eq("id", plan.templateId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (templateError) return { ok: false, message: SAVE_ERROR };
      if (!template) return { ok: false, message: NO_TEMPLATE };
      title = template.name;
    }
    // `originalDate` is the day of the template occurrence being moved
    const planDay = plan.templateId ? (plan.originalDate ?? plan.date) : null;
    const row = {
      ...schedule,
      user_id: user.id,
      type: "gym",
      title,
      template_id: plan.templateId ?? null,
      template_date: planDay,
    };
    let { data: inserted, error: insertError } = await supabase.from("sport_sessions").insert(row).select("id").single();
    if (insertError?.code === "23505" && plan.templateId && planDay) {
      // This template day already has a session. A draft and an occurrence being moved (second tab) take the new
      // schedule; next to a moved or completed workout the new plan is separate, without a plan day.
      const { data: existing, error: readError } = await supabase
        .from("sport_sessions")
        .select("id, draft")
        .eq("user_id", user.id)
        .eq("template_id", plan.templateId)
        .eq("template_date", planDay)
        .maybeSingle();
      if (readError || !existing) return { ok: false, message: SAVE_ERROR };
      if (existing.draft || plan.originalDate) id = existing.id;
      else
        ({ data: inserted, error: insertError } = await supabase
          .from("sport_sessions")
          .insert({ ...row, template_date: null })
          .select("id")
          .single());
    }
    if (inserted) {
      let error =
        plan.templateId && !(await setsFromTemplate(supabase, user.id, inserted.id, plan.templateId)) ? SAVE_ERROR : null;
      if (!error && plan.newTemplateId !== undefined)
        error = await changeWorkout(supabase, user.id, inserted.id, plan.newTemplateId, plan.date);
      if (error) {
        // An incomplete plan must not stay
        await supabase.from("sport_sessions").delete().eq("id", inserted.id).eq("user_id", user.id).eq("completed", false);
        return { ok: false, message: error };
      }
      revalidateSport();
      revalidatePath("/dzis");
      return { ok: true, id: inserted.id, before: null };
    }
    if (!id) return { ok: false, message: SAVE_ERROR };
  }
  if (plan.newTemplateId !== undefined) {
    const error = await changeWorkout(supabase, user.id, id, plan.newTemplateId, plan.date);
    if (error) return { ok: false, message: error };
  }

  const { data: session, error: sessionError } = await supabase
    .from("sport_sessions")
    .select("id, template_id, start_local, end_local, show_in_calendar, skipped_at, skip_reason, draft")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (sessionError) return { ok: false, message: SAVE_ERROR };
  if (!session) return { ok: false, message: NO_WORKOUT };
  if (!(await setsForPlan(supabase, user.id, session))) return { ok: false, message: SAVE_ERROR };

  const { data, error } = await supabase
    .from("sport_sessions")
    .update(schedule)
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("type", "gym")
    .eq("completed", false)
    .select("id");
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!data?.length) return { ok: false, message: "Tego treningu nie można już przenieść." };

  revalidateSport();
  revalidatePath("/dzis");
  return { ok: true, id, before: sessionBefore(session) };
}

// Adds an exercise (found by name regardless of case, or new) with 3 empty sets. Returns its id; an exercise already in
// the workout is not added again.
export async function addExercise(
  sessionId: string,
  name: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsedName = exerciseNameSchema.safeParse(name);
  if (!idSchema.safeParse(sessionId).success)
    return { ok: false, message: SAVE_ERROR };
  if (!parsedName.success) {
    return {
      ok: false,
      message: parsedName.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }

  const { data: session, error: sessionError } = await supabase
    .from("sport_sessions")
    .select("id")
    .eq("id", sessionId)
    .eq("user_id", user.id)
    .eq("type", "gym")
    .maybeSingle();
  if (sessionError) return { ok: false, message: SAVE_ERROR };
  if (!session) return { ok: false, message: NO_WORKOUT };

  const ids = await exerciseIdsByName(supabase, user.id, [parsedName.data]);
  const exerciseId = ids?.get(parsedName.data.toLowerCase());
  if (!exerciseId) return { ok: false, message: SAVE_ERROR };

  // When a second tab adds the same exercise in parallel, the unique key (session_id, exercise_id, set_no) rejects the
  // insert (23505). Then read the sets once more: the exercise is there → done, otherwise insert again with a new
  // position.
  for (let attempt = 1; attempt <= 2; attempt++) {
    const { data: sets, error: setsError } = await supabase
      .from("gym_sets")
      .select("exercise_id, exercise_position")
      .eq("session_id", sessionId)
      .eq("user_id", user.id);
    if (setsError) return { ok: false, message: SAVE_ERROR };
    if ((sets ?? []).some((s) => s.exercise_id === exerciseId))
      return { ok: true, id: exerciseId };

    const position =
      Math.max(0, ...(sets ?? []).map((s) => s.exercise_position)) + 1;
    const { error } = await supabase.from("gym_sets").insert(
      [1, 2, 3].map((setNo) => ({
        user_id: user.id,
        session_id: sessionId,
        exercise_id: exerciseId,
        exercise_position: position,
        set_no: setNo,
        weight_kg: null,
        reps: null,
        done: false,
      })),
    );
    if (error?.code === "23505" && attempt === 1) continue;
    if (error) return { ok: false, message: SAVE_ERROR };
    break;
  }

  revalidateSport();
  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true, id: exerciseId };
}

export async function updateSet(
  id: string,
  patch: SetPatch,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = setPatchSchema.safeParse(patch);
  if (!idSchema.safeParse(id).success)
    return { ok: false, message: SAVE_ERROR };
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }
  // undefined = no change
  const changes: SetPatch & { done?: boolean } = {};
  if (parsed.data.weight_kg !== undefined)
    changes.weight_kg = parsed.data.weight_kg;
  if (parsed.data.reps !== undefined) changes.reps = parsed.data.reps;
  if (parsed.data.set_type !== undefined) changes.set_type = parsed.data.set_type;
  if (parsed.data.duration_s !== undefined) changes.duration_s = parsed.data.duration_s;
  if (parsed.data.distance_km !== undefined) changes.distance_km = parsed.data.distance_km;
  // The result decides whether a set is done, the weight alone is not enough. Time and distance come together.
  const results = [parsed.data.reps, parsed.data.duration_s, parsed.data.distance_km].filter((v) => v !== undefined);
  if (results.length > 0) changes.done = results.some((v) => v !== null && v > 0);
  if (Object.keys(changes).length === 0) return { ok: true };

  const { data: updated, error } = await supabase
    .from("gym_sets")
    .update(changes)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!updated || updated.length === 0)
    return { ok: false, message: NO_SET };

  revalidateSport();
  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true };
}

export async function addSet(
  sessionId: string,
  exerciseId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (
    !idSchema.safeParse(sessionId).success ||
    !idSchema.safeParse(exerciseId).success
  )
    return { ok: false, message: SAVE_ERROR };

  // Two quick "+ Seria" clicks (or two tabs) may compute the same number. The unique key (session_id, exercise_id,
  // set_no) rejects the second insert (23505), so read the sets once more and insert with a new number.
  let newId: string | null = null;
  for (let attempt = 1; attempt <= 2 && newId === null; attempt++) {
    const { data: sets, error: setsError } = await supabase
      .from("gym_sets")
      .select("exercise_position, set_no")
      .eq("session_id", sessionId)
      .eq("exercise_id", exerciseId)
      .eq("user_id", user.id)
      .order("set_no", { ascending: true });
    if (setsError) return { ok: false, message: SAVE_ERROR };
    const list = sets ?? [];
    const previous = list[list.length - 1];
    if (!previous) return { ok: false, message: NO_EXERCISE };

    const { data: inserted, error } = await supabase
      .from("gym_sets")
      .insert({
        user_id: user.id,
        session_id: sessionId,
        exercise_id: exerciseId,
        exercise_position: previous.exercise_position,
        set_no: Math.max(...list.map((s) => s.set_no)) + 1,
        weight_kg: null,
        reps: null,
        done: false,
      })
      .select("id")
      .single();
    if (error?.code === "23505" && attempt === 1) continue;
    if (error || !inserted) return { ok: false, message: SAVE_ERROR };
    newId = inserted.id;
  }
  if (newId === null) return { ok: false, message: SAVE_ERROR };

  revalidateSport();
  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true, id: newId };
}

// Exactly the given sets: a whole exercise comes from the screen as a list too, so that a set restored with "Cofnij" is
// not lost. A missing set (deleted in another tab) is a success too: otherwise it would stay on the screen and block
// saving the workout.
export async function deleteSets(ids: string[]): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!setIdsSchema.safeParse(ids).success) return { ok: false, message: SAVE_ERROR };

  const { error } = await supabase.from("gym_sets").delete().in("id", ids).eq("user_id", user.id);
  if (error) return { ok: false, message: SAVE_ERROR };

  revalidateSport();
  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true };
}

// Puts the exercise before `beforeId`. Positions are counted again from 1, so a retry after an interrupted write
// repairs the order.
export async function moveExercise(sessionId: string, exerciseId: string, beforeId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (![sessionId, exerciseId, beforeId].every((id) => idSchema.safeParse(id).success)) return { ok: false, message: SAVE_ERROR };

  const { data: sets, error } = await supabase
    .from("gym_sets")
    .select("exercise_id, exercise_position")
    .eq("session_id", sessionId)
    .eq("user_id", user.id)
    .order("exercise_position", { ascending: true })
    .order("set_no", { ascending: true });
  if (error) return { ok: false, message: SAVE_ERROR };
  const positions = new Map((sets ?? []).map((s) => [s.exercise_id, s.exercise_position]));
  if (!positions.has(exerciseId) || !positions.has(beforeId)) return { ok: false, message: NO_EXERCISE };

  const order = [...positions.keys()].filter((id) => id !== exerciseId);
  order.splice(order.indexOf(beforeId), 0, exerciseId);
  let failed = false;
  for (const [i, id] of order.entries()) {
    if (positions.get(id) === i + 1) continue;
    const { error: saveError } = await supabase
      .from("gym_sets")
      .update({ exercise_position: i + 1 })
      .eq("session_id", sessionId)
      .eq("exercise_id", id)
      .eq("user_id", user.id);
    failed = Boolean(saveError);
    if (failed) break;
  }

  // Also after an error: some positions may have changed
  revalidatePath("/sport/trening/[id]", "page");
  return failed ? { ok: false, message: SAVE_ERROR } : { ok: true };
}

// A plan with the same exercises, set numbers and types, without values. Without a date: today, now; with a date: that
// day at the original time.
export async function copyWorkout(id: string, date?: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (
    !idSchema.safeParse(id).success ||
    (date !== undefined && !isoDateSchema.safeParse(date).success)
  )
    return { ok: false, message: SAVE_ERROR };

  const profile = await profileFor(supabase, user.id);
  if (!profile) return { ok: false, message: SAVE_ERROR };
  const { data: session, error: sessionError } = await supabase
    .from("sport_sessions")
    .select("title, start_local, template_id")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("type", "gym")
    .maybeSingle();
  if (sessionError) return { ok: false, message: SAVE_ERROR };
  if (!session) return { ok: false, message: NO_WORKOUT };
  const { data: sets, error: setsError } = await supabase
    .from("gym_sets")
    .select("exercise_id, exercise_position, set_no, set_type")
    .eq("session_id", id)
    .eq("user_id", user.id);
  if (setsError) return { ok: false, message: SAVE_ERROR };

  const now = minutesNow(profile.timezone);
  const start = date
    ? `${date}T${session.start_local.slice(11, 19)}`
    : `${todayIso(profile.timezone)}T${pad(Math.floor(now / 60))}:${pad(now % 60)}:00`;
  const { data: inserted, error } = await supabase
    .from("sport_sessions")
    // The template stays (comparison with the previous "Push"); template_date is empty, so the copy does not take a
    // plan day
    .insert({ user_id: user.id, type: "gym", title: session.title, start_local: start, template_id: session.template_id })
    .select("id")
    .single();
  if (error || !inserted) return { ok: false, message: SAVE_ERROR };
  if (sets && sets.length > 0) {
    const { error: copyError } = await supabase
      .from("gym_sets")
      .insert(
        sets.map((s) => ({
          ...s,
          user_id: user.id,
          session_id: inserted.id,
          weight_kg: null,
          reps: null,
          duration_s: null,
          distance_km: null,
          done: false,
        })),
      );
    if (copyError) {
      await supabase.from("sport_sessions").delete().eq("id", inserted.id);
      return { ok: false, message: SAVE_ERROR };
    }
  }

  revalidateSport();
  revalidatePath("/dzis");
  return { ok: true, id: inserted.id };
}

// The note and rest of an exercise are shared by all workouts
export async function updateExercise(
  id: string,
  meta: { note?: string; rest_s?: number },
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = exerciseMetaSchema.safeParse(meta);
  if (!idSchema.safeParse(id).success || !parsed.success)
    return { ok: false, message: SAVE_ERROR };
  const { note, rest_s } = parsed.data;

  const { error } = await supabase
    .from("exercises")
    .update({
      ...(note !== undefined ? { note: note.trim() || null } : {}),
      ...(rest_s !== undefined ? { rest_s } : {}),
    })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: SAVE_ERROR };

  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true };
}

// Past missed occurrences of the template (from plan_since to yesterday) as sessions with skipped_at. Called before the
// days change and before the template is deleted, because later they cannot be counted. Running it again duplicates
// nothing. false = failed.
async function saveMissed(
  supabase: SupabaseClient<Database>,
  userId: string,
  template: TemplateRow,
  today: IsoDate,
): Promise<boolean> {
  // shortcut: PostgREST returns up to 1000 rows, about 3 years of a daily template; read in pages after that
  const [skipsRes, sessionsRes, itemsRes] = await Promise.all([
    supabase
      .from("template_skips")
      .select("*")
      .eq("user_id", userId)
      .eq("template_id", template.id)
      .gte("date", template.plan_since)
      .lt("date", today),
    supabase
      .from("sport_sessions")
      .select("id, template_id, template_date, draft")
      .eq("user_id", userId)
      .eq("template_id", template.id)
      .gte("template_date", template.plan_since)
      .lt("template_date", today),
    supabase.from("workout_template_items").select("template_id, sets_count, rest_s").eq("user_id", userId).eq("template_id", template.id),
  ]);
  if (skipsRes.error || sessionsRes.error || itemsRes.error) return false;
  const sessions = (sessionsRes.data ?? []) as SessionRow[];

  // A draft with filled sets stays and keeps its day; an empty one gives way to the missed workout
  const filled = await sessionsWithValues(supabase, userId, sessions.filter((s) => s.draft).map((s) => s.id));
  if (!filled) return false;
  const missed = templateOccurrences(
    [template],
    itemsRes.data ?? [],
    (skipsRes.data ?? []) as SkipRow[],
    sessions.filter((s) => !s.draft || filled.has(s.id)).map((s) => ({ ...s, draft: false })),
    template.plan_since,
    addDays(today, -1),
  );
  if (missed.length === 0) return true;

  const emptyDrafts = sessions.filter(
    (s) => s.draft && !filled.has(s.id) && missed.some((i) => i.date === s.template_date),
  );
  if (emptyDrafts.length > 0) {
    // shortcut: a set entered between the check and the deletion of the draft is lost; move to a database function when
    // it happens
    const { error } = await supabase
      .from("sport_sessions")
      .delete()
      .in("id", emptyDrafts.map((s) => s.id))
      .eq("user_id", userId)
      .eq("draft", true);
    if (error) return false;
  }

  const { error } = await supabase.from("sport_sessions").upsert(
    missed.map((i) => {
      const start = `${i.date}T${template.start_time.slice(0, 5)}:00`;
      return {
        user_id: userId,
        type: "gym",
        title: template.name,
        start_local: start,
        end_local: new Date(Date.parse(`${start}Z`) + i.durationMin * 60000).toISOString().slice(0, 19),
        template_id: template.id,
        template_date: i.date,
        skipped_at: new Date().toISOString(),
      };
    }),
    { onConflict: "template_id,template_date", ignoreDuplicates: true },
  );
  return !error;
}

export async function saveTemplate(
  input: TemplateInput,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = templateInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }
  const data = parsed.data;
  const profile = await profileFor(supabase, user.id);
  if (!profile) return { ok: false, message: SAVE_ERROR };
  const today = todayIso(profile.timezone);

  const ids = await exerciseIdsByName(
    supabase,
    user.id,
    data.items.map((i) => i.exerciseName),
  );
  if (!ids) return { ok: false, message: SAVE_ERROR };

  const fields = {
    name: data.name,
    weekdays: data.weekdays,
    start_time: data.startTime,
  };
  let templateId: string;
  let savedItems: TemplateItemRow[] = [];
  if (data.id) {
    const { data: template, error: templateError } = await supabase
      .from("workout_templates")
      .select("*")
      .eq("id", data.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (templateError) return { ok: false, message: SAVE_ERROR };
    if (!template) return { ok: false, message: NO_TEMPLATE };
    // New days count from today; save past missed workouts by the old days before they are lost
    const daysChanged = [...template.weekdays].sort().join() !== data.weekdays.join();
    if (daysChanged && !(await saveMissed(supabase, user.id, template, today)))
      return { ok: false, message: SAVE_ERROR };

    const { data: updated, error } = await supabase
      .from("workout_templates")
      .update({ ...fields, ...(daysChanged && { plan_since: today }) })
      .eq("id", data.id)
      .eq("user_id", user.id)
      .select("id");
    if (error) return { ok: false, message: SAVE_ERROR };
    if (!updated || updated.length === 0)
      return { ok: false, message: NO_TEMPLATE };
    templateId = data.id;

    // Current items, to restore when the new ones are not saved
    const { data: oldItems, error: oldItemsError } = await supabase
      .from("workout_template_items")
      .select("*")
      .eq("template_id", templateId)
      .eq("user_id", user.id);
    if (oldItemsError) return { ok: false, message: SAVE_ERROR };
    savedItems = oldItems ?? [];

    const { error: removeError } = await supabase
      .from("workout_template_items")
      .delete()
      .eq("template_id", templateId)
      .eq("user_id", user.id);
    if (removeError) return { ok: false, message: SAVE_ERROR };
  } else {
    const { data: created, error } = await supabase
      .from("workout_templates")
      .insert({ ...fields, user_id: user.id, plan_since: today })
      .select("id")
      .single();
    if (error || !created) return limitResult(error) ?? { ok: false, message: SAVE_ERROR };
    templateId = created.id;
  }

  const { error: itemsError } = await supabase
    .from("workout_template_items")
    .insert(
      data.items.map((i, position) => ({
        user_id: user.id,
        template_id: templateId,
        exercise_id: ids.get(i.exerciseName.toLowerCase()) as string,
        position: position + 1,
        sets_count: i.setsCount,
        reps_text: i.repsText,
        rest_s: i.restS,
      })),
    );
  if (itemsError) {
    // A new template without items makes no sense, so undo it; on an edit restore the old items
    if (!data.id)
      await supabase.from("workout_templates").delete().eq("id", templateId);
    else if (savedItems.length > 0) {
      const { error: restoreError } = await supabase
        .from("workout_template_items")
        .insert(savedItems);
      // The template was left without exercises: say it directly, so the user adds them again
      if (restoreError) {
        revalidateSport();
        revalidatePath("/sport/szablony");
        revalidatePath("/sport/szablony/[id]", "page");
        return { ok: false, message: ITEMS_LOST_ERROR };
      }
    }
    return { ok: false, message: SAVE_ERROR };
  }

  revalidateSport();
  revalidatePath("/sport/szablony");
  revalidatePath("/sport/szablony/[id]", "page");
  revalidatePath("/dzis");
  return { ok: true, id: templateId };
}

export async function deleteTemplate(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success)
    return { ok: false, message: SAVE_ERROR };

  const profile = await profileFor(supabase, user.id);
  if (!profile) return { ok: false, message: SAVE_ERROR };
  const { data: template, error: templateError } = await supabase
    .from("workout_templates")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (templateError) return { ok: false, message: SAVE_ERROR };
  if (!template) return { ok: false, message: NO_TEMPLATE };
  if (!(await saveMissed(supabase, user.id, template, todayIso(profile.timezone))))
    return { ok: false, message: SAVE_ERROR };

  // Items and skips are deleted by cascade; created sessions stay (template_id → null)
  const { data: deleted, error } = await supabase
    .from("workout_templates")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!deleted || deleted.length === 0)
    return { ok: false, message: NO_TEMPLATE };

  revalidateSport();
  revalidatePath("/sport/szablony");
  revalidatePath("/dzis");
  return { ok: true };
}

// Exercises in the order of the workout, as many sets as in the workout, the target from the first set ("8–10" without
// a result), rest 1:30, start time of the workout, no days
export async function saveSessionAsTemplate(
  sessionId: string,
  name: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsedName = templateNameSchema.safeParse(name);
  if (!idSchema.safeParse(sessionId).success)
    return { ok: false, message: SAVE_ERROR };
  if (!parsedName.success) {
    return {
      ok: false,
      message: parsedName.error.issues[0]?.message ?? SAVE_ERROR,
    };
  }

  const profile = await profileFor(supabase, user.id);
  if (!profile) return { ok: false, message: SAVE_ERROR };
  const { data: session, error: sessionError } = await supabase
    .from("sport_sessions")
    .select("id, start_local")
    .eq("id", sessionId)
    .eq("user_id", user.id)
    .eq("type", "gym")
    .maybeSingle();
  if (sessionError) return { ok: false, message: SAVE_ERROR };
  if (!session) return { ok: false, message: NO_WORKOUT };

  const { data: sets, error: setsError } = await supabase
    .from("gym_sets")
    .select("exercise_id, exercise_position, set_no, reps, duration_s, distance_km")
    .eq("session_id", sessionId)
    .eq("user_id", user.id)
    .order("exercise_position", { ascending: true })
    .order("set_no", { ascending: true });
  if (setsError) return { ok: false, message: SAVE_ERROR };
  if (!sets || sets.length === 0)
    return { ok: false, message: "Dodaj przynajmniej jedno ćwiczenie." };

  const items: {
    exercise_id: string;
    sets_count: number;
    reps_text: string;
  }[] = [];
  for (const s of sets) {
    const existing = items.find((p) => p.exercise_id === s.exercise_id);
    if (existing) {
      existing.sets_count = Math.min(10, existing.sets_count + 1);
      continue;
    }
    items.push({
      exercise_id: s.exercise_id,
      sets_count: 1,
      reps_text: seriesTarget(s),
    });
  }

  const { data: created, error } = await supabase
    .from("workout_templates")
    .insert({
      user_id: user.id,
      name: parsedName.data,
      weekdays: [],
      start_time: session.start_local.slice(11, 16),
      plan_since: todayIso(profile.timezone),
    })
    .select("id")
    .single();
  if (error || !created) return limitResult(error) ?? { ok: false, message: SAVE_ERROR };

  const { error: itemsError } = await supabase
    .from("workout_template_items")
    .insert(
      items.map((p, position) => ({
        ...p,
        user_id: user.id,
        template_id: created.id,
        position: position + 1,
        rest_s: DEFAULT_REST_S,
      })),
    );
  if (itemsError) {
    await supabase.from("workout_templates").delete().eq("id", created.id);
    return { ok: false, message: SAVE_ERROR };
  }

  revalidatePath("/sport");
  revalidatePath("/sport/szablony");
  return { ok: true, id: created.id };
}

// With the bodyweight flag, kg of a set is the added weight (profile weight + kg)
export async function setExerciseBodyweight(
  id: string,
  bodyweight: boolean,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success || typeof bodyweight !== "boolean")
    return { ok: false, message: SAVE_ERROR };

  const { data: updated, error } = await supabase
    .from("exercises")
    .update({ bodyweight, kind: bodyweight ? "wbw" : "wr" })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!updated || updated.length === 0)
    return { ok: false, message: NO_EXERCISE };

  revalidatePath("/sport");
  revalidatePath("/sport/cwiczenia/[id]", "page");
  revalidatePath("/sport/trening/[id]", "page");
  revalidatePath("/sport/szablony");
  return { ok: true };
}
