"use client";

// Karta posiłku w siatce i jej menu „…”: stan minionego posiłku, ilość, przeniesienie, kopia i usunięcie (CMNutritionPlan .np-cd, .np-mn)
import { useLayoutEffect, useState, type CSSProperties, type DragEvent } from "react";
import { Check, Ellipsis, Minus, Plus, Trash2 } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { dec, fmt, portions, recipeColor } from "./food-ui";
import { measureText } from "./measures";
import { canEdit, entryValue, MAKS_TYGODNI_W_PRZOD, mealOf, weekDays, type Entry, type EntryOp, type FoodData, type FoodIndex, type Meal } from "./model";
import { dayDate, dayShort, stepAmount, times } from "./plan-model";

export const OKNO = "flex flex-col gap-0.5 rounded-[8px] border-black/[.07] p-1.5";
export const NAGLOWEK = "px-1.5 pt-1 pb-0.5 font-mono text-[11px] leading-4 tracking-[.07em] text-muted-foreground uppercase";
export const POZYCJA =
  "flex h-[30px] w-full flex-none cursor-pointer items-center gap-2 rounded-[4px] border-0 bg-transparent px-1.5 text-left text-[13px] whitespace-nowrap text-[#18181b] no-underline outline-none hover:bg-black/[.04] focus-visible:shadow-[inset_0_0_0_2px_#18181b]";
export const KWADRAT = "mr-0.5 size-2 flex-none rounded-[2px]";
const KROK =
  "grid h-7 w-[30px] cursor-pointer place-items-center rounded-[6px] border border-black/10 bg-white p-0 outline-none hover:bg-black/[.04] focus-visible:shadow-[0_0_0_2px_#18181b] aria-disabled:cursor-not-allowed aria-disabled:opacity-35";

// Przycisk dodawania w komórce; dostaje fokus, gdy karta znika z planu
export const addKey = (date: IsoDate, meal: Meal) => `${date}-${meal}`;

