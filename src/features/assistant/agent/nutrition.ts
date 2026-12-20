// Nutrition counted by code. A food that cannot be found is said to be unknown, never guessed.
import type { IsoDate } from "@/components/controls/calendar-math";
import { plain, sameWord, words, type Aisle } from "@/features/food/library";
import { allProducts, autoMacro, dayTarget, foodIndex, goalOn, plus, recipeMacro, times, ZERO, type DayTarget, type FoodData, type GoalKind, type Macro } from "@/features/food/model";
import { shortDay } from "@/features/sport/week-model";
import { clean } from "../context/facts";

// per100: per 100 g or ml; parts: what exclusions are checked on, for a recipe all its ingredients; isOwn: this person
// added it, so it is not from the library
export type Food = { name: string; isOwn: boolean; per100: Macro; parts: { name: string; aisle: Aisle }[] };
export type Portion = { food: string; grams: number };
export type Counted = { asked: string; grams: number; food: Food; isExact: boolean; macro: Macro };

// Own recipes and products first, then the library
export function foodList(d: FoodData | null): Food[] {
  const index = d && foodIndex(d);
  const recipes = (d?.recipes ?? []).flatMap((r): Food[] => {
    const { grams, ...macro } = recipeMacro(r, index!.products);
    if (grams === 0) return [];
    const parts = r.items.flatMap((i) => index!.products.get(i.productId) ?? []);
    return [{ name: r.name, isOwn: true, per100: times(macro, 100 / grams), parts: [{ name: r.name, aisle: "inne" }, ...parts] }];
  });
  return [...recipes, ...allProducts(d?.products ?? []).map((p) => ({ name: p.name, isOwn: d?.products.includes(p) ?? false, per100: p.per100, parts: [p] }))];
}

const COOKED = /gotowan|pieczon|smazon|grillowan|duszon|puszk|przygotowan/;
// The library names raw food with and without these words
const FILLER = /^(such|surow|swiez)/;

// Every word of the question has to be in the name; the name with the fewest other words wins, the same form of
// a word before a similar one ("twaróg" is not "twarde"), and raw before cooked
export function findFood(name: string, foods: Food[]): { food: Food; isExact: boolean } | null {
  const exact = foods.find((f) => plain(f.name) === plain(name.trim()));
  if (exact) return { food: exact, isExact: true };
  const search = words(name).filter((w) => !FILLER.test(w));
  if (search.length === 0) return null;
  const found = foods
    .map((food) => ({ food, names: words(food.name) }))
    .filter(({ names }) => search.every((w) => names.some((n) => sameWord(w, n))))
    .map(({ food, names }) => ({ food, extra: names.filter((n) => !FILLER.test(n)).length - search.length + search.filter((w) => !names.includes(w)).length / 2 + (COOKED.test(plain(food.name)) && !COOKED.test(plain(name)) ? 2 : 0) }))
    .sort((a, b) => a.extra - b.extra);
  return found[0] ? { food: found[0].food, isExact: found[0].extra < 1 } : null;
}

const similar = (name: string, foods: Food[]) => foods.filter((f) => words(name).some((w) => words(f.name).some((n) => sameWord(w, n)))).slice(0, 4);

// hasOwn: something that this person added is among what was found or suggested
export function countFoods(portions: Portion[], foods: Food[]): { items: Counted[]; unknown: { food: string; similar: string[] }[]; total: Macro; hasOwn: boolean } {
  const items: Counted[] = [];
  const unknown: { food: string; similar: string[] }[] = [];
  let hasOwn = false;
  for (const { food: asked, grams } of portions) {
    const found = findFood(asked, foods);
    const named = found ? [found.food] : similar(asked, foods);
    hasOwn ||= named.some((food) => food.isOwn);
    if (found) items.push({ asked, grams, ...found, macro: times(found.food.per100, grams / 100) });
    else unknown.push({ food: asked, similar: named.map((food) => food.name) });
  }
  return { items, unknown, total: items.reduce((a, i) => plus(a, i.macro), ZERO), hasOwn };
}

