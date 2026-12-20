// Food for the agent: what was eaten and planned, recipes, own products, shopping and the kind of goal. A whole meal plan
// and the calorie goal have their own tools (simple/tools.ts).
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";
import { changeEntries, setShopping } from "@/features/food/entry-actions";
import { saveFoodGoal } from "@/features/food/goal-actions";
import { GOALS, goalKcal, restCarbs } from "@/features/food/goals";
import { plain } from "@/features/food/library";
import { loadEntries, loadFood } from "@/features/food/load-food";
import { MEASURES, measureText, type Measure } from "@/features/food/measures";
import { allProducts, applyOps, canEdit, entryValue, foodIndex, goalOn, mealEntries, mealOf, MEALS, MAX_WEEKS_AHEAD, recipeMacro, type Entry, type EntryOp, type FoodData, type Meal, type Product, type Recipe } from "@/features/food/model";
import { deleteProduct, saveProduct } from "@/features/food/product-actions";
import { deleteRecipe, deleteRecipeForever, saveRecipe, toggleFavorite } from "@/features/food/recipe-actions";
import { goalInputSchema, productInputSchema, recipeInputSchema, type ProductInput } from "@/features/food/schemas";
import { buyText, periodDays, shoppingRows } from "@/features/food/shopping";
import { plPlural } from "@/features/sport/model";
import { formatNumber, shortDay } from "@/features/sport/week-model";
import { findFood, foodList } from "../agent/nutrition";
import { dayText, Refusal } from "../changes/planned-change";
import { clean, listed } from "../context/facts";
import { action, hasRef, refOf, refSchema, type AppModule, type Env, type Part } from "./core";

const date = isoDateSchema;
const meal = z.enum(["br", "lu", "sn", "di"]);
const MEAL = "br|lu|sn|di (śniadanie, obiad, przekąska, kolacja)";
const grams = z.number().min(1).max(2000);
const count = z.number().min(0.1).max(2000);
const portions = z.number().min(0.5).max(10);
const name = z.string().trim().min(1).max(80);
const link = { href: "/odzywianie", label: "Pokaż w Odżywianiu" };
const recipesLink = { href: "/odzywianie/przepisy", label: "Pokaż przepisy" };
const round = (n: number) => Math.round(n * 100) / 100;

const load = ({ supabase, userId }: Env) => loadFood(supabase, userId, { weeksAhead: MAX_WEEKS_AHEAD });
// The rules and messages of the app's own forms
function check<S extends z.ZodType>(schema: S, value: z.input<S>): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Refusal(parsed.error.issues[0].message);
  return parsed.data;
}

// Foods ----------------------------------------------------------------------------------------------------------------

const per100 = z.object({ kcal: z.number(), protein: z.number(), fat: z.number(), carbs: z.number(), unit: z.enum(["g", "ml"]).nullish() });
const PER_100 = 'per100?: { kcal, protein, fat, carbs, unit?: g|ml } gdy produktu nie ma w bazie (wartości na 100 g; produkt zostanie dodany do własnych)';
type NewProduct = { id: string; input: ProductInput };
const toProductInput = (title: string, v: z.infer<typeof per100>) => check(productInputSchema, { name: title, unit: v.unit ?? "g", kcal: v.kcal, p: v.protein, f: v.fat, c: v.carbs, measure: null, weight: null });
const asProduct = ({ id, input }: NewProduct): Product => ({ id, libraryKey: null, name: input.name, unit: input.unit, per100: { kcal: input.kcal, p: input.p, f: input.f, c: input.c }, measure: null, weight: null, aisle: "inne", createdAt: null });

// Own recipes and products, then the library, then a new product from the given values. `made` collects the new ones.
function findSource(d: FoodData, asked: string, values: z.infer<typeof per100> | null | undefined, made: NewProduct[]): { recipe: Recipe } | { product: Product } {
  const products = allProducts(d.products);
  const byId = (id: string) => {
    const recipe = d.recipes.find((r) => r.id === id);
    return recipe ? { recipe } : { product: products.find((p) => p.id === id)! };
  };
  if (/^#[0-9a-f]{8}$/.test(asked)) {
    const own = [...d.recipes, ...d.products].find((x) => hasRef(x.id, asked));
    if (!own) throw new Refusal(`Nie ma takiego przepisu ani produktu: ${asked}. Numery są w wyniku read.`);
    return byId(own.id);
  }
  const same = (x: { name: string }) => plain(x.name).trim() === plain(asked).trim();
  const exact = d.recipes.find(same) ?? products.find(same);
  if (exact) return byId(exact.id);
  const before = made.find((p) => same(p.input));
  if (before) return { product: asProduct(before) };
  if (values) {
    const added = { id: crypto.randomUUID(), input: toProductInput(asked, values) };
    made.push(added);
    return { product: asProduct(added) };
  }
  const found = findFood(asked, foodList(d));
  if (found?.isExact) return byId(found.food.id);
  throw new Refusal(`Nie ma w bazie: „${clean(asked)}”.${found ? ` Najbliższe: „${clean(found.food.name)}”.` : ""} Podaj dokładną nazwę z bazy albo per100 z wartościami na 100 g.`);
}

