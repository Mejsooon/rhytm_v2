// One form for something new on the plate, a change and a move
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { amountGrams, dec, parseNumber } from "@/features/food/format";
import { measureText } from "@/features/food/measures";
import { applyOps, type Entry, type EntryOp, entryGrams, entryValue, type FoodData, type FoodIndex, type Macro, MAX_WEEKS_AHEAD, type Meal, mealOf, type Product, recipeMacro, weekDays, ZERO } from "@/features/food/model";

import { dayName } from "~/screens/money/model";

import { dayView, kcal, num, weekOf } from "./model";

type Source = { recipeId: string | null; productId: string | null };
export type AmountDraft = Source & {
  // null: something new
  entry: Entry | null;
  // Of a new entry or a copy
  newId: string;
  // The day it was opened on
  from: IsoDate;
  date: IsoDate;
  meal: Meal;
  text: string;
  inMeasure: boolean;
  status: Entry["status"];
  isCopy: boolean;
};

const input = (value: number) => dec(value, 2);

export function newAmount(source: Source, product: Pick<Product, "measure"> | undefined, date: IsoDate, meal: Meal, newId: string): AmountDraft {
  const inMeasure = !!product?.measure;
  return { ...source, entry: null, newId, from: date, date, meal, text: source.recipeId || inMeasure ? "1" : "100", inMeasure, status: "plan", isCopy: false };
}
export function amountDraft(entry: Entry, index: FoodIndex, newId: string): AmountDraft {
  const { recipeId, productId, date, meal, status, measureQty } = entry;
  const inMeasure = !recipeId && measureQty !== null && !!index.products.get(productId ?? "")?.measure;
  const text = input(recipeId ? entry.qty : inMeasure ? measureQty : entryGrams(entry, index));
  return { recipeId, productId, entry, newId, from: date, date, meal, text, inMeasure, status, isCopy: false };
}

const isPast = ({ from }: AmountDraft, today: IsoDate) => from < today;
export const isMoved = ({ entry, date, meal }: AmountDraft) => entry !== null && (entry.date !== date || entry.meal !== meal);

// Servings, or g/ml with the amount in the measure it was typed in
function readAmount({ recipeId, text, inMeasure }: AmountDraft, product: Product | undefined): { qty: number; measureQty: number | null } | null {
  const value = parseNumber(text);
  if (recipeId) return value !== null && value >= 0.5 && value <= 10 ? { qty: value, measureQty: null } : null;
  const qty = product ? amountGrams({ text, inMeasure }, product) : null;
  return qty === null ? null : { qty, measureQty: inMeasure ? value : null };
}

// The order matters: only what was not eaten can go to another day, and what is eaten is counted with its new amount
export function opsOf(draft: AmountDraft, index: FoodIndex, today: IsoDate): EntryOp[] | null {
  const amount = readAmount(draft, index.products.get(draft.productId ?? ""));
  if (!amount) return null;
  const { entry, newId, date, meal, recipeId, productId } = draft;
  const isEatenToday = date === today && draft.status === "eaten";
  if (!entry) {
    const add: EntryOp = { op: "add", newId, date, meal, ...(recipeId ? { recipeId } : { productId: productId ?? undefined }), ...amount, ...(date < today && { eaten: true }) };
    return isEatenToday ? [add, { op: "status", id: newId, status: "eaten" }] : [add];
  }
  // What the field said when the form opened
  const start = amountDraft(entry, index, newId);
  const isSameAmount = draft.text === start.text && draft.inMeasure === start.inMeasure;
  const resize = (id: string): EntryOp[] => (isSameAmount ? [] : [{ op: "qty", id, ...amount }]);
  const { id } = entry;
  if (isMoved(draft) && draft.isCopy) return [{ op: "duplicate", newId, id, date, meal }, ...resize(newId), ...(isEatenToday ? [{ op: "status" as const, id: newId, status: "eaten" as const }] : [])];
  if (entry.date === date) {
    return [...resize(id), ...(draft.status === entry.status || date > today ? [] : [{ op: "status" as const, id, status: draft.status }]), ...(entry.meal === meal ? [] : [{ op: "move" as const, id, date, meal }])];
  }
  return [...(entry.status === "eaten" ? [{ op: "status" as const, id, status: "plan" as const }] : []), { op: "move", id, date, meal }, ...resize(id), ...(isEatenToday ? [{ op: "status" as const, id, status: "eaten" as const }] : [])];
}

