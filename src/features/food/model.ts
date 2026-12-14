// Odżywianie: typy i reguły. Serwer i ekrany liczą tymi samymi funkcjami; w bazie leżą pozycje i migawki zjedzonych.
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
// Wartości na 100 g albo 100 ml. id z bazy albo „lib:<klucz>”, gdy produkt jest jeszcze tylko w bibliotece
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
  // ile razy zjedzony w tym miesiącu
  cooked: number;
};
// qty: porcje przepisu albo g/ml produktu; measureQty: ta sama ilość w mierze, w której ją wpisano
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
  // oglądany tydzień względem bieżącego
  week: number;
  weightKg: number | null;
  goals: Goal[];
  products: Product[];
  recipes: Recipe[];
  // w Koszu, ale wciąż pokazywane przez stare pozycje
  gone: { products: Product[]; recipes: Recipe[] };
  entries: Entry[];
  trainings: Record<IsoDate, Training[]>;
  shopping: ShoppingState[];
};
export type FoodIndex = { products: Map<string, Product>; recipes: Map<string, Recipe> };

// Godziny i kolory posiłków z makiety CMNutrition
export const MEALS: { key: Meal; label: string; acc: string; gen: string; startMin: number; color: string }[] = [
  { key: "br", label: "Śniadanie", acc: "śniadanie", gen: "śniadania", startMin: 480, color: "#d99a1e" },
  { key: "lu", label: "Obiad", acc: "obiad", gen: "obiadu", startMin: 810, color: "#e0662b" },
  { key: "sn", label: "Przekąska", acc: "przekąskę", gen: "przekąski", startMin: 1050, color: "#8b5cf6" },
  { key: "di", label: "Kolacja", acc: "kolację", gen: "kolacji", startMin: 1170, color: "#0e8fb8" },
];
export const mealOf = (key: Meal) => MEALS.find((m) => m.key === key)!;

export const MAKS_DNI_WSTECZ = 7;
export const MAKS_TYGODNI_W_PRZOD = 4;
export const ZERO: Macro = { kcal: 0, p: 0, f: 0, c: 0 };

export const plus = (a: Macro, b: Macro): Macro => ({ kcal: a.kcal + b.kcal, p: a.p + b.p, f: a.f + b.f, c: a.c + b.c });
export const times = (m: Macro, n: number): Macro => ({ kcal: m.kcal * n, p: m.p * n, f: m.f * n, c: m.c * n });

export function foodIndex(d: Pick<FoodData, "products" | "recipes" | "gone">): FoodIndex {
  return {
    products: new Map([...d.gone.products, ...d.products].map((p) => [p.id, p])),
    recipes: new Map([...d.gone.recipes, ...d.recipes].map((r) => [r.id, r])),
  };
}

