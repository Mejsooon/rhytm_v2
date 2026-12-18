import type { IsoDate } from "@/components/controls/calendar-math";
import { MONTHS } from "@/components/controls/calendar-math";
import { addDays, isoWeekNumber, weekdayOf } from "@/features/calendar/view-range";
import type { SessionSets, SportProfile, TemplateWithItems } from "./load-sport";
import { epley1rm, formatDuration, weekStats, type ExerciseRow, type SportItem } from "./model";

export type Period = "week" | "month" | "year";
type WeekStart = "mon" | "sun";

export function weekStartOf(date: IsoDate, weekStart: WeekStart): IsoDate {
  const weekday = weekdayOf(date);
  return addDays(date, -(weekStart === "mon" ? weekday - 1 : weekday % 7));
}

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (year: number, month: number) => `${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}`;
const shortDate = (d: IsoDate) => `${Number(d.slice(8, 10))}.${d.slice(5, 7)}`;

// Month and year from the 1st, so as not to jump over a short month
export function shiftPeriod(period: Period, anchor: IsoDate, n: number): IsoDate {
  if (period === "week") return addDays(anchor, 7 * n);
  const [r, m] = anchor.split("-").map(Number);
  const d = new Date(Date.UTC(r, m - 1 + (period === "month" ? n : 12 * n), 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-01`;
}

export type DateRange = { from: IsoDate; to: IsoDate; title: string; bins: { from: IsoDate; to: IsoDate; label: string }[] };

export function periodRange(period: Period, anchor: IsoDate, weekStart: WeekStart): DateRange {
  const [r, m] = anchor.split("-").map(Number);
  if (period === "week") {
    const from = weekStartOf(anchor, weekStart);
    const dayNames = ["", "pon", "wt", "śr", "czw", "pt", "sob", "nd"];
    return {
      from,
      to: addDays(from, 6),
      title: `${shortDate(from)}–${shortDate(addDays(from, 6))}`,
      bins: Array.from({ length: 7 }, (_, i) => {
        const d = addDays(from, i);
        return { from: d, to: d, label: dayNames[weekdayOf(d)] };
      }),
    };
  }
  if (period === "month") {
    const from = `${r}-${pad(m)}-01`;
    const to = lastDay(r, m);
    const bins = [];
    for (let t = weekStartOf(from, weekStart); t <= to; t = addDays(t, 7)) {
      // A week at the edge of the month counts only days of this month
      bins.push({
        from: t < from ? from : t,
        to: addDays(t, 6) > to ? to : addDays(t, 6),
        label: `tydz. ${isoWeekNumber(addDays(t, 3))}`,
      });
    }
    return { from, to, title: `${MONTHS[m - 1].charAt(0).toUpperCase()}${MONTHS[m - 1].slice(1)} ${r}`, bins };
  }
  return {
    from: `${r}-01-01`,
    to: `${r}-12-31`,
    title: String(r),
    bins: Array.from({ length: 12 }, (_, i) => ({
      from: `${r}-${pad(i + 1)}-01`,
      to: lastDay(r, i + 1),
      label: MONTHS[i].slice(0, 3),
    })),
  };
}

export const itemsInRange = (items: SportItem[], from: IsoDate, to: IsoDate) => items.filter((i) => i.date >= from && i.date <= to);

export function stats(items: SportItem[]) {
  const completed = items.filter((i) => !i.planned);
  const runs = completed.filter((i) => i.kind === "run");
  // Pace only from runs with both distance and duration
  const withPace = runs.filter((i) => i.distanceKm !== null && i.durationS !== null);
  const km = withPace.reduce((s, i) => s + i.distanceKm!, 0);
  const seconds = withPace.reduce((s, i) => s + i.durationS!, 0);
  return {
    km,
    runs: runs.length,
    gym: completed.filter((i) => i.kind === "gym").length,
    other: completed.filter((i) => i.kind === "other").length,
    paceS: km > 0 ? seconds / km : null,
    // The saved duration or the length of the entry
    totalS: completed.reduce((s, i) => s + (i.durationS ?? i.durationMin * 60), 0),
  };
}

// itemKey: the activity that set the record
export type SportRecord = { key: string; label: string; value: string; date: IsoDate; kind: "run" | "gym" | "other"; itemKey?: string };

// Records of runs and activities with distance (the view adds 1RM of exercises from the set history)
export function runRecords(items: SportItem[], formatTime: (s: number) => string): SportRecord[] {
  const doneItems = items.filter((i) => !i.planned && i.distanceKm !== null);
  const runs = doneItems.filter((i) => i.kind === "run");
  const result: SportRecord[] = [];
  for (const [targetKm, fromKm, toKm] of [[5, 4.9, 5.2], [10, 9.8, 10.4]] as const) {
    const matching = runs.filter((i) => i.distanceKm! >= fromKm && i.distanceKm! <= toKm && i.durationS !== null);
    const best = matching.sort((a, b) => a.durationS! - b.durationS!)[0];
    if (best) result.push({ key: `km${targetKm}`, label: `${targetKm} km`, value: formatTime(best.durationS!), date: best.date, kind: "run", itemKey: best.key });
  }
  const km = (d: number) => `${d.toLocaleString("pl-PL", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
  const longest = [...runs].sort((a, b) => b.distanceKm! - a.distanceKm!)[0];
  if (longest) result.push({ key: "long", label: "Najdłuższy bieg", value: km(longest.distanceKm!), date: longest.date, kind: "run", itemKey: longest.key });
  const others = new Map<string, SportItem>();
  for (const i of doneItems.filter((x) => x.kind === "other")) {
    if (i.distanceKm! > (others.get(i.title)?.distanceKm ?? 0)) others.set(i.title, i);
  }
  for (const [name, i] of others) {
    result.push({ key: `o:${name}`, label: `${name} · najdłuższa trasa`, value: km(i.distanceKm!), date: i.date, kind: "other", itemKey: i.key });
  }
  return result;
}

const formatNumber = (n: number) => n.toLocaleString("pl-PL", { maximumFractionDigits: 1 });

export type SportDetails = { exercises: ExerciseRow[]; setsHistory: SessionSets[]; templates: TemplateWithItems[]; profile: SportProfile };

// Runs and routes, then the two highest estimated 1RM
export function sportRecords(items: SportItem[], details: SportDetails): SportRecord[] {
  const { exercises, setsHistory } = details;
  const gymRecords: (SportRecord & { kg: number })[] = [];
  for (const cw of exercises) {
    let best: (SportRecord & { kg: number }) | null = null;
    for (const session of setsHistory.filter((x) => x.completed)) {
      for (const set of session.sets) {
        if (set.exercise_id !== cw.id || !set.done || !set.weight_kg || !set.reps || set.set_type === "W" || set.set_type === "D") continue;
        const kg = epley1rm(set.weight_kg, set.reps);
        if (!best || kg > best.kg) {
          best = { key: cw.id, label: `${cw.name} · 1RM`, value: `${formatNumber(kg)} kg`, date: session.startLocal.slice(0, 10), kind: "gym", itemKey: `s:${session.sessionId}`, kg };
        }
      }
    }
    if (best) gymRecords.push(best);
  }
  return [...runRecords(items, formatDuration), ...gymRecords.sort((a, b) => b.kg - a.kg).slice(0, 2)];
}

// Current week (km and km goal) and the average pace of the last 10 runs, without the edited workout
export function runContext(items: SportItem[], p: SportProfile, today: IsoDate, editedKey?: string) {
  const recent = items.filter((i) => i.kind === "run" && !i.planned && i.distanceKm && i.durationS && i.key !== editedKey).slice(-10);
  const km = recent.reduce((a, i) => a + (i.distanceKm ?? 0), 0);
  const from = weekStartOf(today, p.weekStart);
  return {
    week: { from, km: weekStats(items, from).km, goal: p.kmGoalOn && p.weeklyKmGoal > 0 ? p.weeklyKmGoal : null },
    avgPaceS: km > 0 ? recent.reduce((a, i) => a + (i.durationS ?? 0), 0) / km : null,
  };
}