const FISH = /\bryb|losos|dorsz|mintaj|czarniak|plamiak|morszczuk|molwa|fladr|\bsola\b|halibut|turbot|pstrag|\bkarp\b|szczupak|sandacz|\bokon\b|karmazyn|sieja|sledz|makrel|wegorz|labraks|zabnica|jesiotr|tilapi|\bsum\b|tunczyk|miecznik|sardel|sardynk|rolmops|szprotk|anchois|krewetk|malze|omulk|kalmar|osmiornic|przegrzebk|ostryg|homar|\bkrab|sushi z/;
const NUTS = /orzech|orzesz|migdal|nerkow|pistacj|marcepan|nugat/;
const MEAT = /kurcz|indyk|indycz|wolow|wieprz|szynk|boczek|kielbas|parowk|kabanos|salami|karkowk|schab|poledwic|cielec|jagnie|kaczk|\bges\b|watrob|wedlin|smalec/;
const GLUTEN = /pszen|zytni|jeczmien|orkisz|chleb|bulk|bagiet|makaron|tortill|kuskus|bulgur|kasza manna|granol|platki owsian|owsian|piwo|ciast/;
type Part = Food["parts"][number];
// [what the person calls it, whether a food belongs to it]
const GROUPS: [RegExp, (part: Part, name: string) => boolean][] = [
  [/^ryb|owoce morza|skorupiak/, (_, n) => FISH.test(n)],
  [/orzech|orzesz/, (_, n) => NUTS.test(n)],
  [/laktoz/, (p, n) => p.aisle === "nabial" && !/jajk|jaj|bez laktozy/.test(n)],
  [/nabial|mlek|mleczn/, (p, n) => (p.aisle === "nabial" && !/jajk|jajec/.test(n)) || /mlek(o|a|u)?\b/.test(n)],
  [/^jaj/, (_, n) => /jaj|majonez/.test(n)],
  [/^mies|wegetar/, (_, n) => MEAT.test(n) || FISH.test(n)],
  // shortcut: a list of words, so check_meal_plan never says "free of gluten"; a real allergen field is needed before that
  [/gluten|pszenic/, (_, n) => GLUTEN.test(n) && !/bezglut|ryzow|kukurydz/.test(n)],
];

export function breaks(exclusion: string, food: Food): string | null {
  const key = plain(exclusion.trim());
  const group = GROUPS.find(([name]) => name.test(key));
  const part = food.parts.find((p) => (group ? group[1](p, plain(p.name)) : words(exclusion).length > 0 && words(exclusion).every((w) => words(p.name).some((n) => sameWord(w, n)))));
  return part ? part.name : null;
}

// isEaten: already eaten, so its portions stay
export type PlanDay = { date: IsoDate; meals: { name: string; isEaten?: boolean; items: Portion[] }[] };
export type PlanCheck = { days: { date: IsoDate; meals: PlanDay["meals"]; total: Macro; target: DayTarget | null; problems: string[]; approximate: string[] }[]; isGood: boolean };

const KCAL_TOLERANCE = 0.07;
const PROTEIN_TOLERANCE = 0.1;
// How far code may change a portion before the day needs other food
const SCALE = { min: 0.6, max: 1.7 };

// Two factors, one for the food that is mostly protein and one for the rest, so that kcal and protein meet the goal. The
// model is bad at hitting numbers and takes several rounds.
function fitDay(meals: PlanDay["meals"], target: DayTarget | null, foods: Food[]): PlanDay["meals"] {
  if (!target) return meals;
  const isProtein = (food: Food) => food.per100.p * 4 > food.per100.kcal * 0.45;
  const { items } = countFoods(meals.filter((m) => !m.isEaten).flatMap((m) => m.items), foods);
  const sum = (list: Counted[]) => list.reduce((a, i) => plus(a, i.macro), ZERO);
  const eaten = countFoods(meals.filter((m) => m.isEaten).flatMap((m) => m.items), foods).total;
  const [lean, rest] = [sum(items.filter((i) => isProtein(i.food))), sum(items.filter((i) => !isProtein(i.food)))];
  const goal = { kcal: target.kcal - eaten.kcal, p: target.p === null ? null : target.p - eaten.p };
  const clamp = (n: number) => Math.min(SCALE.max, Math.max(SCALE.min, n));
  const wanted = goal.p === null ? 1 : (goal.p * rest.kcal - rest.p * goal.kcal) / (lean.p * rest.kcal - rest.p * lean.kcal);
  const leanBy = lean.p > 0 && Number.isFinite(wanted) ? clamp(wanted) : 1;
  const restBy = rest.kcal > 0 ? clamp((goal.kcal - lean.kcal * leanBy) / rest.kcal) : 1;
  const step = (grams: number, by: number) => Math.max(5, Math.round((grams * by) / 5) * 5);
  return meals.map((m) => m.isEaten ? m : ({
    ...m,
    items: m.items.map((i) => {
      const found = findFood(i.food, foods);
      // Cinnamon and one teaspoon of oil stay as they are
      return !found || i.grams < 15 ? i : { ...i, grams: step(i.grams, isProtein(found.food) ? leanBy : restBy) };
    }),
  }));
}

