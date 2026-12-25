import type { SupabaseClient } from "@supabase/supabase-js";
import type { IsoDate } from "@/components/controls/calendar-math";
import { todayIso } from "@/components/controls/calendar-math";
import { minutesNow, type CategoryRow } from "@/features/calendar/load-calendar";
import type { BlockRow } from "@/features/calendar/occurrences";
import { addDays, FIRST_DAY } from "@/features/calendar/view-range";
import { idSchema } from "@/features/calendar/schemas";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { activeSeries, type BlockSeries } from "./block-items";
import {
  archivedSince,
  isMinutes,
  type Checks,
  type Habit,
  type HabitColorKey,
  type HabitIconKey,
  type ScheduleType,
  type ScheduleVersion,
} from "./model";
import type { SleepLog } from "./sleep";

type HabitRow = Database["public"]["Tables"]["habits"]["Row"];
type ScheduleRow = Database["public"]["Tables"]["habit_schedules"]["Row"];
type LinkRow = Pick<
  Database["public"]["Tables"]["habit_blocks"]["Row"],
  "habit_id" | "block_id" | "valid_from" | "valid_to"
>;
type SleepRow = Database["public"]["Tables"]["sleep_logs"]["Row"];

export type HabitQty = { habitId: string; date: IsoDate; qty: number };

export type HabitsPageData = {
  today: IsoDate;
  // The minute of the day in the profile time zone; the dashboard clock starts from it
  nowMin: number;
  timezone: string;
  weekStart: "mon" | "sun";
  clock: "24" | "12";
  sleepGoalMin: number;
  habits: Habit[];
  checks: Array<{ habitId: string; date: IsoDate }>;
  sleepLogs: SleepLog[];
  // 'HH:MM'
  sleepBedtime?: string;
  // The list: last 7 days; the details: the whole history of the habit
  progress: HabitQty[];
  series: BlockSeries[];
  habitPushOn: boolean;
  // All active habits shown on today, also on the detail screen (limit TODAY_LIMIT)
  todayCount: number;
};

export type HabitDetailData = HabitsPageData & {
  notes: { id: string; date: IsoDate; text: string }[];
};

const DEFAULT_SLEEP_GOAL_MIN = 480;

// Versions and links always in ascending date order (the model relies on it). Without `linkRows` habits have empty
// `links`.
export function mapHabits(
  habitRows: HabitRow[],
  scheduleRows: ScheduleRow[],
  linkRows: LinkRow[] = [],
): Habit[] {
  return habitRows.map((h) => {
    const schedules: ScheduleVersion[] = scheduleRows
      .filter((s) => s.habit_id === h.id)
      .map((s) => ({
        // The streaks go day by day down to the first version
        validFrom: s.valid_from < FIRST_DAY ? FIRST_DAY : s.valid_from,
        type: s.schedule_type as ScheduleType,
        weekdays: s.weekdays ?? [],
        timesPerWeek: s.times_per_week,
      }))
      .sort((a, b) =>
        a.validFrom < b.validFrom ? -1 : a.validFrom > b.validFrom ? 1 : 0,
      );
    return {
      id: h.id,
      name: h.name,
      // a time column comes back as 'HH:MM:SS'
      remindAt: h.remind_at ? h.remind_at.slice(0, 5) : null,
      showOnToday: h.show_on_today,
      createdAt: h.created_at ?? "",
      schedules,
      goalQty: h.goal_qty == null ? null : Number(h.goal_qty),
      goalUnit: h.goal_unit ?? null,
      countsReading: h.counts_reading ?? false,
      pinned: h.pinned ?? false,
      // Database checks guard the values
      icon: h.icon as HabitIconKey,
      color: h.color as HabitColorKey,
      links: linkRows
        .filter((l) => l.habit_id === h.id)
        .map((l) => ({
          blockId: l.block_id,
          from: l.valid_from,
          to: l.valid_to,
        }))
        .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0)),
    };
  });
}

