// Recipes and products: lists, a recipe for some servings, and the two forms
import { amountGrams, dec, parseNumber, portions } from "@/features/food/format";
import { type Aisle, guessAisle } from "@/features/food/library";
import { type Measure, measureText } from "@/features/food/measures";
import { type FoodData, itemGrams, type Macro, type Meal, mealOf, type Product, type Recipe, recipeMacro, times, ZERO } from "@/features/food/model";
import type { ProductInput, RecipeInput } from "@/features/food/schemas";
import { plPlural } from "@/features/sport/model";
import { inMonthOf } from "@/features/sport/stats-model";

import { capital } from "~/screens/today/words";

import { type Choice, firstOf, type Food, kcal, mealsText, num, plain, productChoices } from "./model";

const recipesText = (n: number) => plPlural(n, "przepis", "przepisy", "przepisów");
const inRecipesText = (n: number) => plPlural(n, "przepisie", "przepisach", "przepisach");
// Without the number
const wordFor = (count: number, one: string, few: string, many: string) => plPlural(count, one, few, many).replace(/^\d+ /, "");
const input = (value: number) => dec(value, 2);
const isSame = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ---------- recipes ----------

export type RecipeFilter = "all" | "favorite" | Meal;
export type RecipeSort = "cooked" | "added" | "name" | "protein" | "carbs" | "fat" | "kcal" | "time";
export const SORTS: { value: RecipeSort; label: string }[] = [
  { value: "cooked", label: "Najczęściej gotowane" },
  { value: "added", label: "Ostatnio dodane" },
  { value: "name", label: "Według nazwy" },
  { value: "protein", label: "Najwięcej białka" },
  { value: "carbs", label: "Najwięcej węgli" },
  { value: "fat", label: "Najmniej tłuszczu" },
  { value: "kcal", label: "Najmniej kcal" },
  { value: "time", label: "Najszybsze" },
];

type Counted = { recipe: Recipe; macro: Macro };
const ORDER: Record<RecipeSort, (a: Counted, b: Counted) => number> = {
  cooked: (a, b) => b.recipe.cooked - a.recipe.cooked,
  added: (a, b) => Date.parse(b.recipe.createdAt) - Date.parse(a.recipe.createdAt),
  name: () => 0,
  protein: (a, b) => b.macro.p - a.macro.p,
  carbs: (a, b) => b.macro.c - a.macro.c,
  fat: (a, b) => a.macro.f - b.macro.f,
  kcal: (a, b) => a.macro.kcal - b.macro.kcal,
  time: (a, b) => a.recipe.timeMin - b.recipe.timeMin,
};
export type RecipeRow = Choice & { meal: Meal; isFavorite: boolean };
export function recipeRows({ data, index }: Food, { query, filter, sort }: { query: string; filter: RecipeFilter; sort: RecipeSort }): RecipeRow[] {
  const wanted = plain(query);
  return data.recipes
    .filter(({ favorite, meal }) => filter === "all" || (filter === "favorite" ? favorite : meal === filter))
    .filter(({ name, items }) => plain(name).includes(wanted) || items.some(({ productId }) => plain(index.products.get(productId)?.name ?? "").includes(wanted)))
    .map((recipe) => ({ recipe, macro: recipeMacro(recipe, index.products) }))
    .sort((a, b) => ORDER[sort](a, b) || a.recipe.name.localeCompare(b.recipe.name, "pl"))
    .map(({ recipe: { id, name, meal, favorite, timeMin }, macro }) => ({ id, name, meal, isFavorite: favorite, detail: `${timeMin} min, białko ${Math.round(macro.p)} g`, value: kcal(macro.kcal) }));
}
export const recipesLead = ({ recipes }: FoodData) => (recipes.length > 0 ? `${recipesText(recipes.length)}, kcal na porcję` : "kcal i makro policzą się ze składników");

export const MAX_SERVINGS = 8;

