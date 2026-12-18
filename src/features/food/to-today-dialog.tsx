"use client";

// The "Do dziś" dialog (CMNutritionRecipes, tdOn): a recipe in servings or a product in grams and a measure. The sheet
// and the recipe dialog also take the meal choice, servings and live macro from here.
import { useState, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ETYKIETA, FERR, FLD, SportDialog } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { dataKrotko } from "@/features/sport/week-model";
import { cn } from "@/lib/utils";
import { AmountField, amountGrams, dec, fmt, MACRO_COLORS, measureHint, parseNumber, portions, startAmount } from "./food-ui";
import { measureText } from "./measures";
import {
  dayTarget,
  dayTotals,
  mealOf,
  MEALS,
  recipeMacro,
  times,
  ZERO,
  type EntryOp,
  type FoodData,
  type FoodIndex,
  type Macro,
  type Meal,
  type Product,
  type Recipe,
} from "./model";

export const HINT = "font-mono text-[11.5px] leading-5 text-muted-foreground";

export function MealSeg({ value, onChange, label, className, item }: { value: Meal; onChange: (m: Meal) => void; label: string; className?: string; item?: string }) {
  return (
    <ToggleGroup type="single" aria-label={label} value={value} onValueChange={(v) => v && onChange(v as Meal)} className={cn(SEG, className)}>
      {MEALS.map((m) => (
        <ToggleGroupItem key={m.key} value={m.key} className={cn(SEG_ITEM, "text-sm", item)}>
          {m.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

// .nr-stp: − 2 servings +
export function PortionStepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
  less,
  more,
}: {
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  label: string;
  less: string;
  more: string;
}) {
  const button =
    "grid size-8 cursor-pointer place-items-center border-0 bg-white p-0 text-[#18181b] outline-none hover:bg-black/[.04] focus-visible:shadow-focus-inset aria-disabled:cursor-not-allowed aria-disabled:bg-white aria-disabled:text-muted-foreground";
  return (
    <span role="group" aria-label={label} className="inline-flex w-fit items-center overflow-hidden rounded-[6px] border border-black/10 bg-white shadow-xs">
      {/* aria-disabled instead of disabled: focus is not lost at the limit */}
      <button type="button" aria-label={less} aria-disabled={value <= min} className={button} onClick={() => value > min && onChange(value - step)}>
        <Minus aria-hidden="true" className="size-3.5" />
      </button>
      <output className="grid h-8 min-w-[84px] place-items-center border-x border-black/10 px-2 text-[13.5px] font-medium whitespace-nowrap">{portions(value)}</output>
      <button type="button" aria-label={more} aria-disabled={value >= max} className={button} onClick={() => value < max && onChange(value + step)}>
        <Plus aria-hidden="true" className="size-3.5" />
      </button>
    </span>
  );
}

export function MacroName({ color, children }: { color: string | null; children: ReactNode }) {
  return (
    <em className="flex items-center gap-1.5 font-mono text-[11px] leading-5 tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase not-italic">
      {color && <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: color }} />}
      {children}
    </em>
  );
}

// .nr-live: kcal, protein, fat and carbs. null = nothing to compute from; `places`: decimal places in grams.
export function LiveMacro({ m, kcalLabel = "kcal", places = 0, children }: { m: Macro | null; kcalLabel?: string; places?: 0 | 1; children?: ReactNode }) {
  const fields: [label: string, v: number, color: string | null][] = [
    [kcalLabel, m?.kcal ?? 0, null],
    ["białko", m?.p ?? 0, MACRO_COLORS.p],
    ["tłuszcz", m?.f ?? 0, MACRO_COLORS.f],
    ["węgle", m?.c ?? 0, MACRO_COLORS.c],
  ];
  return (
    <div className={cn("grid flex-none rounded-[8px] border border-black/[.07] bg-[#fafaf8]", children ? "grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.4fr)]" : "grid-cols-4")}>
      {fields.map(([name, v, color]) => (
        <span key={name} className="flex min-w-0 flex-col gap-[3px] border-l border-black/[.07] px-3 py-2.5 first:border-l-0">
          <MacroName color={color}>{name}</MacroName>
          <b className="font-mono text-lg leading-[22px] font-semibold tracking-[-.02em] whitespace-nowrap">
            {m === null && color === null ? "—" : <NumberTicker value={v} decimalPlaces={1} format={color === null || places === 0 ? fmt : dec} />}
            {color !== null && <small className="ml-0.5 text-[11px] font-normal text-muted-foreground">g</small>}
          </b>
        </span>
      ))}
      {children}
    </div>
  );
}

export type TodayPick = { recipe: Recipe } | { product: Product };

export function ToTodayDialog({
  data,
  index,
  pick,
  onSave,
  onClose,
}: {
  data: FoodData;
  index: FoodIndex;
  pick: TodayPick;
  onSave: (op: EntryOp, text: string) => void;
  onClose: () => void;
}) {
  const recipe = "recipe" in pick ? pick.recipe : null;
  const product = "product" in pick ? pick.product : null;
  const [meal, setMeal] = useState<Meal>(recipe?.meal ?? "sn");
  const [servings, setServings] = useState(1);
  const [amount, setAmount] = useState(() => (product ? startAmount(product) : { text: "", inMeasure: false }));

  const perServing = recipe && recipeMacro(recipe, index.products);
  const grams = product ? amountGrams(amount, product) : null;
  const m = perServing ? times(perServing, servings) : product && grams !== null ? times(product.per100, grams / 100) : ZERO;

  const goal = dayTarget(data, data.today);
  const remaining = goal.kcal - dayTotals(data.entries, data.today, data.today, index).total.kcal - Math.round(m.kcal);
  const workouts = (data.trainings[data.today] ?? []).filter((t) => t.kcal > 0);
  const withWorkout = workouts.length === 0 ? "" : workouts.every((t) => t.kind === "run") ? " z biegiem" : " z treningiem";

  function save() {
    const shared = { op: "add" as const, date: data.today, meal };
    const where = `Dodano do dziś · ${mealOf(meal).label}: `;
    const kcal = ` (${fmt(m.kcal)} kcal)`;
    if (recipe) onSave({ ...shared, recipeId: recipe.id, qty: servings }, `${where}${recipe.name} × ${dec(servings)}${kcal}`);
    else if (product && grams !== null) {
      const measure = amount.inMeasure ? parseNumber(amount.text) : null;
      const count = measure !== null && product.measure ? measureText(measure, product.measure) : `${fmt(grams)} ${product.unit}`;
      onSave({ ...shared, productId: product.id, qty: grams, measureQty: measure }, `${where}${product.name} ${count}${kcal}`);
    } else return document.querySelector<HTMLElement>('[aria-label="Ilość produktu"]')?.focus();
    onClose();
  }

  return (
    <SportDialog
      narrow
      kk={`:: dziś · ${dataKrotko(data.today)}`}
      title={(recipe ?? product)!.name}
      description={perServing ? `Przepis · ${fmt(perServing.kcal)} kcal na porcję` : `Produkt · ${fmt(product!.per100.kcal)} kcal / 100 ${product!.unit}`}
      pending={false}
      onClose={onClose}
      actions={<Button onClick={save}>Dodaj do dziś</Button>}
    >
      <div className="flex flex-col gap-3.5">
        <div className={FLD}>
          <span className={ETYKIETA}>Posiłek</span>
          <MealSeg label="Posiłek dla dziś" value={meal} onChange={setMeal} item="px-[11px]" />
        </div>
        {recipe && (
          <div className={FLD}>
            <span className={ETYKIETA}>Porcje · 0,5–10</span>
            <PortionStepper label="Porcje dziś" less="Pół porcji mniej" more="Pół porcji więcej" min={0.5} max={10} step={0.5} value={servings} onChange={setServings} />
          </div>
        )}
        {product && (
          <div className={FLD}>
            <span className={ETYKIETA}>Ilość</span>
            <span className="flex items-center gap-1.5">
              <AmountField product={product} value={amount} onChange={setAmount} label="Ilość produktu" className="flex-1" />
              {product.measure && (
                <span className={cn(HINT, "whitespace-nowrap")}>{amount.inMeasure && grams !== null ? `= ${dec(grams, 2)} ${product.unit}` : measureHint(product)}</span>
              )}
            </span>
            {grams === null && <span role="alert" className={FERR}>{`Wpisz ilość od 1 do 2000 ${product.unit}.`}</span>}
          </div>
        )}
        <LiveMacro m={m} places={1} />
        <div className={cn("flex items-center justify-between gap-3 rounded-[6px] bg-[#f4f4f3] px-3 py-2.5 text-[13px] leading-5", remaining < 0 && "bg-[#fdecec] text-[#7a271a]")}>
          <span>{`Po dodaniu zostanie do zapotrzebowania (${fmt(goal.kcal).replace(" ", "\u00a0")}\u00a0kcal${withWorkout})`}</span>
          <b className="font-mono text-[13px] font-medium whitespace-nowrap">{`${remaining < 0 ? "−" : ""}${fmt(Math.abs(remaining))} kcal`}</b>
        </div>
      </div>
    </SportDialog>
  );
}
