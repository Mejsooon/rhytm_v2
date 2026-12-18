"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { loadCalendar, minutesNow } from "@/features/calendar/load-calendar";
import { limitResult } from "@/features/plan/limits";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database, Json } from "@/types/database";
import { courseChange, firstPlanDay, type BusySlot, type CourseChange } from "./course-model";
import { courseFromRow, doneStudyBlocks, loadBusy, loadCoursePlans } from "./load-learn";
import { studyWeek, type BlockPlan, type Course, type Platform, type Term } from "./model";
import {
  BLOCK_MINUTES,
  courseChangeSchema,
  courseInputSchema,
  courseUndoSchema,
  idSchema,
  learnGoalSchema,
  logIdsSchema,
  termInputSchema,
  BAD_LENGTH,
} from "./schemas";

const COURSE_NOT_FOUND = "Nie znaleziono kursu.";
const TERM_NOT_FOUND = "Nie znaleziono terminu.";
const COURSE_CHANGED = "Kurs zmienił się w innym oknie. Odśwież stronę.";
const DATE_FROM_TODAY = "Data nie może być wcześniejsza niż dziś.";

export type CourseInput = {
  title: string;
  platform: Platform;
  lessons: string[];
  lessonMin: number;
  due: IsoDate | null;
  status: "plan" | "active";
  plan: BlockPlan | null;
};
// updatedAt: the course version after the save (raw text), for the next change from the same screen. Without `undo`
// nothing changed. logIds: entries added by the change (for "Nie licz czasu"). grew: by how many minutes today's course
// time grew, only for several lessons at once; also empty when the course was saved but the Calendar could not be read.
export type CourseResult = ActionResult & { undo?: Json; updatedAt?: string; logIds?: string[]; grew?: number };

type Client = SupabaseClient<Database>;
type Now = { timezone: string; today: IsoDate; nowMin: number };

async function authenticate() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

// null on a read error: the action then fails instead of counting in the server time zone
async function loadNow(supabase: Client, userId: string): Promise<Now | null> {
  const { data, error } = await supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
  if (error) return null;
  const timezone = safeTimezone(data?.timezone);
  return { timezone, today: todayIso(timezone), nowMin: minutesNow(timezone) };
}

function refresh() {
  for (const path of ["/nauka", "/nauka/kursy", "/kalendarz", "/dzis", "/projekty", "/ustawienia/kosz"]) revalidatePath(path);
  revalidatePath("/projekty/[id]", "page");
}

const courseError = (error: { message: string }) =>
  error.message === "course_changed" ? COURSE_CHANGED : error.message === "course_not_found" ? COURSE_NOT_FOUND : BLAD_ZAPISU;


const localMoment = (date: IsoDate, min: number) =>
  `${date}T${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}:00`;
const blocksStart = (plan: BlockPlan, title: string, t: Now) => ({
  start_local: localMoment(firstPlanDay(plan, t.today, t.nowMin), plan.startMin),
  duration_min: plan.durationMin,
  days: plan.days,
  timezone: t.timezone,
  title,
});

export async function addCourse(i: CourseInput): Promise<CourseResult & { id?: string }> {
  const { supabase, userId } = await authenticate();
  const parsed = courseInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const course = parsed.data;
  const now = await loadNow(supabase, userId);
  if (!now) return { ok: false, message: BLAD_ZAPISU };
  if (course.due !== null && course.due < now.today) return { ok: false, message: DATE_FROM_TODAY };

  const { data, error } = await supabase.rpc("save_learn_course", {
    p_id: null,
    p_expected: null,
    p_course: { title: course.title, platform: course.platform, lessons: course.lessons, lesson_min: course.lessonMin, due: course.due, status: course.status, block_plan: course.plan },
    p_log: null,
    p_blocks: course.status === "active" && course.plan ? { op: "start", ...blocksStart(course.plan, course.title, now) } : null,
  });
  if (error) return limitResult(error) ?? { ok: false, message: courseError(error) };
  refresh();
  const saved = data as { id: string; saved_at: string };
  return { ok: true, id: saved.id, undo: data, updatedAt: saved.saved_at };
}

