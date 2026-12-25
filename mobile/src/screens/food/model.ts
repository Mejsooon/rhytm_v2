// What the Food screens show, computed from the same rules as on the web
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { amountText, dec, fmt, mac, MACRO_COLORS, portions } from "@/features/food/format";
import { allProducts, canEdit, copyGaps, dayTarget, dayTotals, type DayTarget, type DayTotals, type Entry, type EntryOp, entryGrams, entryValue, type FoodData, type FoodIndex, foodIndex, mealEntries, type Meal, mealOf, MEALS, type Product, type Recipe, recipeMacro, suggestions, type Training, weekDays } from "@/features/food/model";
import { lastDay, type PlanDay, planDays, toneOf, weekAverage } from "@/features/food/plan-model";
import { AISLES, buyText, defaultPeriod, periodDays, shoppingRows, type ShoppingRow } from "@/features/food/shopping";
import { plPlural } from "@/features/sport/model";
import { DAYS_ACCUSATIVE } from "@/features/today/slots-model";

import { dayName } from "~/screens/money/model";
import { capital, clockText, dayRange, joined, weekdayName, weekdayShort } from "~/screens/today/words";

// Never "1" at the end of one line and "549" in the next
export const num = (value: number) => fmt(value).replaceAll(" ", "\u00a0");
export const kcal = (value: number) => `${num(value)} kcal`;
export const grams = (value: number) => `${mac(value)} g`;
export const mealsText = (n: number) => plPlural(n, "posiłek", "posiłki", "posiłków");
const thingsText = (n: number) => plPlural(n, "rzecz", "rzeczy", "rzeczy");

export type Food = { data: FoodData; index: FoodIndex };
export const MACROS = [
  { key: "p", label: "Białko", color: MACRO_COLORS.p },
  { key: "f", label: "Tłuszcz", color: MACRO_COLORS.f },
  { key: "c", label: "Węgle", color: MACRO_COLORS.c },
] as const;

// ---------- day ----------

// `sum`: a past day counts only what was eaten
export type DayView = { date: IsoDate; totals: DayTotals; target: DayTarget; trainings: Training[]; need: number; sum: number; left: number };
export function dayView({ data, index }: Food, date: IsoDate, entries = data.entries): DayView {
  const totals = dayTotals(entries, date, data.today, index);
  const target = dayTarget(data, date);
  return { date, totals, target, trainings: data.trainings[date] ?? [], need: target.kcal, sum: totals.total.kcal, left: target.kcal - totals.total.kcal };
}

export type Stack = { eaten: number; plan: number; isOver: boolean };
export function stackOf({ totals, need, sum }: DayView): Stack {
  const most = Math.max(need, sum) || 1;
  return { eaten: (totals.eaten.kcal / most) * 100, plan: (totals.plan.kcal / most) * 100, isOver: sum > need };
}

export type MacroView = { key: string; label: string; color: string; eaten: string; goal: string | null; eatenPart: number; totalPart: number; note: string; about: string };
export function macrosOf({ totals, target }: DayView): MacroView[] {
  return MACROS.map(({ key, label, color }) => {
    const goal = target[key];
    const eaten = Math.round(totals.eaten[key]);
    const total = Math.round(totals.total[key]);
    // Without a weight there is no goal
    if (goal === null) return { key, label, color, eaten: `${num(eaten)} g`, goal: null, eatenPart: 0, totalPart: 0, note: `z planem ${num(total)} g`, about: `${label}: zjedzone ${eaten} g, z planem ${total} g` };
    const part = (value: number) => (goal > 0 ? Math.min(100, (value / goal) * 100) : 0);
    const missing = Math.round(goal - total);
    return {
      key,
      label,
      color,
      eaten: num(eaten),
      goal: `/ ${num(goal)} g`,
      eatenPart: part(totals.eaten[key]),
      totalPart: part(totals.total[key]),
      note: missing <= 0 ? "cel z planem" : `z planem ${num(total)} g, brakuje ${num(missing)} g`,
      about: `${label}: zjedzone ${eaten} g, z planem ${total} g, cel ${Math.round(goal)} g`,
    };
  });
}

// ---------- meals ----------

export const isGone = ({ recipeId, productId }: Pick<Entry, "recipeId" | "productId">) => recipeId === null && productId === null;
export function amountOf(entry: Entry, index: FoodIndex): string {
  if (entry.recipeId) return portions(entry.qty);
  return amountText(entryGrams(entry, index), entry.measureQty, index.products.get(entry.productId ?? "")).replace(" · ", ", ");
}

