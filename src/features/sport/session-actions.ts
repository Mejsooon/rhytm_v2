"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { planGymSession } from "./actions";
import { sessionBefore, type SessionBefore as SessionState, type SkipReason } from "./model";
import {
  deleteItemsSchema,
  idSchema,
  moveSchema,
  runDistanceSchema,
  sessionBeforeSchema,
  skipReasonSchema,
  sportTargetSchema,
} from "./schemas";
import { templateDuration, setsForPlan, setsFromTemplate, sessionsWithValues } from "./template-sets";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const NO_WORKOUT = "Nie znaleziono treningu.";
const ALREADY_DONE = "Ten trening jest już zapisany jako zrobiony.";

export type SportTarget = { sessionId: string } | { templateId: string; date: IsoDate };
export type SessionBefore = SessionState;
export type ChangeResult = { ok: true; id: string; before: SessionBefore } | { ok: false; message: string };

type Client = Awaited<ReturnType<typeof createClient>>;
type SessionTable = Database["public"]["Tables"]["sport_sessions"];

const plusMinutes = (local: string, min: number) =>
  new Date(Date.parse(`${local}Z`) + min * 60000).toISOString().slice(0, 19);
const minutesBetween = (from: string, to: string) => (Date.parse(`${to}Z`) - Date.parse(`${from}Z`)) / 60000;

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
}

async function findSession(supabase: Client, userId: string, target: SportTarget) {
  const query = supabase
    .from("sport_sessions")
    .select(
      "id, type, start_local, end_local, show_in_calendar, skipped_at, skip_reason, completed, draft, template_id, template_date",
    )
    .eq("user_id", userId);
  return "sessionId" in target
    ? await query.eq("id", target.sessionId).maybeSingle()
    : await query.eq("template_id", target.templateId).eq("template_date", target.date).maybeSingle();
}