export type RecipeView = { lead: string; servings: string; value: Macro; count: string; ingredients: { id: string; name: string; amount: string; kcal: string }[] };
export function recipeView(recipe: Recipe, { data, index }: Food, servings: number): RecipeView {
  const { meal, timeMin, cooked, items } = recipe;
  const part = servings / recipe.servings;
  return {
    lead: [mealOf(meal).label, `${timeMin} min`, ...(cooked > 0 ? [`${inMonthOf(data.today)} ${plPlural(cooked, "raz", "razy", "razy")}`] : [])].join(", "),
    servings: portions(servings),
    value: times(recipeMacro(recipe, index.products), servings),
    count: plPlural(items.length, "składnik", "składniki", "składników"),
    ingredients: items.flatMap((item) => {
      const product = index.products.get(item.productId);
      if (!product) return [];
      const grams = itemGrams(item, index.products) * part;
      const measure = item.inMeasure && product.measure ? `${measureText(item.qty * part, product.measure)}, ` : "";
      return [{ id: product.id, name: product.name, amount: `${measure}${dec(grams)} ${product.unit}`, kcal: num((product.per100.kcal * grams) / 100) }];
    }),
  };
}

// Not eaten yet, from today on: the server takes these away together with the recipe
export const waitingFor = ({ entries, today }: FoodData, recipeId: string) => entries.filter((entry) => entry.recipeId === recipeId && entry.status !== "eaten" && entry.date >= today).length;
export const deleteNote = (count: number) => (count === 0 ? "" : `Z planu ${wordFor(count, "zniknie", "znikną", "zniknie")} też ${mealsText(count)}. Zjedzone zostaną.`);
export const deletedText = (name: string, removed: number) => `W Koszu: ${name}${removed > 0 ? `, z planu ${wordFor(removed, "zniknął", "zniknęły", "zniknęło")} ${mealsText(removed)}` : ""}`;

// ---------- the recipe form ----------

export type DraftItem = { productId: string; text: string; inMeasure: boolean };
export type RecipeDraft = { id: string | null; name: string; meal: Meal; items: DraftItem[]; servings: number; time: string; steps: string };
export const newRecipe = (name = "", meal: Meal = "lu"): RecipeDraft => ({ id: null, name: capital(name.trim()), meal, items: [], servings: 1, time: "", steps: "" });
export const recipeDraft = ({ id, name, meal, items, servings, timeMin, steps }: Recipe): RecipeDraft => ({
  id,
  name,
  meal,
  servings,
  time: String(timeMin),
  steps: steps.join("\n"),
  items: items.map(({ productId, qty, inMeasure }) => ({ productId, text: input(qty), inMeasure })),
});
export const withItem = (draft: RecipeDraft, { id, measure }: Pick<Product, "id" | "measure">): RecipeDraft => ({ ...draft, items: [...draft.items, { productId: id, text: measure ? "1" : "100", inMeasure: measure !== null }] });

// The same amount in the other unit
export function otherUnit({ text, inMeasure }: DraftItem, { weight }: Product): Partial<DraftItem> {
  const value = parseNumber(text);
  if (!value || !weight) return { inMeasure: !inMeasure, text: inMeasure ? "100" : "1" };
  return { inMeasure: !inMeasure, text: input(inMeasure ? value * weight : value / weight) };
}

export type ItemView = DraftItem & { product: Product; detail: string; isWrong: boolean; unit: string };
export const itemViews = ({ items }: RecipeDraft, { index }: Food): ItemView[] =>
  items.flatMap((item) => {
    const product = index.products.get(item.productId);
    if (!product) return [];
    const grams = amountGrams(item, product);
    const inUnit = item.inMeasure && grams !== null ? `, ${dec(grams)} ${product.unit}` : "";
    return [{ ...item, product, isWrong: grams === null, unit: item.inMeasure && product.measure ? product.measure : product.unit, detail: grams === null ? `od 1 do 2000 ${product.unit}` : `${kcal((product.per100.kcal * grams) / 100)}${inUnit}` }];
  });

// A field with something that is not a number
export const isWrongNumber = (text: string) => text.trim() !== "" && parseNumber(text) === null;

export function ingredientRows(products: Product[], { items }: RecipeDraft, query: string): { rows: Choice[]; note: string } {
  const free = products.filter(({ id }) => !items.some(({ productId }) => productId === id));
  const { rows, note } = productChoices(free, query);
  const about = new Map(free.map(({ id, unit, per100 }) => [id, `białko ${dec(per100.p)} g w 100 ${unit}`]));
  return { rows: rows.map((row) => ({ ...row, detail: about.get(row.id)! })), note };
}

