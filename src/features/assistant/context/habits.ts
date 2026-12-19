import type { HabitsPageData } from "@/features/habits/load-habits";
import { archivedSince, currentStreak, isPlanned, scheduleOn, successCounts, successRate30, type Checks } from "@/features/habits/model";
import { describeSchedule, streakUnit } from "@/features/habits/text";
import { plPlural } from "@/features/sport/model";
import { formatNumber } from "@/features/sport/week-model";
import { clean, listed, sourceContext, type Budget, type SourceContext } from "./facts";

export function checksOf(d: Pick<HabitsPageData, "checks">): Checks {
  const checks: Checks = new Map();
  for (const c of d.checks) checks.set(c.habitId, (checks.get(c.habitId) ?? new Set()).add(c.date));
  return checks;
}

// 30 days also without the deep analysis
export function habitsContext(d: HabitsPageData, { deep, maxChars }: Budget): SourceContext {
  const { today } = d;
  const checks = checksOf(d);
  const rows = d.habits.flatMap((h) => {
    const schedule = scheduleOn(h, today);
    if (schedule === null || archivedSince(h, today) !== null) return [];
    const rate = successRate30(h, checks, today);
    const counts = successCounts(h, checks, today, 30);
    // The app caps the rate at 100%
    const rateText = counts && counts.done > counts.expected ? "plan przekroczony" : `${rate}%`;
    return [{ h, schedule, name: clean(h.name), rate, rateText, counts }];
  });

  // A few days say nothing yet: 7 planned days, or 2 weeks of a weekly goal
  const ranked = rows.filter((r) => r.counts !== null && r.counts.expected >= (r.schedule.type === "times_per_week" ? 2 * (r.schedule.timesPerWeek ?? 0) : 7));
  const rates = ranked.map((r) => r.rate ?? 0);
  const withRate = (rate: number) => listed(ranked.filter((r) => r.rate === rate).map((r) => `${r.name} (${r.rateText})`), 5);
  const [worst, best] = [Math.min(...rates), Math.max(...rates)];

  return sourceContext("habits", { today, deep, maxChars }, plPlural(rows.length, "nawyk", "nawyki", "nawyków"), [
    `Aktywne nawyki: ${rows.length}. Odhaczenia z 30 dni razem z dzisiejszym.`,
    ...(rates.length > 1 && best > worst ? [`Najlepiej idzie: ${withRate(best)}. Najsłabiej: ${withRate(worst)}.`] : []),
    ...rows.map(({ h, schedule, name, rateText, counts }) => {
      const result =
        counts === null
          ? "bez zaplanowanych dni w tym czasie"
          : schedule.type === "times_per_week"
            ? `odhaczone ${plPlural(counts.done, "raz", "razy", "razy")}, plan na ten czas ok. ${formatNumber(counts.expected)} (${rateText})`
            : `odhaczone ${counts.done} z ${plPlural(counts.expected, "dnia", "dni", "dni")} (${rateText})`;
      const streak = currentStreak(h, checks, today, d.weekStart).value;
      const todayText = checks.get(h.id)?.has(today) ? "dziś odhaczony" : isPlanned(h, today) ? "dziś jeszcze nieodhaczony" : "dziś niezaplanowany";
      return `Nawyk „${name}”: ${describeSchedule(schedule)}, ${result}, obecna seria ${streak} ${streakUnit(schedule.type, streak)}, ${todayText}.`;
    }),
  ]);
}
