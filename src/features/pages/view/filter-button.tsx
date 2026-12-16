"use client";

import * as React from "react";
import { ListFilter, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import {
  boardField,
  condError,
  editText,
  filterChip,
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
import { NARZEDZIE, OKIENKO } from "./parts";

// Tyle warunków przyjmuje zapis ustawień tabeli
const MAX_WARUNKOW = 50;
const LISTA = "h-9 w-full min-w-0 rounded-[6px] border-black/10 bg-white px-2.5 text-[14px] [&>span]:truncate [&>svg]:size-3.5! [&>svg]:text-[#6b6b73]! [&>svg]:opacity-100!";
const POZYCJA = "min-h-8 cursor-pointer rounded-[6px] px-2 text-[13.5px] focus:bg-black/[.04] [&_svg]:size-3.5! [&_svg]:text-[#2f5239]!";

// Filtr w pasku bazy (CMPageFilter). Szkic warunków żyje w okienku, a do widoku trafiają tylko dokończone.
export function FilterButton({ store, open, onOpenChange }: { store: DatabaseStore; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Filtr" title="Filtr" className={cn(NARZEDZIE, readyFilters(store.settings.filters, store.fields).length > 0 && "text-[#2f6b45]!")}>
          <ListFilter aria-hidden="true" className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label="Filtry" align="end" sideOffset={6} collisionPadding={16} className={cn(OKIENKO, "flex w-[660px] flex-col gap-2.5")}>
        <Warunki store={store} onClose={() => onOpenChange(false)} />
      </PopoverContent>
    </Popover>
  );
}

// Plakietki warunków pod paskiem; klik otwiera okienko filtra
export function FilterChips({ store, onOpen }: { store: DatabaseStore; onOpen: () => void }) {
  const { filters } = store.settings;
  const plakietki = filters.flatMap((c, i) => {
    const t = filterChip(c, store.fields);
    return t ? [{ t, i }] : [];
  });
  if (!plakietki.length) return null;
  return (
    <div role="group" aria-label="Filtry widoku" className="flex flex-wrap items-center gap-2 pt-0.5 pb-2.5">
      {plakietki.map(({ t, i }) => (
        <span key={i} className="inline-flex h-7 max-w-[min(320px,100%)] items-center rounded-[6px] bg-[#ecf5ee] text-[13px] text-[#2f5239]">
          <button type="button" title={t} onClick={onOpen} className="h-7 min-w-0 cursor-pointer truncate rounded-[6px] border-0 bg-transparent py-0 pr-0.5 pl-2.5 outline-none focus-visible:shadow-focus">
            {t}
          </button>
          <button
            type="button"
            aria-label={`Usuń filtr: ${t}`}
            onClick={() => store.setSettings({ filters: filters.filter((_, j) => j !== i) })}
            className="grid h-7 w-[26px] flex-none cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 outline-none focus-visible:shadow-focus"
          >
            <X aria-hidden="true" className="size-[13px]" />
          </button>
        </span>
      ))}
      <button type="button" onClick={() => store.setSettings({ filters: [] })} className="h-6 cursor-pointer rounded-[4px] border-0 bg-transparent p-0 text-[14px] leading-5 text-[#3f7350] outline-none hover:underline focus-visible:shadow-focus">
        Wyczyść
      </button>
    </div>
  );
}

function Warunki({ store, onClose }: { store: DatabaseStore; onClose: () => void }) {
  const { fields, rows, settings, today } = store;
  const aktywne = readyFilters(settings.filters, fields);
  const [szkic, setSzkic] = React.useState<FilterCond[]>(() => {
    if (!aktywne.length) return [newCond(boardField(fields) ?? fields[1] ?? fields[0])];
    // Liczby i daty wracają do pól jako tekst: „2000”, „17.11.2026”
    return aktywne.map((c) => {
      const f = fields.find((x) => x.id === c.field_id)!;
      if (typeof c.value === "number") return { ...c, value: String(c.value).replace(".", ",") };
      return typeof c.value === "string" ? { ...c, value: editText(c.value, f) } : c;
    });
  });
  const dodajRef = React.useRef<HTMLButtonElement>(null);

  const zapisz = (nowe: FilterCond[]) => {
    const gotowe = readyFilters(nowe, fields);
    if (JSON.stringify(gotowe) !== JSON.stringify(settings.filters)) store.setSettings({ filters: gotowe });
  };
  const zmien = (nowe: FilterCond[]) => {
    setSzkic(nowe);
    zapisz(nowe);
  };
  const popraw = (i: number, c: FilterCond) => zmien(szkic.map((x, j) => (j === i ? c : x)));

  return (
    <>
        <span className="kk text-[#6b6b73]">Pokaż wiersze, które spełniają wszystkie warunki</span>
        {szkic.map((c, i) => {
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
          disabled={szkic.length >= MAX_WARUNKOW}
          onClick={() => {
            const wolna = fields.find((f) => !f.isTitle && !szkic.some((c) => c.field_id === f.id)) ?? fields[0];
            setSzkic([...szkic, newCond(wolna)]);
          }}
          className="flex min-h-9 w-full cursor-pointer items-center rounded-[6px] px-2 text-left text-[#52525b] outline-none hover:bg-black/[.04] focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-50"
        >
          + Dodaj warunek
        </button>
        {szkic.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-t border-black/[.07] pt-3">
            <Button
              variant="ghost"
              className="rounded-[6px] px-3 text-[13.5px]"
              onClick={() => {
                zapisz([]);
                onClose();
              }}
            >
              Wyczyść
            </Button>
            <Button className="rounded-[6px] px-3 text-[13.5px]" onClick={onClose}>
              {aktywne.length ? `Pokaż ${rowsLabel(viewHits(aktywne, fields, rows, today))}` : "Gotowe"}
            </Button>
          </div>
        )}
    </>
  );
}
