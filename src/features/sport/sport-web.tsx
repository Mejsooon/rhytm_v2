"use client";

// Historia Sportu (do Task 9): szukanie, filtry, zakładki rodzaju i tabela z widokami albo kalendarz miesiąca.
// Okna i akcje dostaje od SportView.
import { useMemo, useState, type ReactNode } from "react";

import { Button, Card, Segment } from "@/components/controls";
import { cn } from "@/lib/utils";
import type { SportClock, SportItem, SportStatus } from "./model";
import { sportRecords, type Dane } from "./overview-model";
import { SportFilterMenu, SportSearch, SportSortMenu } from "./sport-filters";
import { SportTable } from "./sport-table";
import {
  applyView,
  BUILTIN_VIEWS,
  type SportViewFilter,
} from "./sport-table-model";
import { SportViewsBar, type ViewTab } from "./sport-views-bar";

const RODZAJE: { id: SportViewFilter["kind"]; label: string }[] = [
  { id: "all", label: "Wszystkie" },
  { id: "run", label: "Bieg" },
  { id: "gym", label: "Siłownia" },
  { id: "other", label: "Inny sport" },
  { id: "planned", label: "Zaplanowane" },
];

const BAZA: SportViewFilter = BUILTIN_VIEWS[0].filter;
const STATUSY: SportStatus[] = ["planned", "live", "toConfirm", "done", "missed"];

export function SportWeb({
  items,
  dane,
  clock,
  mode,
  busy,
  onMode,
  calendar,
  onOpen,
  onStart,
  onSkip,
  onReschedule,
  onDelete,
}: {
  items: SportItem[];
  dane: Dane;
  clock: SportClock;
  mode: "list" | "calendar";
  busy: boolean;
  onMode: (m: "list" | "calendar") => void;
  // Kalendarz miesiąca dostaje elementy po filtrze rodzaju i szukaniu
  calendar: (visible: SportItem[]) => ReactNode;
  onOpen: (i: SportItem) => void;
  onStart: (i: SportItem) => void;
  onSkip: (i: SportItem) => void;
  onReschedule: (i: SportItem) => void;
  onDelete: (i: SportItem) => void;
}) {
  const [filter, setFilter] = useState<SportViewFilter>(BAZA);
  const [activeView, setActiveView] = useState("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const rekordy = useMemo(() => sportRecords(items, dane), [items, dane]);
  const recordKeys = useMemo(() => new Set(rekordy.flatMap((r) => (r.itemKey ? [r.itemKey] : []))), [rekordy]);
  const ctx = { ...clock, weekStart: dane.profile.weekStart, recordKeys };

  const wiersze = applyView(items, filter, ctx);
  // Liczniki zakładek rodzaju i statusów liczone z widoku bez własnego filtra rodzaju / statusu
  const licznik = (kind: SportViewFilter["kind"]) => applyView(items, { ...filter, kind, statuses: [] }, ctx).length;
  const licznikStatusu = (s: SportStatus) => applyView(items, { ...filter, statuses: [s] }, ctx).length;
  const statusCounts = Object.fromEntries(STATUSY.map((s) => [s, licznikStatusu(s)])) as Record<SportStatus, number>;

  const zakladki: ViewTab[] = BUILTIN_VIEWS.map((v) => ({ id: v.id, name: v.name, count: applyView(items, v.filter, ctx).length }));

  function wybierzWidok(id: string) {
    const f = BUILTIN_VIEWS.find((v) => v.id === id)?.filter;
    if (!f) return;
    setActiveView(id);
    setFilter({ ...f, query: filter.query });
    setSelected(new Set());
  }

  // Zmiana filtra, szukania albo sortowania czyści zaznaczenie wierszy
  function zmien(f: SportViewFilter) {
    setFilter(f);
    setSelected(new Set());
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <Segment
          ariaLabel="Widok"
          value={mode}
          onChange={onMode}
          options={[
            { value: "list", label: "Lista" },
            { value: "calendar", label: "Kalendarz" },
          ]}
        />
        <SportSearch value={filter.query} onChange={(query) => zmien({ ...filter, query })} />
        <SportFilterMenu filter={filter} onChange={zmien} statusCounts={statusCounts} resultCount={wiersze.length} />
        <SportSortMenu sort={filter.sort} onChange={(sort) => zmien({ ...filter, sort })} />
      </div>

      <div role="tablist" aria-label="Rodzaj treningu" className="flex flex-wrap gap-5 border-b border-border">
        {RODZAJE.map((r) => (
          <button
            key={r.id}
            type="button"
            role="tab"
            aria-selected={filter.kind === r.id}
            onClick={() => zmien({ ...filter, kind: r.id })}
            className={cn(
              "relative inline-flex h-[38px] cursor-pointer items-center gap-1.5 border-0 bg-transparent px-0.5 text-sm font-medium text-[#52525b] outline-none focus-visible:shadow-focus",
              "aria-selected:text-foreground aria-selected:after:absolute aria-selected:after:inset-x-0 aria-selected:after:-bottom-px aria-selected:after:h-0.5 aria-selected:after:rounded-sm aria-selected:after:bg-brand aria-selected:after:content-['']",
            )}
          >
            {r.label}
            <span className="text-xs font-normal text-muted-foreground tabular-nums">{licznik(r.id)}</span>
          </button>
        ))}
      </div>

      {mode === "list" ? (
        <Card className="overflow-hidden">
          {selected.size > 0 && (
            <div role="toolbar" aria-label="Zaznaczone treningi" className="flex items-center gap-3 border-b border-border bg-[#f7faf8] px-4 py-2 text-sm">
              <span className="tabular-nums">{`Zaznaczono ${selected.size}`}</span>
              <Button variant="ghost" size="xs" onClick={() => setSelected(new Set())}>
                Odznacz wszystkie
              </Button>
            </div>
          )}
          <SportTable
            items={wiersze}
            dane={dane}
            clock={clock}
            recordKeys={recordKeys}
            selected={selected}
            busy={busy}
            onToggle={(klucz) =>
              setSelected((s) => {
                const nowe = new Set(s);
                if (!nowe.delete(klucz)) nowe.add(klucz);
                return nowe;
              })
            }
            onToggleAll={(on) => setSelected(on ? new Set(wiersze.map((i) => i.key)) : new Set())}
            onOpen={onOpen}
            onStart={onStart}
            onReschedule={onReschedule}
            onSkip={onSkip}
            onDelete={onDelete}
          />
          <SportViewsBar
            tabs={zakladki}
            activeId={activeView}
            visible={wiersze.length}
            total={items.length}
            onSelect={wybierzWidok}
          />
        </Card>
      ) : (
        calendar(applyView(items, { ...filter, statuses: [], minEffort: 0, range: "all", onlyRecords: false, onlyNotes: false, scope: undefined }, ctx))
      )}
    </div>
  );
}
