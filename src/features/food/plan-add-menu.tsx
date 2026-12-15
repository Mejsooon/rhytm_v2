"use client";

// „+” w komórce planu: lista przepisów, a na końcu „Produkt…” z wyszukiwarką i ilością (CMNutritionPlan .np-add)
import { useLayoutEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { AmountField, amountGrams, fmt, measureHint, numer, recipeColor, startAmount, type Amount } from "./food-ui";
import { plain } from "./library";
import { mealOf, recipeMacro, type EntryOp, type FoodData, type FoodIndex, type Meal, type Product } from "./model";
import { addKey, KWADRAT, NAGLOWEK, OKNO, POZYCJA } from "./plan-card-menu";
import { dayShort } from "./plan-model";

type Props = { date: IsoDate; meal: Meal; empty: boolean; data: FoodData; index: FoodIndex; library: Product[]; onSave: (ops: EntryOp[], tekst: string) => void };

// Zmiana widoku usuwa kliknięty przycisk, więc fokus przechodzi na pierwszą kontrolkę nowego
const fokus = (el: HTMLElement | null) => el?.querySelector<HTMLElement>("input, button, a")?.focus({ preventScroll: true });

export function PlanAdd(props: Props) {
  const { date, meal, empty } = props;
  const [otwarte, setOtwarte] = useState(false);
  useLayoutEffect(() => () => setOtwarte(false), []);
  const etykieta = `${dayShort(date)} · ${mealOf(meal).label}`;
  return (
    <Popover open={otwarte} onOpenChange={setOtwarte}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={addKey(date, meal)}
          aria-label={`Dodaj do: ${etykieta}`}
          className={cn(
            "flex flex-none cursor-pointer items-center justify-center gap-1 rounded-[8px] border border-dashed border-black/[.14] bg-transparent text-muted-foreground outline-none hover:border-[#3f7350] hover:bg-[#f5f9f6] hover:text-[#2f5239] focus-visible:shadow-[0_0_0_2px_#3f7350] aria-expanded:border-[#3f7350] aria-expanded:bg-[#f5f9f6] aria-expanded:text-[#2f5239]",
            empty ? "h-[46px] text-sm" : "h-[26px] text-xs",
          )}
        >
          <Plus aria-hidden="true" className="size-[13px]" />
          {empty && "Dodaj"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={`Dodaj do: ${etykieta}`} className={cn(OKNO, "w-[300px]")}>
        <Wybor {...props} label={etykieta} onDone={() => setOtwarte(false)} />
      </PopoverContent>
    </Popover>
  );
}

// Treść powstaje przy otwarciu, więc każde otwarcie zaczyna od listy przepisów
function Wybor({ date, meal, data, index, library, label, onSave, onDone }: Props & { label: string; onDone: () => void }) {
  const [widok, setWidok] = useState<"recipes" | "product">("recipes");
  const [szukane, setSzukane] = useState("");
  const [produkt, setProdukt] = useState<Product | null>(null);
  const [ilosc, setIlosc] = useState<Amount>({ text: "", inMeasure: false });
  // Do minionego dnia dopisuje się posiłek już zjedzony
  const eaten = date < data.today;

  const dodaj = (co: { recipeId: string; qty: number } | { productId: string; qty: number; measureQty: number | null }, nazwa: string) => {
    onDone();
    onSave([{ op: "add", date, meal, ...co, ...(eaten && { eaten }) }], `„${nazwa}” → ${label}${eaten ? " · zjedzone" : ""}`);
  };

  const trafione = useMemo(() => {
    const fraza = plain(szukane.trim());
    const pasuje = library.filter((p) => plain(p.name).includes(fraza));
    return [...pasuje.filter((p) => plain(p.name).startsWith(fraza)), ...pasuje.filter((p) => !plain(p.name).startsWith(fraza))].slice(0, 30);
  }, [library, szukane]);

  if (widok === "recipes") {
    // Najpierw przepisy na ten posiłek, potem najczęściej gotowane
    const przepisy = [...data.recipes].sort((a, b) => Number(b.meal === meal) - Number(a.meal === meal) || b.cooked - a.cooked || a.name.localeCompare(b.name, "pl"));
    return (
      <div ref={fokus} className="flex flex-col gap-0.5">
        <span className={NAGLOWEK}>{label}</span>
        {przepisy.length > 0 ? (
          <div className="flex max-h-[264px] flex-col gap-0.5 overflow-y-auto">
            {przepisy.map((r) => (
              <button key={r.id} type="button" className={POZYCJA} onClick={() => dodaj({ recipeId: r.id, qty: 1 }, r.name)}>
                <i className={KWADRAT} style={{ background: recipeColor(r.id, data.recipes) }} />
                <span className="min-w-0 truncate">{r.name}</span>
                <small className="ml-auto font-mono text-[11px] text-muted-foreground">{`${fmt(recipeMacro(r, index.products).kcal)} kcal`}</small>
              </button>
            ))}
          </div>
        ) : (
          <>
            <p className="m-0 px-1.5 py-1 text-[13px] leading-[18px] text-[#52525b]">Nie masz jeszcze przepisów. Dodaj pierwszy, a wstawisz go tu jednym kliknięciem.</p>
            <Link href="/odzywianie/przepisy?nowy=1" className={cn(POZYCJA, "font-medium text-[#2f5239]")}>
              Dodaj pierwszy przepis
            </Link>
          </>
        )}
        <div className="my-1 h-px flex-none bg-black/[.07]" />
        <button type="button" className={POZYCJA} onClick={() => setWidok("product")}>
          <i className={cn(KWADRAT, "bg-[#a1a1aa]")} />
          Produkt…
        </button>
      </div>
    );
  }

  const gramy = produkt && amountGrams(ilosc, produkt);
  return (
    <>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={produkt ? "Wróć do wyboru produktu" : "Wróć do przepisów"} className={cn(POZYCJA, "w-auto")} onClick={() => (produkt ? setProdukt(null) : setWidok("recipes"))}>
          <ArrowLeft aria-hidden="true" className="size-3.5" />
        </button>
        <span className={NAGLOWEK}>{label}</span>
      </div>
      {produkt ? (
        <form
          ref={fokus}
          className="flex flex-col gap-2 px-1.5 pb-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (gramy !== null) dodaj({ productId: produkt.id, qty: gramy, measureQty: ilosc.inMeasure ? numer(ilosc.text) : null }, produkt.name);
          }}
        >
          <b className="text-[13px] leading-[18px] font-medium">{produkt.name}</b>
          <AmountField product={produkt} value={ilosc} onChange={setIlosc} label={`Ilość: ${produkt.name}`} />
          <div className="flex items-center justify-between gap-2">
            <span aria-live="polite" className={cn("font-mono text-[11px]", gramy === null ? "text-[#b42318]" : "text-muted-foreground")}>
              {gramy === null ? "od 1 do 2000 " + produkt.unit : [`${fmt((produkt.per100.kcal * gramy) / 100)} kcal`, measureHint(produkt)].filter(Boolean).join(" · ")}
            </span>
            <Button type="submit" size="sm" disabled={gramy === null}>
              Dodaj
            </Button>
          </div>
        </form>
      ) : (
        <>
          <Input autoFocus type="search" aria-label="Szukaj produktu" placeholder="Szukaj produktu" value={szukane} onChange={(e) => setSzukane(e.target.value)} className="mb-1 h-8 text-[13px]" />
          <div className="flex max-h-[232px] flex-col gap-0.5 overflow-y-auto">
            {trafione.map((p) => (
              <button
                key={p.id}
                type="button"
                className={POZYCJA}
                onClick={() => {
                  setProdukt(p);
                  setIlosc(startAmount(p));
                }}
              >
                <span className="min-w-0 truncate">{p.name}</span>
                <small className="ml-auto font-mono text-[11px] text-muted-foreground">{`${fmt(p.per100.kcal)} kcal`}</small>
              </button>
            ))}
          </div>
          {trafione.length === 0 && <p className="m-0 px-1.5 py-1 text-[13px] leading-[18px] text-[#52525b]">{`Nie ma produktu „${szukane.trim()}”. Własny dodasz w Przepisach.`}</p>}
        </>
      )}
    </>
  );
}
