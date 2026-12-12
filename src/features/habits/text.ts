// Teksty nawyków dokładnie jak w makietach (Habits, HabitDetail, MHabits)
import type { IsoDate } from "@/components/controls/calendar-math";
import {
  archivedSince,
  longestStreak,
  totalChecks,
  type Checks,
  type Habit,
  type ScheduleType,
  type ScheduleVersion,
} from "./model";

// Skróty dni tygodnia: indeks 0 = pn (1) … 6 = nd (7)
export const SKROTY_DNI = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"];

// „codziennie”, „pn, śr, pt, nd”, „4× w tygodniu”
export function describeSchedule(v: ScheduleVersion): string {
  if (v.type === "paused") return "w archiwum";
  if (v.type === "daily") return "codziennie";
  if (v.type === "times_per_week") return `${v.timesPerWeek ?? 0}× w tygodniu`;
  // weekdays: zawsze w kolejności od poniedziałku
  const posortowane = [...v.weekdays].sort((a, b) => a - b);
  return posortowane.map((d) => SKROTY_DNI[d - 1]).join(", ");
}

// Minuty jako h:mm, np. 432 → „7:12”
export function formatDuration(min: number): string {
  const godziny = Math.floor(min / 60);
  const minuty = min % 60;
  return `${godziny}:${String(minuty).padStart(2, "0")}`;
}

// „1 dzień”, „12 dni”, „3 tyg.”
export function streakLabel(streak: {
  value: number;
  unit: "days" | "weeks";
}): string {
  if (streak.unit === "weeks") return `${streak.value} tyg.`;
  return streak.value === 1 ? "1 dzień" : `${streak.value} dni`;
}

// Jednostka serii w tabeli i odczycie: „dni” codziennie, „razy” w wybrane dni, „tyg.” przy X razy w tygodniu
export function streakUnit(type: ScheduleType | undefined, value: number): string {
  if (type === "times_per_week") return "tyg.";
  if (type === "weekdays") return value === 1 ? "raz" : "razy";
  return value === 1 ? "dzień" : "dni";
}

// Cel snu: „8 h”, „7:30 h”
export function goalLabel(goalMin: number): string {
  return goalMin % 60 === 0 ? `${goalMin / 60} h` : `${formatDuration(goalMin)} h`;
}

// Data na wykresach: „4.11”
export function shortDate(date: IsoDate): string {
  return `${Number(date.slice(8))}.${date.slice(5, 7)}`;
}

// Nawyki z archiwum dla okna nowego nawyku: „78 odhaczeń, najdłuższa seria 19 dni”
export function archivedChoices(
  habits: Habit[],
  checks: Checks,
  today: IsoDate,
  weekStart: "mon" | "sun",
): { id: string; name: string; note: string }[] {
  return habits
    .filter((h) => archivedSince(h, today) !== null)
    .map((h) => {
      const ile = totalChecks(h.id, checks);
      const kilka = [2, 3, 4].includes(ile % 10) && ![12, 13, 14].includes(ile % 100);
      const odhaczenia = ile === 1 ? "odhaczenie" : kilka ? "odhaczenia" : "odhaczeń";
      return {
        id: h.id,
        name: h.name,
        note: `${ile} ${odhaczenia}, najdłuższa seria ${streakLabel(longestStreak(h, checks, today, weekStart))}`,
      };
    });
}