// The amount as the plate keeps it: servings of a recipe, or g/ml of a product with the measure it was typed in
type Amount = { grams?: number | null; count?: number | null; portions?: number | null };
function productAmount(p: Product, a: Amount): { qty: number; measureQty: number | null } {
  if (a.count) {
    if (!p.weight) throw new Refusal(`${clean(p.name)} nie ma miary, więc podaj grams.`);
    return { qty: round(a.count * p.weight), measureQty: a.count };
  }
  if (!a.grams) throw new Refusal(`${clean(p.name)}: podaj grams${p.measure ? ` albo count (${p.measure})` : ""}.`);
  return { qty: a.grams, measureQty: null };
}
function recipeAmount(r: Recipe, a: Amount, d: FoodData): number {
  if (a.portions) return a.portions;
  if (!a.grams) return 1;
  const serving = recipeMacro(r, foodIndex(d).products).grams;
  if (serving === 0) throw new Refusal(`${clean(r.name)}: podaj portions.`);
  return round(a.grams / serving);
}
const AMOUNT = "grams?: g albo ml, count?: sztuki w mierze produktu, portions?: porcje przepisu (domyślnie 1)";
const amountFields = { grams: grams.nullish(), count: count.nullish(), portions: portions.nullish() };

const servingText = (n: number) => `${formatNumber(n)} ${n === 1 ? "porcja" : n % 1 ? "porcji" : n < 5 ? "porcje" : "porcji"}`;
function amountText(e: Pick<Entry, "recipeId" | "productId" | "qty" | "measureQty">, d: FoodData): string {
  if (e.recipeId) return servingText(e.qty);
  const product = foodIndex(d).products.get(e.productId ?? "");
  return e.measureQty !== null && product?.measure ? measureText(e.measureQty, product.measure) : `${formatNumber(Math.round(e.qty))} ${product?.unit ?? "g"}`;
}
const entryText = (e: Entry, d: FoodData) => {
  const value = entryValue(e, foodIndex(d));
  return `${clean(value.name)} ${amountText(e, d)}, ${Math.round(value.kcal)} kcal`;
};
const placeText = (e: Pick<Entry, "date" | "meal">, today: IsoDate) => `${dayText(e.date, today)}, ${mealOf(e.meal).label.toLowerCase()}`;
const STATUS = { eaten: "zjedzone", plan: "w planie", skipped: "pominięte" };

// The rows that use these products: a new product that is in use by now is not undone without asking
const productUses = (ids: (string | undefined)[]): Part[] => [
  { table: "food_recipe_items", column: "product_id", values: ids },
  { table: "food_entries", column: "product_id", values: ids },
  { table: "food_shopping", column: "product_id", values: ids, key: ["user_id", "product_id"] },
];
async function makeProducts(made: NewProduct[]): Promise<{ ok: boolean; message?: string }> {
  for (const { id, input } of made) {
    const result = await saveProduct(null, input, id);
    if (!result.ok) return result;
  }
  return { ok: true };
}

// The plate and the plan -----------------------------------------------------------------------------------------------

const within = (d: FoodData, on: IsoDate) => {
  if (!canEdit(on, d.today, d.weekStart)) throw new Refusal(`Dnia ${on} nie da się zmienić. Można zmieniać od ${addDays(d.today, -7)} do 4 tygodni naprzód.`);
};
// A planned entry of a past day would only wait for a confirmation, and nobody eats in the future
function checkEaten(d: FoodData, on: IsoDate, isEaten: boolean) {
  within(d, on);
  if (on > d.today && isEaten) throw new Refusal("Jedzenie z przyszłego dnia może być tylko w planie: eaten: false.");
  if (on < d.today && !isEaten) throw new Refusal("Do minionego dnia można dopisać tylko zjedzone: eaten: true.");
}
type Source = { recipeId: string } | { productId: string };
const addOps = (on: IsoDate, to: Meal, isEaten: boolean, d: FoodData, source: Source, qty: number, measureQty: number | null): { id: string; ops: EntryOp[] } => {
  const id = crypto.randomUUID();
  // Adding to today and later makes a plan; a past day is eaten at once
  const eat: EntryOp[] = isEaten && on >= d.today ? [{ op: "status", id, status: "eaten" }] : [];
  return { id, ops: [{ op: "add", newId: id, date: on, meal: to, ...source, qty, measureQty, ...(isEaten && { eaten: true }) }, ...eat] };
};
// The same code as on the server, so a refusal comes before anything is saved
function preview(d: FoodData, ops: EntryOp[], made: NewProduct[] = []): { data: FoodData; entries: Map<string, Entry> } {
  const data = { ...d, products: [...allProducts(d.products), ...made.map(asProduct)] };
  const result = applyOps(d.entries, ops, { today: d.today, weekStart: d.weekStart, index: foodIndex(data), now: new Date().toISOString(), newId: () => crypto.randomUUID() });
  if (!result.ok) throw new Refusal(result.message);
  return { data, entries: new Map(result.entries.map((e) => [e.id, e])) };
}
const entryParts = (ids: string[]): Part => ({ table: "food_entries", column: "id", values: ids });
const changePlate = async (ops: EntryOp[]) => {
  const result = await changeEntries(ops);
  return result.ok ? { ok: true } : { ok: false, message: result.message };
};