export function problemOf(draft: AmountDraft, product: Product | undefined): string {
  if (readAmount(draft, product)) return "";
  return draft.recipeId ? "Od 0,5 do 10 porcji" : `Wpisz ilość od 1 do 2000 ${product?.unit ?? "g"}`;
}
export function saveLabel(draft: AmountDraft): string {
  if (!draft.entry) return `Dodaj na ${mealOf(draft.meal).acc}`;
  return !isMoved(draft) ? "Zapisz zmiany" : draft.isCopy ? "Dodaj kopię" : "Przenieś";
}
export function savedText(draft: AmountDraft, name: string, today: IsoDate): string {
  const isNew = !draft.entry || (isMoved(draft) && draft.isCopy);
  if (!isNew && !isMoved(draft)) return `Zapisano: ${name}`;
  return `${isNew ? "Dodano" : "Przeniesiono"}: ${name}, ${dayName(draft.date, today)}, ${mealOf(draft.meal).label.toLowerCase()}`;
}

export function subtitleOf({ recipeId, productId }: Source, index: FoodIndex): string {
  const recipe = index.recipes.get(recipeId ?? "");
  if (recipe) return `${kcal(recipeMacro(recipe, index.products).kcal)} w porcji`;
  const product = index.products.get(productId ?? "");
  return product ? `${kcal(product.per100.kcal)} w 100 ${product.unit}` : "";
}

// The value of this entry, and what the day will look like: the same code as the save
export type Preview = { value: Macro; text: string; isOver: boolean };
export function previewOf(draft: AmountDraft, data: FoodData, index: FoodIndex): Preview {
  const ops = opsOf(draft, index, data.today);
  const result = ops && applyOps(data.entries, ops, { today: data.today, weekStart: data.weekStart, index, now: new Date().toISOString(), newId: () => draft.newId });
  const entries = result?.ok ? result.entries : data.entries;
  const changedId = draft.entry && !(isMoved(draft) && draft.isCopy) ? draft.entry.id : draft.newId;
  const changed = result?.ok ? entries.find(({ id }) => id === changedId) : undefined;
  const { need, sum, left } = dayView({ data, index }, draft.date, entries);
  const value = changed ? entryValue(changed, index) : ZERO;
  if (draft.date < data.today) return { value, text: `Dzień będzie miał ${num(sum)} z ${kcal(need)}.`, isOver: false };
  if (left < 0) return { value, text: `Przekroczysz zapotrzebowanie o ${kcal(-left)}.`, isOver: true };
  return { value, text: `${draft.date === data.today ? "Na dziś" : "W tym dniu"} zostanie ${kcal(left)}.`, isOver: false };
}

// To the end of the week after the one it was opened on. What was eaten earlier stays on its day.
export function dayChoices(draft: AmountDraft, data: Pick<FoodData, "today" | "weekStart">): IsoDate[] {
  const { today, weekStart } = data;
  if (isPast(draft, today)) return [draft.from];
  const last = weekDays(today, weekStart, Math.min(MAX_WEEKS_AHEAD, weekOf(draft.from, data) + 1))[6];
  const days = [today];
  while (days[days.length - 1] < last) days.push(addDays(days[days.length - 1], 1));
  return days;
}

export function amountLabel(product: Product, inMeasure: boolean): string {
  if (inMeasure && product.measure && product.weight) return `Ilość, ${measureText(1, product.measure)} to ${dec(product.weight, 2)} ${product.unit}`;
  return product.unit === "g" ? "Ilość w gramach" : "Ilość w mililitrach";
}
// The same amount in the other unit
export function inUnit({ text, inMeasure }: AmountDraft, product: Product, toMeasure: boolean): Pick<AmountDraft, "text" | "inMeasure"> {
  if (inMeasure === toMeasure) return { text, inMeasure };
  const value = parseNumber(text);
  if (!value || !product.weight) return { text: toMeasure ? "1" : "100", inMeasure: toMeasure };
  return { text: input(toMeasure ? value / product.weight : value * product.weight), inMeasure: toMeasure };
}
export const quickAmounts = (product: Product, inMeasure: boolean) => (inMeasure && product.measure ? [0.5, 1, 2, 3].map((value) => ({ text: input(value), label: measureText(value, product.measure!) })) : [50, 100, 150, 200].map((value) => ({ text: String(value), label: `${value} ${product.unit}` })));
export function stepServings(text: string, by: 1 | -1): string {
  const value = parseNumber(text) ?? 1;
  return input(Math.min(10, Math.max(0.5, value + by * 0.5)));
}