// Of one serving, from what is typed well so far
export function draftMacro(draft: RecipeDraft, food: Food): Macro {
  const items = itemViews(draft, food)
    .filter(({ isWrong }) => !isWrong)
    .map(({ productId, text, inMeasure }) => ({ productId, inMeasure, qty: parseNumber(text)! }));
  return items.length > 0 ? recipeMacro({ items, servings: draft.servings }, food.index.products) : ZERO;
}

export const minutesOf = (text: string) => (/^\d+$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= 600 ? Number(text) : null);
const stepsOf = (text: string) =>
  text
    .split("\n")
    .map((step) => step.trim())
    .filter(Boolean);
export function recipeProblem(draft: RecipeDraft, food: Food): string {
  const { id, name, items, time, steps } = draft;
  const views = itemViews(draft, food);
  const wrong = views.find(({ isWrong }) => isWrong);
  if (!name.trim()) return "Wpisz nazwę przepisu";
  if (food.data.recipes.some((recipe) => recipe.id !== id && isSame(recipe.name, name))) return "Taki przepis już jest";
  if (items.length === 0) return "Dodaj składnik";
  // Just added to the products, and the new copy did not come
  if (views.length < items.length) return "Wczytuję składniki";
  if (wrong) return `Popraw ilość: ${wrong.product.name}`;
  if (minutesOf(time) === null) return time.trim() ? "Czas: od 1 do 600 minut" : "Wpisz czas w minutach";
  if (stepsOf(steps).length > 50) return "Najwyżej 50 kroków";
  return stepsOf(steps).some((step) => step.length > 1000) ? "Skróć krok do 1000 znaków" : "";
}
export const recipeInput = ({ name, meal, items, servings, time, steps }: RecipeDraft): RecipeInput => ({
  name: name.trim(),
  meal,
  servings,
  timeMin: minutesOf(time) ?? 0,
  steps: stepsOf(steps),
  items: items.map(({ productId, text, inMeasure }) => ({ productId, inMeasure, qty: parseNumber(text) ?? 0 })),
});

// ---------- products ----------

const usesOf = ({ recipes }: Pick<FoodData, "recipes">, productId: string) => recipes.filter(({ items }) => items.some((item) => item.productId === productId));
const isLibrary = ({ id }: Product) => id.startsWith("lib:");
// Own ones first: the library has over a thousand
export function productRows(products: Product[], data: FoodData, query: string): { rows: Choice[]; note: string } {
  const wanted = plain(query);
  const uses = new Map<string, number>();
  for (const { items } of data.recipes) for (const id of new Set(items.map(({ productId }) => productId))) uses.set(id, (uses.get(id) ?? 0) + 1);
  const { shown, note } = firstOf(products.filter(({ name }) => plain(name).includes(wanted)).sort((a, b) => Number(isLibrary(a)) - Number(isLibrary(b)) || a.name.localeCompare(b.name, "pl")));
  const rows = shown.map(({ id, name, per100 }) => ({ id, name, value: kcal(per100.kcal), detail: `B ${dec(per100.p)}, T ${dec(per100.f)}, W ${dec(per100.c)}${uses.has(id) ? `, w ${inRecipesText(uses.get(id)!)}` : ""}` }));
  return { rows, note };
}
export const productsLead = (products: Product[]) => `${num(products.length)} ${wordFor(products.length, "produkt", "produkty", "produktów")}, wartości na 100 g albo 100 ml`;

export type ProductDraft = { id: string | null; name: string; unit: Product["unit"]; kcal: string; p: string; f: string; c: string; measure: Measure | null; weight: string; aisle: Aisle; hasAisle: boolean };
// The aisle follows the name until it is chosen
export const newProduct = (name = ""): ProductDraft => ({ id: null, name: capital(name.trim()), unit: "g", kcal: "", p: "", f: "", c: "", measure: null, weight: "", aisle: guessAisle(name), hasAisle: false });
export const productDraft = ({ id, name, unit, per100, measure, weight, aisle }: Product): ProductDraft => ({ id, name, unit, kcal: input(per100.kcal), p: input(per100.p), f: input(per100.f), c: input(per100.c), measure, weight: weight === null ? "" : input(weight), aisle, hasAisle: true });
// Whether a form still has only what is saved
export const isUnchanged = (draft: ProductDraft, product: Product | undefined) => product !== undefined && JSON.stringify(draft) === JSON.stringify(productDraft(product));
export const withName = (draft: ProductDraft, name: string): Partial<ProductDraft> => ({ name, ...(!draft.hasAisle && { aisle: guessAisle(name) }) });

