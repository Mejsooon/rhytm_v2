import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";

export type HabitRange = 7 | 14 | 30;

export type SleepLog = {
  date: IsoDate; // the wake-up day
  sleptAt: string; // 'HH:MM'
  wokeAt: string; // 'HH:MM'
  feeling: number | null;
  tags: string[];
  note: string | null;
  wakeups: number | null; // null = not given
};

export const SLEEP_TAGS = [
  "Kawa po 16",
  "Ekran w łóżku",
  "Trening",
  "Alkohol",
  "Stres",
  "Późny posiłek",
] as const;

// Labels on the screen; the database keeps the SLEEP_TAGS values
export const TAG_LABELS: Record<(typeof SLEEP_TAGS)[number], string> = {
  "Kawa po 16": "Kawa po 16:00",
  "Ekran w łóżku": "Ekran w łóżku",
  Trening: "Trening wieczorem",
  Alkohol: "Alkohol",
  Stres: "Stres",
  "Późny posiłek": "Późny posiłek",
};

// Index = feeling after waking up - 1
export const FEELINGS = ["Fatalnie", "Słabo", "OK", "Dobrze", "Świetnie"];

// Index 0 = Monday: "z poniedziałku" and "na wtorek"
const WEEKDAYS_GENITIVE = [
  "poniedziałku",
  "wtorku",
  "środy",
  "czwartku",
  "piątku",
  "soboty",
  "niedzieli",
];
const WEEKDAYS_ACCUSATIVE = [
  "poniedziałek",
  "wtorek",
  "środę",
  "czwartek",
  "piątek",
  "sobotę",
  "niedzielę",
];

// +24 h when the result is ≤ 0; null when the times are equal
export function sleepMinutes(sleptAt: string, wokeAt: string): number | null {
  const [sleptH, sleptM] = sleptAt.split(":").map(Number);
  const [wokeH, wokeM] = wokeAt.split(":").map(Number);
  let diff = wokeH * 60 + wokeM - (sleptH * 60 + sleptM);
  if (diff === 0) return null;
  if (diff < 0) diff += 24 * 60;
  return diff;
}

// "Noc z poniedziałku na wtorek"
export function nightTitle(date: IsoDate): string {
  const yesterday = addDays(date, -1);
  const yesterdayName = WEEKDAYS_GENITIVE[weekdayOf(yesterday) - 1];
  const todayName = WEEKDAYS_ACCUSATIVE[weekdayOf(date) - 1];
  // "ze środy": the preposition "ze" before the cluster "śr"
  const preposition = yesterdayName === "środy" ? "ze" : "z";
  return `Noc ${preposition} ${yesterdayName} na ${todayName}`;
}

// The last `days` days (today included); the average only from days with an entry
export function sleepStats(
  logs: SleepLog[],
  today: IsoDate,
  days: HabitRange,
  goalMin: number,
): {
  avg: number | null;
  metGoal: number;
  bars: { date: IsoDate; minutes: number | null; met: boolean }[];
} {
  // the first entry of a date wins
  const byDate = new Map<IsoDate, SleepLog>();
  for (const log of logs) {
    if (!byDate.has(log.date)) byDate.set(log.date, log);
  }

  const bars: { date: IsoDate; minutes: number | null; met: boolean }[] = [];
  let sum = 0;
  let withEntry = 0;
  let metGoal = 0;
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const log = byDate.get(date);
    const minutes = log ? sleepMinutes(log.sleptAt, log.wokeAt) : null;
    const met = minutes !== null && minutes >= goalMin;
    if (minutes !== null) {
      sum += minutes;
      withEntry++;
    }
    if (met) metGoal++;
    bars.push({ date, minutes, met });
  }

  return {
    avg: withEntry === 0 ? null : Math.round(sum / withEntry),
    metGoal,
    bars,
  };
}

// Minutes from noon: 23:00 and 00:30 lie next to each other, not at two ends of the day
export function bedtimeOffset(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h * 60 + m + 720) % 1440;
}