export type EntryRow = { entry: Entry; name: string; detail: string; value: string; isEaten: boolean; isDimmed: boolean; isUnanswered: boolean };
export type MealView = { key: Meal; label: string; acc: string; time: string; sum: string; rows: EntryRow[]; offers: { recipe: Recipe; detail: string }[]; offerText: string };
export function mealsOf(food: Food, date: IsoDate): MealView[] {
  const { data, index } = food;
  const day = dayView(food, date);
  const missing = day.target.p === null ? 0 : Math.round(day.target.p - day.totals.total.p);
  return MEALS.map(({ key, label, acc, startMin }) => {
    const entries = mealEntries(data.entries, date, key);
    const values = entries.map((entry) => entryValue(entry, index));
    const offers = entries.length === 0 && date === data.today ? suggestions(data, date, key, day.left).slice(0, 2) : [];
    return {
      key,
      label,
      acc,
      time: clockText(startMin, data.clock),
      sum: entries.length > 0 ? kcal(entries.reduce((sum, { status }, i) => sum + (status === "skipped" ? 0 : values[i].kcal), 0)) : "",
      rows: entries.map((entry, i) => ({
        entry,
        name: values[i].name,
        detail: joined(amountOf(entry, index), entry.status === "skipped" && "pominięte"),
        value: entry.status === "skipped" ? "–" : num(values[i].kcal),
        isEaten: entry.status === "eaten",
        isDimmed: entry.status !== "plan",
        isUnanswered: entry.status === "plan" && date < data.today,
      })),
      offers: offers.map(({ recipe, macro }) => ({ recipe, detail: `${kcal(macro.kcal)}, białko ${Math.round(macro.p)} g` })),
      offerText: joined(`Mieści się w ${kcal(day.left)}`, missing >= 1 && `brakuje ${num(missing)} g białka`),
    };
  });
}
// Where the plus of the main screen adds: the first empty meal, or one more snack
export const nextMeal = ({ entries, today }: FoodData): Meal => MEALS.find(({ key }) => !entries.some((entry) => entry.date === today && entry.meal === key))?.key ?? "sn";

export type Waiting = { title: string; rows: { entry: Entry; name: string; detail: string }[] };
export function waitingYesterday({ data, index }: Food): Waiting | null {
  const yesterday = addDays(data.today, -1);
  const entries = MEALS.flatMap(({ key }) => mealEntries(data.entries, yesterday, key)).filter(({ status }) => status === "plan");
  if (entries.length === 0) return null;
  return {
    title: `Wczoraj, ${mealsText(entries.length)} bez odpowiedzi`,
    rows: entries.map((entry) => {
      const value = entryValue(entry, index);
      return { entry, name: value.name, detail: `${mealOf(entry.meal).label}, ${kcal(value.kcal)}` };
    }),
  };
}

// ---------- balance ----------

export type BalanceRow = { label: string; detail?: string; value: string; isDanger?: boolean };
export function balanceRows({ totals, target, trainings, left }: DayView, clock: FoodData["clock"]): BalanceRow[] {
  const over = left < 0;
  return [
    { label: "Podstawa", detail: "bez treningów", value: num(target.base) },
    ...(trainings.length === 0 ? [{ label: "Trening", detail: "dziś nic nie ma w planie", value: "0" }] : trainings.map((training) => ({ label: training.title, detail: trainingText(training, clock), value: training.missing ? "–" : `+${num(training.kcal)}` }))),
    { label: "Zjedzone", value: `−${num(totals.eaten.kcal)}` },
    { label: "W planie", value: `−${num(totals.plan.kcal)}` },
    { label: over ? "Ponad" : "Zostaje", value: num(Math.abs(left)), isDanger: over },
  ];
}
function trainingText({ missing, status, startMin }: Training, clock: FoodData["clock"]): string {
  if (missing) return missing === "weight" ? "brak wagi" : "brak czasu treningu";
  if (status === "missed") return "niezrobiony";
  return `${status === "done" ? "policzone z wyniku" : `z planu na ${clockText(startMin, clock)}`}, ponad spoczynek`;
}
// What the balance waits for
export function missingOf({ trainings, target }: DayView): { title: string; text: string; needs: "weight" | "time" } | null {
  const missing = trainings.map((training) => training.missing);
  if (missing.includes("weight")) return { title: "Podaj wagę", text: "Bez wagi nie policzymy kcal, więc nic nie dokładamy.", needs: "weight" };
  if (missing.includes("time")) return { title: "Uzupełnij czas treningu", text: "Bez czasu nie policzymy kcal, więc nic nie dokładamy.", needs: "time" };
  if (target.p === null) return { title: "Podaj wagę", text: "Bez wagi nie policzymy, ile białka, tłuszczu i węgli potrzebujesz.", needs: "weight" };
  return null;
}
export const goalText = ({ target }: DayView) => (target.c !== null && target.baseC !== null && target.c > target.baseC ? `Trening dokłada ${num(target.c - target.baseC)} g węgli.` : "Cele na dzień bez treningu.");