const logFood = action({
  signature: `log_food { date?: "RRRR-MM-DD" (domyślnie dziś), meal: ${MEAL}, foods: [{ food: nazwa albo "#…", ${AMOUNT}, ${PER_100} }], eaten?: true|false (domyślnie true, dla przyszłych dni false = plan) } wpisuje jedzenie jednego posiłku, wszystko naraz`,
  schema: z.object({ date: date.nullish(), meal, foods: z.array(z.object({ food: name, ...amountFields, per100: per100.nullish() })).min(1).max(20), eaten: z.boolean().nullish() }),
  async plan(input, env) {
    const d = await load(env);
    const on = input.date ?? d.today;
    const isEaten = input.eaten ?? on <= d.today;
    checkEaten(d, on, isEaten);
    const made: NewProduct[] = [];
    const added = input.foods.map((f) => {
      const source = findSource(d, f.food, f.per100, made);
      if ("recipe" in source) return addOps(on, input.meal, isEaten, d, { recipeId: source.recipe.id }, recipeAmount(source.recipe, f, d), null);
      const { qty, measureQty } = productAmount(source.product, f);
      return addOps(on, input.meal, isEaten, d, { productId: source.product.id }, qty, measureQty);
    });
    const ops = added.flatMap((a) => a.ops);
    const { data, entries } = preview(d, ops, made);
    const eaten = added.map((a) => entries.get(a.id)!);
    const kcal = eaten.reduce((sum, e) => sum + entryValue(e, foodIndex(data)).kcal, 0);
    return {
      input: { ids: added.map((a) => a.id), ops, made },
      name: placeText({ date: on, meal: input.meal }, d.today),
      after: [listed(eaten.map((e) => entryText(e, data)), 12, "; "), eaten.length > 1 && `razem ${Math.round(kcal)} kcal`, made.length > 0 && `nowe produkty: ${made.map((p) => clean(p.input.name)).join(", ")}`].filter(Boolean).join(" · "),
      title: isEaten ? "Jedzenie zapisane" : "Posiłek w planie",
      openTitle: isEaten ? "Zapisać jedzenie?" : "Dodać do planu?",
      link,
    };
  },
  // A library product that becomes a row on its first use stays after undoing, as after "Cofnij" on the screen: later
  // meals may use it, and in the app it looks the same
  scope: ({ ids, made }) => [...(made.length > 0 ? [{ table: "food_products", column: "id", values: made.map((p) => p.id) } satisfies Part, ...productUses(made.map((p) => p.id))] : []), entryParts(ids)],
  async run({ ops, made }) {
    const products = await makeProducts(made);
    return products.ok ? changePlate(ops) : products;
  },
});

const findEntry = (d: FoodData, ref: string): Entry => {
  const found = d.entries.find((e) => hasRef(e.id, ref));
  if (!found) throw new Refusal(`Nie ma takiej pozycji: ${ref}. Numery są w wyniku read.`);
  return found;
};

const editEntry = action({
  signature: `edit_food { id: "#…", grams?: g albo ml, count?: sztuki w mierze produktu, portions?: porcje przepisu, date?: "RRRR-MM-DD", meal?: ${MEAL}, eaten?: true|false } zmienia ilość, dzień albo posiłek jednej pozycji`,
  schema: z.object({ id: refSchema, ...amountFields, date: date.nullish(), meal: meal.nullish(), eaten: z.boolean().nullish() }),
  async plan(input, env) {
    const d = await load(env);
    const e = findEntry(d, input.id);
    within(d, e.date);
    const index = foodIndex(d);
    const recipe = e.recipeId ? index.recipes.get(e.recipeId) : undefined;
    const product = e.productId ? index.products.get(e.productId) : undefined;
    const hasAmount = Boolean(input.grams || input.count || input.portions);
    if (!recipe && !product && (hasAmount || input.date || input.meal)) throw new Refusal("Tego przepisu ani produktu już nie ma, więc tę pozycję można tylko usunąć.");
    if (recipe ? input.count : input.portions) throw new Refusal(recipe ? "To przepis, podaj portions albo grams." : "To produkt, podaj grams albo count.");
    const size = !hasAmount ? { qty: e.qty, measureQty: e.measureQty } : recipe ? { qty: recipeAmount(recipe, input, d), measureQty: null } : productAmount(product!, input);
    const [on, to] = [input.date ?? e.date, input.meal ?? e.meal];
    const isEaten = input.eaten ?? e.status === "eaten";
    const isMoved = on !== e.date || to !== e.meal;
    if (isMoved || input.eaten != null) checkEaten(d, on, isEaten);

    let [id, ops]: [string, EntryOp[]] = [e.id, hasAmount ? [{ op: "qty", id: e.id, ...size }] : []];
    if (isMoved && (isEaten || e.status === "eaten")) {
      // The app does not move what is eaten, so it goes away and comes back in the new place
      const added = addOps(on, to, isEaten, d, recipe ? { recipeId: recipe.id } : { productId: product!.id }, size.qty, size.measureQty);
      [id, ops] = [added.id, [{ op: "remove", id: e.id }, ...added.ops]];
    } else {
      if (isMoved) ops.push({ op: "move", id, date: on, meal: to });
      if (input.eaten != null && isEaten !== (e.status === "eaten")) ops.push({ op: "status", id, status: isEaten ? "eaten" : "plan" });
    }
    if (ops.length === 0) throw new Refusal("Nic się nie zmienia. Podaj nową ilość, dzień albo posiłek.");
    const next = preview(d, ops).entries.get(id)!;
    const text = (x: Entry) => `${placeText(x, d.today)} · ${entryText(x, d)}, ${STATUS[x.status]}`;
    return { input: { ids: [...new Set([e.id, id])], ops }, name: clean(entryValue(e, index).name), before: text(e), after: text(next), title: "Posiłek zmieniony", openTitle: "Zmienić posiłek?", link };
  },
  scope: ({ ids }) => [entryParts(ids)],
  run: ({ ops }) => changePlate(ops),
});

