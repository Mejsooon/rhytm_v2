"use client";

// Nagłówek kalendarza.
// CMCalendar.dc.html: pasek górny z okruszkami, „Szukaj w kalendarzu” (okno ⌘K z zakresem
// „Kalendarz”) i „Dodaj blok”; pod nim wiersz: „Listopad 2026” + „tydz. N”, grupa ‹ Dziś ›, chipy warstw
// „Treningi” / „Odnowienia” ze Switch i Tabs Dzień / Tydzień / Miesiąc / Agenda (linki z `?widok=`).
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button as UiButton } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ModuleHeader } from "@/components/shell/module-header";
import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { openSearch } from "@/features/search/open-search";
import {
  addDays,
  isoWeekNumber,
  shiftDate,
  viewRange,
  type CalendarView,
} from "./view-range";

const OPCJE_WIDOKU: { value: CalendarView; label: string }[] = [
  { value: "dzien", label: "Dzień" },
  { value: "tydzien", label: "Tydzień" },
  { value: "miesiac", label: "Miesiąc" },
];

// Zakładki webu; Agenda ma własny adres (`?widok=agenda`)
const ZAKLADKI: { value: CalendarView | "agenda"; label: string }[] = [
  ...OPCJE_WIDOKU,
  { value: "agenda", label: "Agenda" },
];

const OKRES: Record<CalendarView, string> = {
  dzien: "dzień",
  tydzien: "tydzień",
  miesiac: "miesiąc",
};

// .btn z Rhytm Data Design (36 px, obrys rgba(0,0,0,.1), promień 6 px, cień 0 1px 2px)
const BTN = "h-9 gap-1.5 rounded-[6px] px-4 shadow-[0_1px_2px_rgba(0,0,0,.05)] has-[>svg]:px-4";

const MIESIACE_SKROT = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