// Changes an unfinished session, optionally with the distance of a planned run. The distance goes first: when the
// session is not saved, the distance goes back to the previous one.
async function updateSession(
  supabase: Client,
  userId: string,
  id: string,
  changes: SessionTable["Update"],
  distanceKm?: number | null,
): Promise<boolean> {
  let oldDistance: number | null | undefined;
  if (distanceKm !== undefined) {
    const { data: run, error } = await supabase
      .from("runs")
      .select("distance_km")
      .eq("session_id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !run) return false;
    const { data: updated, error: distanceError } = await supabase
      .from("runs")
      .update({ distance_km: distanceKm })
      .eq("session_id", id)
      .eq("user_id", userId)
      .is("duration_s", null)
      .select("session_id");
    if (distanceError || !updated?.length) return false;
    oldDistance = run.distance_km;
  }

  const { data, error } = await supabase
    .from("sport_sessions")
    .update(changes)
    .eq("id", id)
    .eq("user_id", userId)
    .eq("completed", false)
    .select("id");
  if (!error && data?.length) return true;
  if (oldDistance !== undefined) {
    await supabase
      .from("runs")
      .update({ distance_km: oldDistance })
      .eq("session_id", id)
      .eq("user_id", userId)
      .is("duration_s", null);
  }
  return false;
}

// A template occurrence gets a session of its own, without sets; an empty draft gives way to it
export async function markMissed(target: SportTarget, reason: SkipReason | null): Promise<ChangeResult> {
  const { supabase, userId } = await signedIn();
  const parsedTarget = sportTargetSchema.safeParse(target);
  const parsedReason = skipReasonSchema.nullable().safeParse(reason);
  if (!parsedTarget.success || !parsedReason.success) return { ok: false, message: SAVE_ERROR };

  const { data: session, error } = await findSession(supabase, userId, parsedTarget.data);
  if (error) return { ok: false, message: SAVE_ERROR };
  if (session?.completed) return { ok: false, message: ALREADY_DONE };
  const missed = { skipped_at: new Date().toISOString(), skip_reason: parsedReason.data };

  if (session && !session.draft) {
    if (!(await updateSession(supabase, userId, session.id, missed))) return { ok: false, message: SAVE_ERROR };
    refresh();
    return { ok: true, id: session.id, before: sessionBefore(session) };
  }

  // A log opened without a plan (no plan day) cannot be missed
  const templateId = "templateId" in parsedTarget.data ? parsedTarget.data.templateId : session?.template_id;
  const day = "templateId" in parsedTarget.data ? parsedTarget.data.date : session?.template_date;
  if (!templateId || !day) return { ok: false, message: NO_WORKOUT };
  const { data: template, error: templateError } = await supabase
    .from("workout_templates")
    .select("name, start_time")
    .eq("id", templateId)
    .eq("user_id", userId)
    .maybeSingle();
  if (templateError) return { ok: false, message: SAVE_ERROR };
  if (!template) return { ok: false, message: NO_WORKOUT };
  const durationMin = await templateDuration(supabase, userId, templateId);
  if (durationMin === null) return { ok: false, message: SAVE_ERROR };

  if (session) {
    const filled = await sessionsWithValues(supabase, userId, [session.id]);
    if (!filled) return { ok: false, message: SAVE_ERROR };
    if (filled.size > 0) return { ok: false, message: "Masz niedokończony wpis tego treningu." };
    // shortcut: a set entered between the check and the deletion of the draft is lost; move to a database function when
    // it happens. If the insert below fails, only an empty draft is lost, and the occurrence still stands in the plan
    const { error: draftError } = await supabase
      .from("sport_sessions")
      .delete()
      .eq("id", session.id)
      .eq("user_id", userId)
      .eq("draft", true);
    if (draftError) return { ok: false, message: SAVE_ERROR };
  }
  const start = `${day}T${template.start_time.slice(0, 5)}:00`;
  const { data: inserted, error: insertError } = await supabase
    .from("sport_sessions")
    .insert({
      user_id: userId,
      type: "gym",
      title: template.name,
      start_local: start,
      end_local: plusMinutes(start, durationMin),
      template_id: templateId,
      template_date: day,
      ...missed,
    })
    .select("id")
    .single();
  if (insertError?.code === "23505") {
    // Someone (another tab) has just created the session of that day: change it instead of creating a second one
    const { data: existing } = await findSession(supabase, userId, { templateId, date: day });
    if (existing?.completed) return { ok: false, message: ALREADY_DONE };
    if (!existing || existing.draft || !(await updateSession(supabase, userId, existing.id, missed)))
      return { ok: false, message: SAVE_ERROR };
    refresh();
    return { ok: true, id: existing.id, before: sessionBefore(existing) };
  }
  if (insertError || !inserted) return { ok: false, message: SAVE_ERROR };

  refresh();
  return { ok: true, id: inserted.id, before: null };
}

// Without given times they stay the same (so does the duration, also past midnight)
export async function moveSession(
  target: SportTarget,
  date: IsoDate,
  start?: string,
  end?: string,
  // endDate: end day past midnight; showInCalendar: missing = no change
  options: { endDate?: IsoDate; showInCalendar?: boolean } = {},
): Promise<ChangeResult> {
  const { supabase, userId } = await signedIn();
  const parsedTarget = sportTargetSchema.safeParse(target);
  const parsedSchedule = moveSchema.safeParse({ date, start, end, ...options });
  if (!parsedTarget.success) return { ok: false, message: SAVE_ERROR };
  if (!parsedSchedule.success) return { ok: false, message: parsedSchedule.error.issues[0]?.message ?? SAVE_ERROR };

  const { data: session, error } = await findSession(supabase, userId, parsedTarget.data);
  if (error) return { ok: false, message: SAVE_ERROR };
  if (session?.completed) return { ok: false, message: ALREADY_DONE };

  let startTime = session?.start_local.slice(11, 16);
  let durationMin = session?.end_local ? minutesBetween(session.start_local, session.end_local) : null;
  // In the plan an occurrence has the time and estimated duration of the template, even if the open draft has others
  if ("templateId" in parsedTarget.data && (!session || session.draft)) {
    const { data: template, error: templateError } = await supabase
      .from("workout_templates")
      .select("start_time")
      .eq("id", parsedTarget.data.templateId)
      .eq("user_id", userId)
      .maybeSingle();
    if (templateError) return { ok: false, message: SAVE_ERROR };
    startTime = template?.start_time.slice(0, 5);
    durationMin = await templateDuration(supabase, userId, parsedTarget.data.templateId);
    if (durationMin === null) return { ok: false, message: SAVE_ERROR };
  }
  if (!startTime) return { ok: false, message: NO_WORKOUT };

  const d = parsedSchedule.data;
  const newStart = `${d.date}T${d.start ?? startTime}:00`;
  const newEnd = d.end ? `${d.endDate ?? d.date}T${d.end}:00` : durationMin !== null ? plusMinutes(newStart, durationMin) : null;
  if (newEnd !== null && newEnd <= newStart) return { ok: false, message: "Koniec musi być po początku." };

  if (!session) {
    if (!("templateId" in parsedTarget.data) || newEnd === null) return { ok: false, message: NO_WORKOUT };
    return planGymSession({
      templateId: parsedTarget.data.templateId,
      originalDate: parsedTarget.data.date,
      date: d.date,
      start: newStart.slice(11, 16),
      endDate: newEnd.slice(0, 10),
      end: newEnd.slice(11, 16),
      showInCalendar: d.showInCalendar ?? true,
    });
  }

  if (!(await setsForPlan(supabase, userId, session))) return { ok: false, message: SAVE_ERROR };
  const saved = await updateSession(supabase, userId, session.id, {
    start_local: newStart,
    end_local: newEnd,
    skipped_at: null,
    skip_reason: null,
    draft: false,
    ...(d.showInCalendar !== undefined && { show_in_calendar: d.showInCalendar }),
  });
  if (!saved) return { ok: false, message: SAVE_ERROR };

  refresh();
  return { ok: true, id: session.id, before: sessionBefore(session) };
}

// Plans a copy without results and the note; it does not take a plan day of the template. Undo: undoSession(id, null).
export async function duplicateSession(target: SportTarget, date: IsoDate, start: string): Promise<ChangeResult> {
  const { supabase, userId } = await signedIn();
  const parsedTarget = sportTargetSchema.safeParse(target);
  const parsedSchedule = moveSchema.required({ start: true }).safeParse({ date, start });
  if (!parsedTarget.success || !parsedSchedule.success) return { ok: false, message: SAVE_ERROR };
  const newStart = `${parsedSchedule.data.date}T${parsedSchedule.data.start}:00`;

  const query = supabase
    .from("sport_sessions")
    .select("id, type, title, start_local, end_local, show_in_calendar, template_id, draft")
    .eq("user_id", userId);
  const { data: found, error } = await ("sessionId" in parsedTarget.data
    ? query.eq("id", parsedTarget.data.sessionId)
    : query.eq("template_id", parsedTarget.data.templateId).eq("template_date", parsedTarget.data.date)
  ).maybeSingle();
  if (error) return { ok: false, message: SAVE_ERROR };
  // In the plan an occurrence with an open draft is still the template
  const session = found && !("templateId" in parsedTarget.data && found.draft) ? found : null;

  let copy: Pick<SessionTable["Insert"], "type" | "title" | "template_id" | "show_in_calendar">;
  let durationMin: number | null;
  let details: { kind: string; distance_km: number | null } | null = null;
  let sets: { exercise_id: string; exercise_position: number; set_no: number; set_type: string }[] = [];
  if (session) {
    copy = { type: session.type, title: session.title, template_id: session.template_id, show_in_calendar: session.show_in_calendar };
    durationMin = session.end_local ? minutesBetween(session.start_local, session.end_local) : null;
    if (session.type === "gym") {
      const { data, error: setsError } = await supabase
        .from("gym_sets")
        .select("exercise_id, exercise_position, set_no, set_type")
        .eq("session_id", session.id)
        .eq("user_id", userId);
      if (setsError) return { ok: false, message: SAVE_ERROR };
      sets = data ?? [];
    } else {
      const { data, error: detailsError } = await supabase
        .from(session.type === "run" ? "runs" : "activities")
        .select("kind, distance_km, duration_s")
        .eq("session_id", session.id)
        .eq("user_id", userId)
        .maybeSingle();
      if (detailsError || !data) return { ok: false, message: SAVE_ERROR };
      details = { kind: data.kind, distance_km: data.distance_km };
      if (data.duration_s) durationMin ??= Math.max(1, Math.round(data.duration_s / 60));
    }
  } else {
    if (!("templateId" in parsedTarget.data)) return { ok: false, message: NO_WORKOUT };
    const { templateId } = parsedTarget.data;
    const { data: template, error: templateError } = await supabase
      .from("workout_templates")
      .select("name")
      .eq("id", templateId)
      .eq("user_id", userId)
      .maybeSingle();
    if (templateError) return { ok: false, message: SAVE_ERROR };
    if (!template) return { ok: false, message: NO_WORKOUT };
    copy = { type: "gym", title: template.name, template_id: templateId, show_in_calendar: true };
    durationMin = await templateDuration(supabase, userId, templateId);
    if (durationMin === null) return { ok: false, message: SAVE_ERROR };
  }

  const { data: inserted, error: insertError } = await supabase
    .from("sport_sessions")
    .insert({ ...copy, user_id: userId, start_local: newStart, end_local: durationMin === null ? null : plusMinutes(newStart, durationMin) })
    .select("id")
    .single();
  if (insertError || !inserted) return { ok: false, message: SAVE_ERROR };

  const own = { user_id: userId, session_id: inserted.id };
  let saved = true;
  if (details) saved = !(await supabase.from(copy.type === "run" ? "runs" : "activities").insert({ ...own, ...details })).error;
  else if (sets.length > 0) saved = !(await supabase.from("gym_sets").insert(sets.map((s) => ({ ...s, ...own, weight_kg: null, reps: null, done: false })))).error;
  // A template occurrence, also a missed one, has no sets of its own yet
  else if (copy.template_id) saved = await setsFromTemplate(supabase, userId, inserted.id, copy.template_id);
  if (!saved) {
    await supabase.from("sport_sessions").delete().eq("id", inserted.id).eq("user_id", userId);
    return { ok: false, message: SAVE_ERROR };
  }

  refresh();
  return { ok: true, id: inserted.id, before: null };
}

export async function restoreToPlan(sessionId: string): Promise<ChangeResult> {
  const { supabase, userId } = await signedIn();
  if (!idSchema.safeParse(sessionId).success) return { ok: false, message: SAVE_ERROR };

  const { data: session, error } = await findSession(supabase, userId, { sessionId });
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!session) return { ok: false, message: NO_WORKOUT };
  if (session.completed) return { ok: false, message: ALREADY_DONE };
  if (
    !(await setsForPlan(supabase, userId, session)) ||
    !(await updateSession(supabase, userId, session.id, { skipped_at: null, skip_reason: null }))
  )
    return { ok: false, message: SAVE_ERROR };

  refresh();
  return { ok: true, id: session.id, before: sessionBefore(session) };
}

