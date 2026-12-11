"use client";

// Szukanie, „Filtruj” i „Sortuj” nad tabelą treningów (NWSport)
import { useState } from "react";
import { ArrowDownUp, Check, ListFilter, Search } from "lucide-react";

import {
  ActionPopover,
  Button,
  MENU_ITEM,
  MENU_LABEL,
  MENU_SEPARATOR,
  Segment,
  Switch,
} from "@/components/controls";
import { cn } from "@/lib/utils";
import { STATUS_NAZWA } from "./sport-cards";
import type { SportStatus } from "./model";
import { activeFilterCount, type SportViewFilter } from "./sport-table-model";

const KROPKA: Record<SportStatus, string> = { planned: "#a1a1aa", live: "#2563eb", toConfirm: "#d97706", done: "#3f7350", missed: "#dc2626" };
const SORTY = [
  { by: "date", label: "Data", znak: "D" },
  { by: "distance", label: "Dystans", znak: "km" },
  { by: "duration", label: "Czas trwania", znak: "⏱" },
  { by: "effort", label: "Wysiłek", znak: "!" },
  { by: "title", label: "Nazwa", znak: "A" },
] as const;

export function SportSearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex h-8 w-60 items-center gap-2 rounded-lg border border-field-border bg-white px-2.5 text-muted-foreground focus-within:shadow-focus">
      <Search size={16} aria-hidden="true" />
      <input
        type="text"
        aria-label="Szukaj treningów"
        placeholder="Szukaj treningów"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 border-0 bg-transparent text-sm text-foreground outline-none"
      />
    </label>
  );
}

