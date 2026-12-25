// Carrying out and undoing one operation, always with the actions that the screens of the app use. A thing outside the
// calendar blocks is compared by its fields (State); blocks have block-undo.ts.
import { revalidatePath } from "next/cache";

import type { IsoDate } from "@/components/controls/calendar-math";
import { changeOccurrence, createBlock } from "@/features/calendar/actions";
import { loadOccurrence } from "@/features/calendar/load-occurrence";
import { addDays } from "@/features/calendar/view-range";
import { deleteSleepLog, saveSleepLog, setHabitArchived, setHabitCheck, setHabitProgress, undoHabitArchive, undoHabitEdit, updateHabit, type HabitArchiveUndo, type HabitInput } from "@/features/habits/actions";
import { mapHabits } from "@/features/habits/load-habits";
import { activeVersion, archivedSince, canCheck, type Habit } from "@/features/habits/model";
import { ensureProducts, refresh as refreshFood } from "@/features/food/food-db";
import { saveFoodGoal } from "@/features/food/goal-actions";
import { guessAisle } from "@/features/food/library";
import { DEFAULT_KCAL, goalOn, type Goal, type GoalKind } from "@/features/food/model";
import { loadProjects } from "@/features/projects/load-projects";
import type { Project } from "@/features/projects/model";
import { LIMIT_INFO, limitResult } from "@/features/plan/limits";
import { changeProject, undoProject } from "@/features/projects/project-actions";
import type { ProjectInput } from "@/features/projects/project-change";
import { addTask, deleteTask, saveTask, setTaskStatus, type TaskInput } from "@/features/projects/task-actions";
import { planGymSession, saveRun } from "@/features/sport/actions";
import { hhmm, sessionBefore, type SessionBefore, type SkipReason, type SportClock } from "@/features/sport/model";
import { extendRun, moveSession, undoSession } from "@/features/sport/session-actions";
import { sessionsWithValues } from "@/features/sport/template-sets";
import { setBlockStatus } from "@/features/today/status-actions";
import type { Database, Json } from "@/types/database";
import { runAction, scopeOf } from "../app-actions";
import { readRows, restoreRows, type Rows } from "../app-actions/core";
import { same } from "./block-undo";
import type { Db } from "./change-store";
import type { MenuProduct } from "./menu";
import type { ResolvedOp } from "./operations";
import { applyRecord, isRecordDone, isRecordOp, readRecord, similarRecords, undoRecord } from "./records";
import type { Schedule, Slot } from "./targets";

// Undoing an action of the app writes rows, so it has to refresh the screens by itself
const REFRESHED = ["/dzis", "/kalendarz", "/sport", "/nawyki", "/projekty", "/pieniadze", "/nauka", "/podroze", "/odzywianie", "/ustawienia/kosz"];

// projects: only for a set of reads without a write in between, so that ten tasks of one project read it once
export type Env = { supabase: Db; userId: string; clock: SportClock; projects?: Map<string, Promise<Project | null>> };
export type BlockOp = Extract<ResolvedOp, { kind: "move_block" | "resize_block" | "add_block" | "delete_block" }>;
export type ThingOp = Exclude<ResolvedOp, BlockOp>;
export const isBlockOp = (op: ResolvedOp): op is BlockOp => op.kind.endsWith("_block") && op.kind !== "confirm_block";

// The fields by the names that the sentence about later edits uses; null = the thing is not there
const LABELS = {
  start: "termin",
  minutes: "długość",
  km: "dystans",
  skipped: "oznaczenie jako niezrobiony",
  note: "notatka",
  title: "nazwa",
  sets: "ćwiczenia",
  weights: "ciężary",
  draft: "niedokończony wpis",
  checked: "odhaczenie",
  qty: "wpisana ilość",
  schedule: "częstotliwość",
  paused: "archiwum",
  status: "stan",
  due: "termin",
  priority: "priorytet",
  milestone: "kamień",
  block: "blok w Kalendarzu",
  sleep: "godziny snu",
  night: "szczegóły nocy",
  meals: "posiłki (zjedzone zostaną)",
  recipes: "nowe przepisy",
  foodGoal: "cel kalorii",
  record: "wpis",
} as const;
export type State = Partial<Record<keyof typeof LABELS, unknown>> & {
  // Needed to write the thing back or to know that this will be refused; never compared
  isDone?: boolean;
  isFilled?: boolean;
  // Does every set have its planned weight?
  isWeighted?: boolean;
  isShown?: boolean;
  isCheckable?: boolean;
  goalQty?: number | null;
  projectStart?: IsoDate | null;
  // The fixed block of a project
  series?: string;
  updatedAt?: string;
};

