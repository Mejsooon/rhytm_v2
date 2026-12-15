"use client";

import * as React from "react";
import { Funnel } from "lucide-react";

import { ActionPopover, Checkbox, MENU_ITEM, MENU_LABEL, MENU_SEPARATOR } from "@/components/controls";
import type { PageField } from "../fields";
import { cn } from "@/lib/utils";
import type { FilterCond, TableRow } from "../table-model";
import { OptionBadge } from "./option-badge";
import { PLAKIETKA } from "./table-toolbar";

// Filtr tabeli (S2Table): menu z opcjami pól Wybór i Status do odhaczenia (warunek „in”), „Wyczyść”
// i „Zapisz jako widok”. Inne warunki (z gotowych widoków) działają dalej i liczą się w plakietce.
// Każda zmiana działa od razu — wywołujący zapisuje ją w bieżącym widoku.
export function FilterPopover({
  fields,
  filters,
  rows,
  open,
  onOpenChange,
  onChange,
  onSaveAsView,
  triggerClassName,
}: {
  fields: PageField[];
  filters: FilterCond[];
  // Wszystkie wiersze (bez usuniętych): liczby przy opcjach w menu weba
  rows: TableRow[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (filters: FilterCond[]) => void;
  // „Zapisz jako widok”: nowy zapisany widok z bieżącymi warunkami (bez tej funkcji przycisku nie ma)
  onSaveAsView?: () => void;
  triggerClassName: string;
}) {
  const warunki = filters.flatMap((c, i) => {
    const pole = fields.find((f) => f.id === c.field_id);
    return pole ? [{ c, i, pole }] : [];
  });

  // Opcje pól wyboru; liczba w plakietce to odhaczone opcje plus pozostałe warunki
  const polaWyboru = fields.filter((f) => (f.type === "select" || f.type === "status") && f.config.options?.length);
  const liczba = warunki.reduce((n, { c }) => n + (c.op === "in" ? (Array.isArray(c.value) ? c.value.length : 0) : 1), 0);

  function przelacz(poleId: string, opcjaId: string) {
    const i = filters.findIndex((c) => c.field_id === poleId && c.op === "in");
    const obecne = i >= 0 && Array.isArray(filters[i].value) ? (filters[i].value as string[]) : [];
    const value = obecne.includes(opcjaId) ? obecne.filter((id) => id !== opcjaId) : [...obecne, opcjaId];
    const warunek: FilterCond = { field_id: poleId, op: "in", value };
    if (i < 0) onChange([...filters, warunek]);
    else onChange(value.length ? filters.map((c, j) => (j === i ? warunek : c)) : filters.filter((_, j) => j !== i));
  }

  return (
    <ActionPopover
      open={open}
      onOpenChange={onOpenChange}
      align="end"
      ariaLabel="Filtr"
      // .pop.menu z makiety: 240 px, padding 4 px
      className="max-h-[var(--radix-popover-content-available-height)] w-[240px] overflow-y-auto p-1"
      trigger={
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          // Nazwa z liczbą (plakietka sama nie czyta się jako część nazwy)
          aria-label={liczba > 0 ? `Filtruj · ${liczba}` : undefined}
          // Otwarty filtr: tło jak aria-expanded na przycisku w makiecie (rgba(0,0,0,.04))
          className={cn(triggerClassName, open && "bg-accent")}
        >
          <Funnel aria-hidden="true" className="size-3.5 flex-none" />
          Filtruj
          {liczba > 0 && <span className={PLAKIETKA}>{liczba}</span>}
        </button>
      }
    >
      {polaWyboru.map((pole) => (
        <div key={pole.id} role="group" aria-label={pole.name}>
          <div className={MENU_LABEL}>{pole.name}</div>
          {pole.config.options!.map((o) => (
            <div key={o.id} className={MENU_ITEM}>
              <Checkbox
                checked={filters.some(
                  (c) => c.field_id === pole.id && c.op === "in" && Array.isArray(c.value) && c.value.includes(o.id),
                )}
                onChange={() => przelacz(pole.id, o.id)}
                label={<OptionBadge option={o} />}
              />
              <span className="ml-auto font-mono text-xs text-muted-foreground">
                {rows.filter((r) => r.values[pole.id] === o.id).length}
              </span>
            </div>
          ))}
        </div>
      ))}
      {polaWyboru.length === 0 && <p className="m-0 px-2 py-1.5 text-xs text-muted-foreground">Brak pól wyboru do filtrowania.</p>}
      <div className={MENU_SEPARATOR} />
      <div className="flex justify-between gap-1">
        <button type="button" onClick={() => onChange([])} className={cn(MENU_ITEM, "w-auto text-muted-foreground")}>
          Wyczyść
        </button>
        {onSaveAsView && (
          <button type="button" onClick={onSaveAsView} className={cn(MENU_ITEM, "w-auto")}>
            Zapisz jako widok
          </button>
        )}
      </div>
      <p className="m-0 mx-2 mt-1 mb-1.5 text-xs text-muted-foreground">Filtr zmienia tabelę i sumy. Nie wpływa na kalendarz.</p>
    </ActionPopover>
  );
}
