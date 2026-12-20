// The meal plan of one answer. The model decides what is in it; code adds up, tells how far a day is from the goal and
// keeps out what the person must not eat. A day far from the goal is the model's call and is shown as it is.
import type { IsoDate } from "@/components/controls/calendar-math";
import { FOOD_LIBRARY, guessAisle, plain, sameWord, words } from "@/features/food/library";
import { autoMacro, canEdit, dayTarget, entryValue, foodIndex, goalOn, MEALS, mealOf, plus, recipeMacro, times, ZERO, type DayTarget, type FoodData, type GoalKind, type Macro, type Meal } from "@/features/food/model";
import { shortDay } from "@/features/sport/week-model";
import { MAX_MENU_DAYS, type MenuDay, type MenuDish, type MenuForm, type MenuProduct, type MenuRecipe, type MenuVariant } from "../changes/menu";
import { clean } from "../context/facts";
import { breaks, isKnownExclusion, readExclusions } from "./exclusions";
import { findFood, foodList, macroText, type Food, type Portion } from "./nutrition";

export type DishInput = { name: string; minutes?: number | null; items: Portion[] };
// qty: exactly so many servings; without it code chooses
export type DayInput = { date: IsoDate; meals: { meal: Meal; dish: string; qty?: number | null }[] };
// What the database does not have. sameAs: the name in the database that it is close enough to; per100: from a label or
// estimated, with what it contains.
export type ProductInput = { name: string; sameAs?: string | null; per100?: Macro | null; contains?: string[] | null };
// kcal: of the whole day, when the person named a number. allowAgain: exclusions that the person has taken back; saidNow:
// their last message names it
export type MenuInput = { isNew: boolean; saidNow?: (exclusion: string) => boolean; goal?: GoalKind; kcal?: number; products?: ProductInput[]; exclude: string[]; allowAgain?: string[]; dishes: DishInput[]; days: DayInput[] };

// food: for the exclusions; macro: of one serving; missing: ingredients without values; guessed: counted as the
// closest product; isRough: some of it is estimated
type Dish = { id: string; name: string; macro: Macro; food: Food; recipe?: MenuRecipe; missing: string[]; guessed: [asked: string, as: string][]; isRough: boolean };
type Layout = DayInput["meals"];
// blocks: what must not be eaten; notes: how far from the goal, for the model to judge. score: the lower the better
type Fitted = { meals: { meal: Meal; dish: Dish; qty: number }[]; total: Macro; blocks: string[]; notes: string[]; score: number };

const PORTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const KCAL_TOLERANCE = 0.07;
const PROTEIN_TOLERANCE = 0.1;
const MIN_MEALS = 3;
const MAX_OTHER_DINNERS = 3;
// Every round costs. After the last one the plan is shown with what is known.
const MAX_ROUNDS = 3;
const MIN_KCAL = 1500;
const MAX_KCAL = 6000;
const DEFAULT_MINUTES = 20;
// Found by no name, so the dish says what is missing
const GONE = "(usunięty produkt)";
const byMeal = (a: { meal: Meal }, b: { meal: Meal }) => mealOf(a.meal).startMin - mealOf(b.meal).startMin;
const keyOf = (name: string) => plain(name).trim().replace(/\s+/g, " ");
const listed = (names: readonly string[]) => names.map((name) => `„${clean(name)}”`).join(", ");

const READY = "Dni, potrawy i kalorie pokaże karta w aplikacji, z przyciskiem zapisu, więc ich nie wypisuj i nie pisz, że coś jest już zapisane. Napisz krótko to, co ta osoba powinna wiedzieć o tym planie: jakie kalorie są przyjęte, co odbiega od prośby albo od celu i dlaczego, co jest tylko oszacowane. O badaniach napisz tylko wtedy, gdy o nie prosi. O sobie pisz bez form rodzaju: „w planie nie ma ryb”, nigdy „pominąłem” ani „przyjąłem”. Nie pisz, że coś na pewno jest wolne od alergenu.";

