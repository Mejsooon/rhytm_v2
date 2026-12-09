"use client";

// Ekran „Sport” na komputerze (CMSport): pasek górny (okruszki, „Szukaj treningów”, „Szablony”, „Dodaj trening”),
// nagłówek z plakietką celu, siatka: główna kolumna (karta „Cel tygodnia”, 4 karty liczb) i prawa kolumna
// (≥ 1100 px; niżej jedna kolumna), pod spodem zakładki rodzaju i tabela albo kalendarz.
// Okna i akcje (start, pominięcie, termin, usuwanie) dostaje od SportView.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { MotionConfig, useReducedMotion } from "motion/react";
import { ArrowRight, FileText, Search } from "lucide-react";
import { toast } from "sonner";

import { Card, Segment } from "@/components/controls";
import { Button } from "@/components/controls";
import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { Badge } from "@/components/ui/badge";
import { Button as UiButton } from "@/components/ui/button";
import { ModuleHeader } from "@/components/shell/module-header";
import { minutesNow } from "@/features/calendar/load-calendar";
import { openSearch } from "@/features/search/open-search";
import { cn } from "@/lib/utils";
import { plPlural, formatKm, type SportItem } from "./model";
import { sportRecords, type Dane, type Rekord } from "./overview-model";
import { NextCard, RecordsCard } from "./sport-cards";
import { SportFilterMenu, SportSearch, SportSortMenu } from "./sport-filters";
import { SportKpis } from "./sport-kpis";
import { SportTable } from "./sport-table";
import { SportWeekAxis } from "./sport-week-axis";
import {
  applyView,
  BUILTIN_VIEWS,
  dzienKropka,
  kpiMonth,
  nextTraining,
  ownSport,
  ownSportItems,
  webSubline,
  weekAxis,
  weekGoal,
  type SportStatus,
  type SportViewFilter,
} from "./sport-table-model";

const RODZAJE: { id: SportViewFilter["kind"]; label: string }[] = [
  { id: "all", label: "Wszystkie" },
  { id: "run", label: "Bieg" },
  { id: "gym", label: "Siłownia" },
  { id: "other", label: "Inny sport" },
  { id: "planned", label: "Zaplanowane" },
];

const BAZA: SportViewFilter = BUILTIN_VIEWS[0].filter;
const STATUSY: SportStatus[] = ["planned", "in_progress", "done", "skipped"];

// .btn z makiety (34 px, obrys #e4e4e7) na shadcn Button, jak w pasku Kalendarza
const BTN = "h-[34px] gap-1.5 rounded-[8px] px-3 shadow-none has-[>svg]:px-3";

