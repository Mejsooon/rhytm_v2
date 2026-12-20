// The meal plan of one answer. The model names dishes and which of them goes where; the portions, the sums and the
// checks are made here, and only days that passed in their final form leave it.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { plain } from "@/features/food/library";
import { autoMacro, canEdit, dayTarget, entryValue, foodIndex, goalOn, MEALS, mealOf, plus, recipeMacro, times, ZERO, type DayTarget, type FoodData, type GoalKind, type Macro, type Meal } from "@/features/food/model";
import { shortDay } from "@/features/sport/week-model";
import { MAX_MENU_DAYS, type MenuDay, type MenuDish, type MenuForm, type MenuRecipe, type MenuVariant } from "../changes/menu";
import { clean } from "../context/facts";
import { breaks, findFood, foodList, macroText, type Food, type Portion } from "./nutrition";

export type DishInput = { name: string; minutes?: number | null; items: Portion[] };
export type DayInput = { date: IsoDate; meals: { meal: Meal; dish: string }[] };
export type MenuInput = { isNew: boolean; goal?: GoalKind; exclude: string[]; dishes: DishInput[]; days: DayInput[] };

// food: for the exclusions; macro: of one serving; problems: why it cannot be used at all
type Dish = { id: string; name: string; macro: Macro; food: Food; recipe?: MenuRecipe; problems: string[] };
type Layout = { meal: Meal; dish: string }[];
type Fitted = { meals: { meal: Meal; dish: Dish; qty: number }[]; total: Macro; problems: string[] };

const PORTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const KCAL_TOLERANCE = 0.07;
const PROTEIN_TOLERANCE = 0.1;
const MIN_MEALS = 3;
const MAX_OTHER_DINNERS = 3;
// Every round costs, and what is still wrong then is put right here
const MAX_ROUNDS = 3;
const DEFAULT_MINUTES = 20;
const byMeal = (a: { meal: Meal }, b: { meal: Meal }) => mealOf(a.meal).startMin - mealOf(b.meal).startMin;
const keyOf = (name: string) => plain(name).trim().replace(/\s+/g, " ");

const READY = "Dni i potrawy pokaże karta w aplikacji, z przyciskiem zapisu. Napisz tylko 1–2 krótkie zdania: na czym stoi ten plan i co zostało przyjęte. Nie wypisuj dni, potraw, wag ani tabeli i nie pisz, że coś jest już zapisane. Nie pisz, że coś na pewno jest wolne od alergenu.";

