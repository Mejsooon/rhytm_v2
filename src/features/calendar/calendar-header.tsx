"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button as UiButton } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ModuleHeader } from "@/components/shell/module-header";
import { MONTHS, type IsoDate } from "@/components/controls/calendar-math";
import { openSearch } from "@/features/search/open-search";
import {
  isoWeekNumber,
  shiftDate,
  viewRange,
  type CalendarView,
} from "./view-range";

const VIEW_OPTIONS: { value: CalendarView; label: string }[] = [
  { value: "dzien", label: "Dzień" },
  { value: "tydzien", label: "Tydzień" },
  { value: "miesiac", label: "Miesiąc" },
];

const TABS: { value: CalendarView | "agenda"; label: string }[] = [
  ...VIEW_OPTIONS,
  { value: "agenda", label: "Agenda" },
];

const PERIOD: Record<CalendarView, string> = {
  dzien: "dzień",
  tydzien: "tydzień",
  miesiac: "miesiąc",
};

const BTN = "h-9 gap-1.5 rounded-[6px] px-4 shadow-[0_1px_2px_rgba(0,0,0,.05)] has-[>svg]:px-4";


function calendarHref(view: CalendarView | "agenda", date: IsoDate): string {
  return `/kalendarz?widok=${view}&data=${date}`;
}

export function CalendarHeader({
  view,
  agenda = false,
  date,
  today,
  weekStart,
  onNewBlock,
  showSport = true,
  showRenewals = true,
  showPages = true,
  onToggleSport = () => {},
  onToggleRenewals = () => {},
  onTogglePages = () => {},
}: {
  view: CalendarView;
  agenda?: boolean;
  date: IsoDate;
  today: IsoDate;
  weekStart: "mon" | "sun";
  onNewBlock?: () => void;
  showSport?: boolean;
  showRenewals?: boolean;
  showPages?: boolean;
  onToggleSport?: () => void;
  onToggleRenewals?: () => void;
  onTogglePages?: () => void;
}) {
  const [year, month] = date.split("-").map(Number);
  const monthName = MONTHS[month - 1];
  const monthTitle =
    monthName.charAt(0).toUpperCase() + monthName.slice(1);
  const activeTab = agenda ? "agenda" : view;
  // Agenda is a week: `view` is then "tydzien", so the title and arrows are as in the week view
  const previous = shiftDate(view, date, -1);
  const next = shiftDate(view, date, 1);

  // The ISO number comes from the middle of the week (in a week from Sunday, the Sunday belongs to the previous one)
  const weekDays = viewRange("tydzien", date, weekStart).days;
  const weekNumber = isoWeekNumber(weekDays[3]);

  const layerChip = (name: string, color: string, on: boolean, toggle: () => void, description?: string) => (
    <label title={description} className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[6px] border border-input bg-white pr-1.5 pl-2.5 text-[13px] font-medium text-foreground shadow-[0_1px_2px_rgba(0,0,0,.05)] max-[1500px]:gap-1.5 max-[1500px]:pl-2">
      <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: color }} />
      {name}
      <Switch
        aria-label={name}
        checked={on}
        onCheckedChange={toggle}
        size="sm"
        className="!h-4 !w-7 [&>span]:data-[state=checked]:translate-x-[13px] [&>span]:data-[state=unchecked]:translate-x-px"
      />
    </label>
  );

  return (
    <>
      <ModuleHeader
        ask={!agenda && view !== "miesiac"}
        title="Kalendarz"
        webAction={
          <>
            <UiButton
              variant="outline"
              className={`${BTN} border-input bg-white font-normal text-[#52525b] hover:bg-muted`}
              onClick={() => openSearch("cal")}
            >
              <Search size={15} aria-hidden="true" />
              Szukaj w kalendarzu
            </UiButton>
            <UiButton className={BTN} onClick={onNewBlock}>
              <Plus size={15} aria-hidden="true" />
              Dodaj blok
            </UiButton>
          </>
        }
      />
      {/* Up to 1500 px the gaps are smaller, so that the longest month and three layers fit in one row */}
      <header data-ask-keep="" className="flex flex-none flex-wrap items-center justify-between gap-3 px-7 pt-5 pb-3.5 max-[1500px]:gap-x-2">
        <div className="flex flex-wrap items-center gap-3 max-[1500px]:gap-x-2.5">
          <h2 className="m-0 text-[30px] leading-9 font-semibold tracking-[-0.035em] whitespace-nowrap">
            {`${monthTitle} ${year}`}
          </h2>
          <Badge variant="secondary" className="h-6 rounded-[4px] bg-[#f4f4f5] px-[9px] text-[#52525b] tabular-nums">
            {`tydz. ${weekNumber}`}
          </Badge>
          <div className="inline-flex overflow-hidden rounded-[6px] border border-input bg-white shadow-[0_1px_2px_rgba(0,0,0,.05)]">
            <UiButton asChild variant="ghost" className="h-8 rounded-none px-2.5 has-[>svg]:px-2.5">
              <Link href={calendarHref(activeTab, previous)} aria-label={`Poprzedni ${PERIOD[view]}`}>
                <ChevronLeft size={15} aria-hidden="true" />
              </Link>
            </UiButton>
            <UiButton asChild variant="ghost" className="h-8 rounded-none border-x border-input px-2.5">
              <Link href={calendarHref(activeTab, today)}>Dziś</Link>
            </UiButton>
            <UiButton asChild variant="ghost" className="h-8 rounded-none px-2.5 has-[>svg]:px-2.5">
              <Link href={calendarHref(activeTab, next)} aria-label={`Następny ${PERIOD[view]}`}>
                <ChevronRight size={15} aria-hidden="true" />
              </Link>
            </UiButton>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-[1500px]:gap-x-1.5">
          {layerChip("Treningi", "#c2410c", showSport, onToggleSport)}
          {layerChip("Odnowienia", "#71717a", showRenewals, onToggleRenewals)}
          {layerChip("Strony", "#2643a8", showPages, onTogglePages, "Daty z kolumn, które mają włączone „Pokaż w Kalendarzu”")}
          <Tabs value={activeTab}>
            <TabsList
              aria-label="Widok kalendarza"
              className="h-9 gap-0 overflow-hidden rounded-[6px] border border-input bg-white p-0 shadow-[0_1px_2px_rgba(0,0,0,.05)]"
            >
              {TABS.map((tab) => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  asChild
                  className="h-full rounded-none border-0 border-l border-input px-3 text-[#52525b] max-[1500px]:px-2.5 no-underline first:border-l-0 data-[state=active]:bg-black/[.06] data-[state=active]:text-foreground data-[state=active]:shadow-none"
                >
                  {/* No tab panels: aria-controls would point to a missing element */}
                  <Link
                    href={calendarHref(tab.value, date)}
                    aria-controls={undefined}
                    aria-current={tab.value === activeTab ? "page" : undefined}
                  >
                    {tab.label}
                  </Link>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      </header>
    </>
  );
}
