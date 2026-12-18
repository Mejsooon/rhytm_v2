import type { SupabaseClient } from "@supabase/supabase-js";
import type { IsoDate } from "@/components/controls/calendar-math";
import { todayIso } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import { addDays } from "@/features/calendar/view-range";
import { trackedWithDefaults, type TrackedSports } from "@/features/today/model";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import {
  historyOrder,
  monthGrid,
  sessionItems,
  sportStatus,
  type ActivityRow,
  templateOccurrences,
  type ExerciseRow,
  type GymSetRow,
  type SessionRow,
  type SkipRow,
  type SportItem,
  type TemplateItemRow,
  type TemplateRow,
} from "./model";
import type { ActivityKindRow } from "./activities";
import { isLibrary } from "./library";
import { idSchema } from "./schemas";
import { sessionsWithValues } from "./template-sets";
import { MONTHS_AHEAD } from "./week-model";

export type SportProfile = {
  timezone: string;
  weekStart: "mon" | "sun";
  clock: "24" | "12";
  weightKg: number | null;
  workoutsGoalOn: boolean;
  weeklyWorkoutsGoal: number;
  kmGoalOn: boolean;
  weeklyKmGoal: number;
  // "Twój sport" from the settings (missing = running and gym on)
  tracked?: TrackedSports;
};

// One gym session with its sets. The list always ascends by historyOrder (startLocal, then id). It also has unfinished
// sessions (the plan popover shows their sets); the history counts only completed ones.
export type SessionSets = {
  sessionId: string;
  startLocal: string;
  title: string;
  // Template of the workout (comparison with the previous "Push"); missing = unknown
  templateId?: string | null;
  completed: boolean;
  note?: string | null;
  sets: GymSetRow[];
};

// Items ascend by position
export type TemplateItemWithName = TemplateItemRow & { exerciseName: string };
export type TemplateWithItems = TemplateRow & { items: TemplateItemWithName[] };

export type SportData = {
  today: IsoDate;
  nowMin: number; // minutes from midnight in the profile time zone
  month: string; // 'YYYY-MM' actually shown (bad parameter → current month)
  profile: SportProfile;
  items: SportItem[]; // all sessions without drafts plus template occurrences, ascending by time
  exercises: ExerciseRow[];
  setsHistory: SessionSets[]; // all gym sessions of the user with sets, without drafts
  templates: TemplateWithItems[];
  activityKinds: ActivityKindRow[];
  // The newest unfinished gym log with at least one filled value (a weight alone counts too)
  draft: { id: string; title: string; date: IsoDate } | null;
};

export type WorkoutData = {
  today: IsoDate;
  profile: SportProfile;
  session: SessionRow;
  templateName: string | null; // the template may have changed its name or disappeared
  templates: { id: string; name: string }[];
  sets: GymSetRow[]; // ascending by exercise_position, set_no
  exercises: ExerciseRow[]; // all exercises of the user (names + search popover)
  history: SessionSets[]; // all sessions with sets and this workout, also as a draft
  templateItems: TemplateItemRow[]; // plan from the template of this workout (empty without a template)
  // The nearest planned workout of this template (14 days), only for a finished workout
  next: SportItem | null;
};

export type TemplatesData = {
  today: IsoDate;
  profile: SportProfile;
  templates: TemplateWithItems[];
  exercises: ExerciseRow[];
};

export type TemplateData = {
  today: IsoDate;
  profile: SportProfile;
  template: TemplateWithItems;
  exercises: ExerciseRow[];
  used: string[]; // custom exercises with completed sets
};

// draftSets: sets of unfinished logs, which the history does not have
export type ExercisesData = TemplatesData & { setsHistory: SessionSets[]; draftSets: Pick<GymSetRow, "exercise_id" | "done">[] };