export function SportWeb({
  items,
  dane,
  today,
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
  onResult,
  empty = null,
}: {
  items: SportItem[];
  dane: Dane;
  today: IsoDate;
  mode: "list" | "calendar";
  onMode: (m: "list" | "calendar") => void;
  // Menu „Dodaj trening” (SportAddMenu) z klasą przycisku paska górnego
  addMenu: (triggerClassName: string) => ReactNode;
  // Kalendarz miesiąca dostaje elementy po filtrze rodzaju i szukaniu
  calendar: (visible: SportItem[]) => ReactNode;
  onOpen: (i: SportItem) => void;
  onStart: (i: SportItem) => void;
  onSkip: (i: SportItem) => void;
  onReschedule: (i: SportItem) => void;
  onDelete: (i: SportItem) => void;
  onOpenRecord: (r: Rekord) => void;
  // Klik trwającego treningu w karcie celu: „Zapisz wynik”
  onResult: (i: SportItem) => void;
  // Nowe konto: stan pusty zamiast metryk, kart i tabeli
  empty?: ReactNode;
}) {
  const [filter, setFilter] = useState<SportViewFilter>(BAZA);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const bezRuchu = useReducedMotion();

  // Minuty doby „teraz” w strefie profilu; liczone po hydratacji (serwer i pierwszy render: -1 = nic nie trwa
  // z samego zegara), potem co minutę
  const strefa = dane.profile.timezone;
  const [nowMin, setNowMin] = useState(-1);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- zegar ustawiany dopiero po hydratacji
    setNowMin(minutesNow(strefa));
    const t = window.setInterval(() => setNowMin(minutesNow(strefa)), 60_000);
    return () => window.clearInterval(t);
  }, [strefa]);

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

  // „Twój sport” (jeden włączony sport poza biegiem i siłownią): cel, oś i karty liczą tylko jego wpisy
  const wlasny = ownSport(dane.profile.tracked);
  const moje = ownSportItems(items, wlasny);
  const cel = weekGoal(moje, dane, today, nowMin, wlasny === null ? null : { name: wlasny, goal: dane.profile.tracked?.[wlasny]?.goal ?? null });
  const os = weekAxis(moje, dane, today, nowMin, wlasny !== null);
  const kpi = kpiMonth(moje, dane, today, wlasny);

  // Tymczasowo (do zadania 4) w prawej kolumnie: dotychczasowe karty „Następny trening” i „Rekordy”
  const nazwaMiesiaca = MIESIACE[Number(miesiac.slice(5, 7)) - 1];
  const nastepny = nextTraining(items, today);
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

  // Zmiana filtra, szukania albo sortowania czyści zaznaczenie wierszy
  function zmien(f: SportViewFilter) {
    setFilter(f);
    setSelected(new Set());
  }

  return (
    <MotionConfig skipAnimations={bezRuchu === true}>
    <div data-testid="web-sport" className="flex min-w-0 flex-col max-[799px]:hidden">
      {/* Pasek górny (.top z CMSport): okruszki, „Szukaj treningów” (⌘K z zakresem Sport), „Szablony”, „Dodaj trening” */}
      <ModuleHeader
        title="Sport"
        webOnly
        webAction={
          <>
            <UiButton
              variant="outline"
              className={`${BTN} border-input bg-white font-normal text-[#52525b] hover:bg-muted`}
              onClick={() => openSearch("sport")}
            >
              <Search size={15} aria-hidden="true" />
              Szukaj treningów
              <kbd className="rounded-[4px] border border-input bg-[#fafafa] px-[5px] font-sans text-[11px] leading-4 text-muted-foreground">
                Ctrl K
              </kbd>
            </UiButton>
            <UiButton asChild variant="outline" className={`${BTN} border-input bg-white hover:bg-muted`}>
              <Link href="/sport/szablony">
                <FileText size={15} aria-hidden="true" />
                Szablony
              </Link>
            </UiButton>
            {addMenu(BTN)}
          </>
        }
      />

      {empty ? (
        <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">{empty}</div>
      ) : (
      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        {/* Nagłówek (.hd): „Sport”, podtytuł miesiąca, plakietka celu i „Plan w Kalendarzu →” */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="m-0 text-[28px] leading-[34px] font-semibold tracking-[-0.02em]">Sport</h2>
            <p className="m-0 mt-1 text-sm text-muted-foreground tabular-nums">{webSubline(items, today, rekordyMiesiaca.length, wlasny)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {cel.headBadge && (
              <Badge
                className={cn(
                  "h-6 gap-1.5 rounded-full border-0 px-[9px] text-xs font-medium",
                  cel.headBadge.startsWith("Brakuje") ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#ecf5ee] text-[#2f5239]",
                )}
              >
                <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                {cel.headBadge}
              </Badge>
            )}
            <UiButton asChild variant="outline" className="h-[30px] gap-1.5 rounded-[8px] border-input bg-white px-2.5 text-[13px] shadow-none has-[>svg]:px-2.5 hover:bg-muted">
              <Link href={`/kalendarz?widok=tydzien&data=${today}`}>
                Plan w Kalendarzu
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </UiButton>
          </div>
        </div>

        {/* Siatka (.grid): główna kolumna i prawa 360 px; poniżej 1100 px jedna kolumna */}
        <div className="grid grid-cols-[minmax(0,1fr)_360px] items-start gap-5 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-5">
            <SportWeekAxis
              goal={cel}
              days={os}
              own={wlasny !== null}
              onRunning={(t) => {
                const i = items.find((x) => x.key === t.key);
                if (i) onResult(i);
              }}
              onOther={(t) => {
                const i = items.find((x) => x.key === t.key);
                if (i) toast(`„${i.title}” · ${dzienKropka(i.date)}`);
              }}
            />
            <SportKpis cards={kpi} />
            {/* Zadanie 4: wiersz wykresów „Czas wg sportu” i „Tempo biegu” (albo karta „Twój sport”) */}
          </div>
          {/* Zadanie 4: prawa kolumna „Teraz” / „Następny trening”, „Nadchodzące”, „Rekordy”.
              Do tego czasu dotychczasowe karty, żeby akcje (start, termin, pominięcie, rekordy) zostały. */}
          <aside aria-label="Plan i rekordy" className="flex min-w-0 flex-col gap-5">
            <NextCard item={nastepny} today={today} meta={metaNastepnego} onStart={onStart} onReschedule={onReschedule} onSkip={onSkip} />
            <RecordsCard records={rekordyMiesiaca.slice(0, 3)} monthName={nazwaMiesiaca} onOpen={onOpenRecord} />
          </aside>
        </div>

        {/* Zadanie 5: tabela „Treningi” z zakładkami, filtrami i Lista / Kalendarz w jednej karcie */}
        <div className="flex flex-wrap items-center justify-end gap-2">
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
          </Card>
        ) : (
          calendar(applyView(items, { ...filter, statuses: [], minEffort: 0, range: "all", onlyRecords: false, onlyNotes: false, scope: undefined }, ctx))
        )}
      </div>
      )}
    </div>
    </MotionConfig>
  );
}