// What is kept about one operation to undo it
export type Saved = {
  // The thing before the change; null = the change creates it
  state: State | null;
  // Of the thing, once it exists
  id?: string;
  // Things that already looked like the new one, so that after a broken connection it can be told from them
  known?: string[];
  session?: SessionBefore;
  // The empty sets that a workout of a template gets
  sets?: string[];
  archive?: HabitArchiveUndo;
  // For undoProject, without the blocks: undoBlock knows also what was done to them later
  project?: { [key: string]: Json; saved_at: string };
  // The fixed blocks of a project follow its due date: the one it has, and those that the change made
  seriesBlock?: string;
  made?: string[];
  // The goal row of the day of the change; null = that day had none
  goalDay?: { date: IsoDate; row: GoalRow | null };
};
type GoalRow = Database["public"]["Tables"]["food_goals"]["Row"];
export type Reply = { ok: true; saved?: Partial<Saved> } | { ok: false; message: string; lost?: number };

const READ = (error: { code: string } | null, what: string) => {
  if (error) throw new Error(`Assistant change: ${what} ${error.code}`);
};
const plusMinutes = (local: string, min: number) => new Date(Date.parse(`${local}Z`) + min * 60_000).toISOString().slice(0, 19);
export const localStart = (s: Slot) => `${s.date}T${hhmm(s.startMin)}:00`;

// Reading -------------------------------------------------------------------------------------------------------------

type Weights = Extract<ResolvedOp, { kind: "plan_gym" }>["weights"];
// As the database keeps them: numeric(6,2)
const toKg = (kg: unknown) => Math.round(Number(kg) * 100) / 100;

// A set without a result; a weight alone is none, because a plan writes it
const updateOpenSets = ({ supabase, userId }: Env, sessionId: string, weight_kg: number | null) =>
  supabase.from("gym_sets").update({ weight_kg }).eq("session_id", sessionId).eq("user_id", userId).eq("done", false).is("reps", null).is("duration_s", null).is("distance_km", null);

async function writeWeights(env: Env, sessionId: string, weights: NonNullable<Weights>): Promise<boolean> {
  const results = await Promise.all(Object.entries(weights).map(([exercise, kg]) => updateOpenSets(env, sessionId, toKg(kg)).eq("exercise_id", exercise).is("weight_kg", null)));
  return results.every((r) => !r.error);
}
// all: also those that the person has changed
async function clearWeights(env: Env, sessionId: string, weights: NonNullable<Weights>, all: boolean): Promise<boolean> {
  const results = await Promise.all(all ? [updateOpenSets(env, sessionId, null)] : Object.entries(weights).map(([exercise, kg]) => updateOpenSets(env, sessionId, null).eq("exercise_id", exercise).eq("weight_kg", toKg(kg))));
  return results.every((r) => !r.error);
}

// planned: the weights that a made plan wrote; they are no results
async function readSession({ supabase, userId }: Env, id: string, planned?: Weights): Promise<State | null> {
  const [session, run, sets, filled] = await Promise.all([
    supabase.from("sport_sessions").select("*").eq("id", id).eq("user_id", userId).maybeSingle(),
    supabase.from("runs").select("distance_km").eq("session_id", id).eq("user_id", userId).maybeSingle(),
    supabase.from("gym_sets").select("exercise_id, set_no, weight_kg, reps, duration_s, distance_km, done").eq("session_id", id).eq("user_id", userId),
    sessionsWithValues(supabase, userId, [id]),
  ]);
  READ(session.error ?? run.error ?? sets.error ?? (filled ? null : { code: "sets" }), "session");
  const s = session.data;
  if (!s) return null;
  const rows = (sets.data ?? []).map((x) => ({ ...x, key: `${x.exercise_id}:${x.set_no}`, kg: x.weight_kg === null ? null : toKg(x.weight_kg), plannedKg: planned?.[x.exercise_id] === undefined ? null : toKg(planned[x.exercise_id]) }));
  return {
    start: s.start_local,
    minutes: s.end_local && (Date.parse(`${s.end_local}Z`) - Date.parse(`${s.start_local}Z`)) / 60_000,
    km: run.data?.distance_km == null ? null : Number(run.data.distance_km),
    skipped: s.skipped_at && [s.skipped_at, s.skip_reason],
    note: s.note || null,
    title: s.title,
    sets: rows.map((x) => x.key).sort(),
    // Only those typed by hand: an emptied set has nothing that undoing would take away, also when the undo itself was cut
    ...(planned && { weights: rows.filter((x) => x.kg !== null && x.kg !== x.plannedKg).map((x) => `${x.key}:${x.kg}`).sort(), isWeighted: rows.every((x) => x.plannedKg === null || x.kg === x.plannedKg) }),
    // Missing when false, as in the states saved before this field
    ...(s.draft && { draft: true }),
    isDone: s.completed,
    isFilled: planned ? rows.some((x) => x.done || [x.reps, x.duration_s, x.distance_km].some((v) => v != null)) : filled!.size > 0,
    isShown: s.show_in_calendar,
  };
}

async function readHabit({ supabase, userId }: Env, id: string): Promise<Habit | null> {
  const [habit, versions] = await Promise.all([
    supabase.from("habits").select("*").eq("id", id).eq("user_id", userId).maybeSingle(),
    supabase.from("habit_schedules").select("*").eq("habit_id", id).eq("user_id", userId),
  ]);
  READ(habit.error ?? versions.error, "habit");
  return habit.data && mapHabits([habit.data], versions.data ?? [])[0];
}