// The block grows in proportion to the distance (when it has an end)
export async function extendRun(sessionId: string, distanceKm: number): Promise<ChangeResult> {
  const { supabase, userId } = await signedIn();
  const parsedDistance = runDistanceSchema.safeParse(distanceKm);
  if (!idSchema.safeParse(sessionId).success) return { ok: false, message: SAVE_ERROR };
  if (!parsedDistance.success) return { ok: false, message: parsedDistance.error.issues[0]?.message ?? SAVE_ERROR };

  const [{ data: session, error }, { data: run, error: runError }] = await Promise.all([
    findSession(supabase, userId, { sessionId }),
    supabase.from("runs").select("distance_km").eq("session_id", sessionId).eq("user_id", userId).maybeSingle(),
  ]);
  if (error || runError) return { ok: false, message: SAVE_ERROR };
  if (!session || session.type !== "run" || !run) return { ok: false, message: NO_WORKOUT };
  if (session.completed) return { ok: false, message: ALREADY_DONE };

  const end =
    session.end_local && run.distance_km
      ? plusMinutes(
          session.start_local,
          Math.max(1, Math.round((minutesBetween(session.start_local, session.end_local) * parsedDistance.data) / run.distance_km)),
        )
      : session.end_local;
  if (!(await updateSession(supabase, userId, session.id, { end_local: end }, parsedDistance.data)))
    return { ok: false, message: SAVE_ERROR };

  refresh();
  return { ok: true, id: session.id, before: { ...sessionBefore(session), distanceKm: run.distance_km } };
}