const pickFields = { ids: z.array(refSchema).min(1).max(50).nullish(), date: date.nullish(), meal: meal.nullish() };
const PICK = `ids?: ["#…"] albo date?: "RRRR-MM-DD" i meal?: ${MEAL} (cały posiłek; bez meal cały dzień)`;
function pickEntries(d: FoodData, { ids, date: on, meal: from }: { ids?: string[] | null; date?: IsoDate | null; meal?: Meal | null }): Entry[] {
  if (ids) return [...new Set(ids.map((ref) => findEntry(d, ref)))];
  if (!on && !from) throw new Refusal("Podaj ids albo date i meal.");
  const day = on ?? d.today;
  const found = d.entries.filter((e) => e.date === day && (!from || e.meal === from));
  if (found.length === 0) throw new Refusal(`${dayText(day, d.today)} nie ma tu żadnego jedzenia.`);
  return found;
}

const markFood = action({
  signature: `mark_food { ${PICK}, status: eaten|plan|skipped } oznacza zaplanowane jedzenie jako zjedzone, pominięte albo znów zaplanowane`,
  schema: z.object({ ...pickFields, status: z.enum(["eaten", "plan", "skipped"]) }),
  async plan({ status, ...pick }, env) {
    const d = await load(env);
    const found = pickEntries(d, pick).filter((e) => e.status !== status);
    if (found.length === 0) throw new Refusal(`To jest już ${STATUS[status]}.`);
    for (const e of found) within(d, e.date);
    if (status === "eaten" && found.some((e) => e.date > d.today)) throw new Refusal("Posiłku z przyszłego dnia nie da się oznaczyć jako zjedzony.");
    const ops = found.map((e): EntryOp => ({ op: "status", id: e.id, status }));
    preview(d, ops);
    return {
      input: { ids: found.map((e) => e.id), ops },
      name: placeText(found[0], d.today),
      before: listed(found.map((e) => entryText(e, d)), 12, "; "),
      after: STATUS[status],
      title: status === "eaten" ? "Posiłek zjedzony" : status === "skipped" ? "Posiłek pominięty" : "Posiłek znów w planie",
      openTitle: status === "eaten" ? "Oznaczyć jako zjedzone?" : status === "skipped" ? "Oznaczyć jako pominięte?" : "Wrócić do planu?",
      link,
    };
  },
  scope: ({ ids }) => [entryParts(ids)],
  run: ({ ops }) => changePlate(ops),
});

const deleteFood = action({
  signature: `delete_food { ${PICK} } usuwa jedzenie z talerza i z planu`,
  schema: z.object(pickFields),
  isRemoval: true,
  async plan(pick, env) {
    const d = await load(env);
    const found = pickEntries(d, pick);
    for (const e of found) within(d, e.date);
    return { input: { ids: found.map((e) => e.id) }, name: placeText(found[0], d.today), before: listed(found.map((e) => entryText(e, d)), 12, "; "), title: "Jedzenie usunięte", openTitle: "Usunąć jedzenie?", link };
  },
  scope: ({ ids }) => [entryParts(ids)],
  run: ({ ids }) => changePlate(ids.map((id) => ({ op: "remove", id }))),
});

const copyFood = action({
  signature: `copy_food { from: "RRRR-MM-DD", to: "RRRR-MM-DD", meal?: ${MEAL} (bez niego cały dzień), to_meal?: posiłek docelowy, eaten?: true|false (domyślnie false = plan; miniony dzień zawsze true) } kopiuje jedzenie z jednego dnia do drugiego, obok tego, co tam jest`,
  schema: z.object({ from: date, to: date, meal: meal.nullish(), to_meal: meal.nullish(), eaten: z.boolean().nullish() }),
  async plan(input, env) {
    const d = await load(env);
    if (input.to_meal && !input.meal) throw new Refusal("to_meal wymaga meal.");
    const isEaten = input.eaten ?? input.to < d.today;
    checkEaten(d, input.to, isEaten);
    const source = await loadEntries(env.supabase, env.userId, input.from, input.from);
    const live = new Set([...d.recipes, ...d.products].map((x) => x.id));
    const copied = MEALS.filter((m) => !input.meal || m.key === input.meal)
      .flatMap((m) => mealEntries(source, input.from, m.key))
      // What is in the Trash stays in the old day
      .filter((e) => e.status !== "skipped" && live.has(e.recipeId ?? e.productId ?? ""));
    if (copied.length === 0) throw new Refusal(`${input.from}: nie ma czego skopiować.`);
    const added = copied.map((e) => addOps(input.to, input.to_meal ?? e.meal, isEaten, d, e.recipeId ? { recipeId: e.recipeId } : { productId: e.productId! }, e.qty, e.measureQty));
    const ops = added.flatMap((a) => a.ops);
    preview(d, ops);
    return {
      input: { ids: added.map((a) => a.id), ops },
      name: `${dayText(input.from, d.today)} → ${dayText(input.to, d.today)}`,
      after: `${listed(copied.map((e) => entryText(e, d)), 12, "; ")} · ${isEaten ? STATUS.eaten : STATUS.plan}`,
      title: "Jedzenie skopiowane",
      openTitle: "Skopiować jedzenie?",
      link,
    };
  },
  scope: ({ ids }) => [entryParts(ids)],
  run: ({ ops }) => changePlate(ops),
});

