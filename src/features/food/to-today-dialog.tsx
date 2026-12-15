"use client";

// Okno „Do dziś” (CMNutritionRecipes, tdOn): przepis w porcjach albo produkt w gramach i mierze.
// Wybór posiłku, porcje i makro na żywo biorą stąd też panel i okno przepisu.
import { useState, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ETYKIETA, FERR, FLD, SportDialog } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { dataKrotko } from "@/features/sport/week-model";
import { cn } from "@/lib/utils";
import { AmountField, amountGrams, dec, fmt, MAKRO, measureHint, numer, portions, startAmount } from "./food-ui";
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

// .nr-stp: − 2 porcje +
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
  const przycisk =
    "grid size-8 cursor-pointer place-items-center border-0 bg-white p-0 text-[#18181b] outline-none hover:bg-black/[.04] focus-visible:shadow-focus-inset aria-disabled:cursor-not-allowed aria-disabled:bg-white aria-disabled:text-muted-foreground";
  return (
    <span role="group" aria-label={label} className="inline-flex w-fit items-center overflow-hidden rounded-[6px] border border-black/10 bg-white shadow-xs">
      {/* aria-disabled zamiast disabled: na granicy fokus nie ginie */}
      <button type="button" aria-label={less} aria-disabled={value <= min} className={przycisk} onClick={() => value > min && onChange(value - step)}>
        <Minus aria-hidden="true" className="size-3.5" />
      </button>
      <output className="grid h-8 min-w-[84px] place-items-center border-x border-black/10 px-2 text-[13.5px] font-medium whitespace-nowrap">{portions(value)}</output>
      <button type="button" aria-label={more} aria-disabled={value >= max} className={przycisk} onClick={() => value < max && onChange(value + step)}>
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

// .nr-live: kcal, białko, tłuszcz i węgle. null = nie ma z czego liczyć; `places`: miejsca po przecinku w gramach.
export function LiveMacro({ m, kcalLabel = "kcal", places = 0, children }: { m: Macro | null; kcalLabel?: string; places?: 0 | 1; children?: ReactNode }) {
  const pola: [nazwa: string, v: number, kolor: string | null][] = [
    [kcalLabel, m?.kcal ?? 0, null],
    ["białko", m?.p ?? 0, MAKRO.p],
    ["tłuszcz", m?.f ?? 0, MAKRO.f],
    ["węgle", m?.c ?? 0, MAKRO.c],
  ];
  return (
    <div className={cn("grid flex-none rounded-[8px] border border-black/[.07] bg-[#fafaf8]", children ? "grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.4fr)]" : "grid-cols-4")}>
      {pola.map(([nazwa, v, kolor]) => (
        <span key={nazwa} className="flex min-w-0 flex-col gap-[3px] border-l border-black/[.07] px-3 py-2.5 first:border-l-0">
          <MacroName color={kolor}>{nazwa}</MacroName>
          <b className="font-mono text-lg leading-[22px] font-semibold tracking-[-.02em] whitespace-nowrap">
            {m === null && kolor === null ? "—" : <NumberTicker value={v} decimalPlaces={1} format={kolor === null || places === 0 ? fmt : dec} />}
            {kolor !== null && <small className="ml-0.5 text-[11px] font-normal text-muted-foreground">g</small>}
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
  onSave: (op: EntryOp, tekst: string) => void;
  onClose: () => void;
}) {
  const przepis = "recipe" in pick ? pick.recipe : null;
  const produkt = "product" in pick ? pick.product : null;
  const [meal, setMeal] = useState<Meal>(przepis?.meal ?? "sn");
  const [porcje, setPorcje] = useState(1);
  const [ilosc, setIlosc] = useState(() => (produkt ? startAmount(produkt) : { text: "", inMeasure: false }));

  const naPorcje = przepis && recipeMacro(przepis, index.products);
  const gramy = produkt ? amountGrams(ilosc, produkt) : null;
  const m = naPorcje ? times(naPorcje, porcje) : produkt && gramy !== null ? times(produkt.per100, gramy / 100) : ZERO;

  const cel = dayTarget(data, data.today);
  const zostanie = cel.kcal - dayTotals(data.entries, data.today, data.today, index).total.kcal - Math.round(m.kcal);
  const treningi = (data.trainings[data.today] ?? []).filter((t) => t.kcal > 0);
  const zTreningiem = treningi.length === 0 ? "" : treningi.every((t) => t.kind === "run") ? " z biegiem" : " z treningiem";

  function zapisz() {
    const wspolne = { op: "add" as const, date: data.today, meal };
    const gdzie = `Dodano do dziś · ${mealOf(meal).label}: `;
    const kcal = ` (${fmt(m.kcal)} kcal)`;
    if (przepis) onSave({ ...wspolne, recipeId: przepis.id, qty: porcje }, `${gdzie}${przepis.name} × ${dec(porcje)}${kcal}`);
    else if (produkt && gramy !== null) {
      const miara = ilosc.inMeasure ? numer(ilosc.text) : null;
      const ile = miara !== null && produkt.measure ? measureText(miara, produkt.measure) : `${fmt(gramy)} ${produkt.unit}`;
      onSave({ ...wspolne, productId: produkt.id, qty: gramy, measureQty: miara }, `${gdzie}${produkt.name} ${ile}${kcal}`);
    } else return document.querySelector<HTMLElement>('[aria-label="Ilość produktu"]')?.focus();
    onClose();
  }

  return (
    <SportDialog
      narrow
      kk={`:: dziś · ${dataKrotko(data.today)}`}
      title={(przepis ?? produkt)!.name}
      description={naPorcje ? `Przepis · ${fmt(naPorcje.kcal)} kcal na porcję` : `Produkt · ${fmt(produkt!.per100.kcal)} kcal / 100 ${produkt!.unit}`}
      pending={false}
      onClose={onClose}
      actions={<Button onClick={zapisz}>Dodaj do dziś</Button>}
    >
      <div className="flex flex-col gap-3.5">
        <div className={FLD}>
          <span className={ETYKIETA}>Posiłek</span>
          <MealSeg label="Posiłek dla dziś" value={meal} onChange={setMeal} item="px-[11px]" />
        </div>
        {przepis && (
          <div className={FLD}>
            <span className={ETYKIETA}>Porcje · 0,5–10</span>
            <PortionStepper label="Porcje dziś" less="Pół porcji mniej" more="Pół porcji więcej" min={0.5} max={10} step={0.5} value={porcje} onChange={setPorcje} />
          </div>
        )}
        {produkt && (
          <div className={FLD}>
            <span className={ETYKIETA}>Ilość</span>
            <span className="flex items-center gap-1.5">
              <AmountField product={produkt} value={ilosc} onChange={setIlosc} label="Ilość produktu" className="flex-1" />
              {produkt.measure && (
                <span className={cn(HINT, "whitespace-nowrap")}>{ilosc.inMeasure && gramy !== null ? `= ${dec(gramy, 2)} ${produkt.unit}` : measureHint(produkt)}</span>
              )}
            </span>
            {gramy === null && <span role="alert" className={FERR}>{`Wpisz ilość od 1 do 2000 ${produkt.unit}.`}</span>}
          </div>
        )}
        <LiveMacro m={m} places={1} />
        <div className={cn("flex items-center justify-between gap-3 rounded-[6px] bg-[#f4f4f3] px-3 py-2.5 text-[13px] leading-5", zostanie < 0 && "bg-[#fdecec] text-[#7a271a]")}>
          <span>{`Po dodaniu zostanie do zapotrzebowania (${fmt(cel.kcal).replace(" ", "\u00a0")}\u00a0kcal${zTreningiem})`}</span>
          <b className="font-mono text-[13px] font-medium whitespace-nowrap">{`${zostanie < 0 ? "−" : ""}${fmt(Math.abs(zostanie))} kcal`}</b>
        </div>
      </div>
    </SportDialog>
  );
}
