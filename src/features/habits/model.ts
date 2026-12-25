// Dates are 'YYYY-MM-DD' strings; days move with addDays (UTC, no DST), and strings in this format can be compared with
// plain < and >.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";

// "paused" = the archive or a break after restoring: days without a plan that do not break a streak
export type ScheduleType = "daily" | "weekdays" | "times_per_week" | "paused";

export type ScheduleVersion = {
  validFrom: IsoDate;
  type: ScheduleType;
  weekdays: number[]; // 1 = Monday … 7 = Sunday
  timesPerWeek: number | null;
};

// Keys from the database; drawings are in icons.ts, web colors in habit-icon.tsx
export type HabitIconKey =
  | "act"
  | "water"
  | "book"
  | "pill"
  | "phone"
  | "cookie"
  | "moon"
  | "leaf"
  | "pen"
  | "sun";
export type HabitColorKey =
  | "szalwia"
  | "oliwka"
  | "piasek"
  | "grafit"
  | "lupek";

// A habit as an item in a block series from `from` to `to` inclusive (null = until further notice)
export type HabitLink = { blockId: string; from: IsoDate; to: IsoDate | null };

// As many active habits as fit on the today screen
export const TODAY_LIMIT = 5;

export type Habit = {
  id: string;
  name: string;
  remindAt: string | null;
  showOnToday: boolean;
  createdAt: string;
  schedules: ScheduleVersion[]; // ascending by validFrom
  // An amount goal (2 l); both empty = done or not
  goalQty?: number | null;
  goalUnit?: string | null;
  // Minutes of this habit count as reading time in Learn (only with a goal in minutes)
  countsReading: boolean;
  pinned?: boolean;
  icon: HabitIconKey;
  color: HabitColorKey;
  links: HabitLink[]; // ascending by from, never overlapping
};

// Only such habits save minutes on a day and can count as reading
export const isMinutes = (unit: string | null) => /^min(\.|ut[ay]?)?$/i.test(unit?.trim() ?? "");

export type Checks = Map<string /* habitId */, Set<IsoDate>>;

export type DayCell = {
  date: IsoDate;
  done: number;
  planned: number;
  percent: number | null; // null = no plan or the future
};

type WeekStart = "mon" | "sun";
type Streak = { value: number; unit: "days" | "weeks" };

export function startOfWeek(date: IsoDate, weekStart: WeekStart): IsoDate {
  const weekday = weekdayOf(date); // 1 = Monday … 7 = Sunday
  const daysBack = weekStart === "mon" ? weekday - 1 : weekday % 7;
  return addDays(date, -daysBack);
}

// The greatest validFrom ≤ date
export function scheduleOn(
  habit: Habit,
  date: IsoDate,
): ScheduleVersion | null {
  let result: ScheduleVersion | null = null;
  for (const v of habit.schedules) {
    if (
      v.validFrom <= date &&
      (result === null || v.validFrom >= result.validFrom)
    ) {
      result = v;
    }
  }
  return result;
}

export function linkOn(habit: Habit, date: IsoDate): HabitLink | null {
  return (
    habit.links.find(
      (l) => l.from <= date && (l.to === null || l.to >= date),
    ) ?? null
  );
}

// The archiving day when the habit is archived today; otherwise null
export function archivedSince(habit: Habit, today: IsoDate): IsoDate | null {
  const v = scheduleOn(habit, today);
  return v?.type === "paused" ? v.validFrom : null;
}

// The last schedule from before the pause (to restore, and for the streak of an archived habit)
export function activeVersion(
  habit: Habit,
  date: IsoDate,
): ScheduleVersion | null {
  let result: ScheduleVersion | null = null;
  for (const v of habit.schedules) {
    if (v.type === "paused" || v.validFrom > date) continue;
    if (result === null || v.validFrom >= result.validFrom) result = v;
  }
  return result;
}

function pausedBetween(habit: Habit, from: IsoDate, to: IsoDate): boolean {
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (scheduleOn(habit, d)?.type === "paused") return true;
  }
  return false;
}

// X per week is never planned for a given day
export function isPlanned(habit: Habit, date: IsoDate): boolean {
  const v = scheduleOn(habit, date);
  if (v === null) return false;
  if (v.type === "daily") return true;
  if (v.type === "weekdays") return v.weekdays.includes(weekdayOf(date));
  return false;
}