export const FIELDS = [
  { key: "kcal", label: "Kcal" },
  { key: "p", label: "Białko, g" },
  { key: "f", label: "Tłuszcz, g" },
  { key: "c", label: "Węgle, g" },
] as const;
function valuesOf(draft: ProductDraft): Macro | null {
  const [energy, p, f, c] = FIELDS.map(({ key }) => parseNumber(draft[key]));
  return energy === null || p === null || f === null || c === null ? null : { kcal: energy, p, f, c };
}
export function productProblem(draft: ProductDraft, products: Product[], data: FoodData): string {
  const { id, name, unit, measure, weight } = draft;
  const values = valuesOf(draft);
  const grams = parseNumber(weight);
  if (!name.trim()) return "Wpisz nazwę produktu";
  if (products.some((product) => product.id !== id && isSame(product.name, name))) return "Ten produkt już jest w bazie";
  if (!values) return "Uzupełnij kcal i makro";
  // Labels round, so the sum may be slightly over
  if (values.kcal > 900 || Math.max(values.p, values.f, values.c) > 100 || values.p + values.f + values.c > 100.5) return `Za dużo jak na 100 ${unit}`;
  if (measure && (grams === null || grams < 1 || grams > 2000)) return `Wpisz, ile waży ${measureText(1, measure)}`;
  // Also in the Trash: after it comes back, the ingredient needs its weight
  const isMeasured = [...data.recipes, ...data.gone.recipes].some(({ items }) => items.some((item) => item.productId === id && item.inMeasure));
  return isMeasured && !measure ? "Miary używa przepis, zostaw ją" : "";
}
export function labelWarning(draft: ProductDraft): string {
  const values = valuesOf(draft);
  const expected = values ? 4 * values.p + 9 * values.f + 4 * values.c : 0;
  return values && expected > 0 && Math.abs(values.kcal - expected) / expected > 0.15 ? `Z makro wychodzi ok. ${kcal(expected)}, a wpisane jest ${kcal(values.kcal)}. Sprawdź etykietę.` : "";
}
export const productInput = (draft: ProductDraft): ProductInput & { aisle: Aisle } => ({
  ...(valuesOf(draft) ?? ZERO),
  name: draft.name.trim(),
  unit: draft.unit,
  measure: draft.measure,
  weight: draft.measure && parseNumber(draft.weight),
  aisle: draft.aisle,
});

export type ProductUsage = { note: string; blocked: string; canDelete: boolean };
// The plan further than four weeks ahead is not read here: the server refuses then
export function usageOf(product: Product | undefined, data: FoodData): ProductUsage {
  if (!product) return { note: "", blocked: "", canDelete: false };
  const active = usesOf(data, product.id);
  const names = [...active.map(({ name }) => name), ...usesOf(data.gone, product.id).map(({ name }) => `${name} (w Koszu)`)];
  const isPlanned = data.entries.some(({ productId, status }) => productId === product.id && status === "plan");
  const shown = [...names.slice(0, 3), ...(names.length > 3 ? [`i ${names.length - 3} więcej`] : []), ...(isPlanned ? ["plan posiłków"] : [])];
  return {
    note: active.length > 0 ? `Jest w ${inRecipesText(active.length)}. Po zmianie kcal policzą się od nowa, a zjedzone posiłki zostaną bez zmian.` : "",
    blocked: shown.length > 0 ? `Nie da się go usunąć, bo jest używany: ${shown.join(", ")}.` : "",
    // The library itself stays
    canDelete: shown.length === 0 && !isLibrary(product),
  };
}
export const savedProductText = (isNew: boolean, name: string, recipes: number) => `${isNew ? "Nowy produkt" : "Zapisano"}: ${name}${recipes > 0 ? `, przeliczone ${recipesText(recipes)}` : ""}`;
