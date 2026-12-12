// Wniosek o śnie: sen po wieczorach z odhaczonym nawykiem i bez niego — czysta funkcja
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { archivedSince, isPlanned, type Checks, type Habit } from "./model";
import { sleepMinutes, type SleepLog } from "./sleep";

export type SleepInsight =
  | { state: "collecting"; nights: number }
  | { state: "none" }
  | { state: "ready"; habit: Habit; withMin: number; withoutMin: number; withN: number; withoutN: number; diffMin: number; nights: number };

// Progi (spec, „Zachowania…” 6)
export const MIN_NIGHTS = 10;
const MIN_GROUP = 3;
const MIN_DIFF = 10;
const WINDOW = 30;

const average = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);

export function sleepInsight(habits: Habit[], checks: Checks, logs: SleepLog[], today: IsoDate): SleepInsight {
  // noce z ostatnich 30 dni z policzalną długością (jeden wpis na datę)
  const od = addDays(today, -(WINDOW - 1));
  const nights = new Map<IsoDate, number>();
  for (const l of logs) {
    const min = sleepMinutes(l.sleptAt, l.wokeAt);
    if (l.date >= od && l.date <= today && min !== null && !nights.has(l.date)) nights.set(l.date, min);
  }
  if (nights.size < MIN_NIGHTS) return { state: "collecting", nights: nights.size };

  let best: Extract<SleepInsight, { state: "ready" }> | null = null;
  for (const habit of habits) {
    if (archivedSince(habit, today) !== null) continue;
    const done = checks.get(habit.id);
    const withMins: number[] = [];
    const withoutMins: number[] = [];
    for (const [date, min] of nights) {
      // odhaczenie dnia D łączy się z nocą o dacie pobudki D+1
      const dzien = addDays(date, -1);
      if (done?.has(dzien)) withMins.push(min);
      else if (isPlanned(habit, dzien)) withoutMins.push(min);
    }
    if (withMins.length < MIN_GROUP || withoutMins.length < MIN_GROUP) continue;
    const withMin = average(withMins);
    const withoutMin = average(withoutMins);
    const diffMin = withMin - withoutMin;
    if (diffMin < MIN_DIFF) continue;
    // remis wygrywa pierwszy: zastępujemy tylko przy ściśle większej różnicy
    if (best === null || diffMin > best.diffMin) {
      best = { state: "ready", habit, withMin, withoutMin, withN: withMins.length, withoutN: withoutMins.length, diffMin, nights: nights.size };
    }
  }
  return best ?? { state: "none" };
}