export type ExerciseData = {
  today: IsoDate;
  profile: SportProfile;
  exercise: ExerciseRow;
  history: SessionSets[]; // only sets of this exercise
  templateName: string | null; // template with this exercise (the last used of several); null when there is none
  templateId: string | null; // this template: the log from the header opens from it
  nextLive: boolean; // the next workout is already live
  repsText: string | null; // rep range from this template (target for the next workout)
  // The nearest planned workout with this exercise (14 days): a session or a template occurrence
  next: SportItem | null;
};

const DEFAULT_WORKOUTS_GOAL = 3;
const DEFAULT_KM_GOAL = 25;
const PAGE_SIZE = 1000;

export async function loadSportProfile(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<SportProfile> {
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "timezone, week_start, clock, weight_kg, workouts_goal_on, weekly_workouts_goal, km_goal_on, weekly_km_goal, tracked_sports",
    )
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return {
    timezone: safeTimezone(data?.timezone),
    weekStart: data?.week_start === "sun" ? "sun" : "mon",
    clock: data?.clock === "12" ? "12" : "24",
    weightKg: data?.weight_kg ?? null,
    workoutsGoalOn: data?.workouts_goal_on ?? true,
    weeklyWorkoutsGoal: data?.weekly_workouts_goal ?? DEFAULT_WORKOUTS_GOAL,
    kmGoalOn: data?.km_goal_on ?? true,
    weeklyKmGoal: data?.weekly_km_goal ?? DEFAULT_KM_GOAL,
    tracked: trackedWithDefaults(data?.tracked_sports),
  };
}

// Sets and sessions are read in pages (PostgREST cuts a response to 1000 rows). With exerciseIds only sets of these
// exercises; without it all sets of the user. Draft logs are not history.
export async function loadSetsHistory(
  supabase: SupabaseClient<Database>,
  userId: string,
  exerciseIds?: string[],
): Promise<SessionSets[]> {
  if (exerciseIds && exerciseIds.length === 0) return [];

  const sets = await readAllRows((from, to) => {
    const query = supabase.from("gym_sets").select("*").eq("user_id", userId);
    return (exerciseIds ? query.in("exercise_id", exerciseIds) : query).order("id", { ascending: true }).range(from, to);
  });
  if (sets.length === 0) return [];

  const sessions = await readAllRows((from, to) =>
    supabase
      .from("sport_sessions")
      .select("id, start_local, title, completed, template_id, note")
      .eq("user_id", userId)
      .eq("type", "gym")
      .eq("draft", false)
      .order("id", { ascending: true })
      .range(from, to),
  );

  const result: SessionSets[] = [];
  for (const s of sessions) {
    const itsSets = sets
      .filter((x) => x.session_id === s.id)
      .sort((a, b) =>
        a.exercise_position !== b.exercise_position
          ? a.exercise_position - b.exercise_position
          : a.set_no - b.set_no,
      );
    if (itsSets.length === 0) continue;
    result.push({
      sessionId: s.id,
      startLocal: s.start_local,
      title: s.title,
      templateId: s.template_id,
      completed: s.completed,
      note: s.note,
      sets: itsSets,
    });
  }
  return result.sort(historyOrder);
}

function joinTemplates(
  templates: TemplateRow[],
  items: TemplateItemRow[],
  exercises: ExerciseRow[],
): TemplateWithItems[] {
  const names = new Map(exercises.map((e) => [e.id, e.name]));
  return templates.map((t) => ({
    ...t,
    items: items
      .filter((i) => i.template_id === t.id)
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ ...i, exerciseName: names.get(i.exercise_id) ?? "" })),
  }));
}

export async function loadActivities(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessions: Pick<SessionRow, "id" | "type">[],
): Promise<ActivityRow[]> {
  const ids = [...new Set(sessions.filter((s) => s.type === "other").map((s) => s.id))];
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("activities").select("*").eq("user_id", userId).in("session_id", ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as ActivityRow[];
}

// All rows of a query, in pages (PostgREST cuts a response to 1000 rows)
async function readAllRows<T>(
  readPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const result: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await readPage(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    result.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) return result;
  }
}

