"use client";

// Siatka miesiąca (web) wg CMCalendar.dc.html (view="month"): karta 6 × 7, w komórce numer dnia (dziś
// w czarnym kółku, link do widoku dnia), odnowienia na górze, do 3 wpisów z godziną (2, gdy dzień ma
// odnowienie, termin kursu albo datę ze Stron), reszta jako „+N więcej” do widoku dnia.
import { CreditCard, Flag, Plus, Table2 } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { formatMoney } from "@/features/pages/fields";
import {
  SPORT_COLOR,
  SPORT_STATUS_LABEL,
  sportItemHref,
  sportStatus,
  type SportItem,
} from "@/features/sport/model";
import type { OccStatus, TodayBlock } from "@/features/today/status-model";
import { rangeText, type TripEvent } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import type { CategoryRow, PageDate, RenewalItem, TermItem } from "./load-calendar";
import { monthSummary } from "./month-summary";
import { DNI_PELNE, MIESIACE_DOP } from "./pl";
import type { Occurrence } from "./occurrences";
import { odcien } from "./time-grid";
import { KOLOR_WYJAZDU, type SkippedItem, type TripBlock } from "./trip-model";
import { isoWeekNumber, weekdayOf } from "./view-range";

const DNI_KROTKO = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
// Kolor bloku bez kategorii — ten sam co w time-grid (tydzień, dzień)
const KOLOR_BRAK = "#a3a3a3";
// Nazwa statusu w nazwie dostępnej wpisu (jak w time-grid)
const NAZWA_STATUSU: Record<OccStatus, string> = {
  done: "Zrobione",
  partial: "Częściowo",
  missed: "Niezrobione",
  pending: "Do potwierdzenia",
  running: "Trwa",
  planned: "Zaplanowane",
};