// Recipes and products -------------------------------------------------------------------------------------------------

const findRecipe = (d: FoodData, ref: string): Recipe => {
  const found = d.recipes.find((r) => hasRef(r.id, ref));
  if (!found) throw new Refusal(`Nie ma takiego przepisu: ${ref}. Numery są w wyniku read.`);
  return found;
};
const recipeText = (r: Pick<Recipe, "meal" | "timeMin" | "servings" | "items">, products: Map<string, Product>) =>
  `${mealOf(r.meal).label.toLowerCase()}, ${r.timeMin} min, ${servingText(r.servings)}, ${Math.round(recipeMacro(r, products).kcal)} kcal na porcję`;
const DEFAULT_MINUTES = 20;

const saveRecipeAction = action({
  signature: `save_recipe { id?: "#…", name?: tekst, meal?: ${MEAL}, minutes?: czas w minutach, servings?: 1–8, steps?: [kroki], ingredients?: [{ food: nazwa produktu albo "#…", grams?: g albo ml, count?: sztuki w mierze produktu, ${PER_100} }] na cały przepis, favorite?: true|false } tworzy przepis (wymaga name, meal i ingredients) albo zmienia istniejący; ingredients i steps zastępują wszystkie`,
  schema: z.object({
    id: refSchema.nullish(),
    name: z.string().trim().min(1).max(120).nullish(),
    meal: meal.nullish(),
    minutes: z.number().int().min(1).max(600).nullish(),
    servings: z.number().int().min(1).max(8).nullish(),
    steps: z.array(z.string().trim().min(1).max(1000)).max(50).nullish(),
    ingredients: z.array(z.object({ food: name, grams: grams.nullish(), count: count.nullish(), per100: per100.nullish() })).min(1).max(50).nullish(),
    favorite: z.boolean().nullish(),
  }),
  async plan(input, env) {
    const d = await load(env);
    const old = input.id ? findRecipe(d, input.id) : null;
    const [title, forMeal] = [input.name ?? old?.name, input.meal ?? old?.meal];
    if (!title || !forMeal || (!old && !input.ingredients)) throw new Refusal("Nowy przepis potrzebuje name, meal i ingredients.");
    const twin = d.recipes.find((r) => r.id !== old?.id && r.name.trim().toLowerCase() === title.trim().toLowerCase());
    if (twin) throw new Refusal(`Przepis „${clean(title)}” już jest: ${refOf(twin.id)}. Zmień go, podając id, albo nadaj inną nazwę.`);
    const made: NewProduct[] = [];
    const items = input.ingredients?.map((i) => {
      const source = findSource({ ...d, recipes: [] }, i.food, i.per100, made);
      if ("recipe" in source) throw new Refusal("Składnikiem może być tylko produkt.");
      const { qty, measureQty } = productAmount(source.product, i);
      return { productId: source.product.id, qty: measureQty ?? qty, inMeasure: measureQty !== null };
    });
    if (items && new Set(items.map((i) => i.productId)).size < items.length) throw new Refusal("Ten sam składnik jest na liście dwa razy. Podaj go raz, z całą ilością.");
    const recipe = check(recipeInputSchema, {
      name: title,
      meal: forMeal,
      timeMin: input.minutes ?? old?.timeMin ?? DEFAULT_MINUTES,
      servings: input.servings ?? old?.servings ?? 1,
      steps: input.steps ?? old?.steps ?? [],
      items: items ?? old!.items,
    });
    const { products } = foodIndex({ ...d, products: [...allProducts(d.products), ...made.map(asProduct)] });
    const parts = recipe.items.map((i) => {
      const product = products.get(i.productId)!;
      return `${clean(product.name)} ${i.inMeasure && product.measure ? measureText(i.qty, product.measure) : `${formatNumber(i.qty)} ${product.unit}`}`;
    });
    return {
      input: { id: old?.id ?? null, recipe, made, favorite: input.favorite == null || input.favorite === (old?.favorite ?? false) ? null : input.favorite },
      name: clean(old?.name ?? title),
      before: old ? recipeText(old, products) : "",
      after: [old && old.name !== title && clean(title), recipeText(recipe, products), items && listed(parts, 15), input.steps && plPlural(input.steps.length, "krok", "kroki", "kroków"), input.favorite === true && "ulubiony", input.favorite === false && old?.favorite && "już nie ulubiony"].filter(Boolean).join(" · "),
      title: old ? "Przepis zmieniony" : "Przepis dodany",
      openTitle: old ? "Zmienić przepis?" : "Dodać przepis?",
      link: recipesLink,
    };
  },
  // Meals that use a new recipe would go with it, so they count as a later change
  scope: (r, id) => [
    { table: "food_recipes", column: "id", values: [r.id ?? id] },
    { table: "food_products", column: "id", values: r.made.map((p) => p.id) },
    { table: "food_recipe_items", column: "recipe_id", values: [r.id ?? id] },
    ...productUses(r.made.map((p) => p.id)),
    { table: "food_entries", column: "recipe_id", values: r.id === null ? [id] : [] },
  ],
  async run({ id, recipe, made, favorite }) {
    const products = await makeProducts(made);
    if (!products.ok) return products;
    const saved = await saveRecipe(id, recipe);
    if (!saved.ok) return { ok: false, message: saved.message };
    const starred = favorite === null ? { ok: true as const } : await toggleFavorite(saved.id!, favorite);
    if (starred.ok) return { ok: true, id: saved.id };
    if (id === null) await deleteRecipeForever(saved.id!);
    return starred;
  },
});