// Lista do wyboru: własne i używane produkty, potem reszta biblioteki. Poprawiony produkt zastępuje oryginał.
export function allProducts(own: Product[]): Product[] {
  const klucze = new Set(own.map((p) => p.libraryKey));
  const nazwy = new Set(own.map((p) => p.name.trim().toLowerCase()));
  return [
    ...[...own].sort((a, b) => a.name.localeCompare(b.name, "pl")),
    ...FOOD_LIBRARY.filter((l) => !klucze.has(l.key) && !nazwy.has(l.name.toLowerCase()))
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

// Składnik w g albo ml
export const itemGrams = (i: RecipeItem, products: Map<string, Product>) =>
  i.inMeasure ? i.qty * (products.get(i.productId)?.weight ?? 0) : i.qty;

// Makro i gramy na jedną porcję
export function recipeMacro(r: Pick<Recipe, "items" | "servings">, products: Map<string, Product>): Macro & { grams: number } {
  let suma = ZERO;
  let grams = 0;
  for (const i of r.items) {
    const p = products.get(i.productId);
    if (!p) continue;
    const g = itemGrams(i, products);
    suma = plus(suma, times(p.per100, g / 100));
    grams += g;
  }
  const porcje = r.servings || 1;
  return { ...times(suma, 1 / porcje), grams: grams / porcje };
}

// Ilość produktu w g/ml: wpisana w mierze przelicza się obecną wagą miary, a zjedzona zostaje przy swojej
export function entryGrams(e: Pick<Entry, "productId" | "qty" | "measureQty" | "status">, d: FoodIndex): number {
  if (e.status === "eaten") return e.qty;
  const waga = e.productId ? d.products.get(e.productId)?.weight : null;
  return e.measureQty !== null && waga ? e.measureQty * waga : e.qty;
}

// Zjedzone z migawki, reszta na żywo z przepisu i produktów. kcal w całości, żeby sumy zgadzały się z wierszami.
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

// ---------- cele ----------

// Cel obowiązujący danego dnia; sprzed pierwszego zapisu bierze pierwszy
export function goalOn(goals: Goal[], date: IsoDate, kg: number | null): Goal {
  const rosnaco = [...goals].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  const g = rosnaco.findLast((x) => x.validFrom <= date) ?? rosnaco[0] ?? { validFrom: date, baseKcal: DEFAULT_KCAL, goal: "keep" as const, own: false, proteinG: null, fatG: null };
  return g.proteinG === null || g.fatG === null ? { ...g, ...autoMacro(g.goal, kg) } : g;
}

// base: kcal celu bez treningu; p, f, c puste = brak wagi. Kcal z treningu idą w węgle (1 g na 4 kcal).
export type DayTarget = { kcal: number; base: number; training: number; p: number | null; f: number | null; c: number | null; baseC: number | null };
export function dayTarget(d: Pick<FoodData, "goals" | "weightKg" | "trainings">, date: IsoDate): DayTarget {
  const g = goalOn(d.goals, date, d.weightKg);
  const base = goalKcal(g);
  const training = (d.trainings[date] ?? []).reduce((a, t) => a + t.kcal, 0);
  const wspolne = { kcal: base + training, base, training };
  if (g.proteinG === null || g.fatG === null) return { ...wspolne, p: null, f: null, c: null, baseC: null };
  const baseC = Math.max(0, restCarbs(base, g.proteinG, g.fatG));
  return { ...wspolne, p: g.proteinG, f: g.fatG, baseC, c: baseC + Math.round(training / 4) };
}

// ---------- dzień ----------

export type DayTotals = {
  eaten: Macro;
  // niezjedzone z dziś i przyszłości
  plan: Macro;
  // miniony dzień liczy się ze zjedzonych, reszta razem z planem
  total: Macro;
  // niezjedzone i niepominięte z minionego dnia: czekają na potwierdzenie
  pending: Entry[];
  pendingKcal: number;
  // pozycje wliczone do total i ile z nich zjedzono
  count: number;
  eatenCount: number;
  // każdy z czterech posiłków ma coś wpisane
  full: boolean;
};
export function dayTotals(entries: Entry[], date: IsoDate, today: IsoDate, d: FoodIndex): DayTotals {
  const dnia = entries.filter((e) => e.date === date);
  const suma = (lista: Entry[]) => lista.reduce<Macro>((a, e) => plus(a, entryValue(e, d)), ZERO);
  const zjedzone = dnia.filter((e) => e.status === "eaten");
  const wPlanie = dnia.filter((e) => e.status === "plan");
  const miniony = date < today;
  const eaten = suma(zjedzone);
  const plan = miniony ? ZERO : suma(wPlanie);
  return {
    eaten,
    plan,
    total: plus(eaten, plan),
    pending: miniony ? wPlanie : [],
    pendingKcal: miniony ? suma(wPlanie).kcal : 0,
    count: zjedzone.length + (miniony ? 0 : wPlanie.length),
    eatenCount: zjedzone.length,
    full: MEALS.every((m) => dnia.some((e) => e.meal === m.key)),
  };
}

export const mealEntries = (entries: Entry[], date: IsoDate, meal: Meal) =>
  entries.filter((e) => e.date === date && e.meal === meal).sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));

// Podpowiedzi na pusty posiłek: mieszczą się w zostałych kcal i nie ma ich dziś; najpierw z tego posiłku, potem białko
export function suggestions(d: FoodData, date: IsoDate, meal: Meal, left: number): { recipe: Recipe; macro: Macro }[] {
  const products = foodIndex(d).products;
  const zajete = new Set(d.entries.filter((e) => e.date === date).map((e) => e.recipeId));
  return d.recipes
    .filter((r) => !zajete.has(r.id))
    .map((recipe) => ({ recipe, macro: recipeMacro(recipe, products) }))
    .filter((x) => Math.round(x.macro.kcal) <= left)
    .sort((a, b) => Number(b.recipe.meal === meal) - Number(a.recipe.meal === meal) || b.macro.p - a.macro.p)
    .slice(0, 3);
}

