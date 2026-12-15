"use client";

import * as React from "react";
import { ListFilter, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  boardField,
  condError,
  editText,
  filterKind,
  needsNoValue,
  newCond,
  operators,
  optionTone,
  readyFilters,
  rowsLabel,
  viewHits,
  type FilterCond,
} from "../page-model";
import type { PageStore } from "../use-page-store";

// Plakietki filtrów w pasku widoków otwierają to samo okienko; id z numerem strony, bo <Activity> trzyma też poprzednie ekrany
export const filterButtonId = (store: PageStore) => `filtruj-${store.page.id}`;

// Tyle warunków przyjmuje zapis ustawień tabeli
const MAX_WARUNKOW = 50;
const LISTA = "h-9 w-full min-w-0 rounded-[6px] border-black/10 bg-white px-2.5 text-[14px] [&>span]:truncate [&>svg]:size-3.5! [&>svg]:text-[#6b6b73]! [&>svg]:opacity-100!";
const POZYCJA = "min-h-8 cursor-pointer rounded-[6px] px-2 text-[13.5px] focus:bg-black/[.04] [&_svg]:size-3.5! [&_svg]:text-[#2f5239]!";

// „Filtruj” nad tabelą (CMPageFilter). Szkic warunków żyje w okienku, a na stronę trafiają tylko dokończone.
export function FilterButton({ store }: { store: PageStore }) {
  const { fields, rows, settings, today } = store;
  const [szkic, setSzkic] = React.useState<FilterCond[] | null>(null);
  const dodajRef = React.useRef<HTMLButtonElement>(null);
  const aktywne = readyFilters(settings.filters, fields);

  // cacheComponents trzyma opuszczony ekran w <Activity>: okienko nie może czekać tam otwarte
  React.useLayoutEffect(() => () => setSzkic(null), []);

  const zapisz = (nowe: FilterCond[]) => {
    const gotowe = readyFilters(nowe, fields);
    if (JSON.stringify(gotowe) !== JSON.stringify(settings.filters)) store.setSettings({ filters: gotowe });
  };
  const zmien = (nowe: FilterCond[]) => {
    setSzkic(nowe);
    zapisz(nowe);
  };
  const popraw = (i: number, c: FilterCond) => zmien(szkic!.map((x, j) => (j === i ? c : x)));
  const przelacz = (otworz: boolean) => {
    if (!otworz) {
      if (szkic) zapisz(szkic);
      return setSzkic(null);
    }
    const start = boardField(fields) ?? fields[1] ?? fields[0];
    if (!start) return;
    // Liczby i daty wracają do pól jako tekst: „2000”, „17.11.2026”
    const obecne = aktywne.map((c) => {
      const f = fields.find((x) => x.id === c.field_id)!;
      if (typeof c.value === "number") return { ...c, value: String(c.value).replace(".", ",") };
      return typeof c.value === "string" ? { ...c, value: editText(c.value, f) } : c;
    });
    setSzkic(obecne.length ? obecne : [newCond(start)]);
  };

  return (
    <Popover open={szkic !== null} onOpenChange={przelacz}>
      <PopoverTrigger asChild>
        <Button id={filterButtonId(store)} variant="outline" className="h-9 gap-1.5 rounded-[6px] border-black/10 bg-white px-3 text-[13.5px] has-[>svg]:px-3">
          <ListFilter aria-hidden="true" className="size-[15px]" />
          Filtruj{" "}
          {aktywne.length > 0 && <span className="grid h-[18px] min-w-[18px] place-items-center rounded-[4px] bg-[#2f5239] px-1 font-mono text-[11px] text-white">{aktywne.length}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Filtry"
        align="end"
        sideOffset={6}
        collisionPadding={16}
        className="flex max-h-(--radix-popover-content-available-height) w-[660px] flex-col gap-2.5 overflow-y-auto rounded-[10px] border-black/[.07] text-[13.5px]"
      >
        <span className="kk text-[#6b6b73]">Pokaż wiersze, które spełniają wszystkie warunki</span>
        {szkic?.map((c, i) => {
          const pole = fields.find((f) => f.id === c.field_id);
          // Kolumna usunięta w międzyczasie
          if (!pole) return null;
          const nazwa = `Warunek ${i + 1}`;
          const rodzaj = filterKind(pole);
          const porownania = operators(pole, c.op);
          const wybrane = Array.isArray(c.value) ? (c.value as string[]) : [];
          const blad = condError(c, pole);
          return (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_150px_minmax(0,1.8fr)_28px] items-start gap-2">
              <Select value={c.field_id} onValueChange={(id) => popraw(i, newCond(fields.find((f) => f.id === id)!))}>
                <SelectTrigger aria-label={`${nazwa}, kolumna: ${pole.name}`} className={LISTA}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="start" className="max-h-[260px] min-w-[180px] rounded-[10px] border-black/[.07]">
                  {fields.map((f) => (
                    <SelectItem key={f.id} value={f.id} className={POZYCJA}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={c.op}
                onValueChange={(op) => {
                  // „W ciągu 30 dni” i data to różne wartości: po zmianie pole zaczyna od pustego
                  const inna = rodzaj === "date" && (c.op === "within_days") !== (op === "within_days");
                  popraw(i, { ...c, op: op as FilterCond["op"], value: inna ? "" : (c.value ?? (rodzaj === "pill" ? [] : "")) });
                }}
              >
                <SelectTrigger aria-label={`${nazwa}, porównanie: ${porownania.find((o) => o.op === c.op)?.label ?? ""}`} className={LISTA}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="start" className="min-w-[180px] rounded-[10px] border-black/[.07]">
                  {porownania.map((o) => (
                    <SelectItem key={o.op} value={o.op} className={POZYCJA}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="min-w-0">
                {needsNoValue(c.op) ? null : rodzaj === "pill" ? (
                  <div role="group" aria-label={`${nazwa}, wartość`} className="flex flex-wrap gap-1 pt-0.5">
                    {(pole.config.options ?? []).map((o) => {
                      const jest = wybrane.includes(o.id);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          role="checkbox"
                          aria-checked={jest}
                          onClick={() => popraw(i, { ...c, value: jest ? wybrane.filter((x) => x !== o.id) : [...wybrane, o.id] })}
                          className={cn(
                            "inline-flex h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-[6px] border px-2 text-[12.5px] font-medium shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                            jest ? "border-[#18181b] bg-[#18181b] text-white" : "border-black/10 bg-white text-[#3f3f46] hover:bg-black/[.04]",
                          )}
                        >
                          <i aria-hidden="true" className="size-[7px] flex-none rounded-[2px]" style={{ background: optionTone(o.color).dot }} />
                          <span className="truncate">{o.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    <Input
                      aria-label={`${nazwa}, wartość`}
                      aria-invalid={blad !== null}
                      placeholder={c.op === "within_days" ? "np. 30" : rodzaj === "date" ? "dd.mm.rrrr" : rodzaj === "num" ? "liczba" : "tekst"}
                      value={String(c.value ?? "")}
                      onChange={(e) => popraw(i, { ...c, value: e.target.value })}
                      className="h-9 rounded-[6px] border-black/10 px-2.5 text-[14px] placeholder:text-[#6b6b73]"
                    />
                    {blad && (
                      <span role="alert" className="text-[12px] text-[#b42318]">
                        {blad}
                      </span>
                    )}
                  </>
                )}
              </div>
              <button
                type="button"
                aria-label={`Usuń warunek ${i + 1}`}
                onClick={() => {
                  zmien(szkic.filter((_, j) => j !== i));
                  dodajRef.current?.focus();
                }}
                className="mt-1 grid size-7 cursor-pointer place-items-center rounded-[6px] text-[#6b6b73] outline-none hover:bg-[#b42318]/[.08] hover:text-[#b42318] focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <X aria-hidden="true" className="size-[13px]" />
              </button>
            </div>
          );
        })}
        <button
          ref={dodajRef}
          type="button"
          disabled={(szkic?.length ?? 0) >= MAX_WARUNKOW}
          onClick={() => {
            const wolna = fields.find((f) => !f.isTitle && !szkic!.some((c) => c.field_id === f.id)) ?? fields[0];
            setSzkic([...szkic!, newCond(wolna)]);
          }}
          className="flex min-h-9 w-full cursor-pointer items-center rounded-[6px] px-2 text-left text-[#52525b] outline-none hover:bg-black/[.04] focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-50"
        >
          + Dodaj warunek
        </button>
        {!!szkic?.length && (
          <div className="flex items-center justify-between gap-2 border-t border-black/[.07] pt-3">
            <Button
              variant="ghost"
              className="rounded-[6px] px-3 text-[13.5px]"
              onClick={() => {
                zapisz([]);
                setSzkic(null);
              }}
            >
              Wyczyść
            </Button>
            <Button className="rounded-[6px] px-3 text-[13.5px]" onClick={() => przelacz(false)}>
              {aktywne.length ? `Pokaż ${rowsLabel(viewHits(aktywne, fields, rows, today))}` : "Gotowe"}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