export const CHART_HEIGHT = 132;
export type ChartBar = { date: IsoDate; day: string; eaten: number; plan: number; need: number; isWaiting: boolean; about: string; title: string; value: string; note: string };
export function weekChart(food: Food): ChartBar[] {
  const { data } = food;
  const days = weekDays(data.today, data.weekStart, 0).map((date) => dayView(food, date));
  const most = Math.max(...days.map(({ need, sum, totals }) => Math.max(need, sum + totals.pendingKcal)));
  const height = (value: number) => (value / most) * CHART_HEIGHT;
  return days.map(({ date, totals, need, sum, trainings }) => {
    const title = capital(dayName(date, data.today));
    const value = totals.count > 0 || totals.pending.length > 0 ? `${num(sum)} z ${kcal(need)}` : "nic nie ma";
    return {
      date,
      day: weekdayShort(date),
      eaten: height(totals.eaten.kcal),
      plan: height(totals.plan.kcal + totals.pendingKcal),
      need: height(need),
      isWaiting: totals.pending.length > 0,
      about: `${title}, ${value}`,
      title,
      value,
      note: totals.pending.length > 0 ? `${mealsText(totals.pending.length)} bez odpowiedzi` : trainings.map((training) => training.title).join(", ") || "bez treningu",
    };
  });
}

export function averagesOf(days: PlanDay[]): { count: number; cells: { label: string; value: string; note: string }[] } {
  const { days: count, kcal: energy, need, goal, ...average } = weekAverage(days);
  const cell = (label: string, key: "p" | "f" | "c") => ({ label, value: `${num(average[key])} g`, note: goal ? `cel ${num(goal[key])} g` : "podaj wagę" });
  return { count, cells: [{ label: "Średnio kcal", value: num(energy), note: `potrzeba ${num(need)}` }, cell("Średnio białka", "p"), cell("Średnio tłuszczu", "f"), cell("Średnio węgli", "c")] };
}

// ---------- plan ----------

const WEEK_MS = 7 * 86_400_000;
export const weekOf = (date: IsoDate, { today, weekStart }: Pick<FoodData, "today" | "weekStart">) => Math.round((Date.parse(weekDays(date, weekStart, 0)[0]) - Date.parse(weekDays(today, weekStart, 0)[0])) / WEEK_MS);
export function weekText(week: number): string {
  if (week === 0) return "ten tydzień";
  if (week === 1) return "następny tydzień";
  if (week === -1) return "poprzedni tydzień";
  return week < 0 ? `${plPlural(-week, "tydzień", "tygodnie", "tygodni")} temu` : `za ${week} tygodnie`;
}

const TONE_COLORS = { hi: "#b42318", lo: "#d97a3a", ok: "#3f7350" };
export type WeekTile = { date: IsoDate; short: string; number: number; color: string | null; about: string };
export type WeekView = { range: string; tiles: WeekTile[]; isEmpty: boolean; averages: ReturnType<typeof averagesOf>; gaps: Gaps };
// `data.week` is the shown one
export function weekView({ data, index }: Food): WeekView {
  const days = planDays(data, index);
  return {
    range: dayRange(days[0].date, days[6].date),
    isEmpty: days.every(({ empty }) => empty),
    averages: averagesOf(days),
    gaps: gapsOf(data, days.map(({ date }) => date)),
    tiles: days.map(({ date, totals, target }) => ({
      date,
      short: weekdayShort(date),
      number: Number(date.slice(8)),
      color: totals.pending.length > 0 ? "#8b8b92" : totals.count === 0 ? null : TONE_COLORS[toneOf(totals.total.kcal, target.kcal)],
      about: `${capital(dayDateText(date))}, ${totals.pending.length > 0 ? `${mealsText(totals.pending.length)} bez odpowiedzi` : totals.count === 0 ? "pusty" : `${num(totals.total.kcal)} z ${kcal(target.kcal)}`}`,
    })),
  };
}