async function readSessions(supabase: SupabaseClient<Database>, userId: string) {
  const [sessions, runs, activities, kinds] = await Promise.all([
    readAllRows((from, to) =>
      supabase.from("sport_sessions").select("*").eq("user_id", userId).eq("draft", false).order("id").range(from, to),
    ),
    readAllRows((from, to) => supabase.from("runs").select("*").eq("user_id", userId).order("session_id").range(from, to)),
    readAllRows((from, to) => supabase.from("activities").select("*").eq("user_id", userId).order("session_id").range(from, to)),
    supabase.from("activity_kinds").select("name, color, has_distance").eq("user_id", userId).order("name"),
  ]);
  if (kinds.error) throw new Error(kinds.error.message);
  const activityKinds = (kinds.data ?? []) as ActivityKindRow[];
  return { sessions, items: sessionItems(sessions, runs, activities, activityKinds), activityKinds };
}

export async function loadSportAll(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<SportItem[]> {
  return (await readSessions(supabase, userId)).items;
}

// Single source of the Sport screen: the whole history, template occurrences since plan_since (past ones without a
// session are missed workouts) and the unfinished log. `month` only picks the shown month.
export async function loadSport(
  supabase: SupabaseClient<Database>,
  userId: string,
  month: string,
  // Run stats do not use gym sets: setsHistory is empty then
  { withoutSets = false }: { withoutSets?: boolean } = {},
): Promise<SportData> {
  const profile = await loadSportProfile(supabase, userId);
  const now = new Date();
  const today = todayIso(profile.timezone, now);
  // A bad month or a future beyond MONTHS_AHEAD (each day up to the end of the grid counts template occurrences) →
  // current month
  const monthNumber = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
  const shownMonth =
    /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= "2000-01" && monthNumber(month) - monthNumber(today) <= MONTHS_AHEAD
      ? month
      : today.slice(0, 7);

  const [{ sessions, items, activityKinds }, skips, setsHistory, templatesRes, itemsRes, exercisesRes, draftsRes] =
    await Promise.all([
      readSessions(supabase, userId),
      readAllRows((from, to) =>
        supabase.from("template_skips").select("*").eq("user_id", userId).order("template_id").order("date").range(from, to),
      ),
      withoutSets ? [] : loadSetsHistory(supabase, userId),
      supabase
        .from("workout_templates")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true }),
      supabase
        .from("workout_template_items")
        .select("*")
        .eq("user_id", userId)
        .order("position", { ascending: true }),
      supabase
        .from("exercises")
        .select("*")
        .eq("user_id", userId)
        .order("name", { ascending: true }),
      supabase
        .from("sport_sessions")
        .select("id, title, start_local")
        .eq("user_id", userId)
        .eq("draft", true)
        .order("created_at", { ascending: false }),
    ]);
  // A query error must reach the error boundary of the route instead of showing an empty screen
  for (const result of [templatesRes, itemsRes, exercisesRes, draftsRes]) {
    if (result.error) throw new Error(result.error.message);
  }

  const templates = (templatesRes.data ?? []) as TemplateRow[];
  const exercises = (exercisesRes.data ?? []) as ExerciseRow[];
  const drafts = draftsRes.data ?? [];
  const filled = await sessionsWithValues(supabase, userId, drafts.map((s) => s.id));
  if (!filled) throw new Error("Nie udało się wczytać niedokończonego wpisu.");
  const draft = drafts.find((s) => filled.has(s.id));
  const gridEnd = monthGrid(shownMonth, profile.weekStart)[5][6];
  const inTwoWeeks = addDays(today, 14);
  const oldestPlan = templates.map((t) => t.plan_since).sort()[0] ?? today;

  return {
    today,
    nowMin: minutesNow(profile.timezone, now),
    month: shownMonth,
    profile,
    items: [
      ...items,
      ...templateOccurrences(
        templates,
        itemsRes.data ?? [],
        skips,
        sessions,
        oldestPlan,
        gridEnd > inTwoWeeks ? gridEnd : inTwoWeeks,
      ),
    ].sort((a, b) =>
      a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin,
    ),
    exercises,
    setsHistory,
    templates: joinTemplates(
      templates,
      (itemsRes.data ?? []) as TemplateItemRow[],
      exercises,
    ),
    activityKinds,
    draft: draft ? { id: draft.id, title: draft.title, date: draft.start_local.slice(0, 10) } : null,
  };
}

