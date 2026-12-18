// Pure functions of the Today screen. Dates are 'YYYY-MM-DD', times are minutes from midnight in the profile time zone
// (passed in as `today` and `nowMin`).
import type { IsoDate } from "@/components/controls/calendar-math";
import type { Occurrence } from "@/features/calendar/occurrences";
import { viewRange } from "@/features/calendar/view-range";
import {
  currentStreak,
  type Checks,
  type Habit,
} from "@/features/habits/model";
import { dueToday } from "@/features/habits/overview-model";
import { rowsForm } from "@/features/pages/rows-label";
import type { RunKind } from "@/features/sport/model";
import { occurrenceProgress, type TaskRow } from "@/features/tasks/model";

export { isoWeekNumber } from "@/features/calendar/view-range";

export function weekStart(today: IsoDate, start: "mon" | "sun"): IsoDate {
  return viewRange("tydzien", today, start).from;
}

// Distance = the first number before "km" (a comma is allowed), kind from the words; easy by default
export function parseQuickRun(text: string): {
  distanceKm: number | null;
  kind: RunKind;
} {
  const lower = text.toLowerCase();
  const distance = lower.match(/(\d+(?:[.,]\d+)?)\s*km/);
  const distanceKm = distance ? Number(distance[1].replace(",", ".")) : null;

  // The word that comes first in the text wins (in "tempo potem spokojnie" it is "tempo")
  const kindWords: [string, RunKind][] = [
    ["spokojn", "easy"],
    ["tempo", "tempo"],
    ["interwał", "intervals"],
    ["dług", "long"],
    ["zawod", "race"],
  ];
  let kind: RunKind = "easy";
  let earliest = -1;
  for (const [word, wordKind] of kindWords) {
    const position = lower.indexOf(word);
    if (position === -1) continue;
    if (earliest === -1 || position < earliest) {
      earliest = position;
      kind = wordKind;
    }
  }

  return { distanceKm, kind };
}

export type TodayHabit = {
  id: string;
  name: string;
  done: boolean;
  streak: { value: number; unit: "days" | "weeks" };
  streakLabel: string;
  hot: boolean;
  goal?: { qty: number; unit: string };
};

// Habits for today, in input order: scheduled for today, and X times a week ones with the week's goal not met or
// checked today (dueToday, as in Habits and the sidebar)
export function todayHabits(input: {
  today: IsoDate;
  weekStart: "mon" | "sun";
  habits: Habit[];
  checks: Checks;
}): TodayHabit[] {
  const result: TodayHabit[] = [];
  for (const h of input.habits) {
    if (!h.showOnToday) continue;
    if (!dueToday(h, input.checks, input.today, input.weekStart)) continue;
    const streak = currentStreak(h, input.checks, input.today, input.weekStart);
    const v = streak.value;
    const label =
      v === 0
        ? "zacznij passę"
        : streak.unit === "weeks"
          ? `${v} tyg. z rzędu`
          : v === 1
            ? "1 dzień z rzędu"
            : `${v} dni z rzędu`;
    result.push({
      id: h.id,
      name: h.name,
      done: input.checks.get(h.id)?.has(input.today) ?? false,
      streak: { value: v, unit: streak.unit },
      streakLabel: label,
      hot: v >= 3,
      ...(h.goalQty && h.goalUnit ? { goal: { qty: h.goalQty, unit: h.goalUnit } } : {}),
    });
  }
  return result;
}

export function pendingLabel(blocks: number, meals: number): string {
  return [
    (blocks > 0 || meals === 0) && `${blocksCountLabel(blocks)} ${rowsForm(blocks) === "few" ? "czekają" : "czeka"} na decyzję`,
    meals > 0 && `posiłki do potwierdzenia: ${meals}`,
  ]
    .filter(Boolean)
    .join(", ");
}

export function blocksCountLabel(n: number): string {
  if (n === 1) return "1 blok";
  const lastDigit = n % 10;
  const lastTwoDigits = n % 100;
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwoDigits < 12 || lastTwoDigits > 14)) {
    return `${n} bloki`;
  }
  return `${n} bloków`;
}

// The key is `run`, `gym` or the lowercase name of the activity
export type TrackedSports = Record<string, { on: boolean; goal: number | null }>;

// No key = run and gym on, the rest off; junk from the database is skipped
export function trackedWithDefaults(raw: unknown): TrackedSports {
  const result: TrackedSports = { run: { on: true, goal: null }, gym: { on: true, goal: null } };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return result;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== "object" || value === null) continue;
    const { on, goal } = value as { on?: unknown; goal?: unknown };
    if (typeof on !== "boolean") continue;
    result[key] = { on, goal: typeof goal === "number" ? goal : null };
  }
  return result;
}

export type BlockStatus = "done" | "skipped" | "running" | "planned";

// Block status without a database column: past with tasks and none done = skipped, any other past = done. A block does
// not cross midnight.
export function blockStatus(o: {
  day: IsoDate;
  today: IsoDate;
  startMin: number;
  durationMin: number;
  nowMin: number;
  tasksDone: number;
  tasksTotal: number;
}): BlockStatus {
  if (o.day > o.today) return "planned";
  if (o.day === o.today) {
    if (o.nowMin < o.startMin) return "planned";
    if (o.nowMin < o.startMin + o.durationMin) return "running";
  }
  return o.tasksTotal > 0 && o.tasksDone === 0 ? "skipped" : "done";
}

export type DayBlock = {
  day: IsoDate;
  startMin: number;
  durationMin: number;
  tasksDone: number;
  tasksTotal: number;
  title: string;
};

// Tasks of an occurrence are tied to the ORIGINAL date (the last 10 characters of the key), not to the date after a
// move.
export function dayBlocksFrom(occurrences: Occurrence[], tasks: TaskRow[]): DayBlock[] {
  return occurrences.map((o) => {
    const progress = occurrenceProgress(tasks, o.blockId, o.key.slice(-10) as IsoDate);
    return {
      day: o.date,
      startMin: o.startMin,
      durationMin: o.durationMin,
      tasksDone: progress.done,
      tasksTotal: progress.total,
      title: o.title,
    };
  });
}

function daysInMonth(date: IsoDate): number {
  const [y, m] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthBounds(date: IsoDate): { from: IsoDate; to: IsoDate } {
  const [y, m] = date.split("-");
  return { from: `${y}-${m}-01` as IsoDate, to: `${y}-${m}-${String(daysInMonth(date)).padStart(2, "0")}` as IsoDate };
}
