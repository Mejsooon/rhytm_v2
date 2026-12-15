"use client";

// Karta „05 Treningi” (CMSport .hist): zakładki, szukanie, filtry i sortowanie nad listą albo kalendarzem miesiąca.
// Obie pokazują miesiąc z adresu, a szukanie na liście obejmuje całą historię.
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";

import { MIESIACE } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { HistoryActions } from "./item-popover";
import type { IsoDate, SportClock, SportItem } from "./model";
import { MonthCalendar } from "./month-calendar";
import { sportRecords, type Dane } from "./overview-model";
import { SEG, SEG_ITEM, SportFilters, SportSort } from "./sport-filters";
import { SportTable } from "./sport-table";
import { BEZ_FILTRA, historyRows, type HistoryFilter } from "./sport-table-model";
import { jestWlasny, MIESIACE_W_PRZOD, ownSport, ownSports } from "./week-model";

// Najwięcej wierszy na liście (przy szukaniu w całej historii)
const LIMIT = 200;
const ZAKLADKI: { tab: HistoryFilter["tab"]; t: string }[] = [
  { tab: "all", t: "Wszystkie" },
  { tab: "run", t: "Bieg" },
  { tab: "gym", t: "Siłownia" },
  { tab: "other", t: "Inne sporty" },
];