function adres(view: CalendarView | "agenda", date: IsoDate): string {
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
  onToggleSport = () => {},
  onToggleRenewals = () => {},
}: {
  view: CalendarView;
  // Web: zakładka „Agenda” (`?widok=agenda`): tytuł to zakres 14 dni, strzałki przesuwają o 14 dni
  agenda?: boolean;
  date: IsoDate;
  today: IsoDate;
  weekStart: "mon" | "sun";
  onNewBlock?: () => void;
  // Warstwy web (chipy ze Switch): treningi ze Sportu i odnowienia z Subskrypcji
  showSport?: boolean;
  showRenewals?: boolean;
  onToggleSport?: () => void;
  onToggleRenewals?: () => void;
}) {
  const [rok, miesiac] = date.split("-").map(Number);
  const nazwaMiesiaca = MIESIACE[miesiac - 1];
  const miesiacWielka =
    nazwaMiesiaca.charAt(0).toUpperCase() + nazwaMiesiaca.slice(1);
  const zakladka = agenda ? "agenda" : view;
  // Agenda: tytuł to zakres 14 dni („17 lis – 30 lis 2026”, rok przy pierwszej dacie tylko na przełomie lat),
  // strzałki przesuwają o 14 dni
  const koniecAgendy = addDays(date, 13);
  const [rokKonca, mKonca, dKonca] = koniecAgendy.split("-").map(Number);
  const tytulAgendy = `${Number(date.slice(8))} ${MIESIACE_SKROT[miesiac - 1]}${rok !== rokKonca ? ` ${rok}` : ""} – ${dKonca} ${MIESIACE_SKROT[mKonca - 1]} ${rokKonca}`;
  const wstecz = agenda ? addDays(date, -14) : shiftDate(view, date, -1);
  const naprzod = agenda ? addDays(date, 14) : shiftDate(view, date, 1);

  // Numer ISO tygodnia liczymy ze środka tygodnia (przy tygodniu od niedzieli niedziela należy do poprzedniego)
  const dniTygodnia = viewRange("tydzien", date, weekStart).days;
  const numerTygodnia = isoWeekNumber(dniTygodnia[3]);

  // Chip warstwy (.lay z makiety): kropka, nazwa i Switch; klik w cały chip przełącza
  const warstwa = (nazwa: string, kolor: string, wlaczona: boolean, przelacz: () => void) => (
    <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[6px] border border-input bg-white pr-1.5 pl-2.5 text-[13px] font-medium text-foreground shadow-[0_1px_2px_rgba(0,0,0,.05)]">
      <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: kolor }} />
      {nazwa}
      {/* .sw z makiety: 28 × 16, gałka 12 px */}
      <Switch
        aria-label={nazwa}
        checked={wlaczona}
        onCheckedChange={przelacz}
        size="sm"
        className="!h-4 !w-7 [&>span]:data-[state=checked]:translate-x-[13px] [&>span]:data-[state=unchecked]:translate-x-px"
      />
    </label>
  );

  return (
    <>
      {/* Pasek górny web (.top z CMCalendar): okruszki, „Szukaj w kalendarzu” i „Dodaj blok” */}
      <ModuleHeader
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
      {/* Wiersz narzędzi (.tb): tytuł z plakietką tygodnia, ‹ Dziś ›, warstwy i zakładki widoków */}
      <header className="flex flex-none flex-wrap items-center justify-between gap-3 px-7 pt-5 pb-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="m-0 text-[30px] leading-9 font-semibold tracking-[-0.035em] whitespace-nowrap">
            {agenda ? tytulAgendy : `${miesiacWielka} ${rok}`}
          </h2>
          {!agenda && (
          <Badge variant="secondary" className="h-6 rounded-[4px] bg-[#f4f4f5] px-[9px] text-[#52525b] tabular-nums">
            {`tydz. ${numerTygodnia}`}
          </Badge>
          )}
          {/* .nav2: jedna grupa z obrysem i kreskami między przyciskami */}
          <div className="inline-flex overflow-hidden rounded-[6px] border border-input bg-white shadow-[0_1px_2px_rgba(0,0,0,.05)]">
            <UiButton asChild variant="ghost" className="h-8 rounded-none px-2.5 has-[>svg]:px-2.5">
              <Link href={adres(zakladka, wstecz)} aria-label={agenda ? "Poprzednie 14 dni" : `Poprzedni ${OKRES[view]}`}>
                <ChevronLeft size={15} aria-hidden="true" />
              </Link>
            </UiButton>
            <UiButton asChild variant="ghost" className="h-8 rounded-none border-x border-input px-2.5">
              <Link href={adres(zakladka, today)}>Dziś</Link>
            </UiButton>
            <UiButton asChild variant="ghost" className="h-8 rounded-none px-2.5 has-[>svg]:px-2.5">
              <Link href={adres(zakladka, naprzod)} aria-label={agenda ? "Następne 14 dni" : `Następny ${OKRES[view]}`}>
                <ChevronRight size={15} aria-hidden="true" />
              </Link>
            </UiButton>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {warstwa("Treningi", "#c2410c", showSport, onToggleSport)}
          {warstwa("Odnowienia", "#71717a", showRenewals, onToggleRenewals)}
          {/* Zakładki to linki: zmiana widoku zmienia adres, aktualny ma aria-current="page" */}
          <Tabs value={zakladka}>
            <TabsList
              aria-label="Widok kalendarza"
              className="h-9 gap-0 overflow-hidden rounded-[6px] border border-input bg-white p-0 shadow-[0_1px_2px_rgba(0,0,0,.05)]"
            >
              {ZAKLADKI.map((z) => (
                <TabsTrigger
                  key={z.value}
                  value={z.value}
                  asChild
                  className="h-full rounded-none border-0 border-l border-input px-3 text-[#52525b] no-underline first:border-l-0 data-[state=active]:bg-black/[.06] data-[state=active]:text-foreground data-[state=active]:shadow-none"
                >
                  {/* Bez paneli zakładek: aria-controls wskazywałby nieistniejący element */}
                  <Link
                    href={adres(z.value, date)}
                    aria-controls={undefined}
                    aria-current={z.value === zakladka ? "page" : undefined}
                  >
                    {z.label}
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