const scheduleOf = (habit: Habit, today: IsoDate): Schedule | null => {
  const v = activeVersion(habit, today);
  return v && { type: v.type, weekdays: v.weekdays, timesPerWeek: v.timesPerWeek };
};
const habitInput = (h: Habit, schedule: Schedule): HabitInput => ({
  name: h.name,
  schedule,
  remindAt: h.remindAt,
  showOnToday: h.showOnToday,
  goal: h.goalQty && h.goalUnit ? { qty: h.goalQty, unit: h.goalUnit } : null,
  countsReading: h.countsReading,
  icon: h.icon,
  color: h.color,
});

async function readCheck(env: Env, habitId: string, date: IsoDate): Promise<State | null> {
  const { supabase, userId } = env;
  const [habit, check, progress] = await Promise.all([
    readHabit(env, habitId),
    supabase.from("habit_checks").select("minutes").eq("habit_id", habitId).eq("user_id", userId).eq("date", date).maybeSingle(),
    supabase.from("habit_progress").select("qty").eq("habit_id", habitId).eq("user_id", userId).eq("date", date).maybeSingle(),
  ]);
  READ(check.error ?? progress.error, "check");
  if (!habit) return null;
  const number = (v: unknown) => (v == null ? null : Number(v));
  return { checked: check.data !== null, minutes: number(check.data?.minutes), qty: number(progress.data?.qty), isCheckable: canCheck(habit, date, env.clock.today), goalQty: habit.goalQty };
}

async function readDecision({ supabase, userId }: Env, block: string, date: IsoDate): Promise<State | null> {
  const [found, row] = await Promise.all([
    loadOccurrence(supabase, block, date),
    supabase.from("block_statuses").select("status, reason").eq("block_id", block).eq("user_id", userId).eq("occurrence_date", date).maybeSingle(),
  ]);
  READ(row.error, "decision");
  if (!found) return null;
  const { title, startMin, durationMin } = found.occurrence;
  return { title, start: localStart({ date: found.occurrence.date, startMin, durationMin }), minutes: durationMin, status: row.data?.status ? [row.data.status, row.data.reason] : null };
}

async function readNight({ supabase, userId }: Env, date: IsoDate): Promise<State | null> {
  const { data, error } = await supabase.from("sleep_logs").select("slept_at, woke_at, feeling, tags, note, wakeups").eq("user_id", userId).eq("date", date).maybeSingle();
  READ(error, "night");
  return data && { sleep: [data.slept_at.slice(0, 5), data.woke_at.slice(0, 5)], note: data.note || null, night: [data.feeling ?? null, data.tags ?? [], data.wakeups ?? null] };
}

// null = nothing that undoing would take away: eaten meals stay, and so does a new recipe that another planned meal uses
async function readMeals({ supabase, userId }: Env, { entries, recipes }: Extract<ResolvedOp, { kind: "add_meals" }>): Promise<State | null> {
  const ids = recipes.map((r) => r.id);
  const [own, used, made] = await Promise.all([
    supabase.from("food_entries").select("id, date, meal, recipe_id, qty, status").eq("user_id", userId).in("id", entries.map((e) => e.id)),
    supabase.from("food_entries").select("id, recipe_id, status").eq("user_id", userId).in("recipe_id", ids).neq("status", "eaten"),
    supabase.from("food_recipes").select("id, updated_at").eq("user_id", userId).in("id", ids).is("deleted_at", null),
  ]);
  READ(own.error ?? used.error ?? made.error, "meals");
  const isOwn = new Set(entries.map((e) => e.id));
  const added = made.data!.filter((r) => !used.data!.some((e) => e.recipe_id === r.id && !isOwn.has(e.id)));
  if (added.length === 0 && !own.data!.some((e) => e.status !== "eaten")) return null;
  return { meals: own.data!.map((e) => `${e.id} ${e.date} ${e.meal} ${e.recipe_id} ${Number(e.qty)} ${e.status}`).sort(), recipes: added.map((r) => `${r.id} ${r.updated_at}`).sort() };
}

async function readGoals({ supabase, userId }: Env): Promise<{ rows: GoalRow[]; goals: Goal[] }> {
  const { data, error } = await supabase.from("food_goals").select("*").eq("user_id", userId).order("valid_from", { ascending: false });
  READ(error, "goal");
  const rows = data ?? [];
  return { rows, goals: rows.map((g) => ({ validFrom: g.valid_from, baseKcal: g.base_kcal, goal: g.goal as GoalKind, own: g.own, proteinG: g.protein_g, fatG: g.fat_g })) };
}
// Protein and fat only when they are the person's own: otherwise they follow the weight
const goalState = ({ baseKcal, goal, own, proteinG, fatG }: Goal) => [baseKcal, goal, own, own ? proteinG : null, own ? fatG : null];