export function PlanCard({
  entry: e,
  data,
  index,
  dragged,
  onSave,
  onDrag,
}: {
  entry: Entry;
  data: FoodData;
  index: FoodIndex;
  dragged: boolean;
  onSave: (ops: EntryOp[], tekst: string) => void;
  onDrag: (e: Entry | null) => void;
}) {
  const [otwarte, setOtwarte] = useState(false);
  // cacheComponents trzyma opuszczony ekran: wraca bez otwartego menu
  useLayoutEffect(() => () => setOtwarte(false), []);

  const w = entryValue(e, index);
  const produkt = e.productId ? index.products.get(e.productId) : undefined;
  const miniony = e.date < data.today;
  const zjedzone = e.status === "eaten";
  const czeka = miniony && e.status === "plan";
  const pominiete = e.status === "skipped";
  // Miniony dzień poprawia się przez 7 dni, zjedzone z dziś zmienia się na „Dziś”
  const poprawka = miniony && canEdit(e.date, data.today, data.weekStart);
  const doPrzodu = !miniony && !zjedzone;
  const posilek = mealOf(e.meal).label;
  const gdzie = `${dayShort(e.date)} · ${posilek}`;
  const miara = e.measureQty !== null && produkt?.measure ? measureText(e.measureQty, produkt.measure) : null;
  const gramy = `${fmt(e.qty)} ${produkt?.unit ?? "g"}`;

  const zapisz = (op: EntryOp, tekst: string) => {
    setOtwarte(false);
    onSave([op], tekst);
  };
  const krok = (kierunek: 1 | -1) => {
    const nowa = stepAmount(e, produkt, kierunek);
    return (
      <button
        type="button"
        aria-label={kierunek > 0 ? "Więcej" : "Mniej"}
        aria-disabled={nowa === null}
        className={KROK}
        onClick={() => nowa && onSave([{ op: "qty", id: e.id, ...nowa }], `Zmieniono ilość: ${w.name}`)}
      >
        {kierunek > 0 ? <Plus aria-hidden="true" className="size-[13px]" /> : <Minus aria-hidden="true" className="size-[13px]" />}
      </button>
    );
  };
  const dni = (op: "move" | "duplicate", lista: IsoDate[], nastepny: boolean) => (
    <div className={cn("grid grid-cols-7 gap-0.5 px-1 pt-0.5 pb-1", nastepny && "mt-1")}>
      {lista.map((date) => (
        <button
          key={date}
          type="button"
          aria-label={`${op === "move" ? "Przenieś na" : "Duplikuj na"} ${nastepny ? dayDate(date) : dayShort(date)} · ${posilek}`}
          disabled={date < data.today || (op === "move" && date === e.date)}
          onClick={() => zapisz({ op, id: e.id, date, meal: e.meal }, `„${w.name}” ${op === "move" ? "→ " : "zduplikowane na "}${nastepny ? dayDate(date) : dayShort(date)} · ${posilek}`)}
          className="h-6 cursor-pointer rounded-[4px] border border-black/10 bg-white p-0 font-mono text-[11px] text-[#18181b] outline-none hover:border-[#3f7350] hover:bg-[#ecf5ee] focus-visible:shadow-[0_0_0_2px_#18181b] disabled:cursor-not-allowed disabled:border-black/10 disabled:bg-[#fafafa] disabled:opacity-35"
        >
          {nastepny ? Number(date.slice(8)) : dayShort(date)}
        </button>
      ))}
    </div>
  );
  const tydzien = weekDays(data.today, data.weekStart, data.week);
  const nastepny = data.week < MAKS_TYGODNI_W_PRZOD ? weekDays(data.today, data.weekStart, data.week + 1) : null;

  return (
    <div
      role="group"
      aria-label={w.name}
      draggable={doPrzodu}
      title={`${w.name}${e.recipeId ? "" : " (produkt)"} · ${fmt(w.kcal)} kcal · B ${dec(w.p)} g · T ${dec(w.f)} g · W ${dec(w.c)} g${zjedzone ? " · zjedzone" : czeka ? " · do potwierdzenia" : pominiete ? " · pominięte" : ""}`}
      onDragStart={(ev: DragEvent) => {
        ev.dataTransfer.setData("text/plain", w.name);
        ev.dataTransfer.effectAllowed = "move";
        onDrag(e);
      }}
      onDragEnd={() => onDrag(null)}
      className={cn(
        "group/karta relative flex h-[46px] flex-none flex-col justify-center rounded-[8px] border border-black/[.07] bg-white px-2 py-[5px] shadow-[0_1px_2px_rgba(0,0,0,.05)] hover:border-black/[.16]",
        doPrzodu && "cursor-grab",
        zjedzone && "bg-[#f6f6f5] shadow-none",
        czeka && "border-dashed border-[#e0a070] bg-[#fffaf5] shadow-none hover:border-[#e0a070]",
        pominiete && "opacity-90",
        dragged && "opacity-40",
      )}
    >
      {/* Klik w nazwę to skrót myszą; klawiatura ma „…” */}
      <span
        onClick={poprawka ? () => setOtwarte(true) : undefined}
        className={cn("min-w-0 truncate text-[13px] leading-[18px] font-medium", (zjedzone || pominiete) && "text-muted-foreground", pominiete && "line-through", poprawka && "cursor-pointer")}
      >
        {w.name}
      </span>
      <span className="flex min-w-0 items-center gap-1 overflow-hidden font-mono text-[11px] leading-4 whitespace-nowrap text-muted-foreground">
        <i className={KWADRAT} style={{ background: e.recipeId ? recipeColor(e.recipeId, data.recipes) : "#a1a1aa" } as CSSProperties} />
        {zjedzone && <Check role="img" aria-label="zjedzone" strokeWidth={3} className="size-[11px] flex-none text-[#3f7350]" />}
        {`${e.recipeId ? times(e.qty) : (miara ?? gramy)} · ${fmt(w.kcal)}`}
      </span>

      {(doPrzodu || poprawka) && (
        <Popover open={otwarte} onOpenChange={setOtwarte}>
          <PopoverTrigger asChild>
            <button
              type="button"
              id={e.id}
              aria-label={`Akcje: ${w.name}, ${gdzie}`}
              className="absolute top-1 right-1 grid size-[22px] after:absolute after:-inset-[3px] cursor-pointer place-items-center rounded-[5px] border-0 bg-white p-0 text-[#52525b] opacity-0 shadow-[0_0_0_1px_rgba(0,0,0,.07),0_1px_2px_rgba(0,0,0,.06)] outline-none group-focus-within/karta:opacity-100 group-hover/karta:opacity-100 hover:bg-[#f4f4f5] hover:text-[#18181b] focus-visible:shadow-[0_0_0_2px_#3f7350] aria-expanded:bg-[#f4f4f5] aria-expanded:opacity-100"
            >
              <Ellipsis aria-hidden="true" className="size-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            aria-label={`Akcje: ${w.name}, ${gdzie}`}
            className={cn(OKNO, "w-[228px]")}
            onCloseAutoFocus={(ev) => {
              // Karta mogła trafić do innej komórki albo zniknąć razem ze swoim przyciskiem
              ev.preventDefault();
              // Klik poza menu przeniósł fokus gdzie indziej
              if (document.activeElement !== document.body) return;
              (document.getElementById(e.id) ?? document.getElementById(addKey(e.date, e.meal)))?.focus();
            }}
          >
            {poprawka && (
              <>
                <span className={NAGLOWEK}>Co z tym posiłkiem</span>
                <ToggleGroup
                  type="single"
                  aria-label="Stan posiłku"
                  value={e.status === "plan" ? "" : e.status}
                  onValueChange={(v) => v && zapisz({ op: "status", id: e.id, status: v as Entry["status"] }, `„${w.name}” ${v === "eaten" ? "zjedzone" : "pominięte"} · ${gdzie}`)}
                  className="grid w-full grid-cols-2 gap-1 px-1 pt-0.5 pb-1.5"
                >
                  {(["eaten", "skipped"] as const).map((s) => (
                    <ToggleGroupItem
                      key={s}
                      value={s}
                      className="h-[30px] rounded-[6px]! border border-black/10 bg-white text-[13px] font-normal text-[#18181b] hover:bg-black/[.04] hover:text-[#18181b] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white"
                    >
                      {s === "eaten" ? "Zjedzone" : "Pominięte"}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </>
            )}
            <span className={NAGLOWEK}>Ilość</span>
            <div className="flex items-center gap-1 px-1 pt-0.5 pb-1.5">
              {krok(-1)}
              <b aria-live="polite" className="flex-1 text-center font-mono text-[12.5px] font-medium">
                {e.recipeId ? portions(e.qty) : (miara ?? gramy)}
              </b>
              {krok(1)}
            </div>
            {doPrzodu && (
              <>
                <span className={NAGLOWEK}>Przenieś na</span>
                {dni("move", tydzien, false)}
                {nastepny && dni("move", nastepny, true)}
                <span className={NAGLOWEK}>Duplikuj na</span>
                {dni("duplicate", tydzien, false)}
                {nastepny && dni("duplicate", nastepny, true)}
              </>
            )}
            <div className="my-1 h-px bg-black/[.07]" />
            <button type="button" className={cn(POZYCJA, "text-[#b42318]")} onClick={() => zapisz({ op: "remove", id: e.id }, `Usunięto „${w.name}” z ${gdzie}`)}>
              <Trash2 aria-hidden="true" className="size-3.5" />
              Usuń z planu
            </button>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