export type Gaps = { ops: EntryOp[]; meals: number };
export const gapsOf = (data: FoodData, days: IsoDate[]): Gaps => copyGaps(data, days);
// "Bowl z łososiem ×1,5", a line for a meal
export function gapLines({ ops }: Gaps, index: FoodIndex): string[] {
  return MEALS.map(({ key }) =>
    ops
      .flatMap((op) => (op.op === "add" && op.meal === key ? [op.recipeId ? `${index.recipes.get(op.recipeId)?.name}${op.qty === 1 ? "" : ` ×${dec(op.qty, 2)}`}` : `${index.products.get(op.productId ?? "")?.name}`] : []))
      .join(", "),
  ).filter(Boolean);
}
export const weekAgo = (date: IsoDate) => `Tydzień temu ${weekdayOf(date) === 2 ? "we" : "w"} ${DAYS_ACCUSATIVE[weekdayOf(date) - 1]}`;

export type DayHead = { name: string; sum: string; need: string; stack: Stack; note: string; macros: string };
export function dayHead(view: DayView, today: IsoDate): DayHead {
  const { date, totals, target, trainings, need, sum, left } = view;
  const isNear = date >= addDays(today, -1) && date <= addDays(today, 1);
  return {
    name: isNear ? capital(dayName(date, today)) : weekdayName(date),
    sum: num(sum),
    need: `z ${kcal(need)}`,
    stack: stackOf(view),
    note: joined(
      totals.pending.length > 0 ? `${mealsText(totals.pending.length)} bez odpowiedzi` : totals.count === 0 ? "nic nie zaplanowane" : left >= 0 ? `zostaje ${num(left)}` : `ponad o ${num(-left)}`,
      target.training > 0 ? `trening +${num(target.training)}` : trainings.length > 0 ? "trening bez policzonych kcal" : "bez treningu",
    ),
    macros: sum > 0 ? `Białko ${grams(totals.total.p)}, tłuszcz ${grams(totals.total.f)}, węgle ${grams(totals.total.c)}` : "",
  };
}
export const isOpenDay = (date: IsoDate, { today, weekStart }: Pick<FoodData, "today" | "weekStart">) => canEdit(date, today, weekStart);

// ---------- shopping ----------

export type Period = "today" | "week" | "7d" | "next" | "w2" | "w3" | "w4";
export function periodsOf({ today, weekStart }: Pick<FoodData, "today" | "weekStart">): { value: Period; label: string }[] {
  const range = (week: number) => {
    const days = weekDays(today, weekStart, week);
    return dayRange(days[0], days[6]);
  };
  return [
    { value: "today", label: "Dziś" },
    ...(weekDays(today, weekStart, 0)[6] === today ? [] : [{ value: "week" as const, label: `Do ${lastDay(weekStart).gen}` }]),
    { value: "7d", label: "7 dni" },
    { value: "next", label: "Następny tydzień" },
    { value: "w2", label: range(2) },
    { value: "w3", label: range(3) },
    { value: "w4", label: range(4) },
  ];
}
export const firstPeriod = (data: FoodData): Period => defaultPeriod({ ...data, week: 0 });
export function daysOf(period: Period, data: FoodData): IsoDate[] {
  if (period === "today") return [data.today];
  if (period === "week" || period === "7d" || period === "next") return periodDays(period, { ...data, week: 0 });
  return weekDays(data.today, data.weekStart, Number(period.slice(1)));
}

export const buy = (product: Product, amount: number) => buyText(product, amount).replace(" · ", ", ").replace(/(\d) (?=\d)/g, "$1\u00a0");
const buyLeft = ({ product, need, have, done }: ShoppingRow) => (have > 0 && !done ? `jeszcze ${buy(product, need - have)}` : buy(product, need));

