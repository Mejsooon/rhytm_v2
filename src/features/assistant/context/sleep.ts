import type { HabitsPageData } from "@/features/habits/load-habits";
import { nightDates, nightLog, sleepStats, sleepSummary } from "@/features/habits/sleep";
import { nightsText } from "@/features/travel/list-model";
import { clean, hours, listed, periodDays, sourceContext, time, type Budget, type SourceContext } from "./facts";

const MIN_NIGHTS = 10;
// "06:30" → "6:30"
const clockText = (t: string) => t.replace(/^0/, "");

// How the night felt, tags and wake-ups stay out: the consent names hours and notes
export function sleepContext(d: HabitsPageData, { deep, maxChars }: Budget): SourceContext {
  const days = periodDays(deep) as 14 | 30;
  const { avg, metGoal, nights, avgSleptAt } = sleepSummary(d.sleepLogs, d.today, days, d.sleepGoalMin);
  const saved = sleepStats(d.sleepLogs, d.today, days, d.sleepGoalMin).bars.flatMap((b) => (b.minutes === null ? [] : [{ date: b.date, minutes: b.minutes, log: nightLog(d.sleepLogs, b.date)! }]));
  const byLength = [...saved].sort((a, b) => a.minutes - b.minutes);
  // Several nights can be equally short or long
  const extreme = (one: string, many: string, minutes: number) => {
    const equal = saved.filter((n) => n.minutes === minutes).map((n) => nightDates(n.date));
    return `${equal.length > 1 ? many : one}: ${listed(equal, 7)}, ${hours(minutes)}${equal.length > 1 ? " każda" : ""}.`;
  };

  return sourceContext("sleep", { today: d.today, deep, maxChars }, nightsText(nights), [
    ...(nights < MIN_NIGHTS ? [`Za mało danych do wniosku: ${nights} z ${MIN_NIGHTS} nocy.`] : []),
    ...(avg !== null && avgSleptAt !== null
      ? [
          `Ostatnie ${days} nocy: zapisane ${nights}, średnia długość snu ${hours(avg)}, średnia pora zaśnięcia ${time(avgSleptAt)}.`,
          `Cel snu to ${hours(d.sleepGoalMin)}. Poniżej celu: ${nights - metGoal} z ${nights} nocy.`,
          `${extreme("Najkrótsza noc", "Najkrótsze noce", byLength[0].minutes)} ${extreme("Najdłuższa noc", "Najdłuższe noce", byLength.at(-1)!.minutes)}`,
        ]
      : []),
    ...saved.reverse().map(({ date, minutes, log }) => {
      const note = log.note?.trim() ? ` Notatka: „${clean(log.note, 200)}”.` : "";
      return `Noc ${nightDates(date)}: ${clockText(log.sleptAt)}–${clockText(log.wokeAt)}, ${hours(minutes)}.${note}`;
    }),
  ]);
}
