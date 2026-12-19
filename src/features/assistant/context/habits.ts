import type { HabitsPageData } from "@/features/habits/load-habits";
import { archivedSince, currentStreak, isPlanned, scheduleOn, successCounts, successRate30, type Checks } from "@/features/habits/model";
import { describeSchedule, streakUnit } from "@/features/habits/text";
import { plPlural } from "@/features/sport/model";
import { formatNumber } from "@/features/sport/week-model";
import { clean, listed, sourceContext, type SourceContext } from "./facts";

export function checksOf(d: Pick<HabitsPageData, "checks">): Checks {
  const checks: Checks = new Map();
  for (const c of d.checks) checks.set(c.habitId, (checks.get(c.habitId) ?? new Set()).add(c.date));
  return checks;
}

// 30 days also without the deep analysis
export function habitsContext(d: HabitsPageData, { deep }: { deep: boolean }): SourceContext {
  const { today } = d;
  const checks = checksOf(d);
  const rows = d.habits.flatMap((h) => {
    const schedule = scheduleOn(h, today);
    if (schedule === null || archivedSince(h, today) !== null) return [];
    return [{ h, schedule, name: clean(h.name), rate: successRate30(h, checks, today), counts: successCounts(h, checks, today, 30) }];
  });

  const rates = rows.flatMap((r) => (r.rate === null ? [] : [r.rate]));
  const withRate = (rate: number) => `${listed(rows.filter((r) => r.rate === rate).map((r) => r.name), 5)} (${rate}%)`;
  const [worst, best] = [Math.min(...rates), Math.max(...rates)];

  return sourceContext("habits", { today, deep }, plPlural(rows.length, "nawyk", "nawyki", "nawyków"), [
    `Aktywne nawyki: ${rows.length}. Odhaczenia z 30 dni razem z dzisiejszym.`,
    ...(rates.length > 1 && best > worst ? [`Najlepiej idzie: ${withRate(best)}. Najsłabiej: ${withRate(worst)}.`] : []),
    ...rows.map(({ h, schedule, name, rate, counts }) => {
      const result =
        counts === null
          ? "bez zaplanowanych dni w tym czasie"
          : schedule.type === "times_per_week"
            ? `odhaczone ${plPlural(counts.done, "raz", "razy", "razy")}, plan na ten czas ok. ${formatNumber(counts.expected)} (${rate}%)`
            : `odhaczone ${counts.done} z ${plPlural(counts.expected, "dnia", "dni", "dni")} (${rate}%)`;
      const streak = currentStreak(h, checks, today, d.weekStart).value;
      const pending = isPlanned(h, today) && !checks.get(h.id)?.has(today) ? ", dziś jeszcze nieodhaczony." : "";
      return `Nawyk „${name}”: ${describeSchedule(schedule)}, ${result}, obecna seria ${streak} ${streakUnit(schedule.type, streak)}${pending || "."}`.replace("tyg..", "tyg.");
    }),
  ]);
}