export type ShoppingItem = { row: ShoppingRow; name: string; amount: string };
export type ShoppingView = { days: string; isEmpty: boolean; title: string; count: string; part: number; unplanned: string; groups: { label: string; items: ShoppingItem[] }[]; home: ShoppingItem[]; copy: string };
export function shoppingView(data: FoodData, period: Period): ShoppingView {
  const days = daysOf(period, data);
  const rows = shoppingRows(data, days);
  const toBuy = rows.filter(({ atHome }) => !atHome);
  const left = toBuy.filter(({ done }) => !done);
  const bought = toBuy.length - left.length;
  const unplanned = days.filter((day) => !data.entries.some(({ date }) => date === day));
  const itemOf = (row: ShoppingRow) => ({ row, name: row.product.name, amount: buyLeft(row) });
  return {
    days: days.length === 1 ? "dziś" : `${dayDateText(days[0])} – ${dayDateText(days[days.length - 1])}`,
    isEmpty: rows.length === 0,
    title: left.length === 0 ? "Wszystko kupione" : `Do kupienia ${thingsText(left.length)}`,
    count: `${bought} z ${toBuy.length}`,
    part: toBuy.length > 0 ? bought / toBuy.length : 1,
    unplanned: unplanned.length === 0 ? "" : `Bez planu: ${unplanned.length > 3 ? plPlural(unplanned.length, "dzień", "dni", "dni") : unplanned.map((day) => dayName(day, data.today)).join(", ")}.`,
    groups: AISLES.map(({ key, label }) => ({ label, items: toBuy.filter(({ product }) => product.aisle === key).map(itemOf) })).filter(({ items }) => items.length > 0),
    home: rows.filter(({ atHome }) => atHome).map((row) => ({ row, name: row.product.name, amount: buy(row.product, row.need) })),
    copy: left.map(({ product, need, have }) => `${product.name}, ${buy(product, need - have)}`).join("\n"),
  };
}
const dayDateText = (day: IsoDate) => `${weekdayShort(day)}. ${day.slice(8)}.${day.slice(5, 7)}`;
export const sourcesOf = ({ sources }: ShoppingRow) => sources.map(({ name, product, meals }) => ({ name: product ? "sam produkt" : name, times: meals > 1 ? plPlural(meals, "raz", "razy", "razy") : "" }));

export function todayShopping(data: FoodData): string {
  const left = shoppingRows(data, [data.today]).filter(({ atHome, done }) => !atHome && !done).length;
  return left > 0 ? `na dziś ${thingsText(left)}` : "na dziś wszystko";
}
export const fullDays = ({ data, index }: Food) => `${planDays({ ...data, week: 0 }, index).filter(({ totals }) => totals.full).length} z 7 dni`;

// ---------- picker ----------

export const plain = (text: string) => text.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
export type Choice = { id: string; name: string; detail: string; value: string };

// Favorites and the most cooked ones first; it also looks in the ingredients
export function recipeChoices({ data, index }: Food, query: string): Choice[] {
  const wanted = plain(query);
  return data.recipes
    .filter(({ name, items }) => plain(name).includes(wanted) || items.some(({ productId }) => plain(index.products.get(productId)?.name ?? "").includes(wanted)))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.cooked - a.cooked || a.name.localeCompare(b.name, "pl"))
    .map((recipe) => {
      const macro = recipeMacro(recipe, index.products);
      return { id: recipe.id, name: recipe.name, detail: `${recipe.timeMin} min, białko ${Math.round(macro.p)} g`, value: kcal(macro.kcal) };
    });
}

export const PRODUCT_LIMIT = 50;
export const libraryOf = (data: FoodData) => {
  const products = allProducts(data.products);
  const index = foodIndex({ ...data, products });
  // A library product becomes the user's own with its first use, and an open form may still know it by the old id
  for (const product of data.products) if (product.libraryKey) index.products.set(`lib:${product.libraryKey}`, product);
  return { products, index };
};
// The whole library is too long to show at once
export function firstOf<Item>(found: Item[]): { shown: Item[]; note: string } {
  const shown = found.slice(0, PRODUCT_LIMIT);
  return { shown, note: found.length > shown.length ? `Widać ${shown.length} z ${num(found.length)}. Wpisz nazwę, żeby zawęzić listę.` : "" };
}
export function productChoices(products: Product[], query: string): { rows: Choice[]; note: string } {
  const wanted = plain(query);
  const found = products.map((product) => ({ product, name: plain(product.name) })).filter(({ name }) => name.includes(wanted));
  if (wanted) found.sort((a, b) => Number(b.name.startsWith(wanted)) - Number(a.name.startsWith(wanted)));
  const { shown, note } = firstOf(found);
  return {
    rows: shown.map(({ product: { id, name, unit, per100 } }) => ({ id, name, detail: `B ${dec(per100.p)}, T ${dec(per100.f)}, W ${dec(per100.c)} w 100 ${unit}`, value: kcal(per100.kcal) })),
    note,
  };
}
