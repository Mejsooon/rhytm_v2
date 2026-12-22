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
import { TOOL, POPOVER } from "./parts";

// The table settings accept this many conditions
const MAX_CONDITIONS = 50;
const LIST = "h-9 w-full min-w-0 rounded-[6px] border-black/10 bg-white px-2.5 text-[14px] [&>span]:truncate [&>svg]:size-3.5! [&>svg]:text-[#6b6b73]! [&>svg]:opacity-100!";
const MENU_ITEM = "min-h-8 cursor-pointer rounded-[6px] px-2 text-[13.5px] focus:bg-black/[.04] [&_svg]:size-3.5! [&_svg]:text-[#2f5239]!";

// The draft of the conditions lives in the popover, and only finished ones reach the view
export function FilterButton({ store, open, onOpenChange }: { store: DatabaseStore; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Filtr" title="Filtr" className={cn(TOOL, readyFilters(store.settings.filters, store.fields).length > 0 && "text-[#2f6b45]!")}>
          <ListFilter aria-hidden="true" className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label="Filtry" align="end" sideOffset={6} collisionPadding={16} className={cn(POPOVER, "flex w-[660px] flex-col gap-2.5")}>
        <Conditions store={store} onClose={() => onOpenChange(false)} />
      </PopoverContent>
    </Popover>
  );
}

export function FilterChips({ store, onOpen }: { store: DatabaseStore; onOpen: () => void }) {
  const { filters } = store.settings;
  const chips = filters.flatMap((c, i) => {
    const t = filterChip(c, store.fields);
    return t ? [{ t, i }] : [];
  });
  if (!chips.length) return null;
  return (
    <div role="group" aria-label="Filtry widoku" className="flex flex-wrap items-center gap-2 pt-0.5 pb-2.5">
      {chips.map(({ t, i }) => (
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

function Conditions({ store, onClose }: { store: DatabaseStore; onClose: () => void }) {
  const { fields, rows, settings, today } = store;
  const active = readyFilters(settings.filters, fields);
  const [draft, setDraft] = React.useState<FilterCond[]>(() => {
    if (!active.length) return [newCond(boardField(fields) ?? fields[1] ?? fields[0])];
    // Numbers and dates return to the fields as text: "2000", "17.11.2026"
    return active.map((c) => {
      const f = fields.find((x) => x.id === c.field_id)!;
      if (typeof c.value === "number") return { ...c, value: String(c.value).replace(".", ",") };
      return typeof c.value === "string" ? { ...c, value: editText(c.value, f) } : c;
    });
  });
  const addRef = React.useRef<HTMLButtonElement>(null);

  const save = (next: FilterCond[]) => {
    const ready = readyFilters(next, fields);
    if (JSON.stringify(ready) !== JSON.stringify(settings.filters)) store.setSettings({ filters: ready });
  };
  const change = (next: FilterCond[]) => {
    setDraft(next);
    save(next);
  };
  const updateCondition = (i: number, c: FilterCond) => change(draft.map((x, j) => (j === i ? c : x)));

  return (
    <>
        <span className="kk-12 text-[#6b6b73]">Pokaż wiersze, które spełniają wszystkie warunki</span>
        {draft.map((c, i) => {
          const field = fields.find((f) => f.id === c.field_id);
          // The column was deleted meanwhile
          if (!field) return null;
          const conditionLabel = `Warunek ${i + 1}`;
          const kind = filterKind(field);
          const comparisons = operators(field, c.op);
          const selected = Array.isArray(c.value) ? (c.value as string[]) : [];
          const error = condError(c, field);
          return (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_150px_minmax(0,1.8fr)_28px] items-start gap-2">
              <Select value={c.field_id} onValueChange={(id) => updateCondition(i, newCond(fields.find((f) => f.id === id)!))}>
                <SelectTrigger aria-label={`${conditionLabel}, kolumna: ${field.name}`} className={LIST}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="start" className="max-h-[260px] min-w-[180px] rounded-[10px] border-black/[.07]">
                  {fields.map((f) => (
                    <SelectItem key={f.id} value={f.id} className={MENU_ITEM}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={c.op}
                onValueChange={(op) => {
                  // "W ciągu 30 dni" and a date are different values: after the change the field starts empty
                  const kindChanged = kind === "date" && (c.op === "within_days") !== (op === "within_days");
                  updateCondition(i, { ...c, op: op as FilterCond["op"], value: kindChanged ? "" : (c.value ?? (kind === "pill" ? [] : "")) });
                }}
              >
                <SelectTrigger aria-label={`${conditionLabel}, porównanie: ${comparisons.find((o) => o.op === c.op)?.label ?? ""}`} className={LIST}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="start" className="min-w-[180px] rounded-[10px] border-black/[.07]">
                  {comparisons.map((o) => (
                    <SelectItem key={o.op} value={o.op} className={MENU_ITEM}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="min-w-0">
                {needsNoValue(c.op) ? null : kind === "pill" ? (
                  <div role="group" aria-label={`${conditionLabel}, wartość`} className="flex flex-wrap gap-1 pt-0.5">
                    {(field.config.options ?? []).map((o) => {
                      const isSelected = selected.includes(o.id);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          role="checkbox"
                          aria-checked={isSelected}
                          onClick={() => updateCondition(i, { ...c, value: isSelected ? selected.filter((x) => x !== o.id) : [...selected, o.id] })}
                          className={cn(
                            "inline-flex h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-[6px] border px-2 text-[12.5px] font-medium shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                            isSelected ? "border-[#18181b] bg-[#18181b] text-white" : "border-black/10 bg-white text-[#3f3f46] hover:bg-black/[.04]",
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
                      aria-label={`${conditionLabel}, wartość`}
                      aria-invalid={error !== null}
                      placeholder={c.op === "within_days" ? "np. 30" : kind === "date" ? "dd.mm.rrrr" : kind === "num" ? "liczba" : "tekst"}
                      value={String(c.value ?? "")}
                      onChange={(e) => updateCondition(i, { ...c, value: e.target.value })}
                      className="h-9 rounded-[6px] border-black/10 px-2.5 text-[14px] placeholder:text-[#6b6b73]"
                    />
                    {error && (
                      <span role="alert" className="text-[12px] text-[#b42318]">
                        {error}
                      </span>
                    )}
                  </>
                )}
              </div>
              <button
                type="button"
                aria-label={`Usuń warunek ${i + 1}`}
                onClick={() => {
                  change(draft.filter((_, j) => j !== i));
                  addRef.current?.focus();
                }}
                className="mt-1 grid size-7 cursor-pointer place-items-center rounded-[6px] text-[#6b6b73] outline-none hover:bg-[#b42318]/[.08] hover:text-[#b42318] focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <X aria-hidden="true" className="size-[13px]" />
              </button>
            </div>
          );
        })}
        <button
          ref={addRef}
          type="button"
          disabled={draft.length >= MAX_CONDITIONS}
          onClick={() => {
            const unusedField = fields.find((f) => !f.isTitle && !draft.some((c) => c.field_id === f.id)) ?? fields[0];
            setDraft([...draft, newCond(unusedField)]);
          }}
          className="flex min-h-9 w-full cursor-pointer items-center rounded-[6px] px-2 text-left text-[#52525b] outline-none hover:bg-black/[.04] focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-50"
        >
          + Dodaj warunek
        </button>
        {draft.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-t border-black/[.07] pt-3">
            <Button
              variant="ghost"
              className="rounded-[6px] px-3 text-[13.5px]"
              onClick={() => {
                save([]);
                onClose();
              }}
            >
              Wyczyść
            </Button>
            <Button className="rounded-[6px] px-3 text-[13.5px]" onClick={onClose}>
              {active.length ? `Pokaż ${rowsLabel(viewHits(active, fields, rows, today))}` : "Gotowe"}
            </Button>
          </div>
        )}
    </>
  );
}