// Throws on a read error
async function loadCourse(supabase: Client, userId: string, id: string): Promise<{ stored: Course; now: Now } | null> {
  const [now, row] = await Promise.all([
    loadNow(supabase, userId),
    supabase.from("learn_courses").select("*").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle(),
  ]);
  if (row.error || !now) throw new Error(row.error?.message ?? "Brak profilu");
  if (!row.data) return null;
  const plans = row.data.status === "active" ? await loadCoursePlans(supabase, userId, now.today, now.nowMin, [id]) : null;
  return { stored: courseFromRow({ ...row.data, learn_terms: [] }, plans?.get(id)), now };
}

// Today's course minutes after the change minus before. `entries` holds the course entries from before the change (from
// the "Cofnij" data).
async function growth(
  supabase: Client,
  userId: string,
  id: string,
  today: IsoDate,
  nowMin: number,
  entries: { date: string; minutes: number }[],
  added: number,
): Promise<number | undefined> {
  try {
    const [links, calendar] = await Promise.all([
      supabase.from("learn_course_blocks").select("block_id, course_id").eq("user_id", userId).eq("course_id", id),
      loadCalendar(supabase, userId, { from: today, to: today }, undefined, today, { zeStatusami: true }),
    ]);
    if (links.error) throw links.error;
    const blocks = doneStudyBlocks(calendar, links.data, null, today, today, nowMin);
    const log = entries.map((l) => ({ courseId: id, date: l.date, minutes: l.minutes }));
    const todayMinutes = (rows: typeof log) => studyWeek({ today, log: rows, blocks, reading: [] })[6].courses;
    return todayMinutes([...log, { courseId: id, date: today, minutes: added }]) - todayMinutes(log);
  } catch (e) {
    // The course is already saved, only the number for the toast is missing
    console.error("Nauka: nie udało się policzyć przyrostu czasu", e);
    return undefined;
  }
}

// When the course changed between the read and the save, one retry. `seen` is the version from the screen: values
// counted on an older one must not overwrite a newer course.
async function persistCourse(id: string, patch: (stored: Course) => CourseChange, seen?: string): Promise<CourseResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: COURSE_NOT_FOUND };
  for (let attempt = 1; ; attempt++) {
    const loaded = await loadCourse(supabase, userId, id).catch(() => "error" as const);
    if (loaded === "error") return { ok: false, message: BLAD_ZAPISU };
    if (!loaded) return { ok: false, message: COURSE_NOT_FOUND };
    const { stored, now } = loaded;
    if (seen !== undefined && seen !== stored.updatedAt) return { ok: false, message: COURSE_CHANGED };
    const ch = patch(stored);
    if (ch.kind === "details" && ch.due !== null && ch.due < now.today && ch.due !== stored.due) return { ok: false, message: DATE_FROM_TODAY };
    if (ch.kind === "plan" && ch.plan && !BLOCK_MINUTES.includes(ch.plan.durationMin) && ch.plan.durationMin !== stored.plan?.durationMin)
      return { ok: false, message: BAD_LENGTH };

    const { course, log, blocks } = courseChange(stored, ch, now.today);
    // For example "Ukończ lekcję" on a finished course
    if (Object.keys(course).length === 0 && !log && !blocks) return { ok: true, updatedAt: stored.updatedAt };
    const plan = course.plan ?? stored.plan;
    const { data, error } = await supabase.rpc("save_learn_course", {
      p_id: id,
      p_expected: stored.updatedAt,
      // Undefined fields drop out of the JSON, so only the changed columns are saved
      p_course: {
        title: course.title,
        platform: course.platform,
        lessons: course.lessons,
        done: course.done,
        lesson_min: course.lessonMin,
        due: course.due,
        status: course.status,
        finished_on: course.finishedOn,
        block_plan: course.plan,
        deleted_at: course.deleted ? new Date().toISOString() : undefined,
      },
      p_log: log?.op === "add" ? { ...log, date: now.today, minutes: stored.lessonMin } : log,
      p_blocks: blocks && {
        op: blocks,
        ...(blocks !== "start" && { now: localMoment(now.today, now.nowMin) }),
        ...(blocks !== "end" && plan && blocksStart(plan, stored.title, now)),
      },
    });
    if (error?.message === "course_changed" && attempt === 1) continue;
    if (error) return limitResult(error) ?? { ok: false, message: courseError(error) };
    refresh();

    const undo = data as { saved_at: string; log: { date: string; minutes: number }[]; log_ids: string[] };
    const result: CourseResult = { ok: true, undo: data, updatedAt: undo.saved_at };
    if (undo.log_ids.length > 0) result.logIds = undo.log_ids;
    if (log?.op === "add" && log.to > log.from)
      result.grew = await growth(supabase, userId, id, now.today, now.nowMin, undo.log, undo.log_ids.length * stored.lessonMin);
    return result;
  }
}