const deleteRecipeAction = action({
  signature: 'delete_recipe { id: "#…" } usuwa przepis do Kosza, razem z jego niezjedzonymi pozycjami w planie od dziś',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const d = await load(env);
    const recipe = findRecipe(d, id);
    const { data, error } = await env.supabase.from("food_entries").select("id").eq("user_id", env.userId).eq("recipe_id", recipe.id).gte("date", d.today).neq("status", "eaten");
    if (error) throw new Error(`Assistant action: entries ${error.code}`);
    return {
      input: { id: recipe.id, entries: data.map((e) => e.id) },
      name: clean(recipe.name),
      before: data.length > 0 ? `zniknie też z planu: ${plPlural(data.length, "pozycja", "pozycje", "pozycji")}` : "",
      title: "Przepis usunięty",
      openTitle: "Usunąć przepis?",
      link: recipesLink,
    };
  },
  scope: ({ id, entries }) => [{ table: "food_recipes", column: "id", values: [id] }, entryParts(entries)],
  async run({ id }) {
    const result = await deleteRecipe(id);
    return result.ok ? { ok: true } : { ok: false, message: result.message };
  },
});

const NO_MEASURE = "brak";
const productText = (p: ProductInput) => `${formatNumber(p.kcal)} kcal, białko ${formatNumber(p.p)} g, tłuszcz ${formatNumber(p.f)} g, węglowodany ${formatNumber(p.c)} g na 100 ${p.unit}${p.measure ? `, 1 ${p.measure} = ${formatNumber(p.weight!)} ${p.unit}` : ""}`;
const inputOf = (p: Product): ProductInput => ({ name: p.name, unit: p.unit, ...p.per100, measure: p.measure, weight: p.weight });

const saveProductAction = action({
  signature: `save_product { id?: "#…", name?: tekst, kcal?, protein?, fat?, carbs? (na 100 g albo ml), unit?: g|ml, measure?: ${MEASURES.join("|")}|${NO_MEASURE}, measure_weight?: waga jednej miary } dodaje własny produkt (wymaga name, kcal, protein, fat i carbs) albo zmienia istniejący. Z samą nazwą produktu z bazy aplikacji zmienia ten produkt`,
  schema: z.object({
    id: refSchema.nullish(),
    name: name.nullish(),
    kcal: z.number().nullish(),
    protein: z.number().nullish(),
    fat: z.number().nullish(),
    carbs: z.number().nullish(),
    unit: z.enum(["g", "ml"]).nullish(),
    measure: z.enum([...MEASURES, NO_MEASURE] as const).nullish(),
    measure_weight: z.number().nullish(),
  }),
  async plan(input, env) {
    const d = await load(env);
    const own = input.id ? d.products.find((p) => hasRef(p.id, input.id!)) : undefined;
    if (input.id && !own) throw new Refusal(`Nie ma takiego produktu: ${input.id}. Numery są w wyniku read.`);
    const named = input.name ? allProducts(d.products).find((p) => p.id !== own?.id && p.name.trim().toLowerCase() === input.name!.toLowerCase()) : undefined;
    if (named && (own || !named.id.startsWith("lib:"))) throw new Refusal(`Produkt „${clean(named.name)}” już jest${named.id.startsWith("lib:") ? " w bazie aplikacji" : `: ${refOf(named.id)}. Zmień go, podając id`}.`);
    const old = own ?? named;
    const [kcal, p, f, c] = [input.kcal ?? old?.per100.kcal, input.protein ?? old?.per100.p, input.fat ?? old?.per100.f, input.carbs ?? old?.per100.c];
    if (kcal === undefined || p === undefined || f === undefined || c === undefined || !(input.name ?? old?.name)) throw new Refusal("Nowy produkt potrzebuje name, kcal, protein, fat i carbs.");
    const measure = input.measure === NO_MEASURE ? null : ((input.measure ?? old?.measure ?? null) as Measure | null);
    const product = check(productInputSchema, { name: input.name ?? old!.name, unit: input.unit ?? old?.unit ?? "g", kcal, p, f, c, measure, weight: measure === null ? null : (input.measure_weight ?? old?.weight ?? null) });
    return {
      input: { id: old?.id ?? null, newId: own ? null : crypto.randomUUID(), product },
      name: clean(old?.name ?? product.name),
      before: old ? productText(inputOf(old)) : "",
      after: [old && old.name !== product.name && clean(product.name), productText(product)].filter(Boolean).join(" · "),
      title: old ? "Produkt zmieniony" : "Produkt dodany",
      openTitle: old ? "Zmienić produkt?" : "Dodać produkt?",
      link: recipesLink,
    };
  },
  scope: ({ id, newId }) => [{ table: "food_products", column: "id", values: [newId ?? id!] }, ...productUses(newId ? [newId] : [])],
  async run({ id, newId, product }) {
    const result = await saveProduct(id, product, newId ?? undefined);
    return result.ok ? { ok: true, id: result.id } : { ok: false, message: result.message };
  },
});