// ---------- tydzień i granice ----------

export const weekDays = (today: IsoDate, weekStart: "mon" | "sun", week: number): IsoDate[] =>
  viewRange("tydzien", addDays(today, week * 7), weekStart).days;

// 7 dni wstecz do poprawek, w przód do końca czwartego następnego tygodnia
export function canEdit(date: IsoDate, today: IsoDate, weekStart: "mon" | "sun"): boolean {
  return date >= addDays(today, -MAKS_DNI_WSTECZ) && date <= weekDays(today, weekStart, MAKS_TYGODNI_W_PRZOD)[6];
}

// ---------- zmiany talerza ----------

// newId nadaje ekran, żeby nowej pozycji dało się użyć, zanim zapis się skończy.
export type EntryOp =
  // eaten: dopisanie zjedzonego posiłku do minionego dnia
  | { op: "add"; newId?: string; date: IsoDate; meal: Meal; recipeId?: string; productId?: string; qty: number; measureQty?: number | null; eaten?: boolean }
  | { op: "status"; id: string; status: Entry["status"] }
  | { op: "qty"; id: string; qty: number; measureQty?: number | null }
  | { op: "move"; id: string; date: IsoDate; meal: Meal }
  | { op: "duplicate"; newId?: string; id: string; date: IsoDate; meal: Meal }
  | { op: "remove"; id: string };

export const ZAMKNIETY_DZIEN = "Tego dnia nie da się już zmienić.";
export const NOWY_DZIEN = "Zaczął się nowy dzień. Odśwież stronę i spróbuj ponownie.";
export const BRAK_POZYCJI = "Tej pozycji już nie ma. Odśwież stronę.";
export const ZLA_ILOSC = "Podaj ilość od 1 do 2000 g albo do 10 porcji.";

const dobraIlosc = (e: Pick<Entry, "recipeId">, qty: number) => Number.isFinite(qty) && (e.recipeId ? qty >= 0.5 && qty <= 10 : qty >= 1 && qty <= 2000);