// null when the session does not exist, belongs to someone else or is a run
export async function loadWorkout(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessionId: string,
): Promise<WorkoutData | null> {
  // A value that is not a uuid would give a database error instead of a 404
  if (!idSchema.safeParse(sessionId).success) return null;

  const profile = await loadSportProfile(supabase, userId);
  const { data: session, error } = await supabase
    .from("sport_sessions")
    .select("*")
    .eq("user_id", userId)
    .eq("id", sessionId)
    .eq("type", "gym")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!session) return null;

  const [setsRes, exercisesRes] = await Promise.all([
    supabase
      .from("gym_sets")
      .select("*")
      .eq("user_id", userId)
      .eq("session_id", sessionId)
      .order("exercise_position", { ascending: true })
      .order("set_no", { ascending: true }),
    supabase
      .from("exercises")
      .select("*")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
  ]);
  for (const result of [setsRes, exercisesRes]) {
    if (result.error) throw new Error(result.error.message);
  }
  const sets = (setsRes.data ?? []) as GymSetRow[];
  const history = await loadSetsHistory(supabase, userId);
  // The open draft joins the history, so that previous sets and records count while logging
  if (session.draft && sets.length > 0) {
    history.push({
      sessionId: session.id,
      startLocal: session.start_local,
      title: session.title,
      templateId: session.template_id,
      completed: session.completed,
      sets,
    });
    history.sort(historyOrder);
  }

  const { data: templates, error: templatesError } = await supabase
    .from("workout_templates")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (templatesError) throw new Error(templatesError.message);
  let templateItems: TemplateItemRow[] = [];
  if (session.template_id) {
    const { data: items, error: itemsError } = await supabase
      .from("workout_template_items")
      .select("*")
      .eq("user_id", userId)
      .eq("template_id", session.template_id)
      .order("position", { ascending: true });
    if (itemsError) throw new Error(itemsError.message);
    templateItems = (items ?? []) as TemplateItemRow[];
  }

  // The status comes from sportStatus, so missed ones are left out
  const today = todayIso(profile.timezone);
  const template = (templates ?? []).find((t) => t.id === session.template_id) as TemplateRow | undefined;
  let next: SportItem | null = null;
  if (session.completed && template) {
    const [skippedRes, sessionsRes] = await Promise.all([
      supabase.from("template_skips").select("*").eq("user_id", userId).eq("template_id", template.id).gte("date", today),
      // Planned from today or with a plan day from today (a moved session takes its plan day)
      readAllRows((from, to) =>
        supabase
          .from("sport_sessions")
          .select("*")
          .eq("user_id", userId)
          .eq("template_id", template.id)
          .eq("draft", false)
          .or(`template_date.gte.${today},start_local.gte.${today}T00:00:00`)
          .order("id", { ascending: true })
          .range(from, to),
      ),
    ]);
    if (skippedRes.error) throw new Error(skippedRes.error.message);
    const templateSessions = sessionsRes as SessionRow[];
    const clock = { today, nowMin: minutesNow(profile.timezone) };
    next =
      [
        ...sessionItems(
          templateSessions.filter((s) => !s.completed && !s.draft),
          [],
        ),
        ...templateOccurrences([template], templateItems, (skippedRes.data ?? []) as SkipRow[], templateSessions, today, addDays(today, 13)),
      ]
        .filter((i) => i.date <= addDays(today, 13) && sportStatus(i, clock) === "planned")
        .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin))[0] ?? null;
  }

  return {
    today,
    profile,
    session: session as SessionRow,
    templateName: template?.name ?? null,
    templates: (templates ?? []).map((t) => ({ id: t.id, name: t.name })),
    sets,
    exercises: (exercisesRes.data ?? []) as ExerciseRow[],
    history,
    templateItems,
    next,
  };
}

