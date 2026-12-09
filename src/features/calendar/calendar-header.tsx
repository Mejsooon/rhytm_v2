"use client";

// Nagłówek kalendarza.
// Web (CMCalendar.dc.html): pasek górny z okruszkami, „Szukaj w kalendarzu” (Ctrl K, okno ⌘K z zakresem
// „Kalendarz”) i „Nowy blok”; pod nim wiersz: „Listopad 2026” + „tydz. N”, grupa ‹ Dziś ›, chipy warstw
// „Treningi” / „Odnowienia” ze Switch i Tabs Dzień / Tydzień / Miesiąc / Agenda (linki z `?widok=`).
// Telefon (CMCalendarDay/Week/Month.dc.html): dzień „Listopad” + „tydz. N” z ikonami Kategorie i Szukaj;
// tydzień etykieta „RRRR · tydzień N” + zakres dni, Szukaj, Nowy blok i strzałki; miesiąc etykieta roku + nazwa
// i strzałki; pod spodem segment widoków (linki). Kategorie na telefonie tylko w dniu (tydzień i miesiąc
// jak w makietach bez ikony). Nowy blok w dniu i miesiącu dodaje pływający przycisk widoku.
// Oba układy są w DOM, przełącza je CSS (800 px).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";

import { Button } from "@/components/controls";
import { Badge } from "@/components/ui/badge";
import { Button as UiButton } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ModuleHeader } from "@/components/shell/module-header";
import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { openSearch } from "@/features/search/open-search";
import { CategorySheet } from "./category-filters";
import type { CategoryRow, RenewalSource } from "./load-calendar";
import { MIESIACE_DOP } from "./mobile/pl";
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

// .btn z makiety (34 px, obrys #e4e4e7) na shadcn Button
const BTN = "h-[34px] gap-1.5 rounded-[8px] px-3 shadow-none has-[>svg]:px-3";

const MIESIACE_SKROT = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

function adres(view: CalendarView | "agenda", date: IsoDate): string {
  return `/kalendarz?widok=${view}&data=${date}`;
}

