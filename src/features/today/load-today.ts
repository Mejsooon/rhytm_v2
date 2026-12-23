// Data of the Today screen, loaded in one server call.
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import {
  loadCalendar,
  minutesNow,
  type CalendarData,
  type CategoryRow,
} from "@/features/calendar/load-calendar";
import {
  expandOccurrences,
  type BlockRow,
  type Occurrence,
} from "@/features/calendar/occurrences";
import { loadCalendarSettings } from "@/features/calendar/settings";
import { addDays } from "@/features/calendar/view-range";
import { loadMealsToConfirm, type MealToConfirm } from "@/features/food/load-food";
import {
  checkedQty,
  loadChecks,
  loadProgress,
  mapHabits,
  mapSleepLogs,
  type HabitQty,
} from "@/features/habits/load-habits";
import type { Checks, Habit } from "@/features/habits/model";
import type { SleepLog } from "@/features/habits/sleep";
import { CURRENCY_SYMBOLS } from "@/features/money/model";
import { MODULE_KEYS } from "@/features/modules/model";
import { loadSubscriptions, type Subscription } from "@/features/money/subscriptions";
import type { ActivityKindRow } from "@/features/sport/activities";
import type { SportItem } from "@/features/sport/model";
import type { TaskRow } from "@/features/tasks/model";
import { loadTodayTrip, type TodayTripData } from "@/features/travel/load-travel";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { firstStepsDone, type FirstStepsState } from "./first-steps-model";
import type { BlockStatusRow, MissReason } from "./status-model";
import {
  monthBounds,
  weekStart,
} from "./model";

type HabitRow = Database["public"]["Tables"]["habits"]["Row"];
type ScheduleRow = Database["public"]["Tables"]["habit_schedules"]["Row"];
type SleepRow = Database["public"]["Tables"]["sleep_logs"]["Row"];

const DEFAULT_SLEEP_GOAL_MIN = 480;
const DEFAULT_KM_GOAL = 25;
const DEFAULT_WORKOUTS_GOAL = 3;

export type TodayData = {
  trip: TodayTripData | null;
  profile: {
    // Time zone of this screen: the destination's during a trip
    timezone: string;
    weekStart: "mon" | "sun";
    clock: "24" | "12";
    currency: string;
    displayName: string | null;
    avatarPath: string | null;
    sleepGoalMin: number;
    kmGoalOn: boolean;
    weeklyKmGoal: number;
    workoutsGoalOn: boolean;
    weeklyWorkoutsGoal: number;
    weightKg: number | null;
    sleepBedtime: string;
    confirmAsk: boolean;
    eveningSummary: boolean;
    eveningSummaryMin: number;
    autoRoutines: boolean;
  };
  templates: { id: string; name: string }[];
  activityKinds: ActivityKindRow[];
  firstSteps: { hidden: boolean; done: FirstStepsState };
  hasStats: boolean;
  today: IsoDate;
  nowMin: number;
  weekStartDate: IsoDate;
  // Blocks of the week (the edit dialog needs the series start date)
  blocks: BlockRow[];
  occurrencesToday: Occurrence[];
  categories: CategoryRow[];
  // Projects to choose in the block dialog and the project of each linked block (by block id), without Trash; the /dzis
  // page adds them
  projects: CalendarData["projects"];
  blockProjects: CalendarData["blockProjects"];
  projectCategoryId?: CalendarData["projectCategoryId"];
  projectTasks?: CalendarData["projectTasks"];
  tasks: TaskRow[];
  // The task progress of occurrences is added by dayBlocksFrom from the (optimistic) tasks
  occurrences: Occurrence[];
  // Occurrence statuses of the data window (by original date) and the history boundary: older occurrences have a
  // derived status
  statuses: BlockStatusRow[];
  statusSince: IsoDate;
  habits: Habit[];
  checks: Checks;
  // Partial amounts of today and yesterday, and the minutes of checked days
  progress?: HabitQty[];
  sleepLogs: SleepLog[];
  sportItems: SportItem[];
  // Subscriptions that renew today or tomorrow, the nearest first; hasAny = there is a subscription at all. null = nothing
  // to show: the module or the setting is off, or the read failed
  renewals: { due: Subscription[]; hasAny: boolean } | null;
  // Today's meals not checked yet; the screen shows them only in the evening
  meals: MealToConfirm[];
};