export function canCheck(habit: Habit, date: IsoDate, today: IsoDate): boolean {
  if (date > today) return false;
  const v = scheduleOn(habit, date);
  if (v === null) return false;
  if (v.type === "times_per_week") return true;
  return isPlanned(habit, date);
}

// (done planned + checked X per week) / (planned + checked X per week)
export function dayStats(
  habits: Habit[],
  checks: Checks,
  date: IsoDate,
  today: IsoDate,
): DayCell {
  let done = 0;
  let planned = 0;
  for (const habit of habits) {
    const v = scheduleOn(habit, date);
    if (v === null) continue;
    const checked = checks.get(habit.id)?.has(date) ?? false;
    if (v.type === "times_per_week") {
      // X per week counts only when checked
      if (checked) {
        planned++;
        done++;
      }
    } else if (isPlanned(habit, date)) {
      planned++;
      if (checked) done++;
    }
  }
  const percent =
    date > today || planned === 0 ? null : Math.round((done / planned) * 100);
  return { date, done, planned, percent };
}

export function currentStreak(
  habit: Habit,
  checks: Checks,
  today: IsoDate,
  weekStart: WeekStart,
): Streak {
  const current = activeVersion(habit, today);
  if (current === null) return { value: 0, unit: "days" };
  const checked = checks.get(habit.id) ?? new Set<IsoDate>();

  if (current.type !== "times_per_week") {
    let value = 0;
    for (let d = today; ; d = addDays(d, -1)) {
      const v = scheduleOn(habit, d);
      if (v === null) break; // before the first validFrom
      if (v.type === "times_per_week") continue; // skip days with an X per week version
      if (!isPlanned(habit, d)) continue; // unscheduled days do not break it
      if (checked.has(d)) {
        value++;
      } else if (d === today) {
        continue; // today can still be checked, so count from yesterday
      } else {
        break;
      }
    }
    return { value, unit: "days" };
  }

  let value = 0;
  for (
    let start = startOfWeek(today, weekStart);
    ;
    start = addDays(start, -7)
  ) {
    const end = addDays(start, 6) > today ? today : addDays(start, 6);
    // a week is judged by the version at its end (the current one by today's, the same as weekProgress); the version
    // from its beginning only when there is none at the end
    const v = scheduleOn(habit, end) ?? scheduleOn(habit, start);
    if (v?.type === "paused") continue; // a pause neither counts nor breaks
    if (v === null || v.type !== "times_per_week") break; // another type breaks the streak
    let count = 0;
    for (let d = start; d <= end; d = addDays(d, 1)) {
      if (checked.has(d)) count++;
    }
    const met = count >= (v.timesPerWeek ?? 0);
    const isCurrentWeek = start === startOfWeek(today, weekStart);
    if (met) {
      value++;
    } else if (!isCurrentWeek && !pausedBetween(habit, start, end)) {
      break; // an unmet current week and a week with a pause do not break it, an earlier one does
    }
  }
  return { value, unit: "weeks" };
}

// The longest streak in the whole history, measured as in currentStreak, with its first and last day (in weeks: from
// the beginning of the first to the end of the last; of equal ones the earlier wins)
export function recordStreak(
  habit: Habit,
  checks: Checks,
  today: IsoDate,
  weekStart: WeekStart,
): Streak & { from: IsoDate; to: IsoDate } {
  const current = activeVersion(habit, today);
  if (current === null || habit.schedules.length === 0)
    return { value: 0, unit: "days", from: today, to: today };
  const checked = checks.get(habit.id) ?? new Set<IsoDate>();
  const firstDay = habit.schedules[0].validFrom;
  let max = 0;
  let run = 0;
  let runStart = today;
  let from = today;
  let to = today;

  if (current.type !== "times_per_week") {
    for (let d = firstDay; d <= today; d = addDays(d, 1)) {
      const v = scheduleOn(habit, d);
      if (v === null || v.type === "times_per_week") continue;
      if (!isPlanned(habit, d)) continue;
      if (checked.has(d)) {
        if (run === 0) runStart = d;
        run++;
        if (run > max) [max, from, to] = [run, runStart, d];
      } else if (d !== today) {
        run = 0;
      }
    }
    return { value: max, unit: "days", from, to };
  }

  const currentWeekStart = startOfWeek(today, weekStart);
  for (
    let start = startOfWeek(firstDay, weekStart);
    start <= currentWeekStart;
    start = addDays(start, 7)
  ) {
    const end = addDays(start, 6) > today ? today : addDays(start, 6);
    // the same rule as in currentStreak: the version from the end of the week
    const v = scheduleOn(habit, end) ?? scheduleOn(habit, start);
    if (v?.type === "paused") continue;
    if (v === null || v.type !== "times_per_week") {
      run = 0;
      continue;
    }
    let count = 0;
    for (let d = start; d <= end; d = addDays(d, 1)) {
      if (checked.has(d)) count++;
    }
    if (count >= (v.timesPerWeek ?? 0)) {
      if (run === 0) runStart = start < firstDay ? firstDay : start;
      run++;
      if (run > max) [max, from, to] = [run, runStart, end];
    } else if (start !== currentWeekStart && !pausedBetween(habit, start, end)) {
      run = 0;
    }
  }
  return { value: max, unit: "weeks", from, to };
}