const deleteProductAction = action({
  signature: 'delete_product { id: "#…" } usuwa własny produkt do Kosza; nie może być w przepisie ani w planie',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const d = await load(env);
    const product = d.products.find((p) => hasRef(p.id, id));
    if (!product) throw new Refusal(`Nie ma takiego produktu: ${id}. Numery są w wyniku read.`);
    const recipes = [...d.recipes, ...d.gone.recipes].filter((r) => r.items.some((i) => i.productId === product.id));
    if (recipes.length > 0) throw new Refusal(`Ten produkt jest w przepisach: ${listed(recipes.map((r) => `„${clean(r.name)}”${d.recipes.includes(r) ? "" : " (w Koszu)"}`), 5)}. Najpierw trzeba go stamtąd usunąć.`);
    if (d.entries.some((e) => e.productId === product.id && e.status === "plan")) throw new Refusal("Ten produkt jest w planie posiłków. Najpierw trzeba go stamtąd usunąć.");
    return { input: { id: product.id }, name: clean(product.name), before: productText(inputOf(product)), title: "Produkt usunięty", openTitle: "Usunąć produkt?", link: recipesLink };
  },
  scope: ({ id }) => [{ table: "food_products", column: "id", values: [id] }],
  run: ({ id }) => deleteProduct(id),
});

// Shopping and the goal ------------------------------------------------------------------------------------------------

const neededNow = (d: FoodData) => shoppingRows(d, periodDays("7d", d));

const markShopping = action({
  signature: 'mark_shopping { products: [nazwa albo "#…"], bought?: true|false, at_home?: true|false } odhacza na liście zakupów na 7 dni, co jest kupione albo już w domu. Sama lista wynika z planu posiłków',
  schema: z.object({ products: z.array(name).min(1).max(60), bought: z.boolean().nullish(), at_home: z.boolean().nullish() }),
  async plan(input, env) {
    if (input.bought == null && input.at_home == null) throw new Refusal("Podaj bought albo at_home.");
    const d = await load(env);
    const rows = neededNow(d);
    const found = input.products.map((asked) => {
      const row = rows.find((r) => (asked.startsWith("#") ? hasRef(r.product.id, asked) : plain(r.product.name).trim() === plain(asked).trim()));
      if (!row) throw new Refusal(`Nie ma na liście zakupów: „${clean(asked)}”. Są: ${listed(rows.map((r) => clean(r.product.name)), 40) || "żadne produkty"}.`);
      return row;
    });
    // As on the screen: a purchase also covers the meals before the period
    const change = (row: (typeof rows)[number]) => ({ ...(input.at_home != null && { atHome: input.at_home }), ...(input.bought != null && { boughtQty: input.bought ? round(row.reserved + row.need) : 0 }) });
    return {
      input: { rows: [...new Set(found)].map((row) => ({ id: row.product.id, change: change(row) })) },
      name: "Zakupy",
      after: `${listed(found.map((r) => `${clean(r.product.name)} ${buyText(r.product, r.need)}`), 15)} · ${[input.bought != null && (input.bought ? "kupione" : "nie kupione"), input.at_home != null && (input.at_home ? "jest w domu" : "nie ma w domu")].filter(Boolean).join(", ")}`,
      title: "Lista zakupów zmieniona",
      openTitle: "Zmienić listę zakupów?",
      link,
    };
  },
  scope: ({ rows }) => [{ table: "food_shopping", column: "product_id", values: rows.map((r) => r.id), key: ["user_id", "product_id"] }],
  async run({ rows }) {
    for (const { id, change } of rows) {
      const result = await setShopping(id, change);
      if (!result.ok) return { ok: false, message: result.message };
    }
    return { ok: true };
  },
});

const setGoal = action({
  signature: "set_food_goal { need?: zapotrzebowanie w kcal na dzień bez treningów, 1200–5000 (kalorie treningu aplikacja dolicza sama), goal?: cut|keep|bulk (redukcja, utrzymanie, masa: cel dnia to odpowiednio mniej, tyle samo albo więcej niż need), protein?: g dziennie, fat?: g dziennie, auto_macro?: true (makro znów liczone z wagi) } zmienia od dziś zapotrzebowanie, rodzaj celu i makro, wszystko naraz; węglowodany wynikają z reszty kalorii",
  schema: z.object({ need: z.number().int().min(1200).max(5000).nullish(), goal: z.enum(["cut", "keep", "bulk"]).nullish(), protein: z.number().int().min(0).max(600).nullish(), fat: z.number().int().min(0).max(400).nullish(), auto_macro: z.literal(true).nullish() }),
  async plan(input, env) {
    const d = await load(env);
    const now = goalOn(d.goals, d.today, d.weightKg);
    const isNamed = input.protein != null || input.fat != null;
    if (isNamed && input.auto_macro) throw new Refusal("Podaj protein i fat albo auto_macro, nie oba naraz.");
    if (!input.need && !input.goal && !isNamed && !input.auto_macro) throw new Refusal("Podaj need, goal, protein i fat albo auto_macro.");
    const own = isNamed || (now.own && !input.auto_macro);
    const [proteinG, fatG] = [input.protein ?? now.proteinG, input.fat ?? now.fatG];
    if (own && (proteinG === null || fatG === null)) throw new Refusal("Podaj i protein, i fat, bo w profilu nie ma wagi.");
    const goal = check(goalInputSchema, { baseKcal: input.need ?? now.baseKcal, goal: input.goal ?? now.goal, own, proteinG: proteinG ?? 0, fatG: fatG ?? 0 });
    const next = goalOn([{ ...goal, validFrom: d.today, ...(own ? {} : { proteinG: null, fatG: null }) }], d.today, d.weightKg);
    const text = (g: typeof now) => `${GOALS[g.goal].label}, cel ${goalKcal(g)} kcal${goalKcal(g) === g.baseKcal ? "" : ` przy zapotrzebowaniu ${g.baseKcal} kcal`}${g.proteinG === null || g.fatG === null ? "" : `, białko ${g.proteinG} g, tłuszcz ${g.fatG} g`}${g.own ? "" : " (z wagi)"}`;
    if (own && restCarbs(goalKcal(goal), goal.proteinG, goal.fatG) < 0) throw new Refusal(`Takie białko i tłuszcz mają więcej kalorii niż cel ${goalKcal(goal)} kcal.`);
    if (text(next) === text(now)) throw new Refusal("Taki cel już jest.");
    return { input: { date: d.today, goal }, name: "Cel żywieniowy", before: text(now), after: text(next), title: "Cel zmieniony", openTitle: "Zmienić cel?", link, needsClick: goal.baseKcal !== now.baseKcal };
  },
  scope: ({ date: on }) => [{ table: "food_goals", column: "valid_from", values: [on], key: ["user_id", "valid_from"] }],
  run: ({ goal }) => saveFoodGoal(goal),
});