// The standard deviation of the times of falling asleep in minutes; null without entries
export function sleepRegularity(times: string[]): number | null {
  if (times.length === 0) return null;
  const offsets = times.map(bedtimeOffset);
  const mean = offsets.reduce((a, b) => a + b, 0) / offsets.length;
  return Math.round(
    Math.sqrt(offsets.reduce((a, b) => a + (b - mean) ** 2, 0) / offsets.length),
  );
}

// startMin in minutes from noon, as in bedtimeOffset; no entry = null
export function sleepTimeBars(
  logs: SleepLog[],
  today: IsoDate,
  days: HabitRange,
): { date: IsoDate; startMin: number | null; minutes: number | null }[] {
  const byDate = new Map<IsoDate, SleepLog>();
  for (const log of logs) if (!byDate.has(log.date)) byDate.set(log.date, log);
  const result: { date: IsoDate; startMin: number | null; minutes: number | null }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const log = byDate.get(date);
    const minutes = log ? sleepMinutes(log.sleptAt, log.wokeAt) : null;
    result.push({ date, startMin: log && minutes !== null ? bedtimeOffset(log.sleptAt) : null, minutes });
  }
  return result;
}

// avgSleptAt and avgWokeAt are minutes from midnight
export function sleepSummary(
  logs: SleepLog[],
  today: IsoDate,
  days: HabitRange,
  goalMin: number,
): {
  avg: number | null;
  metGoal: number;
  nights: number;
  regularity: number | null;
  avgSleptAt: number | null;
  avgWokeAt: number | null;
} {
  const { avg, metGoal, bars } = sleepStats(logs, today, days, goalMin);
  const byDate = new Map<IsoDate, SleepLog>();
  for (const log of logs) if (!byDate.has(log.date)) byDate.set(log.date, log);
  const sleptTimes = bars.flatMap((b) => (b.minutes !== null && byDate.has(b.date) ? [byDate.get(b.date)!.sleptAt] : []));
  const regularity = sleepRegularity(sleptTimes);
  const srOffset = sleptTimes.length === 0 ? null : sleptTimes.map(bedtimeOffset).reduce((a, b) => a + b, 0) / sleptTimes.length;
  const avgSleptAt = srOffset === null ? null : Math.round(srOffset + 720) % 1440;
  const avgWokeAt = avgSleptAt === null || avg === null ? null : (avgSleptAt + avg) % 1440;
  return { avg, metGoal, nights: sleptTimes.length, regularity, avgSleptAt, avgWokeAt };
}

// From 21:00 to 9:00 (minutes from noon), wider to full hours when the plan or a night does not fit
export function sleepWindow(bedtime: string, nights: { startMin: number | null; minutes: number | null }[]): { from: number; to: number } {
  const plan = bedtimeOffset(bedtime);
  const sleeps = nights.flatMap((n) => (n.startMin === null || n.minutes === null ? [] : [{ start: n.startMin, end: n.startMin + n.minutes }]));
  return {
    from: Math.min(540, Math.floor(Math.min(plan, ...sleeps.map((s) => s.start)) / 60) * 60),
    to: Math.max(1260, Math.ceil(Math.max(plan, ...sleeps.map((s) => s.end)) / 60) * 60),
  };
}

// Half an hour before bedtime, but 23:55 at the latest, so that it falls on the same day
export function eveningReminder(bedtime: string): string {
  const min = (Math.min(bedtimeOffset(bedtime) - 30, 715) + 720) % 1440;
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

// The entry with today's wake-up date; without it null, not an older night
export function nightLog(logs: SleepLog[], date: IsoDate): SleepLog | null {
  return logs.find((l) => l.date === date) ?? null;
}

// The latest of the last three nights without an entry, and when all are saved, today's for editing
export function nightToLog(logs: SleepLog[], today: IsoDate): IsoDate {
  return [today, addDays(today, -1), addDays(today, -2)].find((d) => nightLog(logs, d) === null) ?? today;
}

// "16/17.11"
export function nightDates(date: IsoDate): string {
  return `${addDays(date, -1).slice(8)}/${date.slice(8)}.${date.slice(5, 7)}`;
}
