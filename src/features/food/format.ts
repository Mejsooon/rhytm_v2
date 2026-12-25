// Numbers, amounts and colors of Food, for the web and the phone
import { measureText } from "./measures";
import type { Product } from "./model";

// Macro colors from the mockup
export const MACRO_COLORS = { p: "#3f7350", f: "#b7791f", c: "#2f5fd0" } as const;

// 3120 → "3 120"
export const fmt = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
// 1,3 · 12 · 0,4
export const dec = (v: number, places = 1) => String(Math.round(v * 10 ** places) / 10 ** places).replace(".", ",");
// Macro in a row: below 10 g with one decimal place
export const mac = (v: number) => (v < 10 ? dec(v) : String(Math.round(v)));
export const portions = (q: number) => `${dec(q)} ${q === 1 ? "porcja" : Number.isInteger(q) && q >= 2 && q <= 4 ? "porcje" : "porcji"}`;
// Text from a field: "4,7" → 4.7; empty or invalid → null
export const parseNumber = (t: string): number | null => (/^\d+([.,]\d+)?$/.test(t.trim()) ? Number(t.trim().replace(",", ".")) : null);

// Product amount: the number in the field and the unit. inMeasure only for a product with a measure.
export type Amount = { text: string; inMeasure: boolean };
export const startAmount = (p: Product): Amount => (p.measure ? { text: "1", inMeasure: true } : { text: "100", inMeasure: false });
// g or ml; null = bad number or outside 1–2000
export function amountGrams(a: Amount, p: Product): number | null {
  const n = parseNumber(a.text);
  const g = n === null ? null : a.inMeasure ? n * (p.weight ?? 0) : n;
  return g !== null && g >= 1 && g <= 2000 ? g : null;
}
// "1 szt. = 120 g"
export const measureHint = (p: Product) => (p.measure && p.weight ? `1 ${p.measure} = ${dec(p.weight, 2)} ${p.unit}` : "");
// "2 szt. · 240 g", without a measure "240 g"
export const amountText = (grams: number, measureQty: number | null, p: Product | undefined) =>
  `${measureQty !== null && p?.measure ? `${measureText(measureQty, p.measure)} · ` : ""}${fmt(grams)} ${p?.unit ?? "g"}`;