// Undoes each of the actions above; does not touch a completed workout
export async function undoSession(id: string, before: SessionBefore): Promise<ActionResult> {
  const { supabase, userId } = await signedIn();
  const parsedBefore = sessionBeforeSchema.safeParse(before);
  if (!idSchema.safeParse(id).success || !parsedBefore.success) return { ok: false, message: SAVE_ERROR };
  const previous = parsedBefore.data;

  if (previous === null) {
    const { data: session, error: sessionError } = await findSession(supabase, userId, { sessionId: id });
    if (sessionError) return { ok: false, message: SAVE_ERROR };
    if (!session) return { ok: false, message: NO_WORKOUT };
    if (session.completed) return { ok: false, message: ALREADY_DONE };
    // shortcut: a set entered between this check and the deletion is lost; move to a database function when it happens
    const filled = await sessionsWithValues(supabase, userId, [id]);
    if (!filled) return { ok: false, message: SAVE_ERROR };
    if (filled.size > 0) return { ok: false, message: "Ten trening ma już wpisane serie." };
    const { data, error } = await supabase
      .from("sport_sessions")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)
      .eq("completed", false)
      .select("id");
    if (error) return { ok: false, message: SAVE_ERROR };
    if (!data?.length) return { ok: false, message: NO_WORKOUT };
  } else {
    const saved = await updateSession(
      supabase,
      userId,
      id,
      {
        start_local: previous.startLocal,
        end_local: previous.endLocal,
        show_in_calendar: previous.showInCalendar,
        skipped_at: previous.skippedAt,
        skip_reason: previous.skipReason,
        ...(previous.draft && { draft: true }),
      },
      previous.distanceKm,
    );
    if (!saved) return { ok: false, message: SAVE_ERROR };
  }

  refresh();
  return { ok: true };
}

