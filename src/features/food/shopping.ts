// Lista zakupów: liczy się z niezjedzonych pozycji. W bazie leży tylko „mam w domu” i ostatni zakup.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { Aisle } from "./library";
import { measureText } from "./measures";
import { entryGrams, foodIndex, itemGrams, weekDays, type Entry, type FoodData, type FoodIndex, type Product } from "./model";

// boughtQty: ile g/ml kupiono w chwili boughtAt
export type ShoppingState = { productId: string; atHome: boolean; boughtQty: number; boughtAt: string | null };
export type ShoppingRow = {
  product: Product;
  need: number;
  // ile zostało z kupionego po tym, co zjedzono od zakupu
  have: number;
  done: boolean;
  atHome: boolean;
  // „Kurczak teriyaki ×2,5”, „produkt 120 g”
  sources: { name: string; qty: number; product: boolean }[];
};

export const AISLES: { key: Aisle; label: string }[] = [
  { key: "nabial", label: "Nabiał" },
  { key: "mieso", label: "Mięso i ryby" },
  { key: "warzywa", label: "Warzywa i owoce" },
  { key: "zboza", label: "Zboża" },
  { key: "inne", label: "Inne" },
];

// Produkty pozycji w g/ml
function ingredients(e: Entry, d: FoodIndex): { productId: string; grams: number; source: string; qty: number; product: boolean }[] {
  const r = e.recipeId ? d.recipes.get(e.recipeId) : undefined;
  if (r) return r.items.map((i) => ({ productId: i.productId, grams: (itemGrams(i, d.products) / r.servings) * e.qty, source: r.name, qty: e.qty, product: false }));
  if (!e.productId) return [];
  const grams = entryGrams(e, d);
  return [{ productId: e.productId, grams, source: "produkt", qty: grams, product: true }];
}

export function shoppingRows(d: FoodData, days: IsoDate[]): ShoppingRow[] {
  const index = foodIndex(d);
  const okres = new Set(days);
  const stan = new Map(d.shopping.map((s) => [s.productId, s]));
  const zuzyte = new Map<string, number>();
  const wynik = new Map<string, ShoppingRow>();

  for (const e of d.entries) {
    if (e.status === "eaten") {
      for (const i of ingredients(e, index)) {
        const kupione = stan.get(i.productId)?.boughtAt;
        if (kupione && Date.parse(e.eatenAt!) > Date.parse(kupione)) zuzyte.set(i.productId, (zuzyte.get(i.productId) ?? 0) + i.grams);
      }
      continue;
    }
    if (e.status === "skipped" || !okres.has(e.date) || e.date < d.today) continue;
    for (const i of ingredients(e, index)) {
      const product = index.products.get(i.productId);
      if (!product || i.grams <= 0) continue;
      const w = wynik.get(i.productId) ?? { product, need: 0, have: 0, done: false, atHome: stan.get(i.productId)?.atHome ?? false, sources: [] };
      w.need += i.grams;
      const zrodlo = w.sources.find((s) => s.name === i.source && s.product === i.product);
      if (zrodlo) zrodlo.qty += i.qty;
      else w.sources.push({ name: i.source, qty: i.qty, product: i.product });
      wynik.set(i.productId, w);
    }
  }
  return [...wynik.values()]
    .map((w) => {
      const have = Math.max(0, (stan.get(w.product.id)?.boughtQty ?? 0) - (zuzyte.get(w.product.id) ?? 0));
      return { ...w, have, done: have >= w.need - 0.5 };
    })
    .sort((a, b) => a.product.name.localeCompare(b.product.name, "pl"));
}

const liczba = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

// „4 szt. · 420 g”: miary w górę, bo w sklepie nie kupi się ułamka
export function buyText(p: Product, grams: number): string {
  const ile = `${liczba(grams)} ${p.unit}`;
  return p.measure && p.weight ? `${measureText(Math.ceil(grams / p.weight - 1e-6), p.measure)} · ${ile}` : ile;
}

export type Period = "week" | "next" | "7d";

// Od piątego dnia tygodnia domyślnie 7 dni, w kolejnych tygodniach ten oglądany
export function defaultPeriod(d: Pick<FoodData, "today" | "weekStart" | "week">): Period {
  if (d.week > 0) return "next";
  return weekDays(d.today, d.weekStart, 0).indexOf(d.today) >= 4 ? "7d" : "week";
}

export function periodDays(period: Period, d: Pick<FoodData, "today" | "weekStart" | "week">): IsoDate[] {
  if (period === "7d") return Array.from({ length: 7 }, (_, i) => addDays(d.today, i));
  if (period === "next") return weekDays(d.today, d.weekStart, Math.max(1, d.week));
  return weekDays(d.today, d.weekStart, 0).filter((x) => x >= d.today);
}