async function setGoal(env: Env, change: Partial<Goal>) {
  const { goals } = await readGoals(env);
  const { baseKcal, goal, own, proteinG, fatG } = { ...goalOn(goals, env.clock.today, null), ...change };
  // Before the first saved goal the past days would take the new one
  if (goals.length === 0) {
    const { error } = await env.supabase.from("food_goals").upsert({ user_id: env.userId, valid_from: "2000-01-01", base_kcal: DEFAULT_KCAL, goal: "keep" }, { onConflict: "user_id,valid_from" });
    READ(error, "first goal");
  }
  return saveFoodGoal({ baseKcal, goal, own, proteinG: proteinG ?? 0, fatG: fatG ?? 0 });
}

export function readProject({ supabase, userId, projects }: Env, id: string): Promise<Project | null> {
  const known = projects?.get(id);
  if (known) return known;
  const read = loadProjects(supabase, userId, id).then((d) => d.projects[0] ?? null);
  projects?.set(id, read);
  return read;
}
const taskSlot = (t: Project["tasks"][number]): TaskInput["block"] => t.block && { date: t.block.date, startMin: t.block.startMin, endMin: t.block.endMin };

export async function readThing(env: Env, op: ThingOp, id: string | undefined): Promise<State | null> {
  // Rows that are not there are an empty list, so the thing itself is never "gone"
  if (op.kind === "app") return { record: await readRows(env, scopeOf(op, id)) };
  if (isRecordOp(op)) {
    const record = await readRecord(env, op, id);
    return record && { record };
  }
  switch (op.kind) {
    case "move_workout":
    case "plan_run":
    case "plan_gym":
    case "change_distance":
      return id ? readSession(env, id, op.kind === "plan_gym" ? op.weights : undefined) : null;
    case "check_habit":
    case "uncheck_habit":
      return readCheck(env, op.habitId, op.date);
    case "confirm_block":
      return readDecision(env, op.block, op.date);
    case "log_sleep":
      return readNight(env, op.date);
    case "add_meals":
      return readMeals(env, op);
    case "set_food_goal":
      return { foodGoal: goalState(goalOn((await readGoals(env)).goals, env.clock.today, null)) };
    case "change_habit":
    case "pause_habit": {
      const habit = await readHabit(env, op.habitId);
      return habit && { title: habit.name, schedule: scheduleOf(habit, env.clock.today), paused: archivedSince(habit, env.clock.today) };
    }
    case "change_project_due": {
      const p = await readProject(env, op.projectId);
      return p && { title: p.title, due: p.due, updatedAt: p.updatedAt, projectStart: p.start, series: p.series?.blockId };
    }
    default: {
      const p = id ? await readProject(env, op.projectId) : null;
      const t = p?.tasks.find((x) => x.id === id);
      return t ? { title: t.title, status: t.status, due: t.due, note: t.note, priority: t.priority, milestone: t.milestoneId, block: t.future.length > 0 ? taskSlot(t) : null, updatedAt: t.updatedAt, projectStart: p!.start } : null;
    }
  }
}

// What the thing is like once the operation is done
function goalOf(op: ThingOp): State {
  switch (op.kind) {
    case "plan_run":
      return { start: localStart(op.after), km: op.km };
    case "move_workout":
    case "plan_gym":
      return { start: localStart(op.after), draft: undefined };
    case "change_distance":
      return { km: op.after.km };
    case "check_habit":
    case "uncheck_habit":
      return { checked: op.kind === "check_habit" };
    case "change_habit":
      return { schedule: op.after };
    case "pause_habit":
      return {};
    case "add_task":
      return { due: op.due };
    case "complete_task":
      return { status: "done" };
    case "change_task_due":
    case "change_project_due":
      return { due: op.after };
    case "confirm_block":
      return { status: [op.status, null] };
    case "log_sleep":
      return { sleep: [op.sleptAt, op.wokeAt] };
    // Compared in isDone
    case "add_meals":
    case "set_food_goal":
    default:
      return {};
  }
}
export function isDone(op: ThingOp, state: State | null, { sets }: Saved): boolean {
  if (state === null) return false;
  // The action itself has said that it worked
  if (op.kind === "app") return true;
  if (isRecordOp(op)) return isRecordDone(op, state.record as unknown[]);
  if (op.kind === "pause_habit") return state.paused !== null;
  if (op.kind === "add_meals") return op.entries.every((e) => (state.meals as string[]).some((meal) => meal.startsWith(e.id)));
  if (op.kind === "set_food_goal") return (state.foodGoal as unknown[])[0] === op.after;
  if (state.isWeighted === false) return false;
  // A run without an end has no length of its own
  if (op.kind === "change_distance" && state.minutes !== null && state.minutes !== op.after.durationMin) return false;
  return (!sets || same(state.sets, sets)) && Object.entries(goalOf(op)).every(([key, value]) => same(state[key as keyof State], value));
}
// Made by the change, but the action was cut before its last write. Of no use to anyone, so it can go.
export const isUnfinished = (op: ThingOp, state: State | null, saved: Saved) =>
  saved.state === null &&
  state !== null &&
  !state.isDone &&
  ((op.kind === "plan_run" && op.km !== null && state.km === null) || (Boolean(saved.sets?.length) && same(state.sets, [])) || (state.isWeighted === false && !state.isFilled && same(state.weights, []) && same(state.sets, saved.sets)));