// The run and sets of a session are deleted by cascade. Template days (the given ones and those of the sessions) get a
// skip before the deletion: an interruption halfway leaves at most a harmless skip, not an occurrence that comes back
// to the plan. A session that is already gone counts as deleted.
export async function deleteItems(input: {
  sessionIds: string[];
  occurrences: { templateId: string; date: IsoDate }[];
}): Promise<ActionResult> {
  const { supabase, userId } = await signedIn();
  const parsed = deleteItemsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const { sessionIds, occurrences } = parsed.data;

  const skips = occurrences.map((o) => ({ template_id: o.templateId, user_id: userId, date: o.date }));
  // In batches of 100, because the ids go in the query address
  const batches = Array.from({ length: Math.ceil(sessionIds.length / 100) }, (_, n) => sessionIds.slice(n * 100, (n + 1) * 100));
  for (const ids of batches) {
    const { data, error } = await supabase
      .from("sport_sessions")
      .select("template_id, template_date")
      .in("id", ids)
      .eq("user_id", userId);
    if (error) return { ok: false, message: SAVE_ERROR };
    for (const s of data ?? []) {
      if (s.template_id && s.template_date) skips.push({ template_id: s.template_id, user_id: userId, date: s.template_date });
    }
  }
  // RLS rejects someone else's template
  if (skips.length > 0) {
    // trip_id null: a day skipped by a trip becomes the user's decision and does not return when the trip is deleted.
    // Without repeats, because one upsert cannot change the same row twice.
    const { error } = await supabase
      .from("template_skips")
      .upsert([...new Map(skips.map((p) => [`${p.template_id}:${p.date}`, { ...p, trip_id: null }])).values()], { onConflict: "template_id,date" });
    if (error) return { ok: false, message: SAVE_ERROR };
  }

  let failed = false;
  for (const ids of batches) {
    const { error } = await supabase.from("sport_sessions").delete().in("id", ids).eq("user_id", userId);
    failed = Boolean(error);
    if (failed) break;
  }
  // Also after an error: some may have been deleted
  refresh();
  return failed ? { ok: false, message: SAVE_ERROR } : { ok: true };
}
