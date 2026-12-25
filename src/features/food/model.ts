// Food: types and rules. The server and the screens compute with the same functions; the database holds entries and
// snapshots of eaten ones.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, viewRange } from "@/features/calendar/view-range";
import type { Burn } from "@/features/sport/kcal";
import type { SportItem, SportStatus } from "@/features/sport/model";
import { autoMacro, DEFAULT_KCAL, goalKcal, restCarbs, type GoalKind } from "./goals";
import { FOOD_LIBRARY, type Aisle } from "./library";
import type { Measure } from "./measures";
import type { ShoppingState } from "./shopping";

export { autoMacro, DEFAULT_KCAL, GOALS, goalKcal, restCarbs, type GoalKind } from "./goals";

export type Meal = "br" | "lu" | "sn" | "di";
export type Macro = { kcal: number; p: number; f: number; c: number };
// Values per 100 g or 100 ml. id from the database or "lib:<key>" while the product is only in the library
export type Product = {
  id: string;
  libraryKey: string | null;
  name: string;
  unit: "g" | "ml";
  per100: Macro;
  measure: Measure | null;
  weight: number | null;
  aisle: Aisle;
  createdAt: string | null;
};
export type RecipeItem = { productId: string; qty: number; inMeasure: boolean };
export type Recipe = {
  id: string;
  name: string;
  meal: Meal;
  timeMin: number;
  servings: number;
  steps: string[];
  favorite: boolean;
  items: RecipeItem[];
  createdAt: string;
  // how many times eaten this month
  cooked: number;
};
// qty: recipe servings or g/ml of a product; measureQty: the same amount in the measure it was typed in
export type Entry = {
  id: string;
  date: IsoDate;
  meal: Meal;
  position: number;
  recipeId: string | null;
  productId: string | null;
  qty: number;
  measureQty: number | null;
  status: "plan" | "eaten" | "skipped";
  eatenAt: string | null;
  snap: ({ name: string } & Macro) | null;
  createdAt: string;
};
export type Goal = { validFrom: IsoDate; baseKcal: number; goal: GoalKind; own: boolean; proteinG: number | null; fatG: number | null };
export type Training = {
  key: string;
  title: string;
  kind: SportItem["kind"];
  kcal: number;
  missing: Burn["missing"];
  status: SportStatus;
  startMin: number;
  durationMin: number;
  href: string;
};
export type FoodData = {
  today: IsoDate;
  nowMin: number;
  weekStart: "mon" | "sun";
  clock: "12" | "24";
  // viewed week relative to the current one
  week: number;
  weightKg: number | null;
  goals: Goal[];
  products: Product[];
  recipes: Recipe[];
  // in the Trash, but still shown by old entries
  gone: { products: Product[]; recipes: Recipe[] };
  entries: Entry[];
  trainings: Record<IsoDate, Training[]>;
  shopping: ShoppingState[];
};
export type FoodIndex = { products: Map<string, Product>; recipes: Map<string, Recipe> };

// Meal times and colors from the CMNutrition mockup
export const MEALS: { key: Meal; label: string; acc: string; gen: string; startMin: number; color: string }[] = [
  { key: "br", label: "Śniadanie", acc: "śniadanie", gen: "śniadania", startMin: 480, color: "#d99a1e" },
  { key: "lu", label: "Obiad", acc: "obiad", gen: "obiadu", startMin: 810, color: "#e0662b" },
  { key: "sn", label: "Przekąska", acc: "przekąskę", gen: "przekąski", startMin: 1050, color: "#8b5cf6" },
  { key: "di", label: "Kolacja", acc: "kolację", gen: "kolacji", startMin: 1170, color: "#0e8fb8" },
];
export const mealOf = (key: Meal) => MEALS.find((m) => m.key === key)!;

export const MAX_DAYS_BACK = 7;
export const MAX_WEEKS_AHEAD = 4;
export const ZERO: Macro = { kcal: 0, p: 0, f: 0, c: 0 };

