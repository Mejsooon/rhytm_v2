"use client";

// The list and the calendar show the month from the address, and search in the list covers the whole history
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";

import { MONTHS } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { HistoryActions } from "./item-popover";
import type { IsoDate, SportClock, SportItem } from "./model";
import { MonthCalendar } from "./month-calendar";
import { sportRecords, type SportDetails } from "./overview-model";
import { SEG, SEG_ITEM, SportFilters, SportSort } from "./sport-filters";
import { SportTable } from "./sport-table";
import { NO_FILTER, historyRows, type HistoryFilter } from "./sport-table-model";
import { isOwn, MONTHS_AHEAD, ownSport, ownSports } from "./week-model";

// Most rows on the list (when searching the whole history)
const LIMIT = 200;
const TABS: { tab: HistoryFilter["tab"]; t: string }[] = [
  { tab: "all", t: "Wszystkie" },
  { tab: "run", t: "Bieg" },
  { tab: "gym", t: "Siłownia" },
  { tab: "other", t: "Inne sporty" },
];

export function SportHistory({
  num,
  items,
  details,
  clock,
  month,
  mode,
  onMode,
  selectedKey,
  onSelect,
  busy,
  onAdd,
  ...actions
}: HistoryActions & {
  // Number of the section on the screen
  num: string;
  items: SportItem[];
  details: SportDetails;
  clock: SportClock;
  // Shown month "YYYY-MM" (`?miesiac=`)
  month: string;
  mode: "list" | "calendar";
  onMode: (m: "list" | "calendar") => void;
  selectedKey: string | null;
  onSelect: Dispatch<SetStateAction<string | null>>;
  busy: boolean;
  onAdd: (kind: SportItem["kind"], date: IsoDate) => void;
}) {
  // Own sport (without running and gym in the settings): a tab for each tracked sport, the first by default, and
  // "Wszystkie"
  const ownList = ownSports(details.profile.tracked);
  const firstOwn = ownSport(details.profile.tracked)?.name;
  const initialFilter = useMemo<HistoryFilter>(() => ({ ...NO_FILTER, tab: firstOwn ? `own:${firstOwn}` : "all" }), [firstOwn]);
  const [filter, setFilter] = useState(initialFilter);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // The selection concerns visible rows: it disappears with a change of month, filter and view
  const [selectionMonth, setSelectionMonth] = useState(month);
  if (selectionMonth !== month) {
    setSelectionMonth(month);
    setSelected(new Set());
  }
  function change(f: HistoryFilter) {
    setFilter(f);
    setSelected(new Set());
  }
  const clear = () => change({ ...initialFilter, sort: filter.sort });

  const records = useMemo(() => new Set(sportRecords(items, details).flatMap((r) => (r.itemKey ? [r.itemKey] : []))), [items, details]);
  // The calendar shows one month also while searching, so only that month counts there
  const rowsFor = (f: HistoryFilter) =>
    historyRows(items, f, month, records, clock).filter((i) => mode === "list" || i.date.slice(0, 7) === month);
  const matching = rowsFor(filter);
  const everywhere = filter.query.trim() !== "";
  const tabs: { tab: HistoryFilter["tab"]; t: string }[] =
    ownList.length > 0
      ? [...ownList.map((n) => ({ tab: `own:${n}` as const, t: n })), ...(items.some((i) => !isOwn(i, ownList)) ? [{ tab: "all" as const, t: "Wszystkie" }] : [])]
      : TABS;

  const [year, monthNo] = month.split("-").map(Number);
  const previousMonth = monthNo === 1 ? `${year - 1}-12` : `${year}-${String(monthNo - 1).padStart(2, "0")}`;
  const nextMonth = monthNo === 12 ? `${year + 1}-01` : `${year}-${String(monthNo + 1).padStart(2, "0")}`;
  const isFarthest = year * 12 + monthNo - (Number(clock.today.slice(0, 4)) * 12 + Number(clock.today.slice(5, 7))) >= MONTHS_AHEAD;
  const monthName = `${MONTHS[monthNo - 1]} ${year}`;
  const nav = (
    <span className="inline-flex items-center gap-1">
      <Button asChild variant="ghost" size="icon-xs">
        <Link href={`/sport?miesiac=${previousMonth}`} scroll={false} aria-label="Poprzedni miesiąc">
          <ChevronLeft aria-hidden="true" className="size-3.5" />
        </Link>
      </Button>
      <Button asChild variant="ghost" size="xs">
        <Link href={`/sport?miesiac=${clock.today.slice(0, 7)}`} scroll={false}>
          Dziś
        </Link>
      </Button>
      {isFarthest ? (
        <Button variant="ghost" size="icon-xs" disabled aria-label="Następny miesiąc">
          <ChevronRight aria-hidden="true" className="size-3.5" />
        </Button>
      ) : (
        <Button asChild variant="ghost" size="icon-xs">
          <Link href={`/sport?miesiac=${nextMonth}`} scroll={false} aria-label="Następny miesiąc">
            <ChevronRight aria-hidden="true" className="size-3.5" />
          </Link>
        </Button>
      )}
    </span>
  );

  return (
    <Tabs asChild className="gap-0" value={filter.tab} onValueChange={(v) => change({ ...filter, tab: v as HistoryFilter["tab"] })}>
      {/* tabIndex: focus target after the missed dialog when the workout is gone */}
      <section
        aria-labelledby="sport-history"
        tabIndex={-1}
        className="rounded-[12px] border border-black/[.07] bg-white shadow-xs outline-none focus-visible:shadow-focus"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0f0f2] px-4 py-3">
          <div className="flex flex-wrap items-center gap-3.5">
            <h2 id="sport-history" className="kk-13 m-0">
              :: {num} · <b>Treningi</b>
            </h2>
            <TabsList aria-label="Rodzaj treningu" className={cn(SEG, "gap-0 p-0 group-data-[orientation=horizontal]/tabs:h-[34px]")}>
              {tabs.map(({ tab, t }) => (
                <TabsTrigger
                  key={tab}
                  value={tab}
                  className="h-full flex-none rounded-none border-0 border-l border-black/10 px-3 text-[13.5px] text-[#52525b] first:border-l-0 group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none focus-visible:ring-inset data-[state=active]:bg-black/[.06] data-[state=active]:text-[#18181b]"
                >
                  {t}
                  {/* Number without filters: in the month or (on the list) in the search results */}
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">{rowsFor({ ...NO_FILTER, tab, query: filter.query }).length}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {/* The search narrows when the sorting and the filter counter need space */}
          <div className="flex flex-1 items-center justify-end gap-2">
            <label className="flex h-8 min-w-[110px] basis-[190px] items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
              <Search aria-hidden="true" className="size-3.5 flex-none" />
              <input
                type="text"
                aria-label="Szukaj treningów"
                placeholder="Szukaj…"
                value={filter.query}
                onChange={(e) => change({ ...filter, query: e.target.value })}
                className="w-full min-w-0 border-0 bg-transparent text-[13px] text-[#18181b] outline-none"
              />
            </label>
            <SportFilters
              filter={filter}
              onChange={change}
              onClear={clear}
              count={(s) => rowsFor({ ...NO_FILTER, tab: filter.tab, query: filter.query, statuses: [s] }).length}
              resultCount={matching.length}
            />
            <SportSort sort={filter.sort} onChange={(sort) => setFilter({ ...filter, sort })} />
            <ToggleGroup
              type="single"
              aria-label="Widok"
              value={mode}
              onValueChange={(v) => {
                if (!v) return;
                setSelected(new Set());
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
              items={matching.slice(0, LIMIT)}
              total={matching.length}
              details={details}
              clock={clock}
              recordKeys={records}
              selected={selected}
              busy={busy}
              note={everywhere ? "w całej historii" : `w historii · ${monthName}`}
              nav={everywhere ? null : nav}
              onSelect={setSelected}
              onOpen={actions.onOpen}
              onDelete={actions.onDelete}
              onClear={clear}
            />
          ) : (
            <>
              <div className="flex items-center gap-2.5 px-6 pt-2.5 font-mono text-xs leading-4 text-[#52525b]">
                {monthName}
                {nav}
              </div>
              <MonthCalendar
                items={items}
                filter={filter}
                data={details}
                clock={clock}
                month={month}
                recordKeys={records}
                selectedKey={selectedKey}
                onSelect={onSelect}
                busy={busy}
                onAdd={onAdd}
                {...actions}
              />
              <div className="flex flex-wrap justify-between gap-2 border-t border-[#f0f0f2] px-4 py-2.5 font-mono text-xs leading-4 text-[#52525b]">
                <span className="inline-flex gap-3.5">
                  {[
                    ["zrobiony", "border-[#f3c6a8] bg-[#fff1e8]"],
                    ["zaplanowany", "border-dashed border-[#c2410c]"],
                    ["niezrobiony", "border-dashed border-[#d4d4d8]"],
                  ].map(([name, className]) => (
                    <span key={name} className="inline-flex items-center gap-1.5">
                      <i aria-hidden="true" className={cn("h-2.5 w-3 rounded-[3px] border", className)} />
                      {name}
                    </span>
                  ))}
                </span>
                <span>{ownList.length > 0 ? `Kolumna „Tydzień” liczy sesje: ${ownList.join(", ")}.` : "Kolumna „Tydzień” sumuje kilometry biegu."}</span>
              </div>
            </>
          )}
        </TabsContent>
      </section>
    </Tabs>
  );
}