// seenUpdatedAt: the course version visible on the screen (updatedAt from the data or from the previous result)
export async function changeCourse(id: string, ch: CourseChange, seenUpdatedAt?: string): Promise<CourseResult> {
  const parsed = courseChangeSchema.safeParse(ch);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  return persistCourse(id, () => parsed.data, seenUpdatedAt);
}

// Progress + 1 counted from the database, so every click is one lesson
export async function completeNext(id: string): Promise<CourseResult> {
  return persistCourse(id, (stored) => ({ kind: "progress", to: stored.done + 1 }));
}

// updatedAt: the restored version; missing when undoing removed a new course
export async function undoCourse(undo: Json): Promise<ActionResult & { updatedAt?: string }> {
  const { supabase } = await authenticate();
  const parsed = courseUndoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_learn_course", { p_undo: undo });
  if (error) return limitResult(error) ?? { ok: false, message: courseError(error) };
  refresh();
  return { ok: true, updatedAt: parsed.data.before?.updated_at };
}

// "Nie licz czasu": deletes these entries, the progress stays. "Cofnij" of the course change still works.
export async function dropLessonTime(ids: string[]): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const parsed = logIdsSchema.safeParse(ids);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  // In batches, because the ids go in the request address; repeating after an error breaks nothing
  for (let from = 0; from < parsed.data.length; from += 100) {
    const { error } = await supabase.from("learn_lesson_log").delete().eq("user_id", userId).in("id", parsed.data.slice(from, from + 100));
    if (error) return { ok: false, message: BLAD_ZAPISU };
  }
  refresh();
  return { ok: true };
}

// Does not recreate the blocks, the sheet then shows "Zaplanuj"
export async function restoreCourse(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: COURSE_NOT_FOUND };
  const { data, error } = await supabase.from("learn_courses").update({ deleted_at: null }).eq("id", id).eq("user_id", userId).select("id").maybeSingle();
  if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: COURSE_NOT_FOUND };
  refresh();
  return { ok: true };
}

// Only from the trash; the lesson time stays in the log
export async function deleteCourseForever(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: COURSE_NOT_FOUND };
  const { data, error } = await supabase
    .from("learn_courses")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: COURSE_NOT_FOUND };
  refresh();
  return { ok: true };
}

export async function setLearnGoal(hours: number): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const goal = learnGoalSchema.safeParse(hours);
  if (!goal.success) return { ok: false, message: goal.error.issues[0]?.message ?? BLAD_ZAPISU };
  const { data, error } = await supabase.from("profiles").update({ learn_goal_hours: goal.data }).eq("user_id", userId).select("user_id").maybeSingle();
  if (error || !data) return { ok: false, message: BLAD_ZAPISU };
  refresh();
  return { ok: true };
}