// What an action would refuse while undoing; known before anything is written
export function refusedUndo(op: ThingOp, saved: Saved, now: State, today: IsoDate): string | null {
  const name = `„${op.name}”`;
  const before = saved.state;
  if (now.isDone) return `Trening ${name} jest już zapisany jako zrobiony.`;
  if ((before === null || (op.kind === "plan_gym" && op.weights)) && now.isFilled) return `Trening ${name} ma już wpisane serie.`;
  if (op.kind === "change_habit" && now.paused !== null) return `Nawyk ${name} jest w archiwum. Najpierw go stamtąd przywróć.`;
  if ((op.kind === "uncheck_habit" || before?.qty) && !now.isCheckable) return `Nawyku ${name} nie ma już w planie tego dnia.`;
  if (before?.qty && !now.goalQty) return `Nawyk ${name} nie ma już celu z ilością.`;
  if (op.kind === "change_task_due" && op.before !== null && now.projectStart && op.before < now.projectStart) return `Poprzedni termin zadania ${name} jest przed startem projektu.`;
  if (op.kind !== "change_project_due") return null;
  if (saved.seriesBlock && now.series && ![saved.seriesBlock, ...(saved.made ?? [])].includes(now.series)) return `Projekt ${name} ma już nowe stałe bloki.`;
  if (saved.project?.saved_at === now.updatedAt || op.before === null) return null;
  if (op.before < today) return `Poprzedni termin projektu ${name} już minął, a projekt był potem zapisany.`;
  return now.projectStart && op.before < now.projectStart ? `Poprzedni termin projektu ${name} jest przed jego startem.` : null;
}

// What the user changed later on the fields that the operation touched. A thing made by the change is touched as a whole.
const fields = Object.keys(LABELS) as (keyof typeof LABELS)[];
export function laterEdits(before: State | null, after: State, now: State): string[] {
  const edited = fields.filter((f) => !same(now[f], after[f]) && (before === null || f === "skipped" || (!same(before[f], after[f]) && !same(now[f], before[f]))));
  return [...new Set(edited.map((f) => LABELS[f]))];
}
export const isBack = (before: State | null, after: State, now: State | null) =>
  before === null || now === null ? before === now : fields.every((f) => same(before[f], after[f]) || same(now[f], before[f]));

// Things that look like the new one, by which it is found when the answer with its id was lost
export async function lookAlikes({ supabase, userId }: Env, op: ResolvedOp, blockTitle?: string): Promise<string[]> {
  if (isRecordOp(op)) return similarRecords({ supabase, userId }, op);
  const sessions = () => supabase.from("sport_sessions").select("id").eq("user_id", userId);
  const blocks = (title: string, start: string) => supabase.from("blocks").select("id").eq("user_id", userId).eq("title", title).eq("start_local", start);
  const query =
    op.kind === "add_block"
      ? blocks(op.name, localStart(op.after))
      : op.kind === "move_block" || op.kind === "resize_block"
        ? op.scope === "following" && blockTitle !== undefined && blocks(blockTitle, localStart(op.after))
        : op.kind === "plan_run"
          ? sessions().eq("type", "run").eq("start_local", localStart(op.after))
          : op.kind === "plan_gym"
            ? sessions().eq("template_id", op.templateId).eq("start_local", localStart(op.after))
            : op.kind === "move_workout" && "templateId" in op.target
              ? sessions().eq("template_id", op.target.templateId).eq("template_date", op.target.date)
              : op.kind === "add_task" && supabase.from("project_tasks").select("id").eq("user_id", userId).eq("project_id", op.projectId).eq("title", op.name).is("deleted_at", null);
  if (!query) return [];
  const { data, error } = await query;
  READ(error, "search");
  return (data ?? []).map((row) => row.id);
}