export async function loadToday(
  supabase: SupabaseClient<Database>,
  userId: string,
  now: Date = new Date(),
): Promise<Omit<TodayData, "projects" | "blockProjects">> {
  // The profile goes first: the time zone and week start set the ranges of the other queries
  const profileRes = supabase
    .from("profiles")
    .select(
      "timezone, week_start, clock, currency, display_name, avatar_path, sleep_goal_min, km_goal_on, weekly_km_goal, workouts_goal_on, weekly_workouts_goal, weight_kg, first_steps, first_steps_hidden, block_status_since, sleep_bedtime, today_show_renewals, modules, health_consent",
    )
    .eq("user_id", userId)
    .maybeSingle();
  // The trip goes with the profile, because the screen's time zone depends on it. Its error hides only the card
  const [{ data: p, error }, todayTrip] = await Promise.all([
    profileRes,
    loadTodayTrip(supabase, userId, now).catch((e) => {
      console.error("Dziś: nie udało się wczytać wyjazdu", e);
      return null;
    }),
  ]);
  if (error) throw new Error(error.message);
  // A module removed from the account does not show on Today
  const modules = p?.modules ?? MODULE_KEYS;
  const trip = modules.includes("podroze") ? todayTrip : null;

  const timezone = trip?.trip.away ? trip.trip.timezone : safeTimezone(p?.timezone);
  const firstWeekday: "mon" | "sun" = p?.week_start === "sun" ? "sun" : "mon";
  const profile = {
    timezone,
    weekStart: firstWeekday,
    clock: p?.clock === "12" ? "12" : "24",
    currency: CURRENCY_SYMBOLS[p?.currency ?? "PLN"] ?? "zł",
    displayName: p?.display_name ?? null,
    avatarPath: p?.avatar_path ?? null,
    sleepGoalMin: p?.sleep_goal_min ?? DEFAULT_SLEEP_GOAL_MIN,
    kmGoalOn: p?.km_goal_on ?? false,
    weeklyKmGoal: p?.weekly_km_goal ?? DEFAULT_KM_GOAL,
    workoutsGoalOn: p?.workouts_goal_on ?? false,
    weeklyWorkoutsGoal: p?.weekly_workouts_goal ?? DEFAULT_WORKOUTS_GOAL,
    weightKg: p?.weight_kg ?? null,
    sleepBedtime: (p?.sleep_bedtime ?? "23:00").slice(0, 5),
  } satisfies Omit<TodayData["profile"], "confirmAsk" | "eveningSummary" | "eveningSummaryMin" | "autoRoutines">;

  const today = todayIso(timezone, now);
  const nowMin = minutesNow(timezone, now);
  const weekStartDate = weekStart(today, firstWeekday);
  const weekEnd = addDays(weekStartDate, 6);
  // The data window starts at the previous month (or week, if earlier), because the week and month are compared with
  // the previous period
  const month = monthBounds(today);
  const previousMonth = monthBounds(addDays(month.from, -1));
  const previousWeek = addDays(weekStartDate, -7);
  const windowStart = previousWeek < previousMonth.from ? previousWeek : previousMonth.from;
  // At least 7 days ahead: the free slots suggested for a block have to know those days
  const windowEnd = [weekEnd, month.to, addDays(today, 6)].sort()[2];

  const [
    calendar,
    habitsRes,
    schedulesRes,
    linksRes,
    checkRows,
    sleepRes,
    templatesRes,
    kindsRes,
    progress,
    statusesRes,
    confirmSettings,
    subscriptions,
    meals,
  ] = await Promise.all([
    loadCalendar(
      supabase,
      userId,
      { from: windowStart, to: windowEnd },
      {
        timezone,
        weekStart: firstWeekday,
        clock: profile.clock,
        currency: profile.currency,
      },
      today,
      { allWorkouts: true },
    ),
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
    // The whole check history (pages of 1000): a habit streak goes back without a limit
    loadChecks(supabase, userId, {}),
    supabase
      .from("sleep_logs")
      .select("*")
      .eq("user_id", userId)
      // 60 days, as in Habits: the sleep dialog from the menu has to find an older entry, or it would overwrite it
      .gte("date", addDays(today, -60))
      .lte("date", weekEnd)
      .order("date", { ascending: true }),
    supabase
      .from("workout_templates")
      .select("id, name")
      .eq("user_id", userId)
      .order("name"),
    supabase
      .from("activity_kinds")
      .select("name, color, has_distance")
      .eq("user_id", userId)
      .order("name"),
    // Yesterday too: a habit of yesterday's block is checked for yesterday
    loadProgress(supabase, userId, { from: addDays(today, -1), to: today }),
    // Newest first, so that a limit keeps the latest weeks. shortcut: no paging, PostgREST returns at most 1000 rows
    // (about 13 decisions a day for 2.5 months); with such use read in pages like loadChecks
    supabase
      .from("block_statuses")
      .select("block_id, occurrence_date, status, reason, moves, moved_at, decided_at")
      .eq("user_id", userId)
      .gte("occurrence_date", windowStart)
      .lte("occurrence_date", windowEnd)
      .order("occurrence_date", { ascending: false }),
    // Apart from the profile: without the migration (deploy before it) this gives defaults instead of a screen error
    loadCalendarSettings(supabase, userId),
    // A read error hides only the button, not the whole screen
    p?.today_show_renewals === false || !modules.includes("pieniadze") ? null : loadSubscriptions(supabase, userId, today, timezone).catch(() => null),
    // A Food error hides only the meals
    modules.includes("odzywianie")
      ? loadMealsToConfirm(supabase, userId, today).catch((e) => {
          console.error("Dziś: nie udało się wczytać posiłków", e);
          return [];
        })
      : [],
  ]);

  // A query error has to reach the route's error boundary instead of showing an empty screen
  for (const result of [habitsRes, schedulesRes, linksRes, sleepRes, templatesRes, kindsRes, statusesRes]) {
    if (result.error) throw new Error(result.error.message);
  }

  const countOf = (table: "blocks" | "sleep_logs" | "push_subscriptions") =>
    supabase.from(table).select("user_id", { count: "exact", head: true }).eq("user_id", userId);
  const countResults = await Promise.all([
    countOf("blocks"),
    // An unsaved gym log is not a workout yet
    supabase.from("sport_sessions").select("user_id", { count: "exact", head: true }).eq("user_id", userId).eq("draft", false),
    countOf("sleep_logs"),
    countOf("push_subscriptions"),
  ]);
  for (const result of countResults) {
    if (result.error) throw new Error(result.error.message);
  }
  const [hasBlocks, hasWorkouts, hasNights, push] = countResults.map((r) => (r.count ?? 0) > 0);
  const hasHabits = (habitsRes.data ?? []).length > 0;

  const renewals =
    subscriptions && !subscriptions.hidden
      ? {
          due: subscriptions.subs
            .filter((s) => s.active && s.remind && s.price !== null && s.days !== null && s.days <= 1)
            .sort((a, b) => a.days! - b.days!),
          hasAny: subscriptions.subs.length > 0,
        }
      : null;

  const tasks = calendar.tasks;

  const checks: Checks = new Map();
  for (const c of checkRows) {
    const dates = checks.get(c.habitId) ?? new Set<IsoDate>();
    dates.add(c.date);
    checks.set(c.habitId, dates);
  }

  const habits = mapHabits(
    (habitsRes.data ?? []) as HabitRow[],
    (schedulesRes.data ?? []) as ScheduleRow[],
    linksRes.data ?? [],
  );
  const yesterday = addDays(today, -1);

  const steps = firstStepsDone(p?.first_steps, {
    blok: hasBlocks,
    nawyk: hasHabits,
    sen: hasNights,
    trening: hasWorkouts,
    push,
  });
  if (p?.health_consent === false) {
    delete steps.sen;
    delete steps.trening;
  }

  return {
    trip,
    firstSteps: {
      hidden: p?.first_steps_hidden ?? false,
      done: steps,
    },
    hasStats:
      hasWorkouts ||
      hasNights ||
      checkRows.length > 0 ||
      (statusesRes.data ?? []).some((row) => row.status !== null) ||
      // Blocks from before today: the account is in use even if nobody confirmed anything
      calendar.blocks.some((b) => b.start_local.slice(0, 10) < today),
    profile: {
      ...profile,
      confirmAsk: confirmSettings.confirmAsk,
      eveningSummary: confirmSettings.eveningSummary,
      eveningSummaryMin: confirmSettings.eveningSummaryMin,
      autoRoutines: confirmSettings.autoRoutines,
    },
    progress: [...checkedQty(checkRows.filter((c) => c.date >= yesterday), habits), ...progress],
    templates: templatesRes.data ?? [],
    activityKinds: kindsRes.data ?? [],
    today,
    nowMin,
    weekStartDate,
    blocks: calendar.blocks,
    occurrencesToday: expandOccurrences(
      calendar.blocks,
      calendar.exceptions,
      today,
      today,
    ),
    categories: calendar.categories,
    tasks,
    occurrences: expandOccurrences(
      calendar.blocks,
      calendar.exceptions,
      windowStart,
      windowEnd,
    ),
    habits,
    checks,
    sleepLogs: mapSleepLogs((sleepRes.data ?? []) as SleepRow[]),
    sportItems: calendar.sport,
    meals,
    renewals,
    statuses: (statusesRes.data ?? []).map((row) => ({
      blockId: row.block_id,
      date: row.occurrence_date,
      // Checks in the database guard the values
      status: row.status as BlockStatusRow["status"],
      reason: row.reason as MissReason | null,
      moves: row.moves,
      movedAt: row.moved_at,
      decidedAt: row.decided_at,
    })),
    // The boundary is the UTC date of the migration or of the profile's creation; no profile → everything up to today
    // is derived
    statusSince: p?.block_status_since ?? today,
  };
}