export const plus = (a: Macro, b: Macro): Macro => ({ kcal: a.kcal + b.kcal, p: a.p + b.p, f: a.f + b.f, c: a.c + b.c });
export const times = (m: Macro, n: number): Macro => ({ kcal: m.kcal * n, p: m.p * n, f: m.f * n, c: m.c * n });

export function foodIndex(d: Pick<FoodData, "products" | "recipes" | "gone">): FoodIndex {
  return {
    products: new Map([...d.gone.products, ...d.products].map((p) => [p.id, p])),
    recipes: new Map([...d.gone.recipes, ...d.recipes].map((r) => [r.id, r])),
  };
}

// The picker list: own and used products, then the rest of the library. An edited product replaces the original.
export function allProducts(own: Product[]): Product[] {
  const keys = new Set(own.map((p) => p.libraryKey));
  const byName = new Set(own.map((p) => p.name.trim().toLowerCase()));
  return [
    ...[...own].sort((a, b) => a.name.localeCompare(b.name, "pl")),
    ...FOOD_LIBRARY.filter((l) => !keys.has(l.key) && !byName.has(l.name.toLowerCase()))
      .map(
        (l): Product => ({
          id: `lib:${l.key}`,
          libraryKey: l.key,
          name: l.name,
          unit: l.unit,
          per100: { kcal: l.kcal, p: l.p, f: l.f, c: l.c },
          measure: l.measure,
          weight: l.weight,
          aisle: l.aisle,
          createdAt: null,
        }),
      )
      .sort((a, b) => a.name.localeCompare(b.name, "pl")),
  ];
}

// Ingredient in g or ml
export const itemGrams = (i: RecipeItem, products: Map<string, Product>) =>
  i.inMeasure ? i.qty * (products.get(i.productId)?.weight ?? 0) : i.qty;

// Macro and grams per serving
export function recipeMacro(r: Pick<Recipe, "items" | "servings">, products: Map<string, Product>): Macro & { grams: number } {
  let sum = ZERO;
  let grams = 0;
  for (const i of r.items) {
    const p = products.get(i.productId);
    if (!p) continue;
    const g = itemGrams(i, products);
    sum = plus(sum, times(p.per100, g / 100));
    grams += g;
  }
  const servings = r.servings || 1;
  return { ...times(sum, 1 / servings), grams: grams / servings };
}

// Product amount in g/ml: typed in a measure it converts with the current measure weight, and an eaten one keeps its
// own
export function entryGrams(e: Pick<Entry, "productId" | "qty" | "measureQty" | "status">, d: FoodIndex): number {
  if (e.status === "eaten") return e.qty;
  const weight = e.productId ? d.products.get(e.productId)?.weight : null;
  return e.measureQty !== null && weight ? e.measureQty * weight : e.qty;
}

// Eaten from the snapshot, the rest live from the recipe and products. Whole kcal, so totals match the rows.
export function entryValue(e: Entry, d: FoodIndex): { name: string } & Macro {
  if (e.status === "eaten" && e.snap) return e.snap;
  const r = e.recipeId ? d.recipes.get(e.recipeId) : undefined;
  if (r) {
    const m = times(recipeMacro(r, d.products), e.qty);
    return { name: r.name, kcal: Math.round(m.kcal), p: m.p, f: m.f, c: m.c };
  }
  const p = e.productId ? d.products.get(e.productId) : undefined;
  if (p) {
    const m = times(p.per100, entryGrams(e, d) / 100);
    return { name: p.name, kcal: Math.round(m.kcal), p: m.p, f: m.f, c: m.c };
  }
  return e.snap ?? { name: "Usunięta pozycja", ...ZERO };
}

// ---------- goals ----------