// Everything that undoing needs, read before anything changes
export async function saveThing(env: Env, op: ThingOp): Promise<Saved> {
  const { supabase, userId, clock } = env;
  if (op.kind === "app") return { state: await readThing(env, op, undefined) };
  if (isRecordOp(op)) {
    if (op.kind === "update_book") return { state: await readThing(env, op, op.bookId), id: op.bookId };
    // The id of a point is known before it exists
    return { state: null, known: await lookAlikes(env, op), ...(op.kind === "add_trip_point" && { id: op.pointId }) };
  }
  if (op.kind === "plan_run" || op.kind === "add_task") return { state: null, known: await lookAlikes(env, op) };
  if (op.kind === "plan_gym" || (op.kind === "move_workout" && "templateId" in op.target)) {
    const [templateId, day] = op.kind === "plan_gym" ? [op.templateId, op.after.date] : [(op.target as { templateId: string }).templateId, (op.target as { date: IsoDate }).date];
    // An unfinished log of that day takes over the plan
    const { data: draft, error } = await supabase.from("sport_sessions").select("*").eq("user_id", userId).eq("template_id", templateId).eq("template_date", day).eq("draft", true).maybeSingle();
    READ(error, "draft");
    // Read without the planned weights: whatever is typed there was typed by the person
    if (draft) return { state: { ...(await readSession(env, draft.id)), ...(op.kind === "plan_gym" && op.weights && { weights: [] }) }, id: draft.id, session: sessionBefore(draft) };
    const { data: items, error: itemsError } = await supabase.from("workout_template_items").select("exercise_id, sets_count").eq("template_id", templateId).eq("user_id", userId).order("position", { ascending: true });
    READ(itemsError, "template");
    // An exercise repeated in the template is taken once, as in setsFromTemplate
    const first = (items ?? []).filter((x, i, all) => all.findIndex((y) => y.exercise_id === x.exercise_id) === i);
    return { state: null, known: await lookAlikes(env, op), sets: first.flatMap((x) => Array.from({ length: x.sets_count }, (_, i) => `${x.exercise_id}:${i + 1}`)).sort() };
  }
  if (op.kind === "move_workout" || op.kind === "change_distance") {
    const id = op.kind === "change_distance" ? op.sessionId : (op.target as { sessionId: string }).sessionId;
    return { state: await readSession(env, id), id };
  }
  if (op.kind === "pause_habit") {
    const habit = await readHabit(env, op.habitId);
    const archive = habit ? { day: clock.today, schedules: habit.schedules.filter((v) => v.validFrom >= addDays(clock.today, -1)), showOnToday: habit.showOnToday } : undefined;
    return { state: await readThing(env, op, undefined), archive };
  }
  if (op.kind === "change_project_due") {
    const state = await readThing(env, op, undefined);
    return { state, seriesBlock: state?.series };
  }
  if (op.kind === "set_food_goal") {
    const row = (await readGoals(env)).rows.find((g) => g.valid_from === clock.today) ?? null;
    return { state: await readThing(env, op, undefined), goalDay: { date: clock.today, row } };
  }
  const id = op.kind === "complete_task" || op.kind === "change_task_due" ? op.taskId : undefined;
  return { state: await readThing(env, op, id), id };
}

// Carrying out -------------------------------------------------------------------------------------------------------

type Result = { ok: boolean; message?: string; confirmLost?: number };
const reply = (result: Result, saved?: Partial<Saved>): Reply => (result.ok ? { ok: true, saved } : { ok: false, message: result.message ?? "Nie udało się zapisać.", lost: result.confirmLost });

async function setProjectDue(env: Env, id: string, due: IsoDate | null, acceptLost = 0) {
  const p = await readProject(env, id);
  if (!p) return { ok: false as const, message: "Nie znaleziono projektu." };
  const series = p.status === "wip" ? p.series : p.plan;
  const values: ProjectInput = {
    title: p.title,
    areaId: p.areaId,
    status: p.status,
    start: p.start,
    due,
    repo: p.repo,
    description: p.description,
    planHours: p.planHours,
    series: series && p.status !== "done" ? { days: series.days, startMin: series.startMin } : null,
    milestones: p.milestones,
  };
  return changeProject(id, { kind: "edit", values }, p.updatedAt, acceptLost);
}

async function setTaskDue(env: Env, { projectId, taskId }: { projectId: string; taskId: string }, due: IsoDate | null) {
  const t = (await readProject(env, projectId))?.tasks.find((x) => x.id === taskId);
  if (!t) return { ok: false as const, message: "Nie znaleziono zadania." };
  const block = taskSlot(t);
  return saveTask(taskId, { title: t.title, milestoneId: t.milestoneId, status: t.status, priority: t.priority, due, note: t.note, block }, { updatedAt: t.updatedAt, block });
}

const endOf = (s: Slot) => {
  const end = plusMinutes(localStart(s), s.durationMin);
  return { endDate: end.slice(0, 10), end: end.slice(11, 16) };
};

// The products that the plan brought. They stay after undoing, as library products do. A name that is taken is the same
// product: the person has added it meanwhile.
async function addProducts(supabase: Db, userId: string, products: MenuProduct[], ids: Map<string, string>): Promise<boolean> {
  if (products.length === 0) return true;
  const { data, error } = await supabase.from("food_products").select("id, name").eq("user_id", userId).is("deleted_at", null);
  if (error) return false;
  const missing = products.filter((p) => {
    const known = data.find((x) => x.name.trim().toLowerCase() === p.name.trim().toLowerCase());
    if (known) ids.set(p.id, known.id);
    return !known;
  });
  if (missing.length === 0) return true;
  const rows = missing.map(({ name, per100: { kcal, p, f, c } }) => ({ id: crypto.randomUUID(), name, unit: "g", kcal, protein: p, fat: f, carbs: c, aisle: guessAisle(name) }));
  missing.forEach((p, i) => ids.set(p.id, rows[i].id));
  const { error: insertError } = await supabase.from("food_products").insert(rows);
  return !insertError;
}