export function createMenuDraft(food: FoodData, previous: MenuForm | null = null) {
  const foods = foodList(food);
  const products = foods.filter((f) => f.kind === "product");
  const index = foodIndex(food);
  const ownRecipes = new Map<string, Dish & { meal: Meal }>(food.recipes.flatMap((r) => {
    const { grams, ...macro } = recipeMacro(r, index.products);
    const own = foods.find((f) => f.kind === "recipe" && f.id === r.id);
    return own && grams > 0 ? [[keyOf(r.name), { id: r.id, name: r.name, macro, food: own, problems: [], meal: r.meal }] as [string, Dish & { meal: Meal }]] : [];
  }));
  const dishes = new Map<string, Dish>();
  const days = new Map<IsoDate, Layout>();
  const exclude = new Set<string>();
  let goal: GoalKind | undefined;
  let rounds = 0;

  function makeDish({ name, minutes, items }: DishInput, id: string = crypto.randomUUID()): Dish {
    const title = clean(name, 80);
    const found = items.map((item) => ({ ...item, food: findFood(item.food, products)?.food, asked: item.food }));
    const grams = new Map<Food, number>();
    for (const { food: product, grams: g } of found) if (product) grams.set(product, (grams.get(product) ?? 0) + Math.max(1, Math.round(g)));
    const parts = [...grams.keys()].flatMap((p) => p.parts);
    const unknown = found.filter((x) => !x.food).map((x) => `„${clean(x.asked)}”`);
    return {
      id,
      name: title,
      macro: [...grams].reduce((a, [p, g]) => plus(a, times(p.per100, g / 100)), ZERO),
      food: { id, kind: "recipe", name: title, isOwn: true, per100: ZERO, parts: [{ name: title, aisle: "inne" }, ...parts] },
      recipe: { meal: "lu", timeMin: Math.min(600, Math.max(1, Math.round(minutes ?? DEFAULT_MINUTES))), items: [...grams].map(([p, g]) => [p.id, Math.min(2000, g)]) },
      problems: [...(grams.size === 0 && unknown.length === 0 ? [`Podaj składniki potrawy „${title}”.`] : []), ...(unknown.length > 0 ? [`W potrawie „${title}” nie ma w bazie: ${unknown.join(", ")}. Użyj prostszych nazw.`] : [])],
    };
  }

  function dishOf(name: string): Dish {
    const key = keyOf(name);
    const known = ownRecipes.get(key) ?? dishes.get(key);
    if (known) return known;
    const similar = findFood(name, foods.filter((f) => f.kind === "recipe"));
    const own = similar?.isExact ? ownRecipes.get(keyOf(similar.food.name)) : undefined;
    return own ?? makeDish({ name, items: [] });
  }

  // The last plan of this conversation, so that "zamień środę" needs only that one day
  function takePrevious(): void {
    if (!previous) return;
    const names = previous.dishes.map((d) => keyOf(d.name));
    for (const { id, name, recipe } of previous.dishes) {
      if (!recipe) continue;
      const items = recipe.items.flatMap(([productId, grams]) => {
        const product = products.find((p) => p.id === productId);
        return product ? [{ food: product.name, grams }] : [];
      });
      dishes.set(keyOf(name), makeDish({ name, minutes: recipe.timeMin, items }, id));
    }
    for (const day of previous.days) if (day.date >= food.today) days.set(day.date, day.variants[0].meals.map((m) => ({ meal: m.meal, dish: names[m.dish] })));
    previous.exclude.forEach((e) => exclude.add(e));
    goal = previous.goal;
  }

  function targetOn(date: IsoDate): DayTarget {
    const saved = goalOn(food.goals, date, food.weightKg);
    const used = goal && goal !== saved.goal ? { ...saved, goal, ...(autoMacro(goal, food.weightKg) ?? { proteinG: null, fatG: null }) } : saved;
    return dayTarget({ ...food, goals: [used] }, date);
  }
  const plannedOn = (date: IsoDate) => food.entries.filter((e) => e.date === date && e.status !== "skipped").map((e) => ({ meal: e.meal, ...entryValue(e, index) }));
  // Whole kcal of every meal, as Food shows them
  const valueOf = (dish: Dish, qty: number): Macro => {
    const value = times(dish.macro, qty);
    return { ...value, kcal: Math.round(value.kcal) };
  };

  // only: the meals whose portions may change; the rest keeps the portions of `from`
  function fit(date: IsoDate, layout: Layout, from?: Fitted, only?: Meal): Fitted {
    const target = targetOn(date);
    const fixed = plannedOn(date);
    const taken = new Set(fixed.map((e) => e.meal));
    const eaten = fixed.reduce<Macro>(plus, ZERO);
    const free = [...layout].sort(byMeal).filter((m, i, all) => !taken.has(m.meal) && all.findIndex((x) => x.meal === m.meal) === i).map((m) => ({ meal: m.meal, dish: dishOf(m.dish) }));
    // A part of a day cannot meet the goal of the whole day
    const isWhole = free.length + taken.size >= MIN_MEALS;
    let best: { qty: number[]; total: Macro; score: number } | null = null;
    const look = (qty: number[], total: Macro) => {
      const meal = free[qty.length];
      if (!meal) {
        const kcal = Math.abs(total.kcal - target.kcal) / target.kcal;
        const protein = target.p ? Math.max(0, 1 - total.p / target.p) : 0;
        // Meeting both comes first, then portions that are easy to cook: close to one and without quarters
        const score = Math.max(0, kcal - KCAL_TOLERANCE) * 100 + Math.max(0, protein - PROTEIN_TOLERANCE) * 50 + kcal + protein + qty.reduce((a, q) => a + Math.abs(q - 1) * 0.04 + (q % 0.5 === 0 ? 0 : 0.015), 0);
        if (!best || score < best.score) best = { qty, total, score };
        return;
      }
      const kept = only && meal.meal !== only ? from?.meals.find((m) => m.meal === meal.meal)?.qty : undefined;
      for (const q of kept !== undefined ? [kept] : isWhole ? PORTIONS : [1]) look([...qty, q], plus(total, valueOf(meal.dish, q)));
    };
    look([], eaten);
    const { qty, total } = best!;
    const name = (dish: Dish) => `„${dish.name}”`;
    const problems = [
      ...(date < food.today || !canEdit(date, food.today, food.weekStart) ? ["Na ten dzień nie da się już albo jeszcze planować."] : []),
      ...(free.length === 0 ? ["Wszystkie podane posiłki są już w planie tego dnia."] : []),
      ...new Set(free.flatMap(({ dish }) => dish.problems)),
      ...free.flatMap(({ dish }) => [...exclude].flatMap((e) => {
        const part = breaks(e, dish.food);
        return part ? [`${name(dish)} łamie wykluczenie „${clean(e)}”${part === dish.name ? "" : ` (${part})`}.`] : [];
      })),
      ...(!isWhole && days.size > 1 ? [`Za mało posiłków, potrzebne są co najmniej ${MIN_MEALS}.`] : []),
      ...(total.kcal > target.kcal * (1 + KCAL_TOLERANCE) ? [`Kalorie za wysokie o ${Math.round(total.kcal - target.kcal)} także przy małych porcjach.`] : []),
      ...(isWhole && total.kcal < target.kcal * (1 - KCAL_TOLERANCE) ? [`Kalorie za niskie o ${Math.round(target.kcal - total.kcal)} także przy dużych porcjach.`] : []),
      ...(isWhole && target.p && total.p < target.p * (1 - PROTEIN_TOLERANCE) ? [`Brakuje ${Math.round(target.p - total.p)} g białka.`] : []),
    ];
    return { meals: free.map((m, i) => ({ ...m, qty: qty[i] })), total, problems };
  }

  const sortedDays = () => [...days].sort(([a], [b]) => a.localeCompare(b));

  // Other dinners from this plan and from the own recipes. The rest of the day stays, unless the day needs it.
  function otherDinners(date: IsoDate, layout: Layout, base: Fitted, near: Set<string>): Fitted[] {
    const dinner = base.meals.find((m) => m.meal === "di");
    if (!dinner) return [];
    const inPlan = [...days.values()].flat().filter((m) => m.meal === "di" || m.meal === "lu").map((m) => dishOf(m.dish));
    const own = [...ownRecipes.values()].filter((r) => r.meal === "di" || r.meal === "lu");
    const today = new Set(base.meals.map((m) => m.dish.id));
    const others = [...new Map([...inPlan, ...own].map((d) => [d.id, d])).values()].filter((d) => !today.has(d.id)).sort((a, b) => Number(near.has(a.id)) - Number(near.has(b.id)));
    const result: Fitted[] = [];
    for (const dish of others) {
      if (result.length === MAX_OTHER_DINNERS) break;
      const next = layout.map((m) => (m.meal === "di" ? { ...m, dish: keyOf(dish.name) } : m));
      const kept = fit(date, next, base, "di");
      const fitted = kept.problems.length === 0 ? kept : fit(date, next);
      if (fitted.problems.length === 0) result.push(fitted);
    }
    return result;
  }

  // The meals of a good day, for one that the model could not get right
  function repair(date: IsoDate, good: [IsoDate, Layout][]): Layout | null {
    const near = [addDays(date, -1), addDays(date, 1)];
    const options = [...good].sort(([a], [b]) => Number(near.includes(a)) - Number(near.includes(b)));
    return options.find(([, layout]) => fit(date, layout).problems.length === 0)?.[1] ?? null;
  }

  return {
    isEmpty: () => days.size === 0,

    // What the model gets back: which days are right and what is wrong with the rest
    add(input: MenuInput): string {
      if (rounds === 0 && !input.isNew) takePrevious();
      if (input.isNew && rounds === 0) goal = undefined;
      rounds++;
      goal = input.goal ?? goal;
      input.exclude.forEach((e) => e.trim() && exclude.add(e.trim()));
      for (const dish of input.dishes) dishes.set(keyOf(dish.name), makeDish(dish, dishes.get(keyOf(dish.name))?.id));
      for (const { date, meals } of input.days) if (days.has(date) || days.size < MAX_MENU_DAYS) days.set(date, meals);
      const checked = sortedDays().map(([date, layout]) => ({ date, target: targetOn(date), fixed: plannedOn(date), ...fit(date, layout) }));
      const bad = checked.filter((d) => d.problems.length > 0);
      const lines = checked.map(({ date, target, total, problems, meals, fixed }) => {
        const ok = problems.length === 0 ? "W porządku." : `DO POPRAWY: ${problems.join(" ")}`;
        const already = fixed.length > 0 ? ` Już w planie: ${[...new Set(fixed.map((e) => mealOf(e.meal).acc))].join(", ")}.` : "";
        return `${shortDay(date)} (${date}): ${macroText(total)}. Cel: ${target.kcal} kcal${target.p === null ? "" : `, białko ${target.p} g`}.${already} ${meals.map((m) => `${mealOf(m.meal).label}: ${m.dish.name}`).join(", ")}. ${ok}`;
      });
      if (bad.length === 0) return [...lines, "Cały plan jest sprawdzony.", READY].join("\n");
      if (rounds >= MAX_ROUNDS) return [...lines, "Nie poprawiaj już planu, resztę dopasuje aplikacja.", READY].join("\n");
      return [...lines, "Popraw tylko te dni: wywołaj plan_meals z isNew = false i podaj w nim same zmienione potrawy i dni. Porcje dobiera aplikacja, więc zmieniaj potrawy albo ich skład, nie wagi całego dnia."].join("\n");
    },

    // null = no plan that could be shown. Every day in it has been checked as it is there.
    finish(): MenuForm | null {
      const open = sortedDays().filter(([date]) => date >= food.today && canEdit(date, food.today, food.weekStart) && MEALS.some((m) => !plannedOn(date).some((e) => e.meal === m.key)));
      const good = open.filter(([date, layout]) => fit(date, layout).problems.length === 0);
      for (const [date] of open) {
        if (good.some(([d]) => d === date)) continue;
        const layout = repair(date, good);
        if (!layout) return null;
        days.set(date, layout);
      }
      if (open.length === 0) return null;
      const planned = open.map(([date]) => ({ date, layout: days.get(date)!, base: fit(date, days.get(date)!) }));

      const list: MenuDish[] = [];
      const takenNames = new Set([...ownRecipes.keys()]);
      const place = new Map<string, number>();
      const toVariant = ({ meals, total }: Fitted): MenuVariant => ({
        kcal: Math.round(total.kcal),
        meals: [...meals].sort(byMeal).map(({ meal, dish, qty }) => {
          if (!place.has(dish.id)) {
            place.set(dish.id, list.length);
            let name = dish.name;
            for (let n = 2; dish.recipe && takenNames.has(keyOf(name)); n++) name = `${dish.name} (${n})`;
            if (dish.recipe) takenNames.add(keyOf(name));
            list.push({ id: dish.id, name, ...(dish.recipe && { recipe: { ...dish.recipe, meal } }) });
          }
          return { meal, dish: place.get(dish.id)!, qty };
        }),
      });
      const result = planned.map(({ date, layout, base }, i): MenuDay => {
        const near = new Set([planned[i - 1], planned[i + 1]].flatMap((d) => d?.base.meals.map((m) => m.dish.id) ?? []));
        const trainings = food.trainings[date] ?? [];
        return {
          date,
          training: trainings.length > 0 ? trainings.map((t) => clean(t.title, 40)).join(", ") : null,
          need: targetOn(date).kcal,
          fixed: plannedOn(date).map((e) => clean(e.name, 60)),
          variants: [base, ...otherDinners(date, layout, base, near)].map(toVariant),
        };
      });
      return { dishes: list, days: result, exclude: [...exclude], ...(goal && { goal }) };
    },
  };
}
export type MenuDraft = ReturnType<typeof createMenuDraft>;