export function longestStreak(
  habit: Habit,
  checks: Checks,
  today: IsoDate,
  weekStart: WeekStart,
): Streak {
  const { value, unit } = recordStreak(habit, checks, today, weekStart);
  return { value, unit };
}

// Checked and expected days of the last `days` days (today included) by today's schedule type; X per week expects X / 7
// a day. null = nothing was expected
export function successCounts(habit: Habit, checks: Checks, today: IsoDate, days: number): { done: number; expected: number } | null {
  const current = scheduleOn(habit, today);
  if (current === null) return null;
  const checked = checks.get(habit.id) ?? new Set<IsoDate>();

  if (current.type === "times_per_week") {
    const perWeek = current.timesPerWeek ?? 0;
    if (perWeek === 0) return null;
    // The start of the current run of X per week versions: go back from today's version while the previous one is X per
    // week too (versions are ascending by validFrom)
    let runStart = current.validFrom;
    for (let i = habit.schedules.length - 1; i >= 0; i--) {
      const version = habit.schedules[i];
      if (version.validFrom > current.validFrom) continue; // skip future versions
      if (version.type !== "times_per_week") break;
      runStart = version.validFrom;
    }
    // Days from the start of the run including today, at most `days` (days when the habit did not exist or had another
    // schedule type are no penalty)
    let windowDays = 0;
    let count = 0;
    for (let i = 0; i < days; i++) {
      const d = addDays(today, -i);
      if (d < runStart) break;
      windowDays++;
      if (checked.has(d)) count++;
    }
    const expected = (perWeek * windowDays) / 7;
    return { done: count, expected };
  }

  let planned = 0;
  let done = 0;
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i);
    if (!isPlanned(habit, d)) continue;
    planned++;
    if (checked.has(d)) done++;
  }
  return planned === 0 ? null : { done, expected: planned };
}

// In whole percent, today included
export function successRate(
  habit: Habit,
  checks: Checks,
  today: IsoDate,
  days: 7 | 30 | "all",
): number | null {
  const current = scheduleOn(habit, today);
  if (current === null) return null;
  const checked = checks.get(habit.id) ?? new Set<IsoDate>();

  if (days === "all") {
    // Every day counts by the version that applied then: a planned day as 1, X per week as X/7
    let expected = 0;
    let count = 0;
    for (let d = habit.schedules[0].validFrom; d <= today; d = addDays(d, 1)) {
      const v = scheduleOn(habit, d);
      const weekly = v?.type === "times_per_week";
      if (!weekly && !isPlanned(habit, d)) continue;
      expected += weekly ? (v.timesPerWeek ?? 0) / 7 : 1;
      if (checked.has(d)) count++;
    }
    return expected === 0 ? null : Math.min(100, Math.round((count / expected) * 100));
  }

  const counts = successCounts(habit, checks, today, days);
  return counts && Math.min(100, Math.round((counts.done / counts.expected) * 100));
}

export const successRate30 = (habit: Habit, checks: Checks, today: IsoDate) =>
  successRate(habit, checks, today, 30);

export function weekProgress(
  habit: Habit,
  checks: Checks,
  today: IsoDate,
  weekStart: WeekStart,
): { done: number; target: number } | null {
  const v = scheduleOn(habit, today);
  if (v === null || v.type !== "times_per_week") return null;
  const checked = checks.get(habit.id) ?? new Set<IsoDate>();
  let done = 0;
  for (let d = startOfWeek(today, weekStart); d <= today; d = addDays(d, 1)) {
    if (checked.has(d)) done++;
  }
  return { done, target: v.timesPerWeek ?? 0 };
}