export function SportFilterMenu({
  filter,
  onChange,
  statusCounts,
  resultCount,
}: {
  filter: SportViewFilter;
  onChange: (f: SportViewFilter) => void;
  statusCounts: Record<SportStatus, number>;
  resultCount: number;
}) {
  const [open, setOpen] = useState(false);
  const aktywne = activeFilterCount(filter);
  const przelacz = (s: SportStatus) =>
    onChange({ ...filter, statuses: filter.statuses.includes(s) ? filter.statuses.filter((x) => x !== s) : [...filter.statuses, s] });

  return (
    <ActionPopover
      open={open}
      onOpenChange={setOpen}
      align="end"
      width={320}
      ariaLabel="Filtry treningów"
      className="p-0"
      trigger={
        <Button className={cn(aktywne > 0 && "bg-[#fef3c7] text-[#713f12]")}>
          <ListFilter size={16} aria-hidden="true" />
          Filtruj
          {aktywne > 0 && (
            <span className="inline-grid h-[18px] min-w-[18px] place-items-center rounded-md bg-primary px-[5px] text-xs font-semibold text-[#fde68a] tabular-nums">
              {aktywne}
            </span>
          )}
        </Button>
      }
    >
      <div className="flex items-center justify-between px-3.5 pt-3 pb-1">
        <b className="text-sm font-semibold">Filtry</b>
        {aktywne > 0 && (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => onChange({ ...filter, statuses: [], minEffort: 0, range: "all", onlyRecords: false, onlyNotes: false })}
          >
            Wyczyść
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-2 px-3.5 py-2.5">
        <span className="text-xs font-medium text-muted-foreground">Status</span>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(STATUS_NAZWA) as SportStatus[]).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={filter.statuses.includes(s)}
              onClick={() => przelacz(s)}
              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-input bg-white px-[9px] text-[13px] font-medium text-[#3f3f46] outline-none focus-visible:shadow-focus aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              <i className="block size-[7px] rounded-full" style={{ background: KROPKA[s] }} />
              {STATUS_NAZWA[s]}
              <small className="font-normal tabular-nums opacity-70">{statusCounts[s]}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2 border-t border-border px-3.5 py-2.5">
        <span className="text-xs font-medium text-muted-foreground">Wysiłek</span>
        <Segment
          ariaLabel="Minimalny wysiłek"
          value={String(filter.minEffort)}
          onChange={(v) => onChange({ ...filter, minEffort: Number(v) })}
          options={[
            { value: "0", label: "Dowolny" },
            { value: "5", label: "5+" },
            { value: "7", label: "7+" },
            { value: "9", label: "9+" },
          ]}
        />
      </div>
      <div className="flex flex-col gap-2 border-t border-border px-3.5 py-2.5">
        <span className="text-xs font-medium text-muted-foreground">Zakres dat</span>
        <Segment
          ariaLabel="Zakres dat"
          value={filter.range}
          onChange={(v) => onChange({ ...filter, range: v })}
          options={[
            { value: "all", label: "Wszystko" },
            { value: "week", label: "Ten tydzień" },
            { value: "30", label: "30 dni" },
          ]}
        />
      </div>
      <div className="flex flex-col gap-2.5 border-t border-border px-3.5 py-2.5">
        <label className="flex items-center gap-2.5 text-sm">
          <Switch ariaLabel="Tylko z rekordem" checked={filter.onlyRecords} onChange={(v) => onChange({ ...filter, onlyRecords: v })} />
          Tylko z rekordem
        </label>
        <label className="flex items-center gap-2.5 text-sm">
          <Switch ariaLabel="Tylko z notatką" checked={filter.onlyNotes} onChange={(v) => onChange({ ...filter, onlyNotes: v })} />
          Tylko z notatką
        </label>
      </div>
      <div className="flex items-center justify-between gap-2 rounded-b-xl border-t border-border bg-[#fafafa] px-3.5 py-2.5">
        <span className="text-xs text-muted-foreground tabular-nums">{`${resultCount} wyników`}</span>
        <Button variant="primary" size="sm" onClick={() => setOpen(false)}>
          Pokaż wyniki
        </Button>
      </div>
    </ActionPopover>
  );
}

export function SportSortMenu({
  sort,
  onChange,
}: {
  sort: SportViewFilter["sort"];
  onChange: (s: SportViewFilter["sort"]) => void;
}) {
  const [open, setOpen] = useState(false);
  const aktualny = SORTY.find((s) => s.by === sort.by) ?? SORTY[0];
  const kierunki =
    sort.by === "title" ? ["A → Z", "Z → A"] : sort.by === "date" ? ["Najstarsze", "Najnowsze"] : ["Rosnąco", "Malejąco"];

  return (
    <ActionPopover
      open={open}
      onOpenChange={setOpen}
      align="end"
      width={260}
      ariaLabel="Sortuj treningi"
      className="p-1"
      trigger={
        <Button>
          <ArrowDownUp size={16} aria-hidden="true" />
          {sort.by === "date" && sort.dir === "desc" ? "Sortuj" : `Sort: ${aktualny.label}`}
        </Button>
      }
    >
      <div className={MENU_LABEL}>Sortuj według</div>
      {SORTY.map((o) => (
        <button
          key={o.by}
          type="button"
          role="menuitemradio"
          aria-checked={sort.by === o.by}
          className={MENU_ITEM}
          onClick={() => onChange({ ...sort, by: o.by })}
        >
          <span aria-hidden="true" className="grid size-[22px] flex-none place-items-center rounded-md bg-subtle text-xs text-[#52525b]">
            {o.znak}
          </span>
          {o.label}
          {sort.by === o.by && <Check size={14} aria-hidden="true" className="ml-auto" />}
        </button>
      ))}
      <div className={MENU_SEPARATOR} />
      <div className={MENU_LABEL}>Kierunek</div>
      <div className="px-1 pt-0.5 pb-1.5">
        <Segment
          ariaLabel="Kierunek sortowania"
          value={sort.dir}
          onChange={(dir) => onChange({ ...sort, dir })}
          options={[
            { value: "asc", label: kierunki[0] },
            { value: "desc", label: kierunki[1] },
          ]}
        />
      </div>
    </ActionPopover>
  );
}