async function addMeals({ supabase, userId }: Env, { products = [], recipes, entries }: Extract<ResolvedOp, { kind: "add_meals" }>): Promise<Reply> {
  const ids = await ensureProducts(supabase, userId, recipes.flatMap((r) => r.items.map(([id]) => id)).filter((id) => !id.startsWith("new:")));
  if (!ids || !(await addProducts(supabase, userId, products, ids))) return { ok: false, message: "Nie udało się zapisać składników." };
  const { error } = await supabase.rpc("save_meal_plan", {
    p_recipes: recipes.map(({ id, name, meal, timeMin, items }) => ({ id, name, meal, time_min: timeMin, items: items.map(([product, qty]) => ({ product_id: ids.get(product) ?? product, qty })) })),
    p_entries: entries.map(({ id, date, meal, recipeId, qty }) => ({ id, date, meal, recipe_id: recipeId, qty })),
  });
  if (error) {
    if (limitResult(error)) return { ok: false, message: `Plan Free ma miejsce na ${LIMIT_INFO.recipes.limit} przepisów, a nowe potrawy z tego jadłospisu się w nim nie mieszczą.` };
    return reply({ ok: false, message: error.code === "23505" ? "Przepis o takiej nazwie już jest w bazie." : error.code === "P0002" ? "Któregoś przepisu albo produktu z tego planu już nie ma." : undefined });
  }
  refreshFood();
  return { ok: true };
}

export async function applyOp(env: Env, op: ResolvedOp): Promise<Reply> {
  if (op.kind === "app") {
    const result = await runAction(op, env);
    return reply(result, { id: result.id });
  }
  if (isRecordOp(op)) {
    const result = await applyRecord(op);
    return reply(result, result.ok && op.kind !== "update_book" ? { id: result.id } : undefined);
  }
  switch (op.kind) {
    case "add_block": {
      // The card can wait for days: a category deleted since then is gone from the other blocks too
      const category = op.categoryId ? await env.supabase.from("categories").select("id").eq("user_id", env.userId).eq("id", op.categoryId).maybeSingle() : null;
      if (category?.error) throw category.error;
      const result = await createBlock({ title: op.name, categoryId: category?.data?.id ?? null, date: op.after.date, startMin: op.after.startMin, durationMin: op.after.durationMin, recurrence: null, note: "", remind: false, project: op.projectId ? { id: op.projectId, origin: "calendar" } : null });
      return reply(result, { id: result.ok ? result.id : undefined });
    }
    case "delete_block":
      return reply(await changeOccurrence({ blockId: op.blockId, date: op.date, scope: op.scope, delete: true }));
    case "move_block":
    case "resize_block": {
      const { before, after } = op;
      const patch = {
        // The rest of a series cannot change its day
        ...(op.scope === "this" && after.date !== before.date && { date: after.date }),
        ...(after.startMin !== before.startMin && { startMin: after.startMin }),
        ...(after.durationMin !== before.durationMin && { durationMin: after.durationMin }),
      };
      const result = await changeOccurrence({ blockId: op.blockId, date: op.date, scope: op.scope, patch });
      return reply(result, { id: result.ok ? result.id : undefined });
    }
    case "move_workout": {
      const result = await moveSession(op.target, op.after.date, hhmm(op.after.startMin));
      return reply(result, result.ok ? { id: result.id } : undefined);
    }
    case "plan_run": {
      const run = { kind: op.runKind ?? "easy", distanceKm: op.km, durationS: null, difficulty: null, note: op.note ?? "", showInCalendar: true, feeling: null } as const;
      const result = await saveRun({ ...run, date: op.after.date, start: hhmm(op.after.startMin), plannedMin: op.after.durationMin });
      return reply(result, result.ok ? { id: result.id } : undefined);
    }
    case "plan_gym": {
      const result = await planGymSession({ templateId: op.templateId, date: op.after.date, start: hhmm(op.after.startMin), ...endOf(op.after), showInCalendar: true });
      if (result.ok && op.weights && !(await writeWeights(env, result.id, op.weights))) return { ok: false, message: "Nie udało się zapisać ciężarów." };
      return reply(result, result.ok ? { id: result.id } : undefined);
    }
    case "change_distance":
      return reply(await extendRun(op.sessionId, op.after.km));
    case "check_habit":
    case "uncheck_habit":
      return reply(await setHabitCheck(op.habitId, op.date, op.kind === "check_habit"));
    case "change_habit": {
      const habit = await readHabit(env, op.habitId);
      return habit ? reply(await updateHabit(op.habitId, habitInput(habit, op.after))) : { ok: false, message: "Nie znaleziono nawyku." };
    }
    case "pause_habit": {
      const result = await setHabitArchived(op.habitId, true);
      return reply(result, result.ok && result.undo ? { archive: result.undo } : undefined);
    }
    case "add_task": {
      const result = await addTask(op.projectId, { title: op.name, milestoneId: null, status: "todo", priority: "mid", due: op.due, note: "", block: null });
      return reply(result, { id: result.ok ? result.id : undefined });
    }
    case "complete_task":
      return reply(await setTaskStatus(op.taskId, "done"));
    case "confirm_block":
      return reply(await setBlockStatus({ blockId: op.block, date: op.date, status: op.status }));
    case "log_sleep":
      return reply(await saveSleepLog({ date: op.date, sleptAt: op.sleptAt, wokeAt: op.wokeAt, feeling: null, tags: [], note: null, wakeups: null }));
    case "add_meals":
      return addMeals(env, op);
    case "set_food_goal":
      return reply(await setGoal(env, { baseKcal: op.after }));
    case "change_task_due":
      return reply(await setTaskDue(env, op, op.after));
    case "change_project_due": {
      const result = await setProjectDue(env, op.projectId, op.after);
      if (!result.ok || !result.undo) return reply(result);
      const undo = result.undo as { saved_at: string; blocks_created: string[] };
      return reply(result, { project: { ...undo, blocks_before: [] }, made: undo.blocks_created });
    }
  }
}

