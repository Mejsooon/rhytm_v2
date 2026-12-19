import type { HabitsPageData } from "@/features/habits/load-habits";
import { nightDates, nightLog, sleepStats, sleepSummary } from "@/features/habits/sleep";
import { nightsText } from "@/features/travel/list-model";
import { clean, hours, periodDays, sourceContext, time, type Budget, type SourceContext } from "./facts";

const MIN_NIGHTS = 10;
// "06:30" → "6:30"
const clockText = (t: string) => t.replace(/^0/, "");

// How the night felt, tags and wake-ups stay out: the consent names hours and notes
export function sleepContext(d: HabitsPageData, { deep, maxChars }: Budget): SourceContext {
  const days = periodDays(deep) as 14 | 30;
  const { avg, metGoal, nights, avgSleptAt } = sleepSummary(d.sleepLogs, d.today, days, d.sleepGoalMin);
  const saved = sleepStats(d.sleepLogs, d.today, days, d.sleepGoalMin).bars.flatMap((b) => (b.minutes === null ? [] : [{ date: b.date, minutes: b.minutes, log: nightLog(d.sleepLogs, b.date)! }]));
  const byLength = [...saved].sort((a, b) => a.minutes - b.minutes);
  const extreme = (n: (typeof saved)[number]) => `${nightDates(n.date)}, ${hours(n.minutes)}`;

  return sourceContext("sleep", { today: d.today, deep, maxChars }, nightsText(nights), [
    ...(nights < MIN_NIGHTS ? [`Za mało danych do wniosku: ${nights} z ${MIN_NIGHTS} nocy.`] : []),
    ...(avg !== null && avgSleptAt !== null
      ? [
          `Ostatnie ${days} nocy: zapisane ${nights}, średnia długość snu ${hours(avg)}, średnia pora zaśnięcia ${time(avgSleptAt)}.`,
          `Cel snu to ${hours(d.sleepGoalMin)}. Poniżej celu: ${nights - metGoal} z ${nights} nocy.`,
          `Najkrótsza noc: ${extreme(byLength[0])}. Najdłuższa: ${extreme(byLength.at(-1)!)}.`,
        ]
      : []),
    ...saved.reverse().map(({ date, minutes, log }) => {
      const note = log.note?.trim() ? ` Notatka: „${clean(log.note, 200)}”.` : "";
      return `Noc ${nightDates(date)}: ${clockText(log.sleptAt)}–${clockText(log.wokeAt)}, ${hours(minutes)}.${note}`;
    }),
  ]);
}
