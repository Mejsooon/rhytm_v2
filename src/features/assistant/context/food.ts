import { addDays } from "@/features/calendar/view-range";
import { dayTarget, dayTotals, foodIndex, MEALS, type FoodData } from "@/features/food/model";
import { thousands } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
import { day, namedDay, percent, sourceContext, type Budget, type SourceContext } from "./facts";

const kcal = (n: number) => `${thousands(Math.round(n))} kcal`;
const grams = (n: number) => `${Math.round(n)} g`;

// The summary: without names of meals, products and recipes. Those are in the single rows and in extraTexts
// (agent/rows.ts).
export function foodContext(d: FoodData, { deep }: Budget): SourceContext {
  const { today } = d;
  const length = deep ? 30 : 7;
  const from = addDays(today, 1 - length);
  const index = foodIndex(d);
  const days = Array.from({ length }, (_, i) => addDays(today, -i)).map((date) => {
    const eaten = d.entries.filter((e) => e.date === date && e.status === "eaten");
    return { date, eaten, totals: dayTotals(d.entries, date, today, index), target: dayTarget(d, date), meals: new Set(eaten.map((e) => e.meal)).size };
  });
  const logged = days.filter((x) => x.eaten.length > 0);
  // Today is still going on and would lower the average
  const finished = logged.filter((x) => x.date < today);
  const avg = (value: (x: (typeof days)[number]) => number) => finished.reduce((a, x) => a + value(x), 0) / finished.length;

  const goalName = d.goals.length > 0 ? "cel" : "domyślny cel aplikacji";
  const withTraining = finished.some((x) => x.target.training > 0) ? " z treningami" : "";
  const averages = () => {
    const [eaten, goal] = [avg((x) => x.totals.eaten.kcal), avg((x) => x.target.kcal)];
    const macro = (key: "p" | "f" | "c") => {
      // Without a weight there is no macro goal
      const goal = finished.every((x) => x.target[key] !== null) ? ` (${goalName} ${grams(avg((x) => x.target[key] ?? 0))})` : "";
      return `${grams(avg((x) => x.totals.eaten[key]))}${goal}`;
    };
    return [
      `Średnio z ${plPlural(finished.length, "zakończonego dnia", "zakończonych dni", "zakończonych dni")} z zapisanym jedzeniem: ${kcal(eaten)}, ${goalName}${withTraining} ${kcal(goal)} (${percent(eaten, goal)}%).`,
      `Średnie makro z tych dni: białko ${macro("p")}, tłuszcz ${macro("f")}, węglowodany ${macro("c")}.`,
    ];
  };
  const fromRecipes = logged.flatMap((x) => x.eaten).filter((e) => e.recipeId !== null);

  return sourceContext("food", { today, deep }, plPlural(logged.length, "dzień", "dni", "dni"), [
    `Ostatnie ${length} dni (${day(from)}–${day(today)}): jedzenie zapisane w ${plPlural(logged.length, "dniu", "dniach", "dniach")}, zjedzone posiłki: ${logged.reduce((a, x) => a + x.meals, 0)}, pozycje bez potwierdzenia: ${days.reduce((a, x) => a + x.totals.pending.length, 0)}.`,
    ...(finished.length > 0 ? averages() : []),
    ...(fromRecipes.length > 0
      ? [`Zjedzone z przepisów: ${plPlural(fromRecipes.length, "pozycja", "pozycje", "pozycji")} z ${plPlural(new Set(fromRecipes.map((e) => e.recipeId)).size, "przepisu", "różnych przepisów", "różnych przepisów")}.`]
      : []),
    ...logged.map(
      ({ date, totals: { eaten }, target, meals }) =>
        `${namedDay(date, today)}${date === today ? ", dzień jeszcze trwa" : ""}: ${kcal(eaten.kcal)}, ${goalName} ${kcal(target.kcal)}, białko ${grams(eaten.p)}, tłuszcz ${grams(eaten.f)}, węglowodany ${grams(eaten.c)}, posiłki ${meals} z ${MEALS.length}.`,
    ),
  ]);
}