// The goal valid on a given day; before the first save it takes the first one
export function goalOn(goals: Goal[], date: IsoDate, kg: number | null): Goal {
  const ascending = [...goals].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  const g = ascending.findLast((x) => x.validFrom <= date) ?? ascending[0] ?? { validFrom: date, baseKcal: DEFAULT_KCAL, goal: "keep" as const, own: false, proteinG: null, fatG: null };
  return g.proteinG === null || g.fatG === null ? { ...g, ...autoMacro(g.goal, kg) } : g;
}

// base: goal kcal without workouts; p, f, c empty = no weight. Workout kcal go to carbs (1 g per 4 kcal).
export type DayTarget = { kcal: number; base: number; training: number; p: number | null; f: number | null; c: number | null; baseC: number | null };
export function dayTarget(d: Pick<FoodData, "goals" | "weightKg" | "trainings">, date: IsoDate): DayTarget {
  const g = goalOn(d.goals, date, d.weightKg);
  const base = goalKcal(g);
  const training = (d.trainings[date] ?? []).reduce((a, t) => a + t.kcal, 0);
  const shared = { kcal: base + training, base, training };
  if (g.proteinG === null || g.fatG === null) return { ...shared, p: null, f: null, c: null, baseC: null };
  const baseC = Math.max(0, restCarbs(base, g.proteinG, g.fatG));
  return { ...shared, p: g.proteinG, f: g.fatG, baseC, c: baseC + Math.round(training / 4) };
}

// ---------- day ----------

export type DayTotals = {
  eaten: Macro;
  // uneaten from today and the future
  plan: Macro;
  // a past day counts from eaten, the rest together with the plan
  total: Macro;
  // uneaten and unskipped from a past day: waiting for confirmation
  pending: Entry[];
  pendingKcal: number;
  // entries counted in total and how many of them were eaten
  count: number;
  eatenCount: number;
  // each of the four meals has something in it
  full: boolean;
};
export function dayTotals(entries: Entry[], date: IsoDate, today: IsoDate, d: FoodIndex): DayTotals {
  const dayEntries = entries.filter((e) => e.date === date);
  const sum = (list: Entry[]) => list.reduce<Macro>((a, e) => plus(a, entryValue(e, d)), ZERO);
  const eatenEntries = dayEntries.filter((e) => e.status === "eaten");
  const planned = dayEntries.filter((e) => e.status === "plan");
  const past = date < today;
  const eaten = sum(eatenEntries);
  const plan = past ? ZERO : sum(planned);
  return {
    eaten,
    plan,
    total: plus(eaten, plan),
    pending: past ? planned : [],
    pendingKcal: past ? sum(planned).kcal : 0,
    count: eatenEntries.length + (past ? 0 : planned.length),
    eatenCount: eatenEntries.length,
    full: MEALS.every((m) => dayEntries.some((e) => e.meal === m.key)),
  };
}

export const mealEntries = (entries: Entry[], date: IsoDate, meal: Meal) =>
  entries.filter((e) => e.date === date && e.meal === meal).sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));

// Hints for an empty meal: they fit the remaining kcal and are not on today's plate; first from this meal, then by
// protein
export function suggestions(d: FoodData, date: IsoDate, meal: Meal, left: number): { recipe: Recipe; macro: Macro }[] {
  const products = foodIndex(d).products;
  const usedToday = new Set(d.entries.filter((e) => e.date === date).map((e) => e.recipeId));
  return d.recipes
    .filter((r) => !usedToday.has(r.id))
    .map((recipe) => ({ recipe, macro: recipeMacro(recipe, products) }))
    .filter((x) => Math.round(x.macro.kcal) <= left)
    .sort((a, b) => Number(b.recipe.meal === meal) - Number(a.recipe.meal === meal) || b.macro.p - a.macro.p)
    .slice(0, 3);
}

// ---------- week and limits ----------

export const weekDays = (today: IsoDate, weekStart: "mon" | "sun", week: number): IsoDate[] =>
  viewRange("tydzien", addDays(today, week * 7), weekStart).days;