export async function loadTemplates(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<TemplatesData> {
  const profile = await loadSportProfile(supabase, userId);
  const [templatesRes, itemsRes, exercisesRes] = await Promise.all([
    supabase
      .from("workout_templates")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("workout_template_items")
      .select("*")
      .eq("user_id", userId)
      .order("position", { ascending: true }),
    supabase
      .from("exercises")
      .select("*")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
  ]);
  for (const result of [templatesRes, itemsRes, exercisesRes]) {
    if (result.error) throw new Error(result.error.message);
  }
  const exercises = (exercisesRes.data ?? []) as ExerciseRow[];
  return {
    today: todayIso(profile.timezone),
    profile,
    templates: joinTemplates(
      (templatesRes.data ?? []) as TemplateRow[],
      (itemsRes.data ?? []) as TemplateItemRow[],
      exercises,
    ),
    exercises,
  };
}

// null when it does not exist or belongs to someone else
export async function loadTemplate(
  supabase: SupabaseClient<Database>,
  userId: string,
  id: string,
): Promise<TemplateData | null> {
  if (!idSchema.safeParse(id).success) return null;

  const profile = await loadSportProfile(supabase, userId);
  const { data: templateRow, error } = await supabase
    .from("workout_templates")
    .select("*")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!templateRow) return null;

  const [itemsRes, exercisesRes] = await Promise.all([
    supabase
      .from("workout_template_items")
      .select("*")
      .eq("user_id", userId)
      .eq("template_id", id)
      .order("position", { ascending: true }),
    supabase
      .from("exercises")
      .select("*")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
  ]);
  for (const result of [itemsRes, exercisesRes]) {
    if (result.error) throw new Error(result.error.message);
  }
  const exercises = (exercisesRes.data ?? []) as ExerciseRow[];
  const [template] = joinTemplates(
    [templateRow as TemplateRow],
    (itemsRes.data ?? []) as TemplateItemRow[],
    exercises,
  );
  return { today: todayIso(profile.timezone), profile, template, exercises, used: await loadUsedExercises(supabase, userId, exercises) };
}

// Custom exercises with at least one completed set: their measurement cannot be changed any more (never for built-in
// ones)
export async function loadUsedExercises(supabase: SupabaseClient<Database>, userId: string, exercises: ExerciseRow[]): Promise<string[]> {
  const own = exercises.filter((e) => !isLibrary(e)).map((e) => e.id);
  if (own.length === 0) return [];
  const sets = await readAllRows((from, to) =>
    supabase.from("gym_sets").select("exercise_id").eq("user_id", userId).eq("done", true).in("exercise_id", own).order("id").range(from, to),
  );
  return [...new Set(sets.map((s) => s.exercise_id))];
}

export async function loadExercises(supabase: SupabaseClient<Database>, userId: string): Promise<ExercisesData> {
  const [data, setsHistory, draftsRes] = await Promise.all([
    loadTemplates(supabase, userId),
    loadSetsHistory(supabase, userId),
    supabase.from("sport_sessions").select("id").eq("user_id", userId).eq("draft", true),
  ]);
  if (draftsRes.error) throw new Error(draftsRes.error.message);
  const drafts = (draftsRes.data ?? []).map((s) => s.id);
  const draftSets = drafts.length
    ? await readAllRows((from, to) => supabase.from("gym_sets").select("exercise_id, done").eq("user_id", userId).in("session_id", drafts).order("id").range(from, to))
    : [];
  return { ...data, setsHistory, draftSets };
}