export function mapSleepLogs(rows: SleepRow[]): SleepLog[] {
  return rows.map((r) => ({
    date: r.date,
    sleptAt: r.slept_at.slice(0, 5),
    wokeAt: r.woke_at.slice(0, 5),
    feeling: r.feeling,
    tags: r.tags ?? [],
    note: r.note,
    wakeups: r.wakeups,
  }));
}

async function loadProfile(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase
    .from("profiles")
    .select("timezone, week_start, clock, sleep_goal_min, sleep_bedtime")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const timezone = safeTimezone(data?.timezone);
  return {
    timezone,
    today: todayIso(timezone),
    nowMin: minutesNow(timezone),
    weekStart: (data?.week_start === "sun" ? "sun" : "mon") as "mon" | "sun",
    clock: (data?.clock === "12" ? "12" : "24") as "12" | "24",
    sleepGoalMin: data?.sleep_goal_min ?? DEFAULT_SLEEP_GOAL_MIN,
    sleepBedtime: (data?.sleep_bedtime ?? "23:00").slice(0, 5),
  };
}

async function loadSeriesAndPush(
  supabase: SupabaseClient<Database>,
  userId: string,
  today: IsoDate,
): Promise<{ series: BlockSeries[]; habitPushOn: boolean }> {
  const [blocksRes, categoriesRes, notificationsRes] = await Promise.all([
    supabase
      .from("blocks")
      .select("*")
      .eq("user_id", userId)
      .not("recurrence", "is", null),
    supabase.from("categories").select("*").eq("user_id", userId),
    supabase
      .from("notification_settings")
      .select("habits_enabled")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  for (const result of [blocksRes, categoriesRes, notificationsRes]) {
    if (result.error) throw new Error(result.error.message);
  }
  return {
    series: activeSeries(
      (blocksRes.data ?? []) as BlockRow[],
      (categoriesRes.data ?? []) as CategoryRow[],
      today,
    ),
    // No settings row = the column default
    habitPushOn: notificationsRes.data?.habits_enabled ?? false,
  };
}

const PAGE_SIZE = 1000;

// `minutes` with a goal in minutes; may be more than the goal
export type CheckedDay = { habitId: string; date: IsoDate; minutes?: number };

// Without a filter the whole history (PostgREST cuts a response to 1000 rows, so it is read in pages)
export async function loadChecks(
  supabase: SupabaseClient<Database>,
  userId: string,
  filter: { habitIds?: string[]; from?: IsoDate; to?: IsoDate },
): Promise<CheckedDay[]> {
  const result: CheckedDay[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    let query = supabase
      .from("habit_checks")
      .select("habit_id, date, minutes")
      .eq("user_id", userId);
    if (filter.habitIds) query = query.in("habit_id", filter.habitIds);
    if (filter.from) query = query.gte("date", filter.from);
    if (filter.to) query = query.lte("date", filter.to);
    // A stable order, so that the pages do not overlap
    const { data, error } = await query
      .order("date", { ascending: true })
      .order("habit_id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    for (const c of data ?? [])
      result.push({ habitId: c.habit_id, date: c.date, ...(c.minutes && { minutes: Number(c.minutes) }) });
    if ((data ?? []).length < PAGE_SIZE) break;
  }
  return result;
}

// Minutes of checked days as amounts: the popover shows 45, not the goal of 20. A habit that changed its unit drops
// out. They stand before partial amounts, because an interrupted save may leave both rows in the database and the
// screens take the first.
export function checkedQty(checks: CheckedDay[], habits: Habit[]): HabitQty[] {
  const minuteHabits = new Set(habits.filter((h) => isMinutes(h.goalUnit ?? null)).map((h) => h.id));
  return checks.flatMap((c) => (c.minutes && minuteHabits.has(c.habitId) ? [{ habitId: c.habitId, date: c.date, qty: c.minutes }] : []));
}

export async function loadProgress(
  supabase: SupabaseClient<Database>,
  userId: string,
  filter: { from: IsoDate; to: IsoDate } | { habitId: string },
): Promise<HabitQty[]> {
  const result: HabitQty[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const query = supabase
      .from("habit_progress")
      .select("habit_id, date, qty")
      .eq("user_id", userId);
    const { data, error } = await (
      "habitId" in filter
        ? query.eq("habit_id", filter.habitId)
        : query.gte("date", filter.from).lte("date", filter.to)
    )
      .order("date", { ascending: true })
      .order("habit_id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    for (const row of data ?? [])
      result.push({ habitId: row.habit_id, date: row.date, qty: Number(row.qty) });
    if ((data ?? []).length < PAGE_SIZE) break;
  }
  return result;
}

export type HabitNoteRow = { id: string; habitId: string; date: IsoDate; text: string };

// Notes of all habits, newest first
export async function loadHabitNotes(supabase: SupabaseClient<Database>, userId: string): Promise<HabitNoteRow[]> {
  const result: HabitNoteRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("habit_notes")
      .select("id, habit_id, date, text")
      .eq("user_id", userId)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    for (const { habit_id, ...note } of data) result.push({ ...note, habitId: habit_id });
    if (data.length < PAGE_SIZE) return result;
  }
}

export type BlockHabits = {
  habits: Habit[];
  checks: Checks;
  progress: HabitQty[];
};

export async function loadBlockHabits(
  supabase: SupabaseClient<Database>,
  userId: string,
  range: { from: IsoDate; to: IsoDate },
): Promise<BlockHabits> {
  const linksRes = await supabase
    .from("habit_blocks")
    .select("*")
    .eq("user_id", userId);
  if (linksRes.error) throw new Error(linksRes.error.message);
  const linkRows = linksRes.data ?? [];
  const ids = [...new Set(linkRows.map((l) => l.habit_id))];
  if (ids.length === 0) return { habits: [], checks: new Map(), progress: [] };

  const [habitsRes, versionsRes, checkRows, progress] = await Promise.all([
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .in("id", ids)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("habit_schedules")
      .select("*")
      .eq("user_id", userId)
      .in("habit_id", ids),
    // An X per week goal needs whole weeks: 6 extra days are enough for any week start
    loadChecks(supabase, userId, {
      habitIds: ids,
      from: addDays(range.from, -6),
      to: addDays(range.to, 6),
    }),
    loadProgress(supabase, userId, range),
  ]);
  for (const result of [habitsRes, versionsRes]) {
    if (result.error) throw new Error(result.error.message);
  }

  const checks: Checks = new Map();
  for (const c of checkRows) {
    const dates = checks.get(c.habitId) ?? new Set<IsoDate>();
    dates.add(c.date);
    checks.set(c.habitId, dates);
  }
  const habits = mapHabits(habitsRes.data ?? [], versionsRes.data ?? [], linkRows);
  return {
    habits,
    checks,
    progress: [...checkedQty(checkRows, habits), ...progress],
  };
}

// The whole history of checks is needed so that streaks on the list match the detail page.
export async function loadHabitsPage(
  supabase: SupabaseClient<Database>,
  userId: string,
  // As many days as can be clicked in the table; the phone also shows the amounts of older ones
  progressFrom?: IsoDate,
): Promise<HabitsPageData> {
  const profile = await loadProfile(supabase, userId);
  const sleepFrom = addDays(profile.today, -60);
  const weekFrom = progressFrom ?? addDays(profile.today, -6);

  const [
    habitsRes,
    versionsRes,
    linksRes,
    checkRows,
    sleepRes,
    progress,
    seriesAndPush,
  ] = await Promise.all([
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("habit_schedules")
      .select("*")
      .eq("user_id", userId)
      .order("valid_from", { ascending: true }),
    supabase.from("habit_blocks").select("*").eq("user_id", userId),
    loadChecks(supabase, userId, {}),
    supabase
      .from("sleep_logs")
      .select("*")
      .eq("user_id", userId)
      .gte("date", sleepFrom)
      .order("date", { ascending: true }),
    loadProgress(supabase, userId, { from: weekFrom, to: profile.today }),
    loadSeriesAndPush(supabase, userId, profile.today),
  ]);
  // A query error must reach the route error boundary instead of showing an empty list
  for (const result of [habitsRes, versionsRes, linksRes, sleepRes]) {
    if (result.error) throw new Error(result.error.message);
  }

  const habits = mapHabits(
    (habitsRes.data ?? []) as HabitRow[],
    (versionsRes.data ?? []) as ScheduleRow[],
    linksRes.data ?? [],
  );
  return {
    ...profile,
    ...seriesAndPush,
    habits,
    todayCount: habits.filter(
      (h) => h.showOnToday && archivedSince(h, profile.today) === null,
    ).length,
    checks: checkRows.map(({ habitId, date }) => ({ habitId, date })),
    sleepLogs: mapSleepLogs((sleepRes.data ?? []) as SleepRow[]),
    progress: [...checkedQty(checkRows.filter((c) => c.date >= weekFrom), habits), ...progress],
  };
}

// null when the habit is missing or belongs to someone else
export async function loadHabitDetail(
  supabase: SupabaseClient<Database>,
  userId: string,
  habitId: string,
): Promise<HabitDetailData | null> {
  // A non-uuid would give a database error instead of a 404
  if (!idSchema.safeParse(habitId).success) return null;

  const profile = await loadProfile(supabase, userId);
  const sleepFrom = addDays(profile.today, -60);

  const [habitRes, shownRes] = await Promise.all([
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .eq("id", habitId)
      .maybeSingle(),
    // For todayCount: the today limit counts all habits
    supabase
      .from("habits")
      .select("id")
      .eq("user_id", userId)
      .eq("show_on_today", true),
  ]);
  for (const result of [habitRes, shownRes]) {
    if (result.error) throw new Error(result.error.message);
  }
  const habitRow = habitRes.data;
  if (!habitRow) return null;
  const shownIds = (shownRes.data ?? []).map((h) => h.id);

  const [
    currentVersionsRes,
    versionsRes,
    linksRes,
    checkRows,
    notesRes,
    sleepRes,
    progress,
    seriesAndPush,
  ] = await Promise.all([
    // Newest first: cutting to 1000 rows drops only old versions
    supabase
      .from("habit_schedules")
      .select("habit_id, schedule_type")
      .eq("user_id", userId)
      .in("habit_id", shownIds)
      .lte("valid_from", profile.today)
      .order("valid_from", { ascending: false }),
    supabase
      .from("habit_schedules")
      .select("*")
      .eq("user_id", userId)
      .eq("habit_id", habitId)
      .order("valid_from", { ascending: true }),
    supabase
      .from("habit_blocks")
      .select("*")
      .eq("user_id", userId)
      .eq("habit_id", habitId),
    loadChecks(supabase, userId, { habitIds: [habitId] }),
    supabase
      .from("habit_notes")
      .select("id, date, text")
      .eq("user_id", userId)
      .eq("habit_id", habitId)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("sleep_logs")
      .select("*")
      .eq("user_id", userId)
      .gte("date", sleepFrom)
      .order("date", { ascending: true }),
    habitRow.goal_qty ? loadProgress(supabase, userId, { habitId }) : [],
    loadSeriesAndPush(supabase, userId, profile.today),
  ]);
  for (const result of [currentVersionsRes, versionsRes, linksRes, notesRes, sleepRes]) {
    if (result.error) throw new Error(result.error.message);
  }

  const currentVersions = currentVersionsRes.data ?? [];
  const habits = mapHabits([habitRow], versionsRes.data ?? [], linksRes.data ?? []);
  return {
    ...profile,
    ...seriesAndPush,
    habits,
    // Active = the version that applies today (the first on the list) is not a pause
    todayCount: shownIds.filter(
      (id) => currentVersions.find((row) => row.habit_id === id)?.schedule_type !== "paused",
    ).length,
    checks: checkRows,
    sleepLogs: mapSleepLogs((sleepRes.data ?? []) as SleepRow[]),
    notes: (notesRes.data ?? []).map((n) => ({
      id: n.id,
      date: n.date,
      text: n.text,
    })),
    progress: [...checkedQty(checkRows, habits), ...progress],
  };
}