export function createMenuDraft(food: FoodData, previous: MenuForm | null = null) {
  const foods = foodList(food);
  const products = foods.filter((f) => f.kind === "product");
  const index = foodIndex(food);
  const ownRecipes = new Map<string, Dish & { meal: Meal }>(food.recipes.flatMap((r) => {
    const { grams, ...macro } = recipeMacro(r, index.products);
    const own = foods.find((f) => f.kind === "recipe" && f.id === r.id);
    return own && grams > 0 ? [[keyOf(r.name), { id: r.id, name: r.name, macro, food: own, missing: [], guessed: [], isRough: false, meal: r.meal }] as [string, Dish & { meal: Meal }]] : [];
  }));
  // Not in the database: new products by their id, and what a name of the model stands for
  const added = new Map<string, MenuProduct>();
  const aliases = new Map<string, Food>();
  // inputs: as the model gave them, to count again when a missing product is known
  const inputs = new Map<string, DishInput>();
  const dishes = new Map<string, Dish>();
  const days = new Map<IsoDate, Layout>();
  const exclude = new Set<string>();
  let goal: GoalKind | undefined;
  let kcal: number | undefined;
  let rounds = 0;
  let failure: string | null = null;

  const foodOf = (p: MenuProduct): Food => ({ id: p.id, kind: "product", name: p.name, isOwn: true, per100: p.per100, parts: [p.name, ...p.contains].map((name) => ({ name, aisle: guessAisle(name) })) });
  const findProduct = (name: string): Food | undefined => aliases.get(keyOf(name)) ?? findFood(name, products)?.food;

  // Products that share the most words with the name; the first word says what it is, so it weighs more
  function similarTo(name: string): Food[] {
    const [head = "", ...rest] = words(name);
    const has = (names: string[], w: string) => names.some((n) => sameWord(w, n));
    const ranked = products.map((f) => ({ f, own: words(f.name) })).map(({ f, own }) => ({ f, rank: Number(has(own, head)) * 2 + rest.filter((w) => has(own, w)).length }));
    const best = Math.max(0, ...ranked.map((x) => x.rank));
    return best === 0 ? [] : ranked.filter((x) => x.rank === best).map((x) => x.f);
  }
  // The middle one by kcal: a plain roll, not the crumbs and not the gluten free one. Good enough to add up, and the model
  // and the person are told.
  function closest(name: string): Food | undefined {
    const list = similarTo(name).sort((a, b) => a.per100.kcal - b.per100.kcal);
    return list[Math.floor((list.length - 1) / 2)];
  }

  // Returns why it cannot be used
  function addProduct({ name, sameAs, per100, contains }: ProductInput): string | null {
    const title = clean(name, 80);
    if (sameAs) {
      const known = findFood(sameAs, products)?.food;
      if (!known) return `„${clean(sameAs)}” też nie ma w bazie.`;
      aliases.set(keyOf(name), known);
      return null;
    }
    if (!per100) return `Podaj dla „${title}” sameAs albo per100.`;
    const { kcal: energy, p, f, c } = per100;
    const isPossible = [energy, p, f, c].every((n) => Number.isFinite(n) && n >= 0) && energy <= 900 && p + f + c <= 100 && Math.abs(4 * p + 9 * f + 4 * c - energy) <= Math.max(40, energy * 0.3);
    if (!isPossible) return `Wartości dla „${title}” nie mogą być prawdziwe na 100 g: kalorie muszą pasować do białka, tłuszczu i węglowodanów.`;
    const round = (n: number) => Math.round(n * 10) / 10;
    const product: MenuProduct = { id: `new:${crypto.randomUUID()}`, name: title, per100: { kcal: round(energy), p: round(p), f: round(f), c: round(c) }, contains: (contains ?? []).map((x) => clean(x, 40)).slice(0, 12) };
    added.set(product.id, product);
    aliases.set(keyOf(name), foodOf(product));
    return null;
  }

  function makeDish({ name, minutes, items }: DishInput, id: string = crypto.randomUUID()): Dish {
    const title = clean(name, 80);
    const found = items.map((item) => {
      const known = findProduct(item.food);
      return { grams: Math.max(1, Math.round(item.grams)), asked: item.food, food: known ?? closest(item.food), isGuess: !known };
    });
    const missing = found.filter((x) => !x.food).map((x) => x.asked);
    const guessed = found.flatMap((x): [string, string][] => (x.food && x.isGuess ? [[x.asked, x.food.name]] : []));
    const used = new Map<string, { food: Food; grams: number }>();
    for (const { food: product, grams } of found) if (product) used.set(product.id, { food: product, grams: Math.min(2000, (used.get(product.id)?.grams ?? 0) + grams) });
    const list = [...used.values()];
    return {
      id,
      name: title,
      macro: list.reduce((a, { food: p, grams }) => plus(a, times(p.per100, grams / 100)), ZERO),
      // Also the ones that are not in the database: their names alone can say that they must not be there
      food: { id, kind: "recipe", name: title, isOwn: true, per100: ZERO, parts: [...list.flatMap(({ food: p }) => p.parts), ...[title, ...missing, ...guessed.map(([asked]) => asked)].map((x): Food["parts"][number] => ({ name: x, aisle: "inne" }))] },
      recipe: { meal: "lu", timeMin: Math.min(600, Math.max(1, Math.round(minutes ?? DEFAULT_MINUTES))), items: list.map(({ food: p, grams }) => [p.id, grams]) },
      missing: items.length === 0 ? [title] : missing,
      guessed,
      isRough: missing.length > 0 || guessed.length > 0 || items.length === 0 || list.some(({ food: p }) => added.has(p.id)),
    };
  }

  const uncheckedOnes = () => [...exclude].filter((e) => !isKnownExclusion(e, foods));

  function dishOf(name: string): Dish {
    const key = keyOf(name);
    const known = ownRecipes.get(key) ?? dishes.get(key);
    if (known) return known;
    const similar = findFood(name, foods.filter((f) => f.kind === "recipe"));
    const own = similar?.isExact ? ownRecipes.get(keyOf(similar.food.name)) : undefined;
    // "Baton orzechowy" alone as a snack is a product, not a dish without ingredients
    return own ?? makeDish({ name, items: [] });
  }

  // A library product gets a row of its own with the first save, and then the list has only that row
  function nameOfProduct(id: string): string | undefined {
    const made = previous?.products?.find((p) => p.id === id);
    if (made) return made.name;
    const own = food.products.find((p) => p.id === id || `lib:${p.libraryKey}` === id);
    const library = FOOD_LIBRARY.find((l) => `lib:${l.key}` === id);
    return own?.name ?? products.find((p) => p.id === id || (library && keyOf(p.name) === keyOf(library.name)))?.name;
  }

  // The last plan of this conversation, so that "zamień środę" needs only that one day
  function takePrevious(): void {
    if (!previous) return;
    const names = previous.dishes.map((d) => keyOf(d.name));
    for (const p of previous.products ?? []) {
      // Saved meanwhile, so it is in the database
      if (products.some((x) => keyOf(x.name) === keyOf(p.name))) continue;
      added.set(p.id, p);
      aliases.set(keyOf(p.name), foodOf(p));
    }
    for (const { id, name, recipe } of previous.dishes) {
      if (!recipe) continue;
      const dish = { name, minutes: recipe.timeMin, items: recipe.items.map(([productId, grams]) => ({ food: nameOfProduct(productId) ?? GONE, grams })) };
      inputs.set(keyOf(name), dish);
      dishes.set(keyOf(name), makeDish(dish, id));
    }
    for (const day of previous.days) if (day.date >= food.today) days.set(day.date, day.variants[0].meals.map((m) => ({ meal: m.meal, dish: names[m.dish] })));
    goal = previous.goal;
    kcal = previous.kcal;
  }

  function targetOn(date: IsoDate): DayTarget {
    const saved = goalOn(food.goals, date, food.weightKg);
    const used = goal && goal !== saved.goal ? { ...saved, goal, ...(autoMacro(goal, food.weightKg) ?? { proteinG: null, fatG: null }) } : saved;
    const target = dayTarget({ ...food, goals: [used] }, date);
    return kcal === undefined ? target : { ...target, kcal, base: kcal, training: 0 };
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
    const free = [...layout].sort(byMeal).filter((m, i, all) => !taken.has(m.meal) && all.findIndex((x) => x.meal === m.meal) === i).map((m) => ({ meal: m.meal, dish: dishOf(m.dish), exact: m.qty }));
    // A part of a day cannot meet the goal of the whole day
    const isWhole = free.length + taken.size >= MIN_MEALS;
    let best: { qty: number[]; total: Macro; score: number } | null = null;
    const look = (qty: number[], total: Macro) => {
      const meal = free[qty.length];
      if (!meal) {
        const off = Math.abs(total.kcal - target.kcal) / target.kcal;
        const protein = target.p ? Math.max(0, 1 - total.p / target.p) : 0;
        // Meeting both comes first, then portions that are easy to cook: close to one and without quarters
        const score = Math.max(0, off - KCAL_TOLERANCE) * 100 + Math.max(0, protein - PROTEIN_TOLERANCE) * 50 + off + protein + qty.reduce((a, q) => a + Math.abs(q - 1) * 0.04 + (q % 0.5 === 0 ? 0 : 0.015), 0);
        if (!best || score < best.score) best = { qty, total, score };
        return;
      }
      const kept = meal.exact ?? (only && meal.meal !== only ? from?.meals.find((m) => m.meal === meal.meal)?.qty : undefined);
      for (const q of kept !== undefined ? [kept] : isWhole ? PORTIONS : [1]) look([...qty, q], plus(total, valueOf(meal.dish, q)));
    };
    look([], eaten);
    const { qty, total, score } = best!;
    return {
      meals: free.map(({ meal, dish }, i) => ({ meal, dish, qty: qty[i] })),
      total,
      score,
      blocks: [...new Set(free.flatMap(({ dish }) => blocksOf(dish)))],
      notes: [
        ...(!isWhole && days.size > 1 ? [`Tylko ${free.length + taken.size} z ${MIN_MEALS} posiłków potrzebnych na cały dzień.`] : []),
        ...(total.kcal > target.kcal * (1 + KCAL_TOLERANCE) ? [`O ${Math.round(total.kcal - target.kcal)} kcal za dużo.`] : []),
        ...(isWhole && total.kcal < target.kcal * (1 - KCAL_TOLERANCE) ? [`O ${Math.round(target.kcal - total.kcal)} kcal za mało.`] : []),
        ...(isWhole && target.p && total.p < target.p * (1 - PROTEIN_TOLERANCE) ? [`O ${Math.round(target.p - total.p)} g białka mniej niż cel.`] : []),
      ],
    };
  }
  const blocksOf = (dish: Dish): string[] =>
    [...exclude].flatMap((e) => {
      const part = breaks(e, dish.food);
      return part ? [`„${dish.name}” łamie wykluczenie „${clean(e)}”${part === dish.name ? "" : ` (${part})`}.`] : [];
    });

  const sortedDays = () => [...days].sort(([a], [b]) => a.localeCompare(b));
  const isFull = (date: IsoDate) => MEALS.every((m) => plannedOn(date).some((e) => e.meal === m.key));
  const canPlan = (date: IsoDate) => date >= food.today && canEdit(date, food.today, food.weekStart);
  // Days with a meal of the plan in them. What is planned already stays.
  const openDays = () => sortedDays().filter(([date, layout]) => canPlan(date) && layout.some((m) => !plannedOn(date).some((e) => e.meal === m.meal)));

  // Other dinners from this plan and from the own recipes. The rest of the day stays, unless the day needs it.
  function otherDinners(date: IsoDate, layout: Layout, base: Fitted, near: Set<string>): Fitted[] {
    if (!base.meals.some((m) => m.meal === "di")) return [];
    const inPlan = [...days.values()].flat().filter((m) => m.meal === "di" || m.meal === "lu").map((m) => dishOf(m.dish));
    const own = [...ownRecipes.values()].filter((r) => r.meal === "di" || r.meal === "lu");
    const today = new Set(base.meals.map((m) => m.dish.id));
    const others = [...new Map([...inPlan, ...own].map((d) => [d.id, d])).values()].filter((d) => !today.has(d.id) && d.missing.length === 0).sort((a, b) => Number(near.has(a.id)) - Number(near.has(b.id)));
    const isFine = (x: Fitted) => x.blocks.length === 0 && x.notes.length <= base.notes.length;
    const result: Fitted[] = [];
    for (const dish of others) {
      if (result.length === MAX_OTHER_DINNERS) break;
      const next = layout.map((m) => (m.meal === "di" ? { meal: m.meal, dish: dish.name } : m));
      const kept = fit(date, next, base, "di");
      const fitted = isFine(kept) ? kept : fit(date, next);
      if (isFine(fitted)) result.push(fitted);
    }
    return result;
  }

  // Another dish in place of every one that the person must not eat, as close to the goal as it can be
  function replaceBlocked(date: IsoDate, layout: Layout): Layout | null {
    const inPlan = [...days.values()].flat();
    let next = layout;
    for (const { meal, dish } of layout) {
      if (blocksOf(dishOf(dish)).length === 0) continue;
      const names = new Set([...inPlan.filter((m) => m.meal === meal).map((m) => m.dish), ...[...ownRecipes.values()].filter((r) => r.meal === meal).map((r) => r.name)]);
      const options = [...names].filter((name) => blocksOf(dishOf(name)).length === 0).map((name) => next.map((m) => (m.meal === meal ? { meal, dish: name } : m)));
      if (options.length === 0) return null;
      next = options.map((option) => ({ option, score: fit(date, option).score })).sort((a, b) => a.score - b.score)[0].option;
    }
    return next;
  }

  // The one thing that code decides: nothing excluded gets out. dropped: days for which there is nothing else.
  function settle(): { changed: string[]; dropped: { date: IsoDate; why: string }[] } {
    const result = { changed: [] as string[], dropped: [] as { date: IsoDate; why: string }[] };
    for (const [date, layout] of openDays()) {
      const why = fit(date, layout).blocks.join(" ");
      if (!why) continue;
      const next = replaceBlocked(date, layout);
      if (!next) {
        days.delete(date);
        result.dropped.push({ date, why });
        continue;
      }
      days.set(date, next);
      const put = next.filter((m) => !layout.some((x) => x.meal === m.meal && keyOf(x.dish) === keyOf(m.dish))).map((m) => `${mealOf(m.meal).acc} na „${dishOf(m.dish).name}”`);
      result.changed.push(`${shortDay(date)}: ${put.join(", ")} (powód: ${why})`);
    }
    return result;
  }

  const usedDishes = () => openDays().flatMap(([date, layout]) => layout.filter((m) => !plannedOn(date).some((e) => e.meal === m.meal)).map((m) => dishOf(m.dish)));
  const missingNow = () => [...new Set(usedDishes().flatMap((d) => d.missing))];
  const guessedNow = () => [...new Map(usedDishes().flatMap((d) => d.guessed)).entries()].map(([asked, as]) => `„${clean(asked)}” jako „${as}”`);

  return {
    // Why nothing is left to show although there was a plan: only because of what must not be eaten. null otherwise.
    failure: () => failure,

    // What the model gets back: the sums and what it may want to change
    add(input: MenuInput): string {
      if (input.kcal !== undefined && (input.kcal < MIN_KCAL || input.kcal > MAX_KCAL)) return `Plan może mieć od ${MIN_KCAL} do ${MAX_KCAL} kcal na dzień. Nie układaj go dla innej liczby i powiedz dlaczego.`;
      if (rounds === 0 && !input.isNew) takePrevious();
      rounds++;
      goal = input.goal ?? goal;
      kcal = input.kcal ?? kcal;
      // An allergy told for the last plan holds for a new one too
      if (rounds === 1) previous?.exclude.forEach((e) => exclude.add(e));
      readExclusions(input.exclude).forEach((e) => exclude.add(e));
      for (const back of readExclusions(input.allowAgain ?? [])) for (const e of exclude) if (keyOf(e) === keyOf(back) && (input.saidNow?.(e) !== false || (input.exclude.length > 0 && !isKnownExclusion(e, foods)))) exclude.delete(e);
      const unknown = uncheckedOnes();

      const refused = (input.products ?? []).flatMap((p) => addProduct(p) ?? []);
      // Dishes from before get the products that were missing then. A new id, because their ingredients are others now.
      for (const [key, dish] of inputs) if (dishes.get(key)!.missing.length + dishes.get(key)!.guessed.length > 0) dishes.set(key, makeDish(dish));
      // A new id also for the old name: the recipe saved under the old one keeps its old ingredients
      for (const dish of input.dishes) {
        inputs.set(keyOf(dish.name), dish);
        dishes.set(keyOf(dish.name), makeDish(dish));
      }
      for (const { date, meals } of input.days) if (days.has(date) || days.size < MAX_MENU_DAYS) days.set(date, meals);

      const { changed, dropped } = settle();
      const missing = missingNow();
      const guessed = guessedNow();
      const names = (dates: IsoDate[]) => dates.map(shortDay).join(", ");
      const closed = sortedDays().map(([date]) => date);
      const full = closed.filter((date) => canPlan(date) && isFull(date));
      const past = closed.filter((date) => !canPlan(date));
      const lines = [
        ...openDays().map(([date, layout]) => {
          const { total, notes, meals } = fit(date, layout);
          const target = targetOn(date);
          const fixed = [...new Set(plannedOn(date).map((e) => mealOf(e.meal).acc))];
          return [
            `${shortDay(date)} (${date}): ${macroText(total)}. Cel: ${target.kcal} kcal${target.p === null ? "" : `, białko ${target.p} g`}.`,
            ...(fixed.length > 0 ? [`Już w planie: ${fixed.join(", ")}.`] : []),
            `${meals.map((m) => `${mealOf(m.meal).label}: ${m.dish.name} ×${String(m.qty).replace(".", ",")}`).join(", ")}.`,
            ...notes,
          ].join(" ");
        }),
        ...(full.length > 0 ? [`Te dni mają już wszystkie posiłki i zostają bez zmian: ${names(full)}. Nie ma ich na karcie.`] : []),
        ...(past.length > 0 ? [`Na te dni nie da się planować: ${names(past)}.`] : []),
        ...(exclude.size > 0 ? [`Wykluczenia w tym planie: ${[...exclude].map((e) => clean(e)).join(", ")}.`] : []),
        ...(changed.length > 0 ? [`Aplikacja podmieniła potrawy z wykluczonymi składnikami: ${changed.join(" ")}`] : []),
        ...(dropped.length > 0 ? [`Te dni wypadły, bo mają wykluczony składnik i nie ma czym go zastąpić: ${dropped.map((d) => `${shortDay(d.date)} (${d.why})`).join(" ")}`] : []),
        ...refused,
      ];
      const isLast = rounds >= MAX_ROUNDS;
      failure = openDays().length === 0 && dropped.length > 0 ? [...new Set(dropped.map((d) => d.why))].join(" ") : null;
      if (openDays().length === 0) return [...lines, "Nie ma czego pokazać na karcie. Powiedz dlaczego i nie pisz, że plan jest gotowy."].join("\n");
      if (unknown.length > 0 && rounds === 1) return [...lines, `Aplikacja nie rozpoznaje wykluczeń: ${listed(unknown)}. Wywołaj plan_meals z isNew = false i podaj w exclude konkretne produkty, których dotyczą, po jednym na pozycję, a w allowAgain nierozpoznane nazwy.`].join("\n");
      return [
        ...lines,
        ...(guessed.length > 0 ? [`Nie ma ich w bazie, więc są policzone jako najbliższy produkt: ${guessed.join(", ")}. Zwykłym produktom to wystarcza.${isLast ? "" : " Dla markowego albo źle dobranego podaj lepsze wartości: wywołaj plan_meals z isNew = false i samym products (sameAs albo per100 i contains, z find_product lub oszacowane)."}`] : []),
        ...(missing.length > 0 ? [`Niepoliczone, bo nie ma ich w bazie ani niczego podobnego: ${listed(missing)}. ${isLast ? "Powiedz to." : "Podaj je w products: per100 i contains, z find_product albo oszacowane."}`] : []),
        ...(unknown.length > 0 ? [`Tych wykluczeń aplikacja nie umie sprawdzić: ${listed(unknown)}. Powiedz, że trzeba samodzielnie obejrzeć skład.`] : []),
        isLast ? "Plan jest na karcie w tej postaci. Nie zmieniaj go już." : "Plan jest na karcie w tej postaci. Uwagi o kaloriach i białku to informacja, nie zakaz: prośba tej osoby jest ważniejsza. Gdy warto, popraw go przez plan_meals z isNew = false i tylko tym, co się zmienia.",
        `Na karcie są te dni: ${names(openDays().map(([date]) => date))}.`,
        READY,
      ].join("\n");
    },

    // null = nothing to show
    finish(): MenuForm | null {
      settle();
      const open = openDays();
      if (open.length === 0) return null;
      const planned = open.map(([date, layout]) => ({ date, layout, base: fit(date, layout) }));

      const list: MenuDish[] = [];
      const takenNames = new Set([...ownRecipes.keys()]);
      const place = new Map<string, number>();
      const toVariant = ({ meals, total }: Fitted): MenuVariant => ({
        kcal: Math.round(total.kcal),
        ...(meals.some((m) => m.dish.isRough) && { isRough: true as const }),
        // A dish of which nothing is known cannot be a recipe, so it stays only in the note of the card
        meals: [...meals].filter((m) => !m.dish.recipe || m.dish.recipe.items.length > 0).sort(byMeal).map(({ meal, dish, qty }) => {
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
      const result = planned
        .map(({ date, layout, base }, i): MenuDay => {
          const near = new Set([planned[i - 1], planned[i + 1]].flatMap((d) => d?.base.meals.map((m) => m.dish.id) ?? []));
          const trainings = food.trainings[date] ?? [];
          return {
            date,
            training: trainings.length > 0 ? trainings.map((t) => clean(t.title, 40)).join(", ") : null,
            need: targetOn(date).kcal,
            fixed: plannedOn(date).map((e) => clean(e.name, 60)),
            variants: [base, ...otherDinners(date, layout, base, near)].map(toVariant),
          };
        })
        .filter((d) => d.variants[0].meals.length > 0);
      if (result.length === 0) return null;
      const unchecked = uncheckedOnes();
      const uncounted = missingNow().map((name) => clean(name));
      const guessed = guessedNow();
      const usedIds = new Set(list.flatMap((d) => d.recipe?.items.map(([id]) => id) ?? []));
      const made = [...added.values()].filter((p) => usedIds.has(p.id));
      return {
        dishes: list,
        days: result,
        exclude: [...exclude],
        ...(goal && { goal }),
        ...(kcal !== undefined && { kcal }),
        ...(made.length > 0 && { products: made }),
        ...(unchecked.length > 0 && { unchecked }),
        ...(guessed.length > 0 && { guessed }),
        ...(uncounted.length > 0 && { uncounted }),
      };
    },
  };
}
export type MenuDraft = ReturnType<typeof createMenuDraft>;
