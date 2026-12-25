"use client";

// "+" in a plan cell: a list of recipes, and at the end "Produkt…" with search and amount (CMNutritionPlan .np-add)
import { useLayoutEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { AmountField, recipeColor } from "./food-ui";
import { amountGrams, fmt, measureHint, parseNumber, startAmount, type Amount } from "./format";
import { plain } from "./library";
import { mealOf, recipeMacro, type EntryOp, type FoodData, type FoodIndex, type Meal, type Product } from "./model";
import { addKey, SWATCH, HEADER, POPOVER, ITEM } from "./plan-card-menu";
import { dayShort } from "./plan-model";

type Props = { date: IsoDate; meal: Meal; empty: boolean; data: FoodData; index: FoodIndex; library: Product[]; onSave: (ops: EntryOp[], text: string) => void };

// Switching the view removes the clicked button, so focus moves to the first control of the new one
const focusFirst = (el: HTMLElement | null) => el?.querySelector<HTMLElement>("input, button, a")?.focus({ preventScroll: true });

export function PlanAdd(props: Props) {
  const { date, meal, empty } = props;
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => () => setOpen(false), []);
  const label = `${dayShort(date)} · ${mealOf(meal).label}`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={addKey(date, meal)}
          aria-label={`Dodaj do: ${label}`}
          className={cn(
            "flex flex-none cursor-pointer items-center justify-center gap-1 rounded-[8px] border border-dashed border-black/[.14] bg-transparent text-muted-foreground outline-none hover:border-[#3f7350] hover:bg-[#f5f9f6] hover:text-[#2f5239] focus-visible:shadow-[0_0_0_2px_#3f7350] aria-expanded:border-[#3f7350] aria-expanded:bg-[#f5f9f6] aria-expanded:text-[#2f5239]",
            empty ? "h-[46px] text-sm" : "h-[26px] text-xs",
          )}
        >
          <Plus aria-hidden="true" className="size-[13px]" />
          {empty && "Dodaj"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={`Dodaj do: ${label}`} className={cn(POPOVER, "w-[300px]")}>
        <Picker {...props} label={label} onDone={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

// The content is created on open, so every open starts from the recipe list
function Picker({ date, meal, data, index, library, label, onSave, onDone }: Props & { label: string; onDone: () => void }) {
  const [view, setView] = useState<"recipes" | "product">("recipes");
  const [search, setSearch] = useState("");
  const [product, setProduct] = useState<Product | null>(null);
  const [amount, setAmount] = useState<Amount>({ text: "", inMeasure: false });
  // A meal added to a past day is already eaten
  const eaten = date < data.today;

  const add = (item: { recipeId: string; qty: number } | { productId: string; qty: number; measureQty: number | null }, name: string) => {
    onDone();
    onSave([{ op: "add", date, meal, ...item, ...(eaten && { eaten }) }], `„${name}” → ${label}${eaten ? " · zjedzone" : ""}`);
  };

  const matches = useMemo(() => {
    const query = plain(search.trim());
    const matching = library.filter((p) => plain(p.name).includes(query));
    return [...matching.filter((p) => plain(p.name).startsWith(query)), ...matching.filter((p) => !plain(p.name).startsWith(query))].slice(0, 30);
  }, [library, search]);

  if (view === "recipes") {
    // Recipes for this meal first, then the most often cooked
    const recipes = [...data.recipes].sort((a, b) => Number(b.meal === meal) - Number(a.meal === meal) || b.cooked - a.cooked || a.name.localeCompare(b.name, "pl"));
    return (
      <div ref={focusFirst} className="flex flex-col gap-0.5">
        <span className={HEADER}>{label}</span>
        {recipes.length > 0 ? (
          <div className="flex max-h-[264px] flex-col gap-0.5 overflow-y-auto">
            {recipes.map((r) => (
              <button key={r.id} type="button" className={ITEM} onClick={() => add({ recipeId: r.id, qty: 1 }, r.name)}>
                <i className={SWATCH} style={{ background: recipeColor(r.id, data.recipes) }} />
                <span className="min-w-0 truncate">{r.name}</span>
                <small className="ml-auto font-mono text-xs text-muted-foreground">{`${fmt(recipeMacro(r, index.products).kcal)} kcal`}</small>
              </button>
            ))}
          </div>
        ) : (
          <>
            <p className="m-0 px-1.5 py-1 text-[13px] leading-[18px] text-[#52525b]">Nie masz jeszcze przepisów. Dodaj pierwszy, a wstawisz go tu jednym kliknięciem.</p>
            <Link href="/odzywianie/przepisy?nowy=1" className={cn(ITEM, "font-medium text-[#2f5239]")}>
              Dodaj pierwszy przepis
            </Link>
          </>
        )}
        <div className="my-1 h-px flex-none bg-black/[.07]" />
        <button type="button" className={ITEM} onClick={() => setView("product")}>
          <i className={cn(SWATCH, "bg-[#a1a1aa]")} />
          Produkt…
        </button>
      </div>
    );
  }

  const grams = product && amountGrams(amount, product);
  return (
    <>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={product ? "Wróć do wyboru produktu" : "Wróć do przepisów"} className={cn(ITEM, "w-auto")} onClick={() => (product ? setProduct(null) : setView("recipes"))}>
          <ArrowLeft aria-hidden="true" className="size-3.5" />
        </button>
        <span className={HEADER}>{label}</span>
      </div>
      {product ? (
        <form
          ref={focusFirst}
          className="flex flex-col gap-2 px-1.5 pb-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (grams !== null) add({ productId: product.id, qty: grams, measureQty: amount.inMeasure ? parseNumber(amount.text) : null }, product.name);
          }}
        >
          <b className="text-[13px] leading-[18px] font-medium">{product.name}</b>
          <AmountField product={product} value={amount} onChange={setAmount} label={`Ilość: ${product.name}`} />
          <div className="flex items-center justify-between gap-2">
            <span aria-live="polite" className={cn("font-mono text-xs", grams === null ? "text-[#b42318]" : "text-muted-foreground")}>
              {grams === null ? "od 1 do 2000 " + product.unit : [`${fmt((product.per100.kcal * grams) / 100)} kcal`, measureHint(product)].filter(Boolean).join(" · ")}
            </span>
            <Button type="submit" size="sm" disabled={grams === null}>
              Dodaj
            </Button>
          </div>
        </form>
      ) : (
        <>
          <Input autoFocus type="search" aria-label="Szukaj produktu" placeholder="Szukaj produktu" value={search} onChange={(e) => setSearch(e.target.value)} className="mb-1 h-8 text-[13px]" />
          <div className="flex max-h-[232px] flex-col gap-0.5 overflow-y-auto">
            {matches.map((p) => (
              <button
                key={p.id}
                type="button"
                className={ITEM}
                onClick={() => {
                  setProduct(p);
                  setAmount(startAmount(p));
                }}
              >
                <span className="min-w-0 truncate">{p.name}</span>
                <small className="ml-auto font-mono text-xs text-muted-foreground">{`${fmt(p.per100.kcal)} kcal`}</small>
              </button>
            ))}
          </div>
          {matches.length === 0 && <p className="m-0 px-1.5 py-1 text-[13px] leading-[18px] text-[#52525b]">{`Nie ma produktu „${search.trim()}”. Własny dodasz w Przepisach.`}</p>}
        </>
      )}
    </>
  );
}