// goal: the one named in the conversation, when it differs from the one in the app
export function checkMealPlan(plan: PlanDay[], { food, goal, exclude }: { food: FoodData | null; goal?: GoalKind; exclude: string[] }): PlanCheck {
  const foods = foodList(food);
  const targetOn = (date: IsoDate): DayTarget | null => {
    if (!food) return null;
    const saved = goalOn(food.goals, date, food.weightKg);
    const used = goal && goal !== saved.goal ? { ...saved, goal, ...(autoMacro(goal, food.weightKg) ?? { proteinG: null, fatG: null }) } : saved;
    return dayTarget({ ...food, goals: [used] }, date);
  };
  const days = plan.map(({ date, meals: proposed }) => {
    const target = targetOn(date);
    const meals = fitDay(proposed, target, foods);
    const counted = countFoods(meals.flatMap((m) => m.items), foods);
    const { total } = counted;
    const problems = [
      ...counted.unknown.map((u) => `Nie ma w bazie: „${clean(u.food)}”${u.similar.length > 0 ? `, podobne: ${u.similar.join(", ")}` : ""}. Kalorie dnia są bez tego.`),
      ...counted.items.flatMap((i) => exclude.flatMap((e) => {
        const part = breaks(e, i.food);
        return part ? [`„${i.food.name}” łamie wykluczenie „${clean(e)}”${part === i.food.name ? "" : ` (${part})`}.`] : [];
      })),
      ...(target && Math.abs(total.kcal - target.kcal) > target.kcal * KCAL_TOLERANCE ? [`Kalorie ${total.kcal > target.kcal ? "za wysokie" : "za niskie"} o ${Math.round(Math.abs(total.kcal - target.kcal))}.`] : []),
      ...(target?.p && total.p < target.p * (1 - PROTEIN_TOLERANCE) ? [`Brakuje ${Math.round(target.p - total.p)} g białka.`] : []),
    ];
    return { date, meals, total, target, problems, approximate: counted.items.filter((i) => !i.isExact).map((i) => `„${clean(i.asked)}” policzone jako „${i.food.name}”`) };
  });
  return { days, isGood: days.every((d) => d.problems.length === 0) };
}

export const macroText = (m: Macro) => `${Math.round(m.kcal)} kcal, białko ${Math.round(m.p)} g, tłuszcz ${Math.round(m.f)} g, węglowodany ${Math.round(m.c)} g`;

// hasSport: Sport may be read, so the workouts behind a goal may be named
export function planCheckText({ days, isGood }: PlanCheck, hasSport: boolean): string {
  const average = times(days.reduce((a, d) => plus(a, d.total), ZERO), 1 / Math.max(1, days.length));
  return [
    "Wagi są już dopasowane do celu. Pokaż właśnie te.",
    ...days.map(({ date, meals, total, target, problems }) => {
      const goal = target ? ` Cel: ${target.kcal} kcal${hasSport && target.training > 0 ? ` (w tym ${target.training} za trening z planu)` : ""}${target.p === null ? "" : `, białko ${target.p} g`}.` : " Bez celu w aplikacji.";
      return `${shortDay(date)}: ${macroText(total)}.${goal} ${problems.length > 0 ? `DO POPRAWY: ${problems.join(" ")}` : "W porządku."}\n${meals.map((m) => `  ${clean(m.name)}${m.isEaten ? " (już zjedzone)" : ""}: ${m.items.map((i) => `${clean(i.food)} ${i.grams} g`).join(", ")}`).join("\n")}`;
    }),
    `Średnio dziennie: ${macroText(average)}.`,
    ...[...new Set(days.flatMap((d) => d.approximate))].slice(0, 12),
    isGood ? "Cały plan mieści się w celu i nie łamie wykluczeń." : "Popraw wskazane dni i sprawdź plan jeszcze raz.",
  ].join("\n");
}
