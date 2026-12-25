// Shopping list: computed from uneaten entries. The database holds only "mam w domu" and the last purchase.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { Aisle } from "./library";
import { measureText } from "./measures";
import { entryGrams, foodIndex, itemGrams, weekDays, type Entry, type FoodData, type FoodIndex, type Product } from "./model";

// boughtQty: how many g/ml were bought at boughtAt
export type ShoppingState = { productId: string; atHome: boolean; boughtQty: number; boughtAt: string | null };
export type ShoppingRow = {
  product: Product;
  need: number;
  // how much of the purchase is left for this period: minus what was eaten since the purchase and what is planned
  // before the period
  have: number;
  // how much goes to uneaten meals from today to the start of the period; "kupione" saves reserved + need
  reserved: number;
  done: boolean;
  atHome: boolean;
  // "Kurczak teriyaki ×2,5", "produkt 120 g"; meals: in how many entries
  sources: { name: string; qty: number; product: boolean; meals: number }[];
};

// A purchase counts for at most this many days; loadFood reads entries from this period
export const PURCHASE_DAYS = 30;

export const AISLES: { key: Aisle; label: string }[] = [
  { key: "nabial", label: "Nabiał" },
  { key: "mieso", label: "Mięso i ryby" },
  { key: "warzywa", label: "Warzywa i owoce" },
  { key: "zboza", label: "Zboża" },
  { key: "inne", label: "Inne" },
];

// The entry's products in g/ml
function ingredients(e: Entry, d: FoodIndex): { productId: string; grams: number; source: string; qty: number; product: boolean }[] {
  const r = e.recipeId ? d.recipes.get(e.recipeId) : undefined;
  if (r) return r.items.map((i) => ({ productId: i.productId, grams: (itemGrams(i, d.products) / r.servings) * e.qty, source: r.name, qty: e.qty, product: false }));
  if (!e.productId) return [];
  const grams = entryGrams(e, d);
  return [{ productId: e.productId, grams, source: "produkt", qty: grams, product: true }];
}

export function shoppingRows(d: FoodData, days: IsoDate[]): ShoppingRow[] {
  const index = foodIndex(d);
  const activePeriod = new Set(days);
  const state = new Map(d.shopping.map((s) => [s.productId, s]));
  const used = new Map<string, number>();
  const earlier = new Map<string, number>();
  const periodStart = [...days].sort()[0] ?? d.today;
  // loadFood does not read older eaten meals, so an older purchase counts as used up
  const oldest = addDays(d.today, -PURCHASE_DAYS);
  const purchase = (s: ShoppingState | undefined) => (s?.boughtAt && s.boughtAt.slice(0, 10) >= oldest ? s.boughtQty : 0);
  const result = new Map<string, ShoppingRow>();

  for (const e of d.entries) {
    if (e.status === "eaten") {
      for (const i of ingredients(e, index)) {
        const bought = state.get(i.productId)?.boughtAt;
        if (bought && Date.parse(e.eatenAt!) > Date.parse(bought)) used.set(i.productId, (used.get(i.productId) ?? 0) + i.grams);
      }
      continue;
    }
    if (e.status === "skipped" || e.date < d.today) continue;
    if (e.date < periodStart) for (const i of ingredients(e, index)) earlier.set(i.productId, (earlier.get(i.productId) ?? 0) + i.grams);
    if (!activePeriod.has(e.date)) continue;
    for (const i of ingredients(e, index)) {
      const product = index.products.get(i.productId);
      if (!product || i.grams <= 0) continue;
      const row = result.get(i.productId) ?? { product, need: 0, have: 0, reserved: 0, done: false, atHome: state.get(i.productId)?.atHome ?? false, sources: [] };
      row.need += i.grams;
      const source = row.sources.find((s) => s.name === i.source && s.product === i.product);
      if (source) {
        source.qty += i.qty;
        source.meals++;
      } else row.sources.push({ name: i.source, qty: i.qty, product: i.product, meals: 1 });
      result.set(i.productId, row);
    }
  }
  return [...result.values()]
    .map((row) => {
      const reserved = earlier.get(row.product.id) ?? 0;
      const have = Math.max(0, purchase(state.get(row.product.id)) - (used.get(row.product.id) ?? 0) - reserved);
      return { ...row, reserved, have, done: have >= row.need - 0.5 };
    })
    .sort((a, b) => a.product.name.localeCompare(b.product.name, "pl"));
}

const formatNumber = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

// "4 szt. · 420 g": measures round up, because a shop does not sell a fraction
export function buyText(p: Product, grams: number): string {
  const count = `${formatNumber(grams)} ${p.unit}`;
  return p.measure && p.weight ? `${measureText(Math.ceil(grams / p.weight - 1e-6), p.measure)} · ${count}` : count;
}

export type Period = "week" | "next" | "7d";

// From the fifth day of the week the default is 7 days, in later weeks the viewed one
export function defaultPeriod(d: Pick<FoodData, "today" | "weekStart" | "week">): Period {
  if (d.week > 0) return "next";
  return weekDays(d.today, d.weekStart, 0).indexOf(d.today) >= 4 ? "7d" : "week";
}

export function periodDays(period: Period, d: Pick<FoodData, "today" | "weekStart" | "week">): IsoDate[] {
  if (period === "7d") return Array.from({ length: 7 }, (_, i) => addDays(d.today, i));
  if (period === "next") return weekDays(d.today, d.weekStart, Math.max(1, d.week));
  return weekDays(d.today, d.weekStart, 0).filter((x) => x >= d.today);
}
