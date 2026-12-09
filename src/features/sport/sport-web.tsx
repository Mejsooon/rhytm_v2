"use client";

// Ekran „Sport” na komputerze (CMSport): pasek górny (okruszki, „Szukaj treningów”, „Szablony”, „Dodaj trening”),
// nagłówek z plakietką celu, siatka: główna kolumna (karta „Cel tygodnia”, 4 karty liczb, wykresy albo karta
// „Twój sport”) i prawa (Teraz / Następny trening, Nadchodzące, Rekordy; ≥ 1100 px, niżej jedna kolumna); pod spodem karta „Treningi”
// (zakładki rodzaju, szukanie, filtry, sortowanie, tabela albo kalendarz miesiąca).
// Okna i akcje (start, pominięcie, termin, usuwanie) dostaje od SportView.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { MotionConfig, useReducedMotion } from "motion/react";
import { ArrowRight, ChevronLeft, ChevronRight, FileText, Search } from "lucide-react";
import { toast } from "sonner";

import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { Badge } from "@/components/ui/badge";
import { Button as UiButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ModuleHeader } from "@/components/shell/module-header";
import { minutesNow } from "@/features/calendar/load-calendar";
import { openSearch } from "@/features/search/open-search";
import { cn } from "@/lib/utils";
import type { SportItem } from "./model";
import { sportRecords, type Dane, type Rekord } from "./overview-model";
import { OwnSportCard, SportCharts } from "./sport-charts";
import { BTN_S, SportFilterPopover, SportSortMenu } from "./sport-filters";
import { SportKpis } from "./sport-kpis";
import { SportSide } from "./sport-side";
import { SportTable } from "./sport-table";
import { SportWeekAxis } from "./sport-week-axis";
import {
  applyView,
  BUILTIN_VIEWS,
  dzienKropka,
  kpiMonth,
  ownSport,
  ownSportItems,
  ownTiles,
  sportStatus,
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
  { id: "other", label: "Inne sporty" },
];

const BAZA: SportViewFilter = BUILTIN_VIEWS[0].filter;

// .btn z makiety (34 px, obrys #e4e4e7) na shadcn Button, jak w pasku Kalendarza
const BTN = "h-[34px] gap-1.5 rounded-[8px] px-3 shadow-none has-[>svg]:px-3";