export async function loadStudyBusy(excludeCourseId?: string): Promise<{ ok: true; busy: BusySlot[] } | { ok: false }> {
  const { supabase, userId } = await authenticate();
  if (excludeCourseId !== undefined && !idSchema.safeParse(excludeCourseId).success) return { ok: false };
  try {
    const now = await loadNow(supabase, userId);
    if (!now) return { ok: false };
    const own = excludeCourseId ? await supabase.from("learn_course_blocks").select("block_id").eq("user_id", userId).eq("course_id", excludeCourseId) : null;
    if (own?.error) return { ok: false };
    return { ok: true, busy: await loadBusy(supabase, userId, now, 14, (own?.data ?? []).map((x) => x.block_id)) };
  } catch {
    return { ok: false };
  }
}


// "Cofnij" of a change = undoTerm with `before`, of a new term = deleteTerm
export async function saveTerm(i: {
  id: string | null;
  courseId: string;
  name: string;
  date: IsoDate;
  startMin: number | null;
}): Promise<ActionResult & { id?: string; before?: Term }> {
  const { supabase, userId } = await authenticate();
  const parsed = termInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const t = parsed.data;
  const [now, course, previous] = await Promise.all([
    loadNow(supabase, userId),
    supabase.from("learn_courses").select("id").eq("id", t.courseId).eq("user_id", userId).is("deleted_at", null).maybeSingle(),
    t.id === null
      ? null
      : supabase
          .from("learn_terms")
          .select("id, course_id, name, date, start_min, done_at")
          .eq("id", t.id)
          .eq("course_id", t.courseId)
          .eq("user_id", userId)
          .is("deleted_at", null)
          .maybeSingle(),
  ]);
  if (!now || course.error || previous?.error) return { ok: false, message: BLAD_ZAPISU };
  if (!course.data) return { ok: false, message: COURSE_NOT_FOUND };
  if (previous && !previous.data) return { ok: false, message: TERM_NOT_FOUND };
  // Editing may keep a past date
  if (t.date < now.today && t.date !== previous?.data?.date) return { ok: false, message: DATE_FROM_TODAY };

  if (previous?.data) {
    const s = previous.data;
    const result = await updateTerm(supabase, userId, s.id, { name: t.name, date: t.date, start_min: t.startMin });
    if (!result.ok) return result;
    return { ok: true, id: s.id, before: { id: s.id, courseId: s.course_id, name: s.name, date: s.date, startMin: s.start_min, done: s.done_at !== null } };
  }
  const { data, error } = await supabase
    .from("learn_terms")
    .insert({ user_id: userId, course_id: t.courseId, name: t.name, date: t.date, start_min: t.startMin })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: BLAD_ZAPISU };
  refresh();
  return { ok: true, id: data.id };
}

// Only restoring changes a deleted term
async function updateTerm(
  supabase: Client,
  userId: string,
  id: string,
  columns: Database["public"]["Tables"]["learn_terms"]["Update"],
): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, message: TERM_NOT_FOUND };
  const request = supabase.from("learn_terms").update(columns).eq("id", id).eq("user_id", userId);
  const { data, error } = await (columns.deleted_at === null ? request.not("deleted_at", "is", null) : request.is("deleted_at", null))
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: TERM_NOT_FOUND };
  refresh();
  return { ok: true };
}

// The previous date may be in the past, so saveTerm would reject it
export async function undoTerm(before: Term): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const parsed = termInputSchema.safeParse(before);
  if (!parsed.success || parsed.data.id === null) return { ok: false, message: BLAD_ZAPISU };
  const t = parsed.data;
  return updateTerm(supabase, userId, parsed.data.id, { name: t.name, date: t.date, start_min: t.startMin });
}

export async function setTermDone(id: string, done: boolean): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  return updateTerm(supabase, userId, id, { done_at: done ? new Date().toISOString() : null });
}

// Soft; terms have no place in the trash, only "Cofnij" = restoreTerm
export async function deleteTerm(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  return updateTerm(supabase, userId, id, { deleted_at: new Date().toISOString() });
}

export async function restoreTerm(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  return updateTerm(supabase, userId, id, { deleted_at: null });
}