export function heatmapWeeks(
  habits: Habit[],
  checks: Checks,
  weeks: 4 | 13 | 26 | 52,
  today: IsoDate,
  weekStart: WeekStart,
): DayCell[][] {
  const firstWeekStart = addDays(
    startOfWeek(today, weekStart),
    -7 * (weeks - 1),
  );
  const columns: DayCell[][] = [];
  for (let week = 0; week < weeks; week++) {
    const column: DayCell[] = [];
    for (let i = 0; i < 7; i++) {
      column.push(
        dayStats(habits, checks, addDays(firstWeekStart, week * 7 + i), today),
      );
    }
    columns.push(column);
  }
  return columns;
}

export function totalChecks(habitId: string, checks: Checks): number {
  return checks.get(habitId)?.size ?? 0;
}

// Checked days in the 12 weeks (84 days) before `date`, oldest first; `date` itself does not count
export function weeksBefore(checks: Checks, habitId: string, date: IsoDate): number[] {
  return Array.from({ length: 12 }, (_, week) => {
    const from = addDays(date, 7 * (week - 12));
    return Array.from({ length: 7 }, (_, i) => addDays(from, i)).filter((d) => checks.get(habitId)?.has(d)).length;
  });
}

// The first letters of the first two words (when both start with a letter and have > 2 characters), otherwise the first
// two letters
export function habitInitials(name: string): string {
  const trimmed = name.trim();
  if (trimmed === "") return "?";
  const nameWords = trimmed.split(/\s+/);
  const isWord = (word: string | undefined) => !!word && word.length > 2 && /^\p{L}/u.test(word);
  if (isWord(nameWords[0]) && isWord(nameWords[1])) return (nameWords[0][0] + nameWords[1][0]).toUpperCase();
  return trimmed.slice(0, 2).toUpperCase();
}

// missed = planned and not done (the past); future = planned today, still to do; off = outside the schedule (does not
// break a streak)
export type WeekDayState = "done" | "missed" | "off" | "future";

// The day state in the detail calendar: skip = a past planned day, neutral = a past day of X per week, future = today
// and later still to do; off = outside the plan, in a pause and before the start
export type MonthDayState = "done" | "skip" | "neutral" | "future" | "off";

export function monthDayState(habit: Habit, checks: Checks, date: IsoDate, today: IsoDate): MonthDayState {
  if (checks.get(habit.id)?.has(date)) return "done";
  const weekly = scheduleOn(habit, date)?.type === "times_per_week";
  if (!weekly && !isPlanned(habit, date)) return "off";
  if (date >= today) return "future";
  return weekly ? "neutral" : "skip";
}

export function lastSevenDays(habit: Habit, checks: Checks, today: IsoDate): WeekDayState[] {
  const checked = checks.get(habit.id);
  const result: WeekDayState[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    if (checked?.has(d)) result.push("done");
    else if (!isPlanned(habit, d)) result.push("off");
    else result.push(d === today ? "future" : "missed");
  }
  return result;
}

// Oldest first, the last one = the current week
export function weeklyRates(
  habit: Habit,
  checks: Checks,
  today: IsoDate,
  weekStart: WeekStart,
  weeks: number,
): { from: IsoDate; done: number; target: number }[] {
  const checked = checks.get(habit.id) ?? new Set<IsoDate>();
  const currentWeek = startOfWeek(today, weekStart);
  const result: { from: IsoDate; done: number; target: number }[] = [];
  for (let week = weeks - 1; week >= 0; week--) {
    const start = addDays(currentWeek, -7 * week);
    const end = addDays(start, 6);
    let done = 0;
    for (let d = start; d <= end && d <= today; d = addDays(d, 1)) {
      if (checked.has(d)) done++;
    }
    // A change in the middle of a week: the version of most days counts. A pause counts only when the habit ends the
    // week with it (archiving); after restoring the goal stays.
    const versions = Array.from({ length: 7 }, (_, i) => scheduleOn(habit, addDays(start, i)));
    const counted = versions.filter((version) => version !== null && (version.type !== "paused" || versions[6]?.type === "paused"));
    const daysWith = (version: ScheduleVersion | null) => counted.filter((x) => x === version).length;
    const v = counted.reduce((a, b) => (daysWith(b) >= daysWith(a) ? b : a), null);
    let target = 0;
    if (v?.type === "times_per_week") target = v.timesPerWeek ?? 0;
    else for (let d = start; d <= end; d = addDays(d, 1)) if (isPlanned(habit, d)) target++;
    result.push({ from: start, done, target });
  }
  return result;
}