// null when it does not exist or belongs to someone else
export async function loadExercise(
  supabase: SupabaseClient<Database>,
  userId: string,
  id: string,
): Promise<ExerciseData | null> {
  if (!idSchema.safeParse(id).success) return null;

  const profile = await loadSportProfile(supabase, userId);
  const { data: exercise, error } = await supabase
    .from("exercises")
    .select("*")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!exercise) return null;

  // The last used template wins among several (never used goes last), then the name
  const { data: items, error: itemsError } = await supabase
    .from("workout_template_items")
    .select("template_id, reps_text")
    .eq("user_id", userId)
    .eq("exercise_id", id);
  if (itemsError) throw new Error(itemsError.message);
  let templateName: string | null = null;
  let templateId: string | null = null;
  let repsText: string | null = null;
  let templatesWithExercise: TemplateRow[] = [];
  const templateIds = [...new Set((items ?? []).map((p) => p.template_id))];
  if (templateIds.length > 0) {
    const { data: templates, error: templatesError } = await supabase
      .from("workout_templates")
      .select("*")
      .eq("user_id", userId)
      .in("id", templateIds);
    if (templatesError) throw new Error(templatesError.message);
    templatesWithExercise = (templates ?? []) as TemplateRow[];
    let best: TemplateRow | null = null;
    for (const t of templatesWithExercise) {
      const newer =
        best === null ||
        (t.last_used_at ?? "") > (best.last_used_at ?? "") ||
        ((t.last_used_at ?? "") === (best.last_used_at ?? "") &&
          t.name < best.name);
      if (newer) best = t;
    }
    templateName = best?.name ?? null;
    templateId = best?.id ?? null;
    repsText = (items ?? []).find((p) => p.template_id === best?.id)?.reps_text ?? null;
  }

  const today = todayIso(profile.timezone);
  const history = await loadSetsHistory(supabase, userId, [id]);

  // The status comes from sportStatus, so missed, skipped and "to confirm" ones drop out; the history has no drafts
  const untilDay = addDays(today, 13);
  const clock = { today, nowMin: minutesNow(profile.timezone) };
  const plannedIds = history.filter((h) => !h.completed && h.startLocal.slice(0, 10) >= today).map((h) => h.sessionId);
  let plannedRows: SessionRow[] = [];
  if (plannedIds.length > 0) {
    const { data, error: sessionError } = await supabase
      .from("sport_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("draft", false)
      .in("id", plannedIds);
    if (sessionError) throw new Error(sessionError.message);
    plannedRows = (data ?? []) as SessionRow[];
  }
  const planned: SportItem[] = sessionItems(
    plannedRows.filter((s) => !s.completed && !s.draft),
    [],
  );
  if (templatesWithExercise.length > 0) {
    const ids = templatesWithExercise.map((t) => t.id);
    const [skipped, sessions, allItems] = await Promise.all([
      supabase.from("template_skips").select("*").eq("user_id", userId).in("template_id", ids).gte("date", today),
      supabase.from("sport_sessions").select("*").eq("user_id", userId).in("template_id", ids).gte("template_date", today),
      supabase.from("workout_template_items").select("template_id, sets_count, rest_s").eq("user_id", userId).in("template_id", ids),
    ]);
    if (skipped.error) throw new Error(skipped.error.message);
    if (sessions.error) throw new Error(sessions.error.message);
    if (allItems.error) throw new Error(allItems.error.message);
    planned.push(
      ...templateOccurrences(
        templatesWithExercise,
        allItems.data ?? [],
        (skipped.data ?? []) as SkipRow[],
        (sessions.data ?? []) as SessionRow[],
        today,
        untilDay,
      ),
    );
  }
  const following = planned
    .filter((i) => i.date <= untilDay && ["planned", "live"].includes(sportStatus(i, clock)))
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin));

  return {
    today,
    profile,
    exercise: exercise as ExerciseRow,
    history,
    templateName,
    templateId,
    repsText,
    next: following[0] ?? null,
    nextLive: following[0] ? sportStatus(following[0], clock) === "live" : false,
  };
}