export function CalendarHeader({
  view,
  agenda = false,
  mobileView = view,
  date,
  today,
  weekStart,
  categories = [],
  onToggleCategory = () => {},
  onAddCategory = () => {},
  onAddCategoryPhone,
  onNewBlockPhone,
  renewalSources = [],
  onToggleRenewalSource = () => {},
  onNewBlock,
  showSport = true,
  showRenewals = true,
  onToggleSport = () => {},
  onToggleRenewals = () => {},
}: {
  view: CalendarView;
  // Web: zakładka „Agenda” (`?widok=agenda`): tytuł to zakres 14 dni, strzałki przesuwają o 14 dni
  agenda?: boolean;
  // Widok pokazywany na telefonie, gdy różni się od webowego (bez `widok` w adresie: dzień zamiast tygodnia)
  mobileView?: CalendarView;
  date: IsoDate;
  today: IsoDate;
  weekStart: "mon" | "sun";
  // Kategorie i źródła odnowień w arkuszu „Kategorie” na telefonie
  categories?: CategoryRow[];
  onToggleCategory?: (category: CategoryRow) => void;
  // „Kategoria” w arkuszu
  onAddCategory?: () => void;
  // Telefon: osobne wejścia (arkusz „Nowa kategoria”, „Nowy wpis”); bez nich działają te same co na webie
  onAddCategoryPhone?: () => void;
  onNewBlockPhone?: () => void;
  renewalSources?: RenewalSource[];
  onToggleRenewalSource?: (source: RenewalSource) => void;
  onNewBlock?: () => void;
  // Warstwy web (chipy ze Switch): treningi ze Sportu i odnowienia z Subskrypcji
  showSport?: boolean;
  showRenewals?: boolean;
  onToggleSport?: () => void;
  onToggleRenewals?: () => void;
}) {
  const router = useRouter();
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
  // Zakres dni tygodnia do nagłówka telefonu: „9–15 listopada” albo „28 listopada – 4 grudnia”
  const dniTygodnia = viewRange("tydzien", date, weekStart).days;
  const numerTygodnia = isoWeekNumber(dniTygodnia[3]);
  const [, mPierwszy, dPierwszy] = dniTygodnia[0].split("-").map(Number);
  const [, mOstatni, dOstatni] = dniTygodnia[6].split("-").map(Number);
  const zakresTygodnia =
    mPierwszy === mOstatni
      ? `${dPierwszy}–${dOstatni} ${MIESIACE_DOP[mOstatni - 1]}`
      : `${dPierwszy} ${MIESIACE_DOP[mPierwszy - 1]} – ${dOstatni} ${MIESIACE_DOP[mOstatni - 1]}`;

  // Chip warstwy (.lay z makiety): kropka, nazwa i Switch; klik w cały chip przełącza
  const warstwa = (nazwa: string, kolor: string, wlaczona: boolean, przelacz: () => void) => (
    <label className="inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-[8px] border border-input bg-white pr-1.5 pl-2.5 text-[13px] font-medium text-foreground">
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
      {/* Pasek górny web (.top z CMCalendar): okruszki, „Szukaj w kalendarzu” i „Nowy blok” */}
      <ModuleHeader
        title="Kalendarz"
        webOnly
        webAction={
          <>
            <UiButton
              variant="outline"
              className={`${BTN} border-input bg-white font-normal text-[#52525b] hover:bg-muted`}
              onClick={() => openSearch("cal")}
            >
              <Search size={15} aria-hidden="true" />
              Szukaj w kalendarzu
              <kbd className="rounded-[4px] border border-input bg-[#fafafa] px-[5px] font-sans text-[11px] leading-4 text-muted-foreground">
                Ctrl K
              </kbd>
            </UiButton>
            <UiButton className={BTN} onClick={onNewBlock}>
              <Plus size={15} aria-hidden="true" />
              Nowy blok
            </UiButton>
          </>
        }
      />
      {/* Wiersz narzędzi (.tb): tytuł z plakietką tygodnia, ‹ Dziś ›, warstwy i zakładki widoków */}
      <header className="flex flex-none flex-wrap items-center justify-between gap-3 px-7 pt-5 pb-3.5 max-[799px]:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="m-0 text-2xl leading-[30px] font-semibold tracking-[-0.02em] whitespace-nowrap">
            {agenda ? tytulAgendy : `${miesiacWielka} ${rok}`}
          </h2>
          {!agenda && (
          <Badge variant="secondary" className="h-6 bg-muted px-[9px] text-[#52525b] tabular-nums">
            {`tydz. ${numerTygodnia}`}
          </Badge>
          )}
          {/* .nav2: jedna grupa z obrysem i kreskami między przyciskami */}
          <div className="inline-flex overflow-hidden rounded-[8px] border border-input bg-white">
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
          {warstwa("Odnowienia", "#7c3aed", showRenewals, onToggleRenewals)}
          {/* Zakładki to linki: zmiana widoku zmienia adres, aktualny ma aria-current="page" */}
          <Tabs value={zakladka}>
            <TabsList aria-label="Widok kalendarza" className="h-[34px] rounded-[9px] bg-[#f0f0f2]">
              {ZAKLADKI.map((z) => (
                <TabsTrigger
                  key={z.value}
                  value={z.value}
                  asChild
                  className="h-7 rounded-[7px] px-3 text-[#52525b] no-underline data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]"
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

      <div className="flex-none min-[800px]:hidden">
        {/* Nagłówek telefonu wg CM*: dzień „Listopad” + „tydz. N”, tydzień etykieta + zakres dni, miesiąc etykieta roku + nazwa */}
        <header className="m-head">
          {mobileView === "dzien" ? (
            <div className="min-w-0 flex-1">
              <h2 className="m-title">{miesiacWielka}</h2>
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {`${rok} · tydzień ${isoWeekNumber(dniTygodnia[3])}`}
              </span>
            </div>
          ) : mobileView === "tydzien" ? (
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-muted-foreground tabular-nums">
                {`${dniTygodnia[3].slice(0, 4)} · tydzień ${isoWeekNumber(dniTygodnia[3])}`}
              </div>
              <h2 className="m-title truncate">{zakresTygodnia}</h2>
            </div>
          ) : (
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-muted-foreground tabular-nums">
                {rok}
              </div>
              <h2 className="m-title">{miesiacWielka}</h2>
            </div>
          )}
          {mobileView === "dzien" && (
            <>
              <CategorySheet
                categories={categories}
                onToggle={onToggleCategory}
                onAdd={onAddCategoryPhone ?? onAddCategory}
                sources={renewalSources}
                onToggleSource={onToggleRenewalSource}
              />
              <Button variant="ghost" icon asChild>
                <Link href="/szukaj" aria-label="Szukaj">
                  <Search size={20} aria-hidden="true" />
                </Link>
              </Button>
            </>
          )}
          {mobileView === "tydzien" && (
            <>
              <Button variant="ghost" icon asChild>
                <Link href="/szukaj" aria-label="Szukaj">
                  <Search size={20} aria-hidden="true" />
                </Link>
              </Button>
              <Button
                variant="ghost"
                icon
                aria-label="Nowy wpis"
                onClick={onNewBlockPhone ?? onNewBlock}
              >
                <Plus size={20} aria-hidden="true" />
              </Button>
            </>
          )}
          {/* Dzień ma nawigację w pasku tygodnia; tydzień i miesiąc mają strzałki */}
          {mobileView !== "dzien" && (
            <>
              <Button
                variant="ghost"
                icon
                aria-label={`Poprzedni ${OKRES[mobileView]}`}
                onClick={() =>
                  router.push(
                    adres(mobileView, shiftDate(mobileView, date, -1)),
                  )
                }
              >
                <ChevronLeft size={20} aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                icon
                aria-label={`Następny ${OKRES[mobileView]}`}
                onClick={() =>
                  router.push(adres(mobileView, shiftDate(mobileView, date, 1)))
                }
              >
                <ChevronRight size={20} aria-hidden="true" />
              </Button>
            </>
          )}
        </header>
        {/* Segment widoków jako linki (.seg z makiety): aktualny widok ma aria-current="page" */}
        <nav
          aria-label="Widok kalendarza"
          className="mx-4 mt-3 mb-2 flex gap-0.5 rounded-md bg-muted p-0.5 text-sm"
        >
          {OPCJE_WIDOKU.map((opcja) => (
            <Link
              key={opcja.value}
              href={adres(opcja.value, date)}
              aria-current={opcja.value === mobileView ? "page" : undefined}
              className={`inline-flex h-10 min-w-0 flex-1 items-center justify-center truncate rounded-[8px] px-2 font-medium no-underline outline-none focus-visible:shadow-focus ${
                opcja.value === mobileView
                  ? "bg-white text-foreground shadow-[0_1px_2px_rgba(0,0,0,.08),0_0_0_1px_rgba(0,0,0,.05)]"
                  : "text-muted-foreground"
              }`}
            >
              {opcja.label}
            </Link>
          ))}
        </nav>
      </div>
    </>
  );
}