// The list ---------------------------------------------------------------------------------------------------------------

const [DAYS_BACK, DAYS_AHEAD] = [3, 7];
const [MAX_MEALS, MAX_RECIPES, MAX_PRODUCTS] = [60, 25, 15];
const cut = (lines: string[], max: number, what: string) => (lines.length > max ? [...lines.slice(0, max), `(Pokazane ${what}: ${max} z ${lines.length}. Resztę pokaże nazwa albo daty.)`] : lines);

export const food: AppModule = {
  actions: {
    log_food: logFood,
    edit_food: editEntry,
    mark_food: markFood,
    delete_food: deleteFood,
    copy_food: copyFood,
    save_recipe: saveRecipeAction,
    delete_recipe: deleteRecipeAction,
    save_product: saveProductAction,
    delete_product: deleteProductAction,
    mark_shopping: markShopping,
    set_food_goal: setGoal,
  },
  async list(env, { from, to, name: asked }) {
    const d = await load(env);
    const index = foodIndex(d);
    const wanted = plain(asked ?? "");
    const fits = (text: string) => plain(text).includes(wanted);
    const [first, last] = [from ?? (to || asked ? "2000-01-01" : addDays(d.today, -DAYS_BACK)), to ?? (from || asked ? "2999-12-31" : addDays(d.today, DAYS_AHEAD))];
    const entries = from || to || asked ? await loadEntries(env.supabase, env.userId, first, last) : d.entries.filter((e) => e.date >= first && e.date <= last);
    // Newest first when a name finds a long history, so that the cut takes the old ones
    const days = [...new Set(entries.map((e) => e.date))].sort();
    const meals = (asked ? days.reverse() : days).flatMap((on) =>
      MEALS.flatMap((m) => {
        const own = mealEntries(entries, on, m.key).filter((e) => fits(entryValue(e, index).name));
        return own.length > 0 ? [`${shortDay(on)} (${on}) ${m.label.toLowerCase()}: ${own.map((e) => `${refOf(e.id)} ${entryText(e, d)}, ${STATUS[e.status]}`).join("; ")}`] : [];
      }),
    );
    if ((from || to) && !asked) return cut(meals, MAX_MEALS, "posiłki");
    const recipes = d.recipes
      .filter((r) => fits(r.name))
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.cooked - a.cooked)
      .map((r) => {
        const parts = r.items.map((i) => {
          const p = index.products.get(i.productId);
          return `${clean(p?.name ?? "")} ${i.inMeasure && p?.measure ? measureText(i.qty, p.measure) : `${formatNumber(i.qty)} ${p?.unit ?? "g"}`}`;
        });
        return `${refOf(r.id)} przepis „${clean(r.name)}” (${recipeText(r, index.products)}${r.favorite ? ", ulubiony" : ""})${asked ? `: ${parts.join(", ")}${r.steps.length > 0 ? `. Kroki: ${r.steps.map((s, i) => `${i + 1}. ${clean(s, 200)}`).join(" ")}` : ""}` : ""}`;
      });
    const products = d.products
      .filter((p) => fits(p.name))
      // Without a name only what this person has added; a product of the library is found by its name
      .filter((p) => asked || p.libraryKey === null)
      .map((p) => `${refOf(p.id)} produkt „${clean(p.name)}”: ${productText(inputOf(p))}`);
    const shopping = asked ? [] : neededNow(d);
    const state = (r: (typeof shopping)[number]) => (r.atHome ? " (w domu)" : r.done ? " (kupione)" : "");
    return [
      ...cut(meals, MAX_MEALS, "posiłki"),
      ...cut(recipes, MAX_RECIPES, "przepisy"),
      ...cut(products, MAX_PRODUCTS, "własne produkty"),
      ...(shopping.length > 0 ? [`Zakupy na 7 dni: ${shopping.map((r) => `${clean(r.product.name)} ${buyText(r.product, r.need)}${state(r)}`).join("; ")}`] : []),
    ];
  },
};
