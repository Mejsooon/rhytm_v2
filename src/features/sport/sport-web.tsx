"use client";

// Ekran „Sport” na komputerze (NWSport): nagłówek, metryki, trzy karty, zakładki rodzaju i tabela z widokami
// albo kalendarz. Okna i akcje (start, pominięcie, termin, usuwanie) dostaje od SportView.
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { toast } from "sonner";

import { Button, Card, Segment } from "@/components/controls";
import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { ModuleHeader } from "@/components/shell/module-header";
import { cn } from "@/lib/utils";
import { deleteSportView, saveSportView } from "./view-actions";
import { formatKm, formatPace, formatVolume, plPlural, type SportItem } from "./model";
import type { SavedSportView } from "./load-sport";
import { sportRecords, weekStartOf, type Dane, type Rekord } from "./overview-model";
import { GoalCard, NextCard, RecordsCard, SportStatsRow } from "./sport-cards";
import { SportFilterMenu, SportSearch, SportSortMenu } from "./sport-filters";
import { SportTable } from "./sport-table";
import {
  applyView,
  BUILTIN_VIEWS,
  headlineStats,
  nextTraining,
  sportSubline,
  weekGoalProgress,
  type SportStatus,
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
const STATUSY: SportStatus[] = ["planned", "in_progress", "done", "skipped"];

export function SportWeb({
  items,
  dane,
  today,
  savedViews,
  mode,
  onMode,
  addMenu,
  calendar,
  onOpen,
  onStart,
  onSkip,
  onReschedule,
  onDelete,
  onOpenRecord,
  empty = null,
}: {
  items: SportItem[];
  dane: Dane;
  today: IsoDate;
  savedViews: SavedSportView[];
  mode: "list" | "calendar";
  onMode: (m: "list" | "calendar") => void;
  addMenu: ReactNode;
  // Kalendarz miesiąca dostaje elementy po filtrze rodzaju i szukaniu
  calendar: (visible: SportItem[]) => ReactNode;
  onOpen: (i: SportItem) => void;
  onStart: (i: SportItem) => void;
  onSkip: (i: SportItem) => void;
  onReschedule: (i: SportItem) => void;
  onDelete: (i: SportItem) => void;
  onOpenRecord: (r: Rekord) => void;
  // Nowe konto: stan pusty zamiast metryk, kart i tabeli
  empty?: ReactNode;
}) {
  const [filter, setFilter] = useState<SportViewFilter>(BAZA);
  const [activeView, setActiveView] = useState("all");
  const [saved, setSaved] = useState(savedViews);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const rekordy = useMemo(() => sportRecords(items, dane), [items, dane]);
  const recordKeys = useMemo(() => new Set(rekordy.flatMap((r) => (r.itemKey ? [r.itemKey] : []))), [rekordy]);
  const miesiac = today.slice(0, 7);
  const rekordyMiesiaca = rekordy.filter((r) => r.date.slice(0, 7) === miesiac).sort((a, b) => (a.date < b.date ? 1 : -1));
  const ctx = { today, weekStart: dane.profile.weekStart, recordKeys };

  const wiersze = applyView(items, filter, ctx);
  // Liczniki zakładek rodzaju i statusów liczone z widoku bez własnego filtra rodzaju / statusu
  const licznik = (kind: SportViewFilter["kind"]) => applyView(items, { ...filter, kind, statuses: [] }, ctx).length;
  const licznikStatusu = (s: SportStatus) => applyView(items, { ...filter, statuses: [s] }, ctx).length;
  const statusCounts = Object.fromEntries(STATUSY.map((s) => [s, licznikStatusu(s)])) as Record<SportStatus, number>;

  const naglowek = headlineStats(items, dane, today);
  const tydzienOd = weekStartOf(today, dane.profile.weekStart);
  const cele = weekGoalProgress(items, dane.profile, tydzienOd);
  const nastepny = nextTraining(items, today);
  const nazwaMiesiaca = MIESIACE[Number(miesiac.slice(5, 7)) - 1];
  const dzien = (iso: string) => `${Number(iso.slice(8, 10))}.${iso.slice(5, 7)}`;
  const koniecTygodnia = new Date(`${tydzienOd}T00:00:00Z`);
  koniecTygodnia.setUTCDate(koniecTygodnia.getUTCDate() + 6);
  const zakresTygodnia = `${dzien(tydzienOd)}–${dzien(koniecTygodnia.toISOString().slice(0, 10))}`;

  const statystyki = [
    { label: "Ten tydzień", value: naglowek.weekGoal !== null ? `${naglowek.weekDone} / ${naglowek.weekGoal}` : String(naglowek.weekDone) },
    { label: `Bieg w ${nazwaMiesiaca}`, value: `${formatKm(naglowek.monthRunKm)} km` },
    { label: "Śr. tempo", value: naglowek.paceS !== null ? `${formatPace(naglowek.paceS)} /km` : "—" },
    { label: "Objętość siłowni", value: `${formatVolume(naglowek.gymVolumeKg)} kg` },
    { label: "Pominięte", value: String(naglowek.skipped) },
  ];

  const metaNastepnego = nastepny
    ? nastepny.kind === "gym"
      ? `Siłownia · ${(() => {
          const serie = dane.setsHistory.find((x) => x.sessionId === nastepny.sessionId)?.sets.length;
          const szablon = dane.templates.find((t) => t.id === nastepny.templateId);
          const liczba = serie ?? szablon?.items.reduce((a, p) => a + p.sets_count, 0) ?? 0;
          return liczba > 0 ? plPlural(liczba, "seria", "serie", "serii") : "z szablonu";
        })()}`
      : nastepny.kind === "run"
        ? `Bieg${nastepny.distanceKm !== null ? ` · ${formatKm(nastepny.distanceKm)} km` : ""}`
        : "Inny sport"
    : "";

  const zakladki: ViewTab[] = [
    ...BUILTIN_VIEWS.map((v) => ({ id: v.id, name: v.name, saved: false, count: applyView(items, { ...v.filter, kind: "all" }, ctx).length })),
    ...saved.map((v) => ({ id: v.id, name: v.name, saved: true, count: applyView(items, v.filter, ctx).length })),
  ];

  function wybierzWidok(id: string) {
    const wbudowany = BUILTIN_VIEWS.find((v) => v.id === id);
    const zapisany = saved.find((v) => v.id === id);
    const f = wbudowany?.filter ?? zapisany?.filter;
    if (!f) return;
    setActiveView(id);
    setFilter({ ...f, scope: f.scope, query: f.query || filter.query });
    setSelected(new Set());
  }

  // Zmiana filtra, szukania albo sortowania czyści zaznaczenie wierszy
  function zmien(f: SportViewFilter) {
    setFilter(f);
    setSelected(new Set());
  }

  async function zapiszWidok(nazwa: string): Promise<string | null> {
    // Widok bez zakresu wbudowanego: zapisujemy to, co użytkownik widzi
    const wynik = await saveSportView({ name: nazwa, filter });
    if (!wynik.ok) return wynik.message;
    setSaved((s) => [...s, { id: wynik.id!, name: nazwa.trim(), filter }]);
    setActiveView(wynik.id!);
    return null;
  }

  async function usunWidok(id: string) {
    const wynik = await deleteSportView(id);
    if (!wynik.ok) {
      toast.error(wynik.message);
      return;
    }
    setSaved((s) => s.filter((v) => v.id !== id));
    wybierzWidok("all");
  }

  return (
    <div data-testid="web-sport" className="flex min-w-0 flex-col max-[799px]:hidden">
      <ModuleHeader
        title="Sport"
        webOnly
        webAction={
          <>
            <Button asChild>
              <Link href="/sport/szablony">Szablony</Link>
            </Button>
            <Button onClick={() => onMode("calendar")}>
              <CalendarDays size={16} aria-hidden="true" />
              Kalendarz
            </Button>
            {addMenu}
          </>
        }
      />

      {empty ? (
        <div className="box-border flex w-full flex-col gap-5 px-8 pt-[30px] pb-10">{empty}</div>
      ) : (
      <div className="box-border flex w-full flex-col gap-5 px-8 pt-[30px] pb-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-2xl font-semibold tracking-[-0.02em]">Sport</div>
            <p className="m-0 mt-1 text-[#52525b]">{sportSubline(items, today, rekordyMiesiaca.length)}</p>
          </div>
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
        </div>

        <section aria-label="Podsumowanie sportu" className="grid grid-cols-[304px_minmax(0,1fr)] overflow-hidden rounded-lg border border-border bg-white max-[1100px]:grid-cols-1">
          <div className="flex flex-col gap-3.5 border-r border-black/[.07] bg-brand-soft px-6 py-5 max-[1100px]:border-r-0 max-[1100px]:border-b">
            <GoalCard bare goals={cele} rangeLabel={zakresTygodnia} />
            {/* W makiecie prowadzi do NWSportCalendar; tu przełącza widok Sportu */}
            <a
              href="#kalendarz"
              onClick={(e) => {
                e.preventDefault();
                onMode("calendar");
              }}
              className="mt-auto text-[13px] text-brand-foreground underline underline-offset-[3px]"
            >
              Zobacz plan tygodnia
            </a>
          </div>
          <div className="flex min-w-0 flex-col">
            <SportStatsRow tiles stats={statystyki} />
            <div className="grid flex-1 grid-cols-2 max-[1100px]:grid-cols-1 [&>section+section]:border-l [&>section+section]:border-black/[.07] max-[1100px]:[&>section+section]:border-t max-[1100px]:[&>section+section]:border-l-0">
              <NextCard bare item={nastepny} today={today} meta={metaNastepnego} onStart={onStart} onReschedule={onReschedule} onSkip={onSkip} />
              <RecordsCard bare records={rekordyMiesiaca.slice(0, 3)} monthName={nazwaMiesiaca} onOpen={onOpenRecord} />
            </div>
          </div>
        </section>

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
              today={today}
              recordKeys={recordKeys}
              selected={selected}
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
              onSave={zapiszWidok}
              onDelete={(id) => void usunWidok(id)}
            />
          </Card>
        ) : (
          calendar(applyView(items, { ...filter, statuses: [], minEffort: 0, range: "all", onlyRecords: false, onlyNotes: false, scope: undefined }, ctx))
        )}
      </div>
      )}
    </div>
  );
}