export function SportHistory({
  items,
  dane,
  clock,
  month,
  mode,
  onMode,
  selectedKey,
  onSelect,
  busy,
  onAdd,
  ...akcje
}: HistoryActions & {
  items: SportItem[];
  dane: Dane;
  clock: SportClock;
  // Pokazywany miesiąc „RRRR-MM” (?miesiac=)
  month: string;
  mode: "list" | "calendar";
  onMode: (m: "list" | "calendar") => void;
  // Trening z otwartym dymkiem w kalendarzu
  selectedKey: string | null;
  onSelect: Dispatch<SetStateAction<string | null>>;
  busy: boolean;
  // „+” w dniu kalendarza
  onAdd: (kind: SportItem["kind"], date: IsoDate) => void;
}) {
  // „Twój sport” (bez biegu i siłowni w ustawieniach): zakładka na każdy śledzony sport, domyślnie pierwszy, i „Wszystkie”
  const wlasne = ownSports(dane.profile.tracked);
  const pierwszy = ownSport(dane.profile.tracked)?.name;
  const poczatek = useMemo<HistoryFilter>(() => ({ ...BEZ_FILTRA, tab: pierwszy ? `own:${pierwszy}` : "all" }), [pierwszy]);
  const [filter, setFilter] = useState(poczatek);
  const [zaznaczone, setZaznaczone] = useState<Set<string>>(new Set());
  // Zaznaczenie dotyczy widocznych wierszy: znika ze zmianą miesiąca, filtra i widoku
  const [miesiacZaznaczen, setMiesiacZaznaczen] = useState(month);
  if (miesiacZaznaczen !== month) {
    setMiesiacZaznaczen(month);
    setZaznaczone(new Set());
  }
  function zmien(f: HistoryFilter) {
    setFilter(f);
    setZaznaczone(new Set());
  }
  const wyczysc = () => zmien({ ...poczatek, sort: filter.sort });

  const rekordy = useMemo(() => new Set(sportRecords(items, dane).flatMap((r) => (r.itemKey ? [r.itemKey] : []))), [items, dane]);
  // Kalendarz pokazuje jeden miesiąc także przy szukaniu, więc tam liczy się tylko on
  const wiersze = (f: HistoryFilter) =>
    historyRows(items, f, month, rekordy, clock).filter((i) => mode === "list" || i.date.slice(0, 7) === month);
  const pasujace = wiersze(filter);
  const wszedzie = filter.query.trim() !== "";
  const zakladki: { tab: HistoryFilter["tab"]; t: string }[] =
    wlasne.length > 0
      ? [...wlasne.map((n) => ({ tab: `own:${n}` as const, t: n })), ...(items.some((i) => !jestWlasny(i, wlasne)) ? [{ tab: "all" as const, t: "Wszystkie" }] : [])]
      : ZAKLADKI;

  // Strzałki do sąsiednich miesięcy
  const [rok, mies] = month.split("-").map(Number);
  const poprzedni = mies === 1 ? `${rok - 1}-12` : `${rok}-${String(mies - 1).padStart(2, "0")}`;
  const nastepny = mies === 12 ? `${rok + 1}-01` : `${rok}-${String(mies + 1).padStart(2, "0")}`;
  const najdalszy = rok * 12 + mies - (Number(clock.today.slice(0, 4)) * 12 + Number(clock.today.slice(5, 7))) >= MIESIACE_W_PRZOD;
  const nazwaMiesiaca = `${MIESIACE[mies - 1]} ${rok}`;
  const nav = (
    <span className="inline-flex items-center gap-1">
      <Button asChild variant="ghost" size="icon-xs">
        <Link href={`/sport?miesiac=${poprzedni}`} scroll={false} aria-label="Poprzedni miesiąc">
          <ChevronLeft aria-hidden="true" className="size-3.5" />
        </Link>
      </Button>
      <Button asChild variant="ghost" size="xs">
        <Link href={`/sport?miesiac=${clock.today.slice(0, 7)}`} scroll={false}>
          Dziś
        </Link>
      </Button>
      {najdalszy ? (
        <Button variant="ghost" size="icon-xs" disabled aria-label="Następny miesiąc">
          <ChevronRight aria-hidden="true" className="size-3.5" />
        </Button>
      ) : (
        <Button asChild variant="ghost" size="icon-xs">
          <Link href={`/sport?miesiac=${nastepny}`} scroll={false} aria-label="Następny miesiąc">
            <ChevronRight aria-hidden="true" className="size-3.5" />
          </Link>
        </Button>
      )}
    </span>
  );

  return (
    <Tabs asChild className="gap-0" value={filter.tab} onValueChange={(v) => zmien({ ...filter, tab: v as HistoryFilter["tab"] })}>
      {/* tabIndex: cel fokusu po oknie niezrobionego, gdy treningu już nie ma */}
      <section
        aria-labelledby="sport-historia"
        tabIndex={-1}
        className="rounded-[12px] border border-black/[.07] bg-white shadow-xs outline-none focus-visible:shadow-focus"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0f0f2] px-4 py-3">
          <div className="flex flex-wrap items-center gap-3.5">
            <h2 id="sport-historia" className="kk m-0">
              :: 05 · <b>Treningi</b>
            </h2>
            <TabsList aria-label="Rodzaj treningu" className={cn(SEG, "gap-0 p-0 group-data-[orientation=horizontal]/tabs:h-[34px]")}>
              {zakladki.map(({ tab, t }) => (
                <TabsTrigger
                  key={tab}
                  value={tab}
                  className="h-full flex-none rounded-none border-0 border-l border-black/10 px-3 text-[13.5px] text-[#52525b] first:border-l-0 group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none focus-visible:ring-inset data-[state=active]:bg-black/[.06] data-[state=active]:text-[#18181b]"
                >
                  {t}
                  {/* Liczba bez filtrów: w miesiącu albo (na liście) w wynikach szukania */}
                  <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{wiersze({ ...BEZ_FILTRA, tab, query: filter.query }).length}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {/* Szukanie zwęża się, gdy „Sortuj: dystans” i licznik filtrów potrzebują miejsca */}
          <div className="flex flex-1 items-center justify-end gap-2">
            <label className="flex h-8 min-w-[110px] basis-[190px] items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
              <Search aria-hidden="true" className="size-3.5 flex-none" />
              <input
                type="text"
                aria-label="Szukaj treningów"
                placeholder="Szukaj…"
                value={filter.query}
                onChange={(e) => zmien({ ...filter, query: e.target.value })}
                className="w-full min-w-0 border-0 bg-transparent text-[13px] text-[#18181b] outline-none"
              />
            </label>
            <SportFilters
              filter={filter}
              onChange={zmien}
              onClear={wyczysc}
              count={(s) => wiersze({ ...BEZ_FILTRA, tab: filter.tab, query: filter.query, statuses: [s] }).length}
              resultCount={pasujace.length}
            />
            <SportSort sort={filter.sort} onChange={(sort) => setFilter({ ...filter, sort })} />
            <ToggleGroup
              type="single"
              aria-label="Widok"
              value={mode}
              onValueChange={(v) => {
                if (!v) return;
                setZaznaczone(new Set());
                onMode(v as "list" | "calendar");
              }}
              className={cn(SEG, "flex-none")}
            >
              <ToggleGroupItem value="list" className={SEG_ITEM}>
                Lista
              </ToggleGroupItem>
              <ToggleGroupItem value="calendar" className={SEG_ITEM}>
                Kalendarz
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        <TabsContent value={filter.tab} tabIndex={-1}>
          {mode === "list" ? (
            <SportTable
              items={pasujace.slice(0, LIMIT)}
              total={pasujace.length}
              dane={dane}
              clock={clock}
              recordKeys={rekordy}
              selected={zaznaczone}
              busy={busy}
              note={wszedzie ? "w całej historii" : `w historii · ${nazwaMiesiaca}`}
              nav={wszedzie ? null : nav}
              onSelect={setZaznaczone}
              onOpen={akcje.onOpen}
              onDelete={akcje.onDelete}
              onClear={wyczysc}
            />
          ) : (
            <>
              <div className="flex items-center gap-2.5 px-6 pt-2.5 font-mono text-[11px] leading-4 text-[#52525b]">
                {nazwaMiesiaca}
                {nav}
              </div>
              <MonthCalendar
                items={items}
                filter={filter}
                dane={dane}
                clock={clock}
                month={month}
                recordKeys={rekordy}
                selectedKey={selectedKey}
                onSelect={onSelect}
                busy={busy}
                onAdd={onAdd}
                {...akcje}
              />
              <div className="flex flex-wrap justify-between gap-2 border-t border-[#f0f0f2] px-4 py-2.5 font-mono text-[11px] leading-4 text-[#52525b]">
                <span className="inline-flex gap-3.5">
                  {[
                    ["zrobiony", "border-[#f3c6a8] bg-[#fff1e8]"],
                    ["zaplanowany", "border-dashed border-[#c2410c]"],
                    ["niezrobiony", "border-dashed border-[#d4d4d8]"],
                  ].map(([nazwa, klasa]) => (
                    <span key={nazwa} className="inline-flex items-center gap-1.5">
                      <i aria-hidden="true" className={cn("h-2.5 w-3 rounded-[3px] border", klasa)} />
                      {nazwa}
                    </span>
                  ))}
                </span>
                <span>{wlasne.length > 0 ? `Kolumna „Tydzień” liczy sesje: ${wlasne.join(", ")}.` : "Kolumna „Tydzień” sumuje kilometry biegu."}</span>
              </div>
            </>
          )}
        </TabsContent>
      </section>
    </Tabs>
  );
}
