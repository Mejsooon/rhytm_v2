import type { IsoDate } from "@/components/controls/calendar-math";
import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import {
  archivedSince,
  longestStreak,
  TODAY_LIMIT,
  totalChecks,
  type Checks,
  type Habit,
  type ScheduleType,
  type ScheduleVersion,
} from "./model";

// Index 0 = Monday (1) … 6 = Sunday (7)
export const WEEKDAYS_SHORT = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"];

// "codziennie", "pn, śr, pt, nd", "4× w tygodniu"
export function describeSchedule(v: ScheduleVersion): string {
  if (v.type === "paused") return "w archiwum";
  if (v.type === "daily") return "codziennie";
  if (v.type === "times_per_week") return `${v.timesPerWeek ?? 0}× w tygodniu`;
  // always in order from Monday
  const sorted = [...v.weekdays].sort((a, b) => a - b);
  return sorted.map((d) => WEEKDAYS_SHORT[d - 1]).join(", ");
}

// 432 → "7:12"
export function formatDuration(min: number): string {
  const hours = Math.floor(min / 60);
  const minutes = min % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}`;
}

// "1 dzień", "12 dni", "3 tyg."
export function streakLabel(streak: {
  value: number;
  unit: "days" | "weeks";
}): string {
  if (streak.unit === "weeks") return `${streak.value} tyg.`;
  return streak.value === 1 ? "1 dzień" : `${streak.value} dni`;
}

// "dni" for daily, "razy" for chosen weekdays, "tyg." for X per week
export function streakUnit(type: ScheduleType | undefined, value: number): string {
  if (type === "times_per_week") return "tyg.";
  if (type === "weekdays") return value === 1 ? "raz" : "razy";
  return value === 1 ? "dzień" : "dni";
}

// "8 h", "7:30 h"
export function goalLabel(goalMin: number): string {
  return goalMin % 60 === 0 ? `${goalMin / 60} h` : `${formatDuration(goalMin)} h`;
}

// The end of the toast after restoring with a full today list (hiddenFromToday of setHabitArchived)
export function restoredNote(hiddenFromToday: boolean | undefined): string {
  if (hiddenFromToday === undefined) return "";
  return hiddenFromToday
    ? `. Nie pokazujemy go na Dziś, bo jest tam już ${TODAY_LIMIT} nawyków.`
    : `. Widać go też na Dziś, choć jest tam już ${TODAY_LIMIT} nawyków.`;
}

// "4.11"
export function shortDate(date: IsoDate): string {
  return `${Number(date.slice(8))}.${date.slice(5, 7)}`;
}

// "1 października", in another year than today "1 października 2025"
export function longDate(date: IsoDate, today: IsoDate): string {
  const year = date.slice(0, 4);
  return `${Number(date.slice(8))} ${MONTHS_GENITIVE[Number(date.slice(5, 7)) - 1]}${year === today.slice(0, 4) ? "" : ` ${year}`}`;
}

// "20–31 października", "28 września – 3 października"; a single day as just its date
export function longRange(from: IsoDate, to: IsoDate, today: IsoDate): string {
  if (from === to) return longDate(to, today);
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${Number(from.slice(8))}–${longDate(to, today)}`
    : `${longDate(from, today)} – ${longDate(to, today)}`;
}

// For the dialog of a new habit: "78 odhaczeń, najdłuższa seria 19 dni"
export function archivedChoices(
  habits: Habit[],
  checks: Checks,
  today: IsoDate,
  weekStart: "mon" | "sun",
): { id: string; name: string; note: string }[] {
  return habits
    .filter((h) => archivedSince(h, today) !== null)
    .map((h) => {
      const count = totalChecks(h.id, checks);
      const isFew = [2, 3, 4].includes(count % 10) && ![12, 13, 14].includes(count % 100);
      const checksWord = count === 1 ? "odhaczenie" : isFew ? "odhaczenia" : "odhaczeń";
      return {
        id: h.id,
        name: h.name,
        note: `${count} ${checksWord}, najdłuższa seria ${streakLabel(longestStreak(h, checks, today, weekStart))}`,
      };
    });
}