// 7 days back for corrections, forward to the end of the fourth next week
export function canEdit(date: IsoDate, today: IsoDate, weekStart: "mon" | "sun"): boolean {
  return date >= addDays(today, -MAX_DAYS_BACK) && date <= weekDays(today, weekStart, MAX_WEEKS_AHEAD)[6];
}

// ---------- plate changes ----------

// The screen assigns newId, so a new entry can be used before its save finishes.
export type EntryOp =
  // eaten: adding an eaten meal to a past day
  | { op: "add"; newId?: string; date: IsoDate; meal: Meal; recipeId?: string; productId?: string; qty: number; measureQty?: number | null; eaten?: boolean }
  | { op: "status"; id: string; status: Entry["status"] }
  | { op: "qty"; id: string; qty: number; measureQty?: number | null }
  | { op: "move"; id: string; date: IsoDate; meal: Meal }
  | { op: "duplicate"; newId?: string; id: string; date: IsoDate; meal: Meal }
  | { op: "remove"; id: string };

export const DAY_CLOSED = "Tego dnia nie da się już zmienić.";
export const NEW_DAY = "Zaczął się nowy dzień. Odśwież stronę i spróbuj ponownie.";
export const ENTRY_GONE = "Tej pozycji już nie ma. Odśwież stronę.";
export const BAD_AMOUNT = "Podaj ilość od 1 do 2000 g albo do 10 porcji.";

const validAmount = (e: Pick<Entry, "recipeId">, qty: number) => Number.isFinite(qty) && (e.recipeId ? qty >= 0.5 && qty <= 10 : qty >= 1 && qty <= 2000);