// Only the fields that the operation touched go back; the rest stays as it is now
export async function undoThing(env: Env, op: ThingOp, saved: Saved, now: State, force: boolean): Promise<Reply> {
  const before = saved.state;
  if (op.kind === "app") {
    const result = await restoreRows(env, scopeOf(op, saved.id), before!.record as Rows, now.record as Rows);
    for (const path of REFRESHED) revalidatePath(path, "layout");
    return reply(result);
  }
  if (isRecordOp(op)) return reply(await undoRecord(op, saved.id!));
  switch (op.kind) {
    case "move_workout":
    case "plan_run":
    case "plan_gym":
    case "change_distance": {
      // undoSession takes any weight for a result. A log that was there before keeps the ones changed by hand.
      // shortcut: a set typed between the check and this write is kept, but the other sets lose their planned weights; move to a database function when it happens
      if (op.kind === "plan_gym" && op.weights && !(await clearWeights(env, saved.id!, op.weights, force && !saved.session))) return { ok: false, message: "Nie udało się cofnąć ciężarów." };
      if (before === null || saved.session) return reply(await undoSession(saved.id!, saved.session ?? null));
      const start = (op.kind === "change_distance" ? now : before).start as string;
      const minutes = (op.kind === "change_distance" ? before : now).minutes as number | null;
      const [skippedAt, skipReason] = (now.skipped as [string, SkipReason | null] | null) ?? [null, null];
      return reply(
        await undoSession(saved.id!, {
          startLocal: start,
          endLocal: minutes === null ? null : plusMinutes(start, minutes),
          showInCalendar: now.isShown ?? true,
          skippedAt,
          skipReason,
          ...(op.kind === "change_distance" && { distanceKm: before.km as number | null }),
        }),
      );
    }
    case "check_habit":
      return reply(before?.qty ? await setHabitProgress(op.habitId, op.date, before.qty as number) : await setHabitCheck(op.habitId, op.date, false));
    case "uncheck_habit":
      return reply(await setHabitCheck(op.habitId, op.date, true, (before?.minutes as number | null) ?? undefined));
    case "change_habit": {
      const habit = await readHabit(env, op.habitId);
      return habit ? reply(await undoHabitEdit(op.habitId, { input: habitInput(habit, op.before) })) : { ok: false, message: "Nie znaleziono nawyku." };
    }
    case "pause_habit":
      // undoHabitArchive gives back the exact schedule, but only until the next day
      return reply(saved.archive && saved.archive.day >= addDays(env.clock.today, -1) ? await undoHabitArchive(op.habitId, saved.archive) : await setHabitArchived(op.habitId, false));
    case "add_task":
      return reply(await deleteTask(saved.id!));
    case "complete_task":
      return reply(await setTaskStatus(op.taskId, op.before));
    case "confirm_block":
      return reply(await setBlockStatus({ blockId: op.block, date: op.date, status: null }));
    case "log_sleep":
      return reply(await deleteSleepLog(op.date));
    case "add_meals": {
      const { error } = await env.supabase.rpc("undo_meal_plan", { p_entries: op.entries.map((e) => e.id), p_recipes: op.recipes.map((r) => r.id) });
      if (!error) refreshFood(true);
      return reply({ ok: !error });
    }
    case "set_food_goal": {
      const { date, row } = saved.goalDay!;
      // The days since then had the new goal
      if (date !== env.clock.today) {
        const [baseKcal, goal, own, proteinG, fatG] = before!.foodGoal as [number, GoalKind, boolean, number | null, number | null];
        return reply(await setGoal(env, { baseKcal, goal, own, proteinG, fatG }));
      }
      const goals = env.supabase.from("food_goals");
      const { error } = await (row ? goals.upsert(row, { onConflict: "user_id,valid_from" }) : goals.delete().eq("user_id", env.userId).eq("valid_from", date));
      if (!error) refreshFood();
      return reply({ ok: !error });
    }
    case "change_task_due":
      return reply(await setTaskDue(env, op, op.before));
    case "change_project_due": {
      // Exact, also for a date in the past, as long as nobody saved the project again
      if (saved.project && now.updatedAt === saved.project.saved_at) return reply(await undoProject(saved.project));
      const result = reply(await setProjectDue(env, op.projectId, op.before));
      return !result.ok && result.lost && force ? reply(await setProjectDue(env, op.projectId, op.before, result.lost)) : result;
    }
  }
}