export function MonthGrid({
  days,
  month0,
  occurrences,
  sport = [],
  categories,
  statuses,
  today,
  nowMinutes,
  clock,
  currency = "zł",
  activeEntryKey,
  activeDay,
  onDayClick,
  onEntryClick,
  onMoreClick,
  renewals = [],
  terms = [],
  openRenewalKey = null,
  onRenewalClick,
  onTermClick,
  pageDates = [],
  onPageDateClick,
  openSportKey = null,
  onSportClick,
  weekNumbers = false,
  tripBars = [],
  tripBlocks = [],
  tripDues = [],
  skipped = [],
  onTripClick,
}: {
  // 42 dni siatki (6 tygodni), od pierwszego dnia tygodnia
  days: IsoDate[];
  month0: number;
  // Tylko widoczne wystąpienia (bez ukrytych kategorii), z datą, na której mają stać w siatce
  occurrences: Occurrence[];
  // Podgląd treningów (tylko do odczytu): klik otwiera dymek treningu
  sport?: SportItem[];
  categories: CategoryRow[];
  // Status wystąpienia po kluczu (z buildTodayBlocks): ✓/× przy wpisie i podsumowanie dni przeszłych
  statuses: Map<string, TodayBlock>;
  today: IsoDate;
  // Minuty od północy dziś: od nich zależy status dzisiejszych treningów
  nowMinutes: number;
  clock: "24" | "12";
  // Symbol waluty z profilu przy kwotach odnowień
  currency?: string;
  // Wpis z otwartym dymkiem i dzień z otwartym „Nowy wpis” dostają obwódkę
  activeEntryKey?: string | null;
  activeDay?: IsoDate | null;
  onDayClick: (date: IsoDate, anchor: HTMLElement) => void;
  onEntryClick: (key: string, anchor: HTMLElement) => void;
  // Klik w „+N więcej” (przejście do widoku dnia)
  onMoreClick?: () => void;
  // Wąska pierwsza kolumna z numerem tygodnia ISO (ustawienie „Numery tygodni”)
  weekNumbers?: boolean;
  // Odnowienia subskrypcji (tylko podgląd): na górze komórki, przed blokami i treningami
  renewals?: RenewalItem[];
  // Terminy kursów z Nauki: nad odnowieniami, liczą się do limitu wpisów jak odnowienia
  terms?: TermItem[];
  openRenewalKey?: string | null;
  onRenewalClick?: (item: RenewalItem, anchorEl: HTMLElement) => void;
  onTermClick?: (item: TermItem, anchorEl: HTMLElement) => void;
  // Daty ze Stron: między terminami a odnowieniami; otwarta ma ten sam klucz co odnowienie
  pageDates?: PageDate[];
  onPageDateClick?: (item: PageDate, anchorEl: HTMLElement) => void;
  // Klik w trening otwiera jego dymek (rodzic); bez tego wpis jest zwykłym linkiem na /sport
  openSportKey?: string | null;
  onSportClick?: (item: SportItem, e: React.MouseEvent) => void;
  // Wyjazdy: pasek jako znacznik w każdym dniu, „Zapłać”, wpisy z godziną i odsłonięte pominięte zajęcia.
  // To linki do tygodnia; klik (bez Ctrl) dodatkowo otworzy tam dymek wpisu.
  tripBars?: TripEvent[];
  tripBlocks?: TripBlock[];
  tripDues?: TripEvent[];
  skipped?: SkippedItem[];
  onTripClick?: (key: string) => void;
}) {
  // Bloki i treningi pogrupowane po dniu, godzina rosnąco; odnowienia osobno (zawsze na górze)
  type Wpis =
    | { typ: "blok"; o: Occurrence; startMin: number }
    | { typ: "sport"; i: SportItem; startMin: number }
    | { typ: "wyjazd"; w: TripBlock | SkippedItem; startMin: number };
  const poDniach = new Map<IsoDate, Wpis[]>();
  for (const o of occurrences) {
    const lista = poDniach.get(o.date) ?? [];
    lista.push({ typ: "blok", o, startMin: o.startMin });
    poDniach.set(o.date, lista);
  }
  for (const i of sport) {
    const lista = poDniach.get(i.date) ?? [];
    lista.push({ typ: "sport", i, startMin: i.startMin });
    poDniach.set(i.date, lista);
  }
  for (const w of [...tripBlocks, ...skipped]) {
    const lista = poDniach.get(w.date) ?? [];
    lista.push({ typ: "wyjazd", w, startMin: w.startMin });
    poDniach.set(w.date, lista);
  }
  const doTygodnia = (dzien: IsoDate, key: string) => ({
    href: `/kalendarz?widok=tydzien&data=${dzien}`,
    "data-trip-key": key,
    onClick: (e: React.MouseEvent) => {
      if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) onTripClick?.(key);
    },
  });
  for (const lista of poDniach.values()) {
    lista.sort((a, b) => a.startMin - b.startMin);
  }
  const koloryKategorii = new Map(categories.map((k) => [k.id, k.color]));
  const kolumny = weekNumbers ? { gridTemplateColumns: "32px repeat(7, minmax(0, 1fr))" } : undefined;
  // Wiersz z dzisiejszym dniem ma ledwo zielonkawe tło (.mc.cw)
  const wierszDzis = Math.floor(days.indexOf(today) / 7);
  const godziny = (start: number, czas: number) => {
    const koniec = Math.min(start + czas, 1440);
    return `${formatClockTime(Math.floor(start / 60), start % 60, clock)}–${formatClockTime(Math.floor(koniec / 60), koniec % 60, clock)}`;
  };

  return (
    <div className="overflow-x-auto">
      {/* Karta .cal: ramka czarna 7%, promień 12 px, lekki cień */}
      <div className="min-w-[760px] rounded-[12px] border border-black/[.07] bg-card shadow-[0_1px_2px_rgba(0,0,0,.05)]">
        <div className="grid grid-cols-7 border-b border-black/[.07]" style={kolumny}>
          {weekNumbers && <span />}
          {days.slice(0, 7).map((dzien) => (
            <span
              key={dzien}
              data-testid="nazwa-dnia"
              className="px-3 py-2.5 text-xs font-medium text-muted-foreground"
            >
              {DNI_KROTKO[weekdayOf(dzien)]}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 auto-rows-[minmax(132px,auto)]" style={kolumny}>
          {days.map((dzien, i) => {
            const [, m, d] = dzien.split("-").map(Number);
            const wMiesiacu = m - 1 === month0;
            const wpisy = poDniach.get(dzien) ?? [];
            const odnowieniaDnia = renewals.filter((r) => r.date === dzien);
            // Do 3 wpisów; przy odnowieniu w tym dniu 2. Reszta trafia do „+N więcej”
            const terminyDnia = terms.filter((t) => t.date === dzien);
            // Wyjazd i „Zapłać” stoją na górze dnia i liczą się do limitu jak odnowienia
            const wyjazdyDnia = [...tripBars.filter((e) => e.date <= dzien && e.endDate >= dzien), ...tripDues.filter((e) => e.date === dzien)];
            // Najwyżej 2 daty ze Stron (tabela może mieć ich dużo w jednym dniu)
            const datyDnia = pageDates.filter((p) => p.date === dzien);
            const ile = odnowieniaDnia.length || terminyDnia.length || datyDnia.length || wyjazdyDnia.length ? 2 : 3;
            const wiecej = Math.max(0, wpisy.length - ile) + Math.max(0, datyDnia.length - 2);
            const kiedy = `${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}`;
            const dataSlownie = `${d} ${MIESIACE_DOP[m - 1]}`;
            const podsumowanie = monthSummary(
              dzien,
              today,
              wpisy.flatMap((w) => (w.typ === "blok" ? [statuses.get(w.o.key)?.status ?? "planned"] : [])),
            );

            return (
              <Fragment key={dzien}>
              {weekNumbers && i % 7 === 0 && (
                <span
                  data-testid={`tydzien-${dzien}`}
                  className="border-b border-[#f0f0f2] pt-2.5 text-center text-[11px] text-muted-foreground tabular-nums"
                >
                  {isoWeekNumber(days[i + 3])}
                </span>
              )}
              <div
                data-testid={`komorka-${dzien}`}
                data-day={dzien}
                // Klik w pustą część komórki (wpisy i linki obsługują się same)
                onClick={(e) => {
                  if (
                    e.target instanceof Element &&
                    e.target.closest("button, a")
                  )
                    return;
                  onDayClick(dzien, e.currentTarget);
                }}
                // .mc: kreski #f0f0f2 z prawej i u dołu, dni spoza miesiąca #fafafa, wiersz dziś #fcfdfc
                className={`group relative flex min-w-0 cursor-pointer flex-col gap-[3px] border-b border-[#f0f0f2] px-1.5 pt-1.5 pb-2 ${i % 7 < 6 ? "border-r" : ""} ${!wMiesiacu ? "bg-[#fafafa]" : Math.floor(i / 7) === wierszDzis ? "bg-[#fcfdfc]" : ""} ${i === 35 && !weekNumbers ? "rounded-bl-[14px]" : ""} ${i === 41 ? "rounded-br-[14px]" : ""} ${activeDay === dzien ? "ring-2 ring-ring ring-inset" : ""}`}
              >
                {/* .mn: numer w kółku 24 px; dziś czarne kółko z białym numerem, spoza miesiąca szary */}
                <Link
                  href={`/kalendarz?widok=dzien&data=${dzien}`}
                  data-testid={`numer-${dzien}`}
                  aria-label={`Pokaż dzień ${dataSlownie}`}
                  onClick={onMoreClick}
                  className={`mb-0.5 grid h-6 min-w-6 place-items-center self-start rounded-full px-1 text-xs font-semibold tabular-nums no-underline outline-none focus-visible:shadow-focus ${
                    dzien === today
                      ? "bg-[#18181b] text-white"
                      : `hover:bg-[#f4f4f5] ${wMiesiacu ? "text-[#18181b]" : "text-muted-foreground"}`
                  }`}
                >
                  {d}
                </Link>
                <button
                  type="button"
                  aria-label={`Nowy wpis ${kiedy}`}
                  onClick={(e) => {
                    const komorka =
                      e.currentTarget.closest<HTMLElement>("[data-day]");
                    if (komorka) onDayClick(dzien, komorka);
                  }}
                  className="absolute top-1.5 right-1.5 flex size-[22px] after:absolute after:-inset-[3px] cursor-pointer items-center justify-center rounded-sm border-0 bg-transparent text-muted-foreground opacity-0 outline-none group-hover:bg-active group-hover:opacity-100 focus-visible:bg-active focus-visible:opacity-100 focus-visible:shadow-focus"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                </button>
                {podsumowanie && (
                  <span
                    data-testid={`podsumowanie-${dzien}`}
                    title={`Zrobione ${podsumowanie.done} z ${podsumowanie.total} bloków`}
                    aria-label={`Zrobione ${podsumowanie.done} z ${podsumowanie.total} bloków`}
                    className={`absolute top-[9px] right-2 font-mono text-[11px] font-medium tabular-nums ${podsumowanie.done === podsumowanie.total ? "text-[#2f5239]" : "text-muted-foreground"}`}
                  >
                    {`${podsumowanie.done}/${podsumowanie.total}`}
                  </span>
                )}
                {wyjazdyDnia.map((e) => {
                  const pasek = e.kind === "bar";
                  const kolor = odcien(KOLOR_WYJAZDU);
                  return (
                    <Link
                      key={e.key}
                      {...doTygodnia(dzien, e.key)}
                      title={e.title}
                      aria-label={pasek ? `Wyjazd ${e.title}, ${dataSlownie}` : `${e.title}, ${dataSlownie}`}
                      className="box-border flex h-[22px] w-full min-w-0 flex-none items-center rounded-[4px] px-2 text-xs font-medium no-underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      style={pasek ? { background: KOLOR_WYJAZDU, color: "#fff" } : { background: kolor.tlo, color: kolor.tekst }}
                    >
                      <span className="min-w-0 truncate">
                        {!pasek ? `Zapłać ${e.rows[0].v}` : dzien === e.date || i === 0 ? `${e.title}, ${rangeText(e.date, e.endDate)}` : e.title}
                      </span>
                    </Link>
                  );
                })}
                {terminyDnia.map((t) => {
                  const otwarte = openRenewalKey === t.key;
                  // Znacznik terminu jak w tygodniu: żółty, ikona flagi; odhaczony przekreślony
                  return (
                    <button
                      key={t.key}
                      type="button"
                      data-term-key={t.key}
                      aria-expanded={otwarte}
                      aria-haspopup="dialog"
                      title={`Termin kursu ${t.courseTitle} — tylko podgląd`}
                      onClick={(e) => onTermClick?.(t, e.currentTarget)}
                      className="box-border flex h-[22px] w-full min-w-0 flex-none cursor-pointer items-center gap-1.5 overflow-hidden rounded-[4px] border-0 bg-[#fdf6dc] px-2 text-left text-xs font-medium whitespace-nowrap text-[#7a5a06] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      style={{ boxShadow: otwarte ? "0 0 0 2px rgba(122,90,6,.3)" : undefined }}
                    >
                      <Flag size={12} aria-hidden="true" className="flex-none" />
                      <span className={`min-w-0 truncate ${t.done ? "line-through" : ""}`}>{t.name}</span>
                    </button>
                  );
                })}
                {datyDnia.slice(0, 2).map((p) => {
                  const otwarte = openRenewalKey === p.key;
                  return (
                    // Data ze Stron (.chip PGC): niebieska, ikona tabeli 12 px
                    <button
                      key={p.key}
                      type="button"
                      data-page-key={p.key}
                      aria-expanded={otwarte}
                      aria-haspopup="dialog"
                      title={p.title}
                      onClick={(e) => onPageDateClick?.(p, e.currentTarget)}
                      className="box-border flex h-[22px] w-full min-w-0 flex-none cursor-pointer items-center gap-1.5 overflow-hidden rounded-[4px] border-0 bg-[#eef2fd] px-2 text-left text-xs font-medium whitespace-nowrap text-[#2643a8] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      style={{ boxShadow: otwarte ? "0 0 0 2px rgba(38,67,168,.3)" : undefined }}
                    >
                      <Table2 size={12} aria-hidden="true" className="flex-none" />
                      <span className="min-w-0 truncate">{p.title}</span>
                    </button>
                  );
                })}
                {odnowieniaDnia.map((r) => {
                  const otwarte = openRenewalKey === r.key;
                  // Chip odnowienia jak w tygodniu: szare, ikona karty, „Netflix · 43,00 zł”
                  return (
                    <button
                      key={r.key}
                      type="button"
                      data-renewal-key={r.key}
                      aria-expanded={otwarte}
                      aria-haspopup="dialog"
                      title={`Odnowienie ze strony ${r.pageTitle} — tylko podgląd`}
                      onClick={(e) => onRenewalClick?.(r, e.currentTarget)}
                      className="box-border flex h-[22px] w-full min-w-0 flex-none cursor-pointer items-center gap-1.5 overflow-hidden rounded-[4px] border-0 bg-[#f4f4f5] px-2 text-left text-xs font-medium whitespace-nowrap text-[#3f3f46] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      style={{ boxShadow: otwarte ? "0 0 0 2px rgba(63,63,70,.3)" : undefined }}
                    >
                      <CreditCard size={11} aria-hidden="true" className="flex-none" />
                      <span className="min-w-0 truncate">
                        {r.title +
                          (r.amount !== null ? ` · ${formatMoney(r.amount)} ${currency}` : "")}
                      </span>
                    </button>
                  );
                })}
                {wpisy.slice(0, ile).map((wpis) => {
                  if (wpis.typ === "wyjazd") {
                    const w = wpis.w;
                    const pominiety = "training" in w;
                    const barwa = pominiety ? (w.color ?? KOLOR_BRAK) : KOLOR_WYJAZDU;
                    const kolor = odcien(barwa);
                    const start = formatClockTime(Math.floor(w.startMin / 60), w.startMin % 60, clock);
                    return (
                      <Link
                        key={w.key}
                        {...doTygodnia(dzien, w.key)}
                        title={`${start} ${w.title}`}
                        aria-label={`${w.title}, ${DNI_PELNE[weekdayOf(dzien)]} ${dataSlownie} ${pominiety ? godziny(w.startMin, w.durationMin) : w.time}, ${pominiety ? "Pominięty" : "Wyjazd"}`}
                        className={`box-border flex h-[22px] w-full min-w-0 flex-none items-center gap-1.5 rounded-[4px] px-1.5 text-xs font-medium no-underline outline-none transition-shadow duration-150 hover:shadow-[0_2px_8px_rgba(16,24,40,.1)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring${pominiety ? " opacity-60" : ""}`}
                        style={{ background: pominiety ? "#fff" : kolor.tlo, border: `1px ${pominiety ? "dashed" : "solid"} ${kolor.ramka}`, color: kolor.tekst }}
                      >
                        <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: barwa }} />
                        <span className="flex-none font-mono text-[11px] font-normal tabular-nums">{start}</span>
                        <span className={`min-w-0 flex-1 truncate${pominiety ? " line-through" : ""}`}>{w.title}</span>
                      </Link>
                    );
                  }
                  if (wpis.typ === "sport") {
                    const i = wpis.i;
                    const kolor = odcien(SPORT_COLOR);
                    const statusTreningu = sportStatus(i, { today, nowMin: nowMinutes });
                    const niezrobiony = statusTreningu === "missed";
                    // .mi.wo: białe tło, przerywana ramka w kolorze Sportu; wykonany wyblakły jak zrobiony blok
                    return (
                      <Link
                        key={i.key}
                        href={sportItemHref(i)}
                        data-sport-key={i.key}
                        aria-haspopup="dialog"
                        aria-expanded={openSportKey === i.key}
                        onClick={(e) => onSportClick?.(i, e)}
                        data-planned={i.planned || undefined}
                        data-status={statusTreningu}
                        title={`${formatClockTime(Math.floor(i.startMin / 60), i.startMin % 60, clock)} ${i.title}`}
                        aria-label={`${i.title}, ${DNI_PELNE[weekdayOf(dzien)]} ${dataSlownie} ${godziny(i.startMin, i.durationMin)}, ${SPORT_STATUS_LABEL[statusTreningu]}, trening`}
                        style={{ border: `1px dashed ${niezrobiony ? "#a1a1aa" : SPORT_COLOR}`, color: niezrobiony ? "#52525b" : kolor.tekst }}
                        className={`box-border flex h-[22px] w-full min-w-0 flex-none items-center gap-1.5 rounded-[4px] bg-background px-1.5 text-left text-xs font-medium no-underline outline-none transition-shadow duration-150 hover:shadow-[0_2px_8px_rgba(16,24,40,.1)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${statusTreningu === "done" || niezrobiony ? "opacity-[.82]" : ""}`}
                      >
                        {niezrobiony ? (
                          <span aria-hidden="true" className="flex-none text-[11px] leading-none font-semibold text-[#b42318]">×</span>
                        ) : (
                          <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: SPORT_COLOR }} />
                        )}
                        <span className="flex-none text-[11px] font-normal tabular-nums">
                          {formatClockTime(Math.floor(i.startMin / 60), i.startMin % 60, clock)}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{i.title}</span>
                      </Link>
                    );
                  }
                  const o = wpis.o;
                  // Bez kategorii szary KOLOR_BRAK jak w tygodniu i dniu (time-grid)
                  const barwa =
                    (o.categoryId && koloryKategorii.get(o.categoryId)) ||
                    KOLOR_BRAK;
                  const kolor = odcien(barwa);
                  const zaznaczony = activeEntryKey === o.key;
                  const status = statuses.get(o.key)?.status ?? "planned";
                  // ✓ zrobione i częściowo, × niezrobione; reszta zostaje z kropką (do potwierdzenia: żółta obwódka)
                  const znacznik = status === "done" || status === "partial" ? "✓" : status === "missed" ? "×" : null;
                  return (
                    <button
                      key={o.key}
                      type="button"
                      data-occurrence-key={o.key}
                      data-status={status}
                      aria-expanded={zaznaczony}
                      title={`${formatClockTime(Math.floor(o.startMin / 60), o.startMin % 60, clock)} ${o.title}`}
                      // Nazwa dostępna jak w tygodniu (time-grid), z datą: „Tytuł, Wtorek 17 listopada 09:00–10:30, Zaplanowane”
                      aria-label={`${o.title}, ${DNI_PELNE[weekdayOf(dzien)]} ${dataSlownie} ${godziny(o.startMin, o.durationMin)}, ${NAZWA_STATUSU[status]}${o.recurring ? ", cykliczny" : ""}`}
                      onClick={(e) => onEntryClick(o.key, e.currentTarget)}
                      // .mi: tło i ramka w odcieniu kategorii; otwarty dymek: czarny pierścień 2 px w inline boxShadow,
                      // więc fokus to outline z odstępem, żeby pierścień go nie zasłonił
                      style={{
                        background: kolor.tlo,
                        border: `1px solid ${kolor.ramka}`,
                        color: kolor.tekst,
                        boxShadow: zaznaczony ? "0 0 0 2px #18181b" : undefined,
                      }}
                      className={`box-border flex h-[22px] w-full min-w-0 flex-none cursor-pointer items-center gap-1.5 rounded-[4px] px-1.5 text-left text-xs font-medium outline-none transition-shadow duration-150 hover:shadow-[0_2px_8px_rgba(16,24,40,.1)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${status === "done" || status === "partial" ? "opacity-[.82]" : ""}`}
                    >
                      {znacznik ? (
                        <span aria-hidden="true" className={`w-2.5 flex-none text-center text-[11px] leading-none font-bold ${status === "partial" ? "text-[#8a6a1f]" : znacznik === "✓" ? "text-[#2f5239]" : "text-[#b42318]"}`}>
                          {znacznik}
                        </span>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="size-[7px] flex-none rounded-full"
                          style={{ background: status === "pending" ? "#e2b93b" : barwa, boxShadow: status === "pending" ? "0 0 0 2px #fdf4d7" : undefined }}
                        />
                      )}
                      <span className="flex-none font-mono text-[11px] font-normal tabular-nums">
                        {formatClockTime(Math.floor(o.startMin / 60), o.startMin % 60, clock)}
                      </span>
                      <span className={`min-w-0 flex-1 truncate ${status === "missed" ? "line-through decoration-[#b42318]/55" : ""}`}>{o.title}</span>
                    </button>
                  );
                })}
                {wiecej > 0 && (
                  <Link
                    href={`/kalendarz?widok=dzien&data=${dzien}`}
                    onClick={onMoreClick}
                    className="self-start rounded-[6px] px-1.5 text-xs font-medium text-[#52525b] no-underline outline-none hover:bg-[#f4f4f5] hover:text-[#18181b] focus-visible:shadow-focus"
                  >
                    {`+${wiecej} więcej`}
                  </Link>
                )}
              </div>
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
