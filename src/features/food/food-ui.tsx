"use client";

// Shared by the three Food screens: header with a switch, meal tile, amount field and number formats.
import * as React from "react";
import { Apple, Cherry, CookingPot, EggFried, Moon, Salad, Sun, type LucideIcon } from "lucide-react";

import { ModuleHeader } from "@/components/shell/module-header";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ModuleSwitch } from "@/features/money/readouts";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { measureText } from "./measures";
import { mealOf, type Meal, type Product, type Recipe } from "./model";

export const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
export const PANEL = "min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs";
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

const VIEWS = [
  ["today", "Dziś", "/odzywianie"],
  ["plan", "Plan", "/odzywianie/plan"],
  ["recipes", "Przepisy", "/odzywianie/przepisy"],
] as const;

export function FoodPage({
  view,
  kicker,
  lead,
  action,
  children,
}: {
  view: "today" | "plan" | "recipes";
  // after ":: 01 · Odżywianie · "
  kicker: string;
  lead: React.ReactNode;
  action: React.ReactNode;
  children: React.ReactNode;
}) {
  const title = VIEWS.find((item) => item[0] === view)![1];
  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader ask title={title} webParent="Odżywianie" webParentHref="/odzywianie" webAction={action} />
      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4", ENTRANCE)}>
          <div>
            <span className="kk">{`:: 01 · Odżywianie · ${kicker}`}</span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              Odżywianie<span className="text-[#8a8a86]">{` / ${title.toLowerCase()}`}</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">{lead}</p>
          </div>
          <ModuleSwitch label="Widok modułu Odżywianie" items={VIEWS} active={view} />
        </div>
        {children}
      </div>
    </div>
  );
}

// Meal time icon (headers on Today) and the icon of a recipe for that meal
const MEAL_ICON: Record<Meal, LucideIcon> = { br: Sun, lu: CookingPot, sn: Cherry, di: Moon };
const RECIPE_ICON: Record<Meal, LucideIcon> = { br: EggFried, lu: CookingPot, sn: Cherry, di: Salad };
const LIGHT: Record<Meal, [background: string, color: string]> = { br: ["#fdf1d6", "#8a6408"], lu: ["#fde6d6", "#c2410c"], sn: ["#eee7f6", "#6b3fa0"], di: ["#e1ecf0", "#2f5f6a"] };

// solid: full color (Today), soft: pastel (Recipes). `meal` null = product.
export function MealTile({ meal, kind = "recipe", tone = "solid", size = 28 }: { meal: Meal | null; kind?: "slot" | "recipe"; tone?: "solid" | "soft"; size?: number }) {
  const Icon = meal === null ? Apple : (kind === "slot" ? MEAL_ICON : RECIPE_ICON)[meal];
  const [background, color] = meal === null ? ["#3f3f46", "#fff"] : tone === "solid" ? [mealOf(meal).color, "#fff"] : LIGHT[meal];
  return (
    <span aria-hidden="true" className="grid flex-none place-items-center rounded-[6px]" style={{ width: size, height: size, background, color }}>
      <Icon style={{ width: size * 0.57, height: size * 0.57 }} />
    </span>
  );
}

// Recipe dot in the Plan: the mockup's eight colors in the order recipes were added, so the first eight recipes differ
// in color
const DOT_COLORS = ["#d9a521", "#65a30d", "#ea580c", "#dc2626", "#0284c7", "#16a34a", "#9333ea", "#db2777"];
export function recipeColor(id: string, recipes: Recipe[]): string {
  const position = [...recipes].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).findIndex((r) => r.id === id);
  return position < 0 ? "#a1a1aa" : DOT_COLORS[position % DOT_COLORS.length];
}

// What gives the most kcal: protein, fat or carbs
export function dominant(m: { p: number; f: number; c: number }): { color: string; title: string } {
  const [item] = [
    { v: m.p * 4, color: MACRO_COLORS.p, title: "białko" },
    { v: m.f * 9, color: MACRO_COLORS.f, title: "tłuszcz" },
    { v: m.c * 4, color: MACRO_COLORS.c, title: "węglowodany" },
  ].sort((a, b) => b.v - a.v);
  return { color: item.color, title: `Najwięcej kcal daje: ${item.title}` };
}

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

export function AmountField({ product: p, value, onChange, label, className }: { product: Product; value: Amount; onChange: (a: Amount) => void; label: string; className?: string }) {
  const invalid = amountGrams(value, p) === null;
  // Changing the unit converts the typed amount
  const unitLabel = (inMeasure: boolean) => {
    if (inMeasure === value.inMeasure) return;
    const n = parseNumber(value.text);
    const weight = p.weight ?? 1;
    onChange({ inMeasure, text: !n ? (inMeasure ? "1" : "100") : dec(inMeasure ? n / weight : n * weight, 2) });
  };
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", className)}>
      <span className="relative min-w-16 flex-1">
        <Input
          inputMode="decimal"
          aria-label={label}
          aria-invalid={invalid}
          value={value.text}
          onChange={(e) => onChange({ ...value, text: e.target.value })}
          onFocus={(e) => e.target.select()}
          className={cn("h-8 rounded-[6px] border-black/10 text-right font-mono text-[13px]", !p.measure && "pr-8")}
        />
        {!p.measure && <i className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-xs text-muted-foreground not-italic">{p.unit}</i>}
      </span>
      {p.measure && (
        <ToggleGroup type="single" aria-label={`Jednostka: ${p.name}`} value={value.inMeasure ? "m" : "g"} onValueChange={(v) => v && unitLabel(v === "m")} className={cn(SEG, "flex-none")}>
          <ToggleGroupItem value="g" className={cn(SEG_ITEM, "h-[30px] px-2 text-[12.5px]")}>
            {p.unit}
          </ToggleGroupItem>
          <ToggleGroupItem value="m" className={cn(SEG_ITEM, "h-[30px] px-2 text-[12.5px]")}>
            {p.measure}
          </ToggleGroupItem>
        </ToggleGroup>
      )}
    </span>
  );
}