// Zmiany w kolejności, jak na ekranie. Ten sam kod liczy podgląd u użytkownika i zapis na serwerze.
export function applyOps(
  entries: Entry[],
  ops: EntryOp[],
  ctx: { today: IsoDate; weekStart: "mon" | "sun"; index: FoodIndex; now: string; newId: () => string },
): { ok: true; entries: Entry[]; upsert: Entry[]; remove: string[] } | { ok: false; message: string } {
  const stan = new Map(entries.map((e) => [e.id, e]));
  const zmienione = new Set<string>();
  const usuniete = new Set<string>();
  const wolno = (date: IsoDate) => canEdit(date, ctx.today, ctx.weekStart);
  const nakoncu = (date: IsoDate, meal: Meal) =>
    Math.max(-1, ...[...stan.values()].filter((e) => e.date === date && e.meal === meal).map((e) => e.position)) + 1;
  // Posiłek potwierdzony po fakcie zjedzono do końca tamtego dnia: zużywa zakupy z tego dnia, ale nie późniejsze
  const zjedz = (e: Entry): Entry => {
    const { name, kcal, p, f, c } = entryValue({ ...e, status: "plan" }, ctx.index);
    return { ...e, qty: entryGrams(e, ctx.index), status: "eaten", eatenAt: e.date < ctx.today ? `${e.date}T23:00:00.000Z` : ctx.now, snap: { name, kcal, p, f, c } };
  };
  const wstaw = (e: Entry) => {
    stan.set(e.id, e);
    zmienione.add(e.id);
  };

  for (const op of ops) {
    if ("newId" in op && op.newId && stan.has(op.newId)) return { ok: false, message: "Ta pozycja jest już zapisana." };
    if (op.op === "add") {
      if (!wolno(op.date)) return { ok: false, message: ZAMKNIETY_DZIEN };
      // Ekran otwarty przed północą dodaje „na dziś”, które jest już wczoraj
      if (op.date < ctx.today && !op.eaten) return { ok: false, message: NOWY_DZIEN };
      const zrodlo = op.recipeId ? ctx.index.recipes.get(op.recipeId) : ctx.index.products.get(op.productId ?? "");
      if (!zrodlo) return { ok: false, message: op.recipeId ? "Tego przepisu już nie ma." : "Tego produktu już nie ma." };
      const nowa: Entry = {
        id: op.newId ?? ctx.newId(), date: op.date, meal: op.meal, position: nakoncu(op.date, op.meal), recipeId: op.recipeId ?? null, productId: op.recipeId ? null : (op.productId ?? null),
        qty: op.qty, measureQty: op.measureQty ?? null, status: "plan", eatenAt: null, snap: null, createdAt: ctx.now,
      };
      nowa.qty = entryGrams(nowa, ctx.index);
      if (!dobraIlosc(nowa, nowa.qty)) return { ok: false, message: ZLA_ILOSC };
      wstaw(op.date < ctx.today ? zjedz(nowa) : nowa);
      continue;
    }

    const e = stan.get(op.id);
    if (!e) return { ok: false, message: BRAK_POZYCJI };
    if (!wolno(e.date)) return { ok: false, message: ZAMKNIETY_DZIEN };

    if (op.op === "remove") {
      stan.delete(e.id);
      zmienione.delete(e.id);
      usuniete.add(e.id);
    } else if (op.op === "status") {
      if (op.status === e.status) continue;
      if (op.status === "eaten") wstaw(zjedz(e));
      else if (!e.recipeId && !e.productId) return { ok: false, message: "Tego przepisu ani produktu już nie ma, więc pozycja zostaje zjedzona." };
      else wstaw({ ...e, status: op.status, eatenAt: null, snap: null });
    } else if (op.op === "qty") {
      const nowa = { ...e, qty: op.qty, measureQty: op.measureQty ?? null };
      // Zjedzona sztuka waży tyle, ile w chwili zjedzenia, choć waga miary mogła się zmienić
      nowa.qty = e.snap && e.measureQty && nowa.measureQty ? (e.qty * nowa.measureQty) / e.measureQty : entryGrams({ ...nowa, status: "plan" }, ctx.index);
      if (!dobraIlosc(nowa, nowa.qty)) return { ok: false, message: ZLA_ILOSC };
      // Zjedzona zachowuje swoje makro, zmienia się tylko ilość
      if (e.snap) {
        const m = times(e.snap, nowa.qty / e.qty);
        nowa.snap = { name: e.snap.name, ...m, kcal: Math.round(m.kcal) };
      }
      wstaw(nowa);
    } else {
      if (op.date < ctx.today) return { ok: false, message: NOWY_DZIEN };
      if (!wolno(op.date)) return { ok: false, message: ZAMKNIETY_DZIEN };
      if (op.op === "move" && e.status === "eaten") return { ok: false, message: "Zjedzonego posiłku nie da się przenieść." };
      const cel = { date: op.date, meal: op.meal, position: nakoncu(op.date, op.meal) };
      if (op.op === "move") wstaw({ ...e, ...cel, status: "plan", eatenAt: null, snap: null });
      else {
        if (!e.recipeId && !e.productId) return { ok: false, message: BRAK_POZYCJI };
        wstaw({ ...e, ...cel, id: op.newId ?? ctx.newId(), status: "plan", eatenAt: null, snap: null, createdAt: ctx.now });
      }
    }
  }
  return { ok: true, entries: [...stan.values()], upsert: [...zmienione].map((id) => stan.get(id)!), remove: [...usuniete] };
}

// „Uzupełnij z poprzedniego”: tylko puste posiłki od dziś, z tego samego dnia tydzień wcześniej
export function copyGaps(d: FoodData, days: IsoDate[]): { ops: EntryOp[]; meals: number } {
  const recipes = new Set(d.recipes.map((r) => r.id));
  const products = new Set(d.products.map((p) => p.id));
  const ops: EntryOp[] = [];
  let meals = 0;
  for (const date of days) {
    if (date < d.today) continue;
    for (const { key } of MEALS) {
      if (d.entries.some((e) => e.date === date && e.meal === key)) continue;
      // Przepis albo produkt z Kosza zostaje w starym tygodniu
      const wzor = mealEntries(d.entries, addDays(date, -7), key).filter((e) => (e.recipeId ? recipes.has(e.recipeId) : products.has(e.productId ?? "")));
      if (!wzor.length) continue;
      meals++;
      for (const e of wzor) ops.push({ op: "add", date, meal: key, ...(e.recipeId ? { recipeId: e.recipeId } : { productId: e.productId! }), qty: e.qty, measureQty: e.measureQty });
    }
  }
  return { ops, meals };
}