export function SportWeb({
  items,
  dane,
  today,
  month,
  mode,
  onMode,
  addMenu,
  calendar,
  onOpen,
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
  // Miesiąc kalendarza (?miesiac) do ‹ Dziś ›
  month: string;
  mode: "list" | "calendar";
  onMode: (m: "list" | "calendar") => void;
  // Menu „Dodaj trening” (SportAddMenu) z klasą przycisku paska górnego
  addMenu: (triggerClassName: string) => ReactNode;
  // Kalendarz miesiąca dostaje treningi po zakładce i szukaniu (z planami), zegar i rekordy
  calendar: (p: { items: SportItem[]; nowMin: number; recordKeys: Set<string> }) => ReactNode;
  onOpen: (i: SportItem) => void;
  onSkip: (i: SportItem) => void;
  onReschedule: (i: SportItem) => void;
  // Usunięcie z „Cofnij” (jeden wiersz albo zaznaczone)
  onDelete: (items: SportItem[]) => void;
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

  // „Twój sport” (jeden włączony sport poza biegiem i siłownią): cel, oś i karty liczą tylko jego wpisy
  const wlasny = ownSport(dane.profile.tracked);
  const moje = ownSportItems(items, wlasny);
  const cel = weekGoal(moje, dane, today, nowMin, wlasny === null ? null : { name: wlasny, goal: dane.profile.tracked?.[wlasny]?.goal ?? null });
  const os = weekAxis(moje, dane, today, nowMin, wlasny !== null);
  const kpi = kpiMonth(moje, dane, today, wlasny);

  const nazwaMiesiaca = MIESIACE[Number(miesiac.slice(5, 7)) - 1];
  // Nazwa „Twojego sportu” z wpisów (wielkość liter jak w danych), bez wpisów z ustawień
  const nazwaWlasnego = wlasny === null ? "" : (moje[0]?.title ?? `${wlasny.charAt(0).toUpperCase()}${wlasny.slice(1)}`);

  // Tabela: bez planów (trwające z zegarem zostają); „Twój sport” pokazuje tylko swoje wpisy
  const zrodlo = wlasny === null ? items : moje;
  const stan = (i: SportItem) => sportStatus(i, today, nowMin);
  const historia = zrodlo.filter((i) => stan(i) !== "planned");
  const wZakladce = (i: SportItem) => filter.kind === "all" || i.kind === filter.kind;
  // Stan z popovera; „Zrobione” obejmuje „Trwa”
  const wiersze = applyView(historia, { ...filter, statuses: [] }, ctx).filter(
    (i) => filter.statuses.length === 0 || filter.statuses.includes(stan(i)) || (stan(i) === "in_progress" && filter.statuses.includes("done")),
  );
  const wStanie = (s: SportStatus) => historia.filter((i) => wZakladce(i) && stan(i) === s).length;
  const zakladki = (wlasny === null ? RODZAJE : [{ id: "all" as const, label: nazwaWlasnego }]).map((r) => ({
    ...r,
    n: historia.filter((i) => r.id === "all" || i.kind === r.id).length,
  }));
  // Stopka: miesiąc, gdy wszystkie wiersze są z jednego
  const miesiaceWierszy = new Set(wiersze.map((i) => i.date.slice(0, 7)));
  const [rokWierszy, miesiacWierszy] = (wiersze[0]?.date ?? "").split("-").map(Number);
  const stopka = miesiaceWierszy.size === 1 ? ` · ${MIESIACE[miesiacWierszy - 1]} ${rokWierszy}` : "";

  // Sąsiednie miesiące kalendarza dla ‹ ›
  const [rok, mies] = month.split("-").map(Number);
  const poprzedni = mies === 1 ? `${rok - 1}-12` : `${rok}-${String(mies - 1).padStart(2, "0")}`;
  const nastepny = mies === 12 ? `${rok + 1}-01` : `${rok}-${String(mies + 1).padStart(2, "0")}`;

  // Zmiana filtra, szukania albo sortowania czyści zaznaczenie wierszy
  function zmien(f: SportViewFilter) {
    setFilter(f);
    setSelected(new Set());
  }
  // „Wyczyść”: filtry, szukanie i zakładka (sortowanie zostaje)
  const wyczysc = () => zmien({ ...BAZA, sort: filter.sort });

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
            {wlasny === null ? (
              <SportCharts items={items} month={miesiac} monthName={nazwaMiesiaca} />
            ) : (
              <OwnSportCard name={nazwaWlasnego} color={moje[0]?.color} tiles={ownTiles(moje, today)} />
            )}
          </div>
          <SportSide
            items={moje}
            dane={dane}
            today={today}
            nowMin={nowMin}
            running={cel.running}
            own={wlasny !== null}
            monthName={nazwaMiesiaca}
            records={rekordyMiesiaca.filter((r) => wlasny === null || moje.some((i) => i.key === r.itemKey)).slice(0, 3)}
            onResult={onResult}
            onReschedule={onReschedule}
            onSkip={onSkip}
            onOpenRecord={onOpenRecord}
          />
        </div>

        {/* Karta „Treningi” (.hist): zakładki rodzaju, szukanie, „Filtry”, „Sortuj”, Lista / Kalendarz; pod spodem tabela albo kalendarz */}
        <Card role="region" aria-labelledby="treningi-t" className="gap-0 overflow-visible rounded-[14px] border-[#ececef] bg-white py-0 shadow-[0_1px_2px_rgba(16,24,40,.04)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0f0f2] px-4 py-3.5">
            <div className="flex flex-wrap items-center gap-3.5">
              <h2 id="treningi-t" className="m-0 text-[15px] font-semibold">
                Treningi
              </h2>
              <Tabs value={filter.kind} onValueChange={(v) => zmien({ ...filter, kind: v as SportViewFilter["kind"] })}>
                <TabsList aria-label="Rodzaj treningu" className="h-auto gap-0.5 rounded-[9px] bg-[#f0f0f2] p-[3px]">
                  {zakladki.map((z) => (
                    <TabsTrigger
                      key={z.id}
                      value={z.id}
                      className="h-7 flex-none gap-1.5 rounded-[7px] border-0 px-2.5 text-sm font-medium text-[#52525b] data-[state=active]:text-[#18181b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]"
                    >
                      {z.label}
                      <span className="text-[11px] font-normal text-[#a1a1aa] tabular-nums">{z.n}</span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex h-[30px] w-[190px] items-center gap-1.5 rounded-[8px] border border-[#e4e4e7] bg-white px-2.5 text-[#71717a] focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
                <Search size={14} aria-hidden="true" className="flex-none" />
                <input
                  type="text"
                  aria-label="Szukaj treningów"
                  placeholder="Szukaj…"
                  value={filter.query}
                  onChange={(e) => zmien({ ...filter, query: e.target.value })}
                  className="w-full min-w-0 border-0 bg-transparent text-[13px] text-foreground outline-none"
                />
              </label>
              <SportFilterPopover
                filter={filter}
                onChange={zmien}
                onClear={wyczysc}
                counts={{ done: wStanie("done"), skipped: wStanie("skipped"), in_progress: wStanie("in_progress") }}
                resultCount={wiersze.length}
              />
              <SportSortMenu sort={filter.sort} onChange={(sort) => zmien({ ...filter, sort })} />
              {/* Kalendarz: ‹ Dziś › miesiąca (adres ?miesiac), makieta nie ma nawigacji */}
              {mode === "calendar" && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-xs text-[#52525b] tabular-nums">{`${MIESIACE[mies - 1]} ${rok}`}</span>
                  <span className="inline-flex">
                    <UiButton asChild variant="outline" className={cn(BTN_S, "w-[30px] rounded-r-none px-0 has-[>svg]:px-0")}>
                      <Link href={`/sport?miesiac=${poprzedni}`} aria-label="Poprzedni">
                        <ChevronLeft size={14} aria-hidden="true" />
                      </Link>
                    </UiButton>
                    <UiButton asChild variant="outline" className={cn(BTN_S, "-ml-px rounded-none")}>
                      <Link href={`/sport?miesiac=${today.slice(0, 7)}`}>Dziś</Link>
                    </UiButton>
                    <UiButton asChild variant="outline" className={cn(BTN_S, "-ml-px w-[30px] rounded-l-none px-0 has-[>svg]:px-0")}>
                      <Link href={`/sport?miesiac=${nastepny}`} aria-label="Następny">
                        <ChevronRight size={14} aria-hidden="true" />
                      </Link>
                    </UiButton>
                  </span>
                </span>
              )}
              <ToggleGroup
                type="single"
                aria-label="Widok"
                value={mode}
                onValueChange={(v) => {
                  if (!v) return;
                  setSelected(new Set());
                  onMode(v as "list" | "calendar");
                }}
                className="gap-0.5 rounded-[9px] bg-[#f0f0f2] p-[3px]"
              >
                {(
                  [
                    ["list", "Lista"],
                    ["calendar", "Kalendarz"],
                  ] as const
                ).map(([v, t]) => (
                  <ToggleGroupItem
                    key={v}
                    value={v}
                    className="h-7 rounded-[7px] px-3 text-sm font-medium text-[#52525b] data-[spacing=0]:rounded-[7px] data-[state=on]:bg-white data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_2px_rgba(0,0,0,.08)]"
                  >
                    {t}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          </div>

          {mode === "list" ? (
            <SportTable
              items={wiersze}
              dane={dane}
              today={today}
              nowMin={nowMin}
              recordKeys={recordKeys}
              footer={stopka}
              selected={selected}
              onSelect={setSelected}
              onOpen={onOpen}
              onDelete={onDelete}
              onClear={wyczysc}
            />
          ) : (
            calendar({
              items: applyView(zrodlo, { ...BAZA, kind: filter.kind, query: filter.query }, ctx),
              nowMin,
              recordKeys,
            })
          )}
        </Card>
      </div>
      )}
    </div>
    </MotionConfig>
  );
}