// Changes in order, as on the screen. The same code computes the preview for the user and the save on the server.
export function applyOps(
  entries: Entry[],
  ops: EntryOp[],
  ctx: { today: IsoDate; weekStart: "mon" | "sun"; index: FoodIndex; now: string; newId: () => string },
): { ok: true; entries: Entry[]; upsert: Entry[]; remove: string[] } | { ok: false; message: string } {
  const state = new Map(entries.map((e) => [e.id, e]));
  const changed = new Set<string>();
  const removed = new Set<string>();
  const editable = (date: IsoDate) => canEdit(date, ctx.today, ctx.weekStart);
  const nextPosition = (date: IsoDate, meal: Meal) =>
    Math.max(-1, ...[...state.values()].filter((e) => e.date === date && e.meal === meal).map((e) => e.position)) + 1;
  // A meal confirmed afterwards was eaten by the end of that day: it uses that day's shopping, but not later purchases
  const eat = (e: Entry): Entry => {
    const { name, kcal, p, f, c } = entryValue({ ...e, status: "plan" }, ctx.index);
    return { ...e, qty: entryGrams(e, ctx.index), status: "eaten", eatenAt: e.date < ctx.today ? `${e.date}T23:00:00.000Z` : ctx.now, snap: { name, kcal, p, f, c } };
  };
  const put = (e: Entry) => {
    state.set(e.id, e);
    changed.add(e.id);
  };

  for (const op of ops) {
    if ("newId" in op && op.newId && state.has(op.newId)) return { ok: false, message: "Ta pozycja jest już zapisana." };
    if (op.op === "add") {
      if (!editable(op.date)) return { ok: false, message: DAY_CLOSED };
      // A screen opened before midnight adds "for today", which is already yesterday
      if (op.date < ctx.today && !op.eaten) return { ok: false, message: NEW_DAY };
      const source = op.recipeId ? ctx.index.recipes.get(op.recipeId) : ctx.index.products.get(op.productId ?? "");
      if (!source) return { ok: false, message: op.recipeId ? "Tego przepisu już nie ma." : "Tego produktu już nie ma." };
      const next: Entry = {
        id: op.newId ?? ctx.newId(), date: op.date, meal: op.meal, position: nextPosition(op.date, op.meal), recipeId: op.recipeId ?? null, productId: op.recipeId ? null : (op.productId ?? null),
        qty: op.qty, measureQty: op.measureQty ?? null, status: "plan", eatenAt: null, snap: null, createdAt: ctx.now,
      };
      next.qty = entryGrams(next, ctx.index);
      if (!validAmount(next, next.qty)) return { ok: false, message: BAD_AMOUNT };
      put(op.date < ctx.today ? eat(next) : next);
      continue;
    }

    const e = state.get(op.id);
    if (!e) return { ok: false, message: ENTRY_GONE };
    if (!editable(e.date)) return { ok: false, message: DAY_CLOSED };

    if (op.op === "remove") {
      state.delete(e.id);
      changed.delete(e.id);
      removed.add(e.id);
    } else if (op.op === "status") {
      if (op.status === e.status) continue;
      if (op.status === "eaten") put(eat(e));
      else if (!e.recipeId && !e.productId) return { ok: false, message: "Tego przepisu ani produktu już nie ma, więc pozycja zostaje zjedzona." };
      else put({ ...e, status: op.status, eatenAt: null, snap: null });
    } else if (op.op === "qty") {
      const next = { ...e, qty: op.qty, measureQty: op.measureQty ?? null };
      // An eaten piece weighs what it weighed when eaten, though the measure weight may have changed
      next.qty = e.snap && e.measureQty && next.measureQty ? (e.qty * next.measureQty) / e.measureQty : entryGrams({ ...next, status: "plan" }, ctx.index);
      if (!validAmount(next, next.qty)) return { ok: false, message: BAD_AMOUNT };
      // An eaten entry keeps its macro, only the amount changes
      if (e.snap) {
        const m = times(e.snap, next.qty / e.qty);
        next.snap = { name: e.snap.name, ...m, kcal: Math.round(m.kcal) };
      }
      put(next);
    } else {
      // To another meal of the same day: what was eaten stays eaten
      if (op.op === "move" && op.date === e.date) {
        if (op.meal !== e.meal) put({ ...e, meal: op.meal, position: nextPosition(op.date, op.meal) });
        continue;
      }
      if (op.date < ctx.today) return { ok: false, message: NEW_DAY };
      if (!editable(op.date)) return { ok: false, message: DAY_CLOSED };
      if (op.op === "move" && e.status === "eaten") return { ok: false, message: "Zjedzonego posiłku nie da się przenieść." };
      const goal = { date: op.date, meal: op.meal, position: nextPosition(op.date, op.meal) };
      if (op.op === "move") put({ ...e, ...goal, status: "plan", eatenAt: null, snap: null });
      else {
        if (!e.recipeId && !e.productId) return { ok: false, message: ENTRY_GONE };
        put({ ...e, ...goal, id: op.newId ?? ctx.newId(), status: "plan", eatenAt: null, snap: null, createdAt: ctx.now });
      }
    }
  }
  return { ok: true, entries: [...state.values()], upsert: [...changed].map((id) => state.get(id)!), remove: [...removed] };
}

// "Uzupełnij z poprzedniego": only empty meals from today, from the same day a week earlier
export function copyGaps(d: FoodData, days: IsoDate[]): { ops: EntryOp[]; meals: number } {
  const recipes = new Set(d.recipes.map((r) => r.id));
  const products = new Set(d.products.map((p) => p.id));
  const ops: EntryOp[] = [];
  let meals = 0;
  for (const date of days) {
    if (date < d.today) continue;
    for (const { key } of MEALS) {
      if (d.entries.some((e) => e.date === date && e.meal === key)) continue;
      // A recipe or product from the Trash stays in the old week
      const previousEntries = mealEntries(d.entries, addDays(date, -7), key).filter((e) => (e.recipeId ? recipes.has(e.recipeId) : products.has(e.productId ?? "")));
      if (!previousEntries.length) continue;
      meals++;
      for (const e of previousEntries) ops.push({ op: "add", date, meal: key, ...(e.recipeId ? { recipeId: e.recipeId } : { productId: e.productId! }), qty: e.qty, measureQty: e.measureQty });
    }
  }
  return { ops, meals };
}
