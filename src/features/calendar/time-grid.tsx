"use client";

// Siatka godzin dla widoku tygodnia i dnia (web) wg CMCalendar.dc.html (widoki week i day).
// Siatka sama jest przewijanym elementem i wypełnia wysokość rodzica (karta w calendar-view); nagłówek
// dni i „cały dzień” są przyklejone u góry. Cała doba 00–24 o stałej wysokości godziny (tydzień 48 px,
// dzień 52 px), przewinięta przy montażu do 07:00, wcześniejszego wpisu wyjazdu albo trwającego bloku. Matematyka kliknięć
// i przeciągania liczy minuty od północy.
// Pozycje bloków to czas ścienny (startMin), więc nie zależą od stref.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Activity, Check, CreditCard, Flag, Table2, X } from "lucide-react";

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
import type { TripEvent } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import { layoutDay, nowLine } from "./day-layout";
import type { DragResult } from "./drag";
import type { CategoryRow, PageDate, RenewalItem, TermItem } from "./load-calendar";
import type { Occurrence } from "./occurrences";
import { TripBars } from "./trip-bar";
import { KOLOR_WYJAZDU, type SkippedItem, type TripBar, type TripBlock } from "./trip-model";
import { useGridDrag } from "./use-grid-drag";
import { weekdayOf } from "./view-range";

// Wysokość godziny w px: tydzień 48, dzień 52
const GODZINA = { week: 48, day: 52 };
// Blok bez kategorii
const KOLOR_BRAK = "#a3a3a3";
// Przy montażu siatka przewija się do tej godziny (gdy nie trwa żaden blok)
const GODZINA_STARTOWA = 7;
// Ramka trwającego bloku (makieta .ev.live) i ramka otwartego dymku (.ev[aria-expanded])
const KOLOR_TRWA = "#3f7350";
const KOLOR_ZAZNACZENIA = "#18181b";
// Linia i godzina „teraz” pomarańczowe jak na Dziś
const KOLOR_TERAZ = "#d0682a";
// Nazwa statusu w nazwie dostępnej bloku (makieta STX; „Częściowo” jak w oknie zakończenia na Dziś)
const NAZWA_STATUSU: Record<OccStatus, string> = {
  done: "Zrobione",
  partial: "Częściowo",
  missed: "Niezrobione",
  pending: "Do potwierdzenia",
  running: "Trwa",
  planned: "Zaplanowane",
};

// „GMT+1” dla strefy w pokazanym dniu
function przesuniecie(strefa: string, dzien: IsoDate): string {
  return (
    new Intl.DateTimeFormat("en-GB", { timeZone: strefa, timeZoneName: "shortOffset" })
      .formatToParts(new Date(`${dzien}T12:00:00Z`))
      .find((c) => c.type === "timeZoneName")?.value ?? ""
  );
}

// Odcień koloru kategorii jak `tint` w makiecie: tło = 8% koloru na bieli, ramka = 26%, tekst = 55% koloru na czerni
export function odcien(hex: string): { tlo: string; ramka: string; tekst: string } {
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : KOLOR_BRAK.slice(1), 16);
  const rgb = [n >> 16, (n >> 8) & 255, n & 255];
  const bialy = (w: number) => `rgb(${rgb.map((c) => Math.round(c + (255 - c) * w)).join(", ")})`;
  return {
    tlo: bialy(0.92),
    ramka: bialy(0.74),
    tekst: `rgb(${rgb.map((c) => Math.round(c * 0.55)).join(", ")})`,
  };
}

const DNI_KROTKO = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
// Pełne nazwy dni do nazw dostępnych bloków (makieta: „Tytuł, Wtorek 08:00–10:00, Zaplanowane”)
const DNI_PELNE = ["", "Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota", "Niedziela"];

export function TimeGrid({
  days,
  occurrences,
  sport = [],
  categories,
  statuses,
  clock,
  currency = "zł",
  today,
  nowMinutes,
  variant,
  selectedKey,
  activeSlot,
  onSlotAnchor,
  onSlotClick,
  onBlockClick,
  onRangeDrag,
  onBlockDrag,
  renewals = [],
  terms = [],
  openRenewalKey = null,
  onRenewalClick,
  onTermClick,
  pageDates = [],
  onPageDateClick,
  openSportKey = null,
  onSportClick,
  timeZone,
  blockMin = 60,
  tripBars = [],
  tripBlocks = [],
  tripDues = [],
  skipped = [],
  onTripClick,
  onTripDrag,
}: {
  days: IsoDate[];
  // Wystąpienia widocznych kategorii w zakresie dni
  occurrences: Occurrence[];
  // Podgląd treningów (tylko do odczytu): klik prowadzi na /sport, bez przeciągania
  sport?: SportItem[];
  categories: CategoryRow[];
  // Statusy wystąpień bloków (jak w Dziś) po kluczu; treningi i odnowienia ich nie mają
  statuses: Map<string, TodayBlock>;
  clock: "24" | "12";
  // Symbol waluty z profilu przy kwotach odnowień
  currency?: string;
  today: IsoDate;
  nowMinutes: number;
  variant: "week" | "day";
  // Klucz wystąpienia z otwartym dymkiem: blok dostaje ciemną ramkę zaznaczenia
  selectedKey?: string | null;
  // Slot, dla którego jest otwarty dymek „Nowy wpis”: duch zostaje na nim mimo ruchu myszy
  activeSlot?: { date: IsoDate; startMin: number } | null;
  // Element ducha aktywnego slotu — kotwica dymku „Nowy wpis”
  onSlotAnchor?: (el: HTMLElement | null) => void;
  onSlotClick: (date: IsoDate, startMin: number) => void;
  onBlockClick: (key: string, anchorEl: HTMLElement) => void;
  // Przeciągnięcie po pustej siatce: zakres do utworzenia bloku
  onRangeDrag?: (range: DragResult) => void;
  // Przesunięcie albo rozciągnięcie bloku: nowe miejsce wystąpienia
  onBlockDrag?: (occurrence: Occurrence, result: DragResult) => void;
  // Odnowienia subskrypcji (tylko podgląd) w wierszu „cały dzień”; otwarte ma pierścień
  renewals?: RenewalItem[];
  // Terminy kursów z Nauki: przed odnowieniami, niezależnie od warstwy; otwarty ma ten sam klucz co odnowienie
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
  // Strefa profilu do etykiety „GMT+1” w rogu siatki
  timeZone?: string;
  // Domyślna długość nowego bloku (duch pod kursorem)
  blockMin?: number;
  // Wyjazdy: paski nad siatką, loty, rezerwacje i punkty planu, przypomnienia „Zapłać” i odsłonięte pominięte zajęcia.
  // Otwarty dymek wskazuje openRenewalKey.
  tripBars?: TripBar[];
  tripBlocks?: TripBlock[];
  tripDues?: TripEvent[];
  skipped?: SkippedItem[];
  onTripClick?: (item: TripEvent | SkippedItem, anchorEl: HTMLElement) => void;
  // Przesunięcie albo zmiana długości wpisu wyjazdu (o odmowie decyduje rodzic)
  onTripDrag?: (event: TripBlock, result: DragResult) => void;
}) {
  const przewijanie = useRef<HTMLDivElement>(null);
  // Cała doba 00–24 o stałej wysokości godziny; siatka się przewija
  const wysokoscGodziny = GODZINA[variant];
  const wysokoscSiatki = 24 * wysokoscGodziny;
  // Kolumna godzin 64 px w tygodniu i dniu (makieta)
  const kolumny = `64px repeat(${days.length}, minmax(0, 1fr))`;
  // Linia „teraz” w dzisiejszej kolumnie (null, gdy dziś poza widokiem albo poza dobą)
  const liniaDzis = days.includes(today)
    ? nowLine({ date: today, minutes: nowMinutes }, today)
    : null;
  // Półgodzina pod kursorem (duch „+ 10:00–11:00”)
  const [duchMyszy, setDuchMyszy] = useState<{
    date: IsoDate;
    startMin: number;
  } | null>(null);
  // Przeciąganie wskaźnikiem: podgląd zakresu/przesunięcia (logika w use-grid-drag.ts)
  const { podglad, zacznij, tlumKlik } = useGridDrag({
    korzen: przewijanie,
    wysokoscGodziny,
    onRange: onRangeDrag,
    onBlock: (wpis: Occurrence | TripBlock, wynik) => ("blockId" in wpis ? onBlockDrag?.(wpis, wynik) : onTripDrag?.(wpis, wynik)),
  });

  // Wejście bloków (pop z opóźnieniem) tylko po pierwszym montażu siatki, jak `anim` w makiecie.
  // Później zamontowany blok (upuszczony w innej kolumnie, Cofnij, podział serii) pojawia się od razu.
  // Flaga gaśnie dopiero po końcu animacji: zdjęcie klasy w trakcie urwałoby wejście.
  const [wejscie, setWejscie] = useState(true);
  useEffect(() => {
    const id = window.setTimeout(() => setWejscie(false), 1500);
    return () => window.clearTimeout(id);
  }, []);
  // Klasy wejścia (makieta: pop .45s cubic-bezier(.16,1,.3,1))
  const klasyWejscia = wejscie
    ? " animate-in fade-in-0 zoom-in-96 fill-mode-both duration-[450ms] ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:animate-none"
    : "";

  // Przy montażu: do trwającego bloku z dzisiejszej kolumny, a gdy go nie ma — do 07:00 albo do wcześniejszego
  // wpisu wyjazdu (wylot o świcie). Lądowanie lotu przez północ nie ściąga widoku na początek doby.
  useEffect(() => {
    const trwajacy = occurrences.find(
      (o) =>
        o.date === today &&
        o.startMin <= nowMinutes &&
        nowMinutes < o.startMin + o.durationMin,
    );
    const odMinuty =
      trwajacy && days.includes(today) ? trwajacy.startMin : Math.min(GODZINA_STARTOWA * 60, ...tripBlocks.filter((b) => b.part !== "second" && days.includes(b.date)).map((b) => b.startMin));
    if (przewijanie.current) {
      przewijanie.current.scrollTop = Math.max(0, (odMinuty / 60) * wysokoscGodziny);
      // Testy e2e czekają na to przewinięcie: klik czy przeciągnięcie przed nim trafiłby w inną godzinę
      przewijanie.current.dataset.gotowa = "true";
    }
    // Tylko przy montażu i zmianie dni/wariantu — nie przewijamy na każdy upływ minuty
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.join(","), variant]);

  // Półgodzina (0–47) pod wskaźnikiem w kolumnie dnia
  const polgodzinaZ = (e: React.MouseEvent<HTMLElement>) =>
    Math.max(
      0,
      Math.min(
        47,
        Math.floor(
          (e.clientY - e.currentTarget.getBoundingClientRect().top) /
            (wysokoscGodziny / 2),
        ),
      ),
    );

  const godziny = Array.from({ length: 24 }, (_, h) => h);

  // Linia na górze każdej godziny, pod etykietą z osi; co druga ciemniejsza (makieta .cell i .cell:nth-child(2n))
  const tloLinii = `repeating-linear-gradient(to bottom, #ececef 0 1px, transparent 1px ${wysokoscGodziny}px, rgba(0,0,0,.04) ${wysokoscGodziny}px ${wysokoscGodziny + 1}px, transparent ${wysokoscGodziny + 1}px ${2 * wysokoscGodziny}px)`;

  return (
    // Jedyny przewijany element widoku: wypełnia wysokość rodzica (flex), nagłówek dni
    // i wiersz „cały dzień” są przyklejone u jego góry
    <div
      ref={przewijanie}
      data-testid="przewijanie"
      className={`min-h-0 min-w-0 flex-1 overflow-auto${podglad ? " select-none" : ""}`}
      // Kursor całej siatki podczas gestu
      style={
        podglad
          ? {
              cursor:
                podglad.kind === "resize"
                  ? "ns-resize"
                  : podglad.kind === "move"
                    ? "grabbing"
                    : "crosshair",
            }
          : undefined
      }
    >
      <div className={variant === "week" ? "min-w-[760px]" : ""}>
        <div className="sticky top-0 z-20 bg-card">
          {/* Nagłówki dni (.dh) w mono: „PON. 16”; dziś: ciemny dzień tygodnia, numer w czarnym zaokrąglonym kwadracie */}
          <div className="grid" style={{ gridTemplateColumns: kolumny }}>
            <div className="flex items-end justify-end border-b border-black/[.07] px-2 pb-1.5 font-mono text-[11px] text-muted-foreground">
              {timeZone && przesuniecie(timeZone, days[0])}
            </div>
            {days.map((dzien) => {
              const jestDzis = dzien === today;
              return (
                <div
                  key={dzien}
                  data-testid={`naglowek-${dzien}`}
                  className={`flex h-[52px] items-center justify-center gap-1.5 border-b border-l border-black/[.07] font-mono text-[11px] tracking-[.06em] uppercase ${jestDzis ? "font-medium text-foreground" : "text-muted-foreground"}`}
                >
                  <span>{DNI_KROTKO[weekdayOf(dzien)]}</span>
                  <span
                    data-dzis={jestDzis || undefined}
                    className={`grid h-[30px] min-w-[30px] place-items-center rounded-[6px] px-[5px] text-sm font-semibold tracking-normal tabular-nums ${jestDzis ? "bg-[#18181b] text-white" : "text-foreground"}`}
                  >
                    {Number(dzien.split("-")[2])}
                  </span>
                </div>
              );
            })}
          </div>
          <TripBars bars={tripBars} columns={kolumny} openKey={openRenewalKey} onClick={onTripClick} />
          {/* Wiersz „cały dzień” (.ad): terminy kursów, daty ze Stron i odnowienia subskrypcji tego dnia.
              Powyżej 5 wpisów przewija się komórka (widać pół szóstego), żeby przyklejony wiersz nie zasłonił siatki */}
          <div className="grid" style={{ gridTemplateColumns: kolumny }}>
            <div className="flex items-center justify-end border-b border-black/[.07] px-2 text-right font-mono text-[11px] leading-[1.2] tracking-[.06em] text-muted-foreground uppercase">
              dzień
            </div>
            {days.map((dzien) => (
              <div
                key={dzien}
                data-testid={`caly-dzien-${dzien}`}
                className="flex max-h-[152px] min-h-[34px] min-w-0 flex-col gap-[3px] overflow-y-auto border-b border-l border-b-black/[.07] border-l-[#f0f0f2] p-1 [&>*]:flex-none"
              >
                {tripDues
                  .filter((e) => e.date === dzien)
                  .map((e) => (
                    // „Zapłać 620 zł” dzień przed terminem rezerwacji
                    <button
                      key={e.key}
                      type="button"
                      data-trip-key={e.key}
                      aria-expanded={openRenewalKey === e.key}
                      aria-haspopup="dialog"
                      title={e.title}
                      aria-label={e.title}
                      onClick={(ev) => onTripClick?.(e, ev.currentTarget)}
                      className="box-border flex h-6 w-full min-w-0 cursor-pointer items-center overflow-hidden rounded-[4px] border-0 px-2 text-left text-xs font-medium whitespace-nowrap outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-expanded:shadow-[0_0_0_2px_rgba(14,116,144,.3)]"
                      style={{ background: odcien(KOLOR_WYJAZDU).tlo, color: odcien(KOLOR_WYJAZDU).tekst }}
                    >
                      <span className="min-w-0 truncate">{`Zapłać ${e.rows[0].v}`}</span>
                    </button>
                  ))}
                {terms
                  .filter((t) => t.date === dzien)
                  .map((t) => {
                    const otwarte = openRenewalKey === t.key;
                    return (
                      // Znacznik terminu (.chip TMS): żółty, ikona flagi 12 px; odhaczony przekreślony
                      <button
                        key={t.key}
                        type="button"
                        data-term-key={t.key}
                        aria-expanded={otwarte}
                        aria-haspopup="dialog"
                        title={`Termin kursu ${t.courseTitle} — tylko podgląd`}
                        onClick={(e) => onTermClick?.(t, e.currentTarget)}
                        className="box-border flex h-6 w-full min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-[4px] border-0 bg-[#fdf6dc] px-2 text-left text-xs font-medium whitespace-nowrap text-[#7a5a06] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        style={{ boxShadow: otwarte ? "0 0 0 2px rgba(122,90,6,.3)" : undefined }}
                      >
                        <Flag size={12} aria-hidden="true" className="flex-none" />
                        <span className={`min-w-0 truncate ${t.done ? "line-through" : ""}`}>{t.name}</span>
                      </button>
                    );
                  })}
                {pageDates.filter((p) => p.date === dzien).map((p) => {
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
                      className="box-border flex h-6 w-full min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-[4px] border-0 bg-[#eef2fd] px-2 text-left text-xs font-medium whitespace-nowrap text-[#2643a8] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      style={{ boxShadow: otwarte ? "0 0 0 2px rgba(38,67,168,.3)" : undefined }}
                    >
                      <Table2 size={12} aria-hidden="true" className="flex-none" />
                      <span className="min-w-0 truncate">{p.title}</span>
                    </button>
                  );
                })}
                {renewals
                  .filter((r) => r.date === dzien)
                  .map((r) => {
                    const otwarte = openRenewalKey === r.key;
                    return (
                      // Chip odnowienia (.chip): szare, ikona karty 12 px, „Netflix · 43,00 zł” ucinany wielokropkiem
                      <button
                        key={r.key}
                        type="button"
                        data-renewal-key={r.key}
                        aria-expanded={otwarte}
                        aria-haspopup="dialog"
                        title={`Odnowienie ze strony ${r.pageTitle} — tylko podgląd`}
                        onClick={(e) => onRenewalClick?.(r, e.currentTarget)}
                        className="box-border flex h-6 w-full min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-[4px] border-0 bg-[#f4f4f5] px-2 text-left text-xs font-medium whitespace-nowrap text-[#3f3f46] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        style={{ boxShadow: otwarte ? "0 0 0 2px rgba(63,63,70,.3)" : undefined }}
                      >
                        <CreditCard size={12} aria-hidden="true" className="flex-none" />
                        <span className="min-w-0 truncate">
                          {r.title +
                            (r.amount !== null ? ` · ${formatMoney(r.amount)} ${currency}` : "")}
                        </span>
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>

        <div className="grid" style={{ gridTemplateColumns: kolumny }}>
          <div className="relative">
            {godziny.map((h) => (
              <div
                key={h}
                className="box-border -translate-y-[7px] px-2 text-right font-mono text-[11px] text-muted-foreground tabular-nums"
                style={{ height: wysokoscGodziny }}
              >
                {/* Etykieta siedzi na linii godziny; północ bez etykiety (styka się z nagłówkiem).
                    Tryb 12h: krótka etykieta „5 PM” (formatClockTime dałby „5:00 PM”) */}
                {h === 0
                  ? ""
                  : clock === "12"
                    ? `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`
                    : formatClockTime(h, 0, "24")}
              </div>
            ))}
            {liniaDzis !== null && (
              <span
                data-testid="etykieta-teraz"
                // Godzina „teraz” (.nowt): pomarańczowa, mono 11 px / 500, na białym tle w kolumnie godzin
                className="pointer-events-none absolute right-1.5 z-[4] -translate-y-1/2 bg-card px-0.5 font-mono text-[11px] font-medium tabular-nums"
                style={{ top: (liniaDzis / 60) * wysokoscGodziny, color: "#b54708" }}
              >
                {formatClockTime(Math.floor(liniaDzis / 60), liniaDzis % 60, clock)}
              </span>
            )}
          </div>

          {days.map((dzien, indeksDnia) => {
            const dnia = occurrences.filter((o) => o.date === dzien);
            const treningi = sport.filter((i) => i.date === dzien);
            const wyjazdowe = [...tripBlocks.filter((e) => e.date === dzien), ...skipped.filter((s) => s.date === dzien)];
            // Bloki, treningi i wpisy wyjazdu dzielą szerokość przy nakładaniu
            const uklad = layoutDay([...dnia, ...treningi, ...wyjazdowe]);
            const linia = dzien === today ? liniaDzis : null;
            // Zakreskowana przeszłość: cały miniony dzień, dziś do „teraz”
            const przeszlosc =
              dzien < today
                ? wysokoscSiatki
                : dzien === today
                  ? (nowMinutes / 60) * wysokoscGodziny
                  : 0;
            // Aktywny slot (otwarty dymek) ma pierwszeństwo przed duchem myszy, jak w makiecie
            const duch = podglad
              ? null
              : activeSlot?.date === dzien
                ? activeSlot
                : duchMyszy?.date === dzien
                  ? duchMyszy
                  : null;
            const duchAktywny = duch !== null && duch === activeSlot;
            return (
              <div
                key={dzien}
                data-testid={`kolumna-${dzien}`}
                data-kolumna={dzien}
                className="relative cursor-pointer border-l border-[#f0f0f2]"
                style={{
                  height: wysokoscSiatki,
                  backgroundImage: tloLinii,
                  // Dzisiejsza kolumna ma ledwo zielonkawe tło (.day.td)
                  backgroundColor: dzien === today ? "#fcfdfc" : undefined,
                }}
                // Klik zaraz po przeciągnięciu nie otwiera dymku ani nie wybiera slotu
                onClickCapture={tlumKlik}
                onPointerDown={(e) => {
                  // Przeciąganie po pustym miejscu tworzy zakres; bloki i przyciski mają własne gesty
                  if (
                    (e.target as HTMLElement).closest(
                      "button,a,[role=dialog],[data-uchwyt]",
                    )
                  )
                    return;
                  zacznij(e, "create");
                }}
                onClick={(e) => {
                  // Klik w blok i w ramkę pustego dnia obsługują własne przyciski
                  if (
                    (e.target as HTMLElement).closest(
                      "button,a,[role=dialog],[data-uchwyt]",
                    )
                  )
                    return;
                  onSlotClick(dzien, polgodzinaZ(e) * 30);
                }}
                onMouseMove={(e) => {
                  if (
                    (e.target as HTMLElement).closest(
                      "button,a,[role=dialog],[data-uchwyt]",
                    )
                  ) {
                    if (duchMyszy) setDuchMyszy(null);
                    return;
                  }
                  const startMin = polgodzinaZ(e) * 30;
                  if (
                    duchMyszy?.date !== dzien ||
                    duchMyszy.startMin !== startMin
                  ) {
                    setDuchMyszy({ date: dzien, startMin });
                  }
                }}
                onMouseLeave={() => setDuchMyszy(null)}
              >
                {przeszlosc > 0 && (
                  <div
                    data-testid={`przeszlosc-${dzien}`}
                    aria-hidden="true"
                    // Ukośne paski (.past) pod blokami, nie łapią wskaźnika
                    className="pointer-events-none absolute top-0 right-0 left-0"
                    style={{
                      height: przeszlosc,
                      background:
                        "repeating-linear-gradient(135deg, rgba(0,0,0,.018) 0 6px, transparent 6px 12px)",
                    }}
                  />
                )}

                {linia !== null && (
                  <div
                    data-testid="linia-teraz"
                    // Pomarańczowa linia 2 px (.nowl) z kropką 10 px na lewym końcu, pod blokami (.nowl z-index 1 < .ev 2)
                    className="pointer-events-none absolute right-0 left-0 border-t-2"
                    style={{ top: (linia / 60) * wysokoscGodziny, borderColor: KOLOR_TERAZ }}
                  >
                    <span
                      className="absolute -top-[6px] -left-[5px] size-2.5 rounded-full"
                      style={{ background: KOLOR_TERAZ }}
                    />
                  </div>
                )}

                {duch && (
                  <div
                    ref={duchAktywny ? onSlotAnchor : undefined}
                    aria-hidden="true"
                    // Jak w Dziś: najechanie rgba(0,0,0,.24) / .02; slot z otwartym „Nowym wpisem” .45 / .04.
                    // Położenie jak bloku: 4 px z boków, 1 px nad i 2 px pod
                    className={`pointer-events-none absolute box-border border border-dashed font-medium text-soft-foreground tabular-nums ${variant === "week" ? "right-1 left-1 rounded-[6px] px-2 py-1 text-xs" : "right-1 left-1 rounded-[6px] px-3 py-[7px] text-[13px]"} ${duchAktywny ? "border-black/[.45] bg-black/[.04]" : "border-black/[.24] bg-black/[.02]"}`}
                    style={{
                      top:
                        (duch.startMin / 60) * wysokoscGodziny +
                        1,
                      height: (blockMin / 60) * wysokoscGodziny - 3,
                    }}
                  >
                    {`+ ${formatClockTime(Math.floor(duch.startMin / 60), duch.startMin % 60, clock)}–${formatClockTime(Math.floor(Math.min(duch.startMin + blockMin, 1440) / 60), Math.min(duch.startMin + blockMin, 1440) % 60, clock)}`}
                  </div>
                )}

                {podglad?.date === dzien && (
                  <div
                    data-testid="podglad-przeciagania"
                    aria-hidden="true"
                    // Zaznaczany zakres i przenoszony blok jak w Dziś: przerywana ramka rgba(0,0,0,.45), tło .04
                    className={`pointer-events-none absolute z-10 box-border overflow-hidden border border-dashed border-black/[.45] bg-black/[.04] font-medium text-soft-foreground tabular-nums ${variant === "week" ? "right-1 left-1 rounded-[6px] px-2 py-1 text-xs" : "right-1 left-1 rounded-[6px] px-3 py-[7px] text-[13px]"}`}
                    style={{
                      top:
                        (podglad.startMin / 60) * wysokoscGodziny +
                        1,
                      height:
                        (podglad.durationMin / 60) * wysokoscGodziny -
                        3,
                    }}
                  >
                    {`${podglad.kind === "create" ? "Nowy blok · " : ""}${formatClockTime(Math.floor(podglad.startMin / 60), podglad.startMin % 60, clock)}–${formatClockTime(Math.floor((podglad.startMin + podglad.durationMin) / 60), (podglad.startMin + podglad.durationMin) % 60, clock)}`}
                  </div>
                )}

                <div className="absolute inset-0">
                  {dnia.map((o, indeksBloku) => {
                    const pozycja = uklad.find((u) => u.key === o.key);
                    const kolumna = pozycja?.col ?? 0;
                    const kolumn = pozycja?.cols ?? 1;
                    const kategoria = categories.find(
                      (k) => k.id === o.categoryId,
                    );
                    const kolor = odcien(kategoria?.color ?? KOLOR_BRAK);
                    // Blok nie wychodzi poza dolną krawędź siatki
                    const czas = Math.min(o.durationMin, 1440 - o.startMin);
                    const koniec = o.startMin + czas;
                    const godzinyBloku = `${formatClockTime(Math.floor(o.startMin / 60), o.startMin % 60, clock)}–${formatClockTime(Math.floor(koniec / 60), koniec % 60, clock)}`;
                    // Wysokość jak w makiecie (bez 3 px odstępu): poniżej 34 px jedna linia z tytułem,
                    // od 40 px pod tytułem godziny
                    const wysokosc = (czas / 60) * wysokoscGodziny - 3;
                    const kompakt = wysokosc < 34;
                    // Blok krótszy niż 30 min: bez górnej i dolnej ramki, żeby linia tekstu się zmieściła
                    const ciasny = czas < 30;
                    const zaznaczony = selectedKey === o.key;
                    // Status jak w Dziś (klucz `blockId:oryginalna data`)
                    const status = statuses.get(o.key)?.status ?? "planned";
                    const zrobiony = status === "done";
                    const trwa = status === "running";
                    // Rozliczone bloki są przygaszone (makieta .ev.done, .ev.no)
                    const przygaszony =
                      zrobiony || status === "missed" || status === "partial";
                    return (
                      <div
                        key={o.key}
                        data-testid={`blok-${o.key}`}
                        // Odstępy wg makiety: 4 px z boków, 1 px nad i 2 px pod.
                        // Krótki blok (kompakt) bez odstępów w pionie: przycisk zajmuje całą wysokość
                        // Wejście (pop) z opóźnieniem jak w makiecie: 40 ms na kolumnę, 30 ms na blok
                        data-wejscie={wejscie || undefined}
                        className={`absolute box-border px-1 focus-within:z-[2]${klasyWejscia} ${zaznaczony ? "z-[1]" : ""}${kompakt ? "" : " pt-px pb-0.5"}${podglad?.key === o.key ? " opacity-40" : ""}`}
                        style={{
                          top: (o.startMin / 60) * wysokoscGodziny,
                          height: (czas / 60) * wysokoscGodziny,
                          left: `${(kolumna / kolumn) * 100}%`,
                          width: `${100 / kolumn}%`,
                          animationDelay: wejscie
                            ? `${indeksDnia * 40 + indeksBloku * 30}ms`
                            : undefined,
                        }}
                      >
                        <button
                          type="button"
                          data-occurrence-key={o.key}
                          data-status={status}
                          onClick={(e) => onBlockClick(o.key, e.currentTarget)}
                          // Przeciągnięcie przesuwa blok; ruch poniżej 4 px zostaje zwykłym klikiem
                          onPointerDown={(e) =>
                            zacznij(e, "move", { occurrence: o })
                          }
                          title={`${o.title} ${godzinyBloku}`}
                          // Nazwa dostępna wg makiety: tytuł, dzień i godziny, status; seria dopisuje „cykliczny”
                          aria-label={`${o.title}, ${DNI_PELNE[weekdayOf(dzien)]} ${godzinyBloku}, ${NAZWA_STATUSU[status]}${o.recurring ? ", cykliczny" : ""}`}
                          // Fokus jako outline z odstępem: inline boxShadow zaznaczenia nie może go zasłonić
                          className={`box-border flex h-full w-full cursor-pointer flex-col items-stretch gap-px overflow-hidden rounded-[6px] px-2 text-left outline-none transition-[box-shadow,transform] duration-150 hover:-translate-y-px hover:shadow-[0_4px_12px_rgba(16,24,40,.1)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${kompakt ? "justify-center py-0" : "py-[5px]"}${przygaszony ? " opacity-[.82]" : ""}`}
                          style={{
                            // .ev: tło i ramka w odcieniu kategorii, tekst w ciemnym odcieniu
                            background: kolor.tlo,
                            border: `1px solid ${kolor.ramka}`,
                            color: kolor.tekst,
                            ...(ciasny
                              ? { borderTopWidth: 0, borderBottomWidth: 0 }
                              : {}),
                            boxShadow: zaznaczony
                              ? `0 0 0 2px ${KOLOR_ZAZNACZENIA}`
                              : trwa
                                ? `0 0 0 2px ${KOLOR_TRWA}`
                                : undefined,
                          }}
                        >
                          <span className="flex min-w-0 items-center gap-[5px] text-xs leading-4 font-semibold whitespace-nowrap">
                            {trwa && (
                              <span
                                aria-hidden="true"
                                className="size-[7px] flex-none rounded-full"
                                style={{ background: KOLOR_TRWA }}
                              />
                            )}
                            {zrobiony && (
                              <Check
                                size={11}
                                strokeWidth={3}
                                aria-hidden="true"
                                className="flex-none"
                              />
                            )}
                            {status === "missed" && (
                              <X
                                size={11}
                                strokeWidth={3}
                                color="#b42318"
                                aria-hidden="true"
                                className="flex-none"
                              />
                            )}
                            {/* „Do potwierdzenia”: żółta kropka przed tytułem (makieta .dot #e2b93b) */}
                            {status === "pending" && (
                              <span
                                aria-hidden="true"
                                className="size-[7px] flex-none rounded-full bg-[#e2b93b]"
                              />
                            )}
                            <span className="min-w-0 truncate">{o.title}</span>
                          </span>
                          {wysokosc >= 40 && (
                            <span className="block truncate font-mono text-[11px] leading-[14px] tabular-nums">
                              {godzinyBloku}
                            </span>
                          )}
                        </button>
                        {/* Dolny uchwyt rozciągania (tylko bloki ≥ 30 min, krótsze da się kliknąć i chwycić); klawiatura korzysta z edycji w dymku */}
                        {czas >= 30 && (
                          <div
                            data-testid={`uchwyt-${o.key}`}
                            data-uchwyt
                            aria-hidden="true"
                            onPointerDown={(e) =>
                              zacznij(e, "resize", { occurrence: o })
                            }
                            className="absolute right-1 bottom-0 left-1 h-1.5 cursor-ns-resize"
                          />
                        )}
                      </div>
                    );
                  })}
                  {treningi.map((i, indeksTreningu) => {
                    const pozycja = uklad.find((u) => u.key === i.key);
                    const kolumna = pozycja?.col ?? 0;
                    const kolumn = pozycja?.cols ?? 1;
                    const czas = Math.min(i.durationMin, 1440 - i.startMin);
                    const koniec = i.startMin + czas;
                    const godzinyTreningu = `${formatClockTime(Math.floor(i.startMin / 60), i.startMin % 60, clock)}–${formatClockTime(Math.floor(koniec / 60), koniec % 60, clock)}`;
                    const wysokosc = (czas / 60) * wysokoscGodziny - 3;
                    const kompakt = wysokosc < 34;
                    const ciasny = czas < 30;
                    const kolor = odcien(SPORT_COLOR);
                    const statusTreningu = sportStatus(i, { today, nowMin: nowMinutes });
                    const niezrobiony = statusTreningu === "missed";
                    return (
                      <div
                        key={i.key}
                        data-testid={`sport-${i.key}`}
                        className={`absolute box-border px-1${klasyWejscia}${kompakt ? "" : " pt-px pb-0.5"}`}
                        style={{
                          top: (i.startMin / 60) * wysokoscGodziny,
                          height: (czas / 60) * wysokoscGodziny,
                          left: `${(kolumna / kolumn) * 100}%`,
                          width: `${100 / kolumn}%`,
                          animationDelay: wejscie
                            ? `${indeksDnia * 40 + (dnia.length + indeksTreningu) * 30}ms`
                            : undefined,
                        }}
                      >
                        {/* Link (nie przycisk): kolumna nie zaczyna na nim przeciągania, a klik
                            otwiera dymek treningu. Trening (.ev.wo): białe tło, przerywana ramka
                            w kolorze Sportu i ikona aktywności; wykonany wyblakły jak zrobiony blok */}
                        <Link
                          href={sportItemHref(i)}
                          data-sport-key={i.key}
                          aria-haspopup="dialog"
                          aria-expanded={openSportKey === i.key}
                          onClick={(e) => onSportClick?.(i, e)}
                          data-planned={i.planned || undefined}
                          data-status={statusTreningu}
                          draggable={false}
                          title={`${i.title} ${godzinyTreningu}`}
                          aria-label={`${i.title}, ${DNI_PELNE[weekdayOf(dzien)]} ${godzinyTreningu}, ${SPORT_STATUS_LABEL[statusTreningu]}, trening`}
                          className={`box-border flex h-full w-full flex-col items-stretch gap-px overflow-hidden rounded-[6px] bg-background px-2 text-left outline-none transition-[box-shadow,transform] duration-150 hover:-translate-y-px hover:shadow-[0_4px_12px_rgba(16,24,40,.1)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${kompakt ? "justify-center py-0" : "py-[5px]"}${statusTreningu === "done" || niezrobiony ? " opacity-[.82]" : ""}`}
                          style={{
                            // Niezrobiony: szary jak niezrobiony blok, z ×
                            border: `1px dashed ${niezrobiony ? "#a1a1aa" : SPORT_COLOR}`,
                            color: niezrobiony ? "#52525b" : kolor.tekst,
                            ...(ciasny
                              ? { borderTopWidth: 0, borderBottomWidth: 0 }
                              : {}),
                          }}
                        >
                          <span className="flex min-w-0 items-center gap-[5px] text-xs leading-4 font-semibold whitespace-nowrap">
                            {niezrobiony ? (
                              <X size={11} strokeWidth={3} color="#b42318" aria-hidden="true" className="flex-none" />
                            ) : (
                              <Activity size={11} strokeWidth={2.5} aria-hidden="true" className="flex-none" />
                            )}
                            <span className="min-w-0 truncate">{i.title}</span>
                          </span>
                          {wysokosc >= 40 && (
                            <span className="block truncate font-mono text-[11px] leading-[14px] tabular-nums">
                              {godzinyTreningu}
                            </span>
                          )}
                        </Link>
                      </div>
                    );
                  })}
                  {wyjazdowe.map((w, indeks) => {
                    const pozycja = uklad.find((u) => u.key === w.key);
                    const kolumn = pozycja?.cols ?? 1;
                    const pominiety = "training" in w;
                    const punkt = !pominiety && w.kind === "point";
                    const barwa = pominiety ? (w.color ?? KOLOR_BRAK) : KOLOR_WYJAZDU;
                    const kolor = odcien(barwa);
                    const czas = w.durationMin;
                    const godzinyWpisu = pominiety
                      ? `${formatClockTime(Math.floor(w.startMin / 60), w.startMin % 60, clock)}–${formatClockTime(Math.floor(w.endMin / 60), w.endMin % 60, clock)}`
                      : w.time;
                    const wysokosc = (czas / 60) * wysokoscGodziny - 3;
                    const kompakt = wysokosc < 34;
                    const ciasny = czas < 30;
                    return (
                      <div
                        key={w.key}
                        data-testid={`wyjazd-${w.key}`}
                        className={`absolute box-border px-1 focus-within:z-[2]${klasyWejscia}${kompakt ? "" : " pt-px pb-0.5"}${podglad?.key === w.key ? " opacity-40" : ""}`}
                        style={{
                          top: (w.startMin / 60) * wysokoscGodziny,
                          height: (czas / 60) * wysokoscGodziny,
                          left: `${((pozycja?.col ?? 0) / kolumn) * 100}%`,
                          width: `${100 / kolumn}%`,
                          animationDelay: wejscie
                            ? `${indeksDnia * 40 + (dnia.length + treningi.length + indeks) * 30}ms`
                            : undefined,
                        }}
                      >
                        <button
                          type="button"
                          data-trip-key={w.key}
                          aria-haspopup="dialog"
                          aria-expanded={openRenewalKey === w.key}
                          onClick={(e) => onTripClick?.(w, e.currentTarget)}
                          // Pominięte zajęcie nie daje się przeciągać, a gest nad nim nie zaznacza zakresu
                          onPointerDown={pominiety ? undefined : (e) => zacznij(e, "move", { occurrence: w })}
                          title={`${w.title} ${godzinyWpisu}`}
                          aria-label={`${w.title}, ${DNI_PELNE[weekdayOf(dzien)]} ${godzinyWpisu}, ${pominiety ? "Pominięty" : "Wyjazd"}`}
                          // Wpis wyjazdu (.ev.tr) ma kreskę z lewej; pominięty (.ev.skp): białe tło, przerywana ramka, przekreślony
                          className={`box-border flex h-full w-full cursor-pointer flex-col items-stretch gap-px overflow-hidden rounded-[6px] px-2 text-left outline-none transition-[box-shadow,transform] duration-150 hover:-translate-y-px hover:shadow-[0_4px_12px_rgba(16,24,40,.1)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${kompakt ? "justify-center py-0" : "py-[5px]"}${pominiety ? " opacity-60" : ""}`}
                          style={{
                            background: pominiety ? "#fff" : kolor.tlo,
                            border: `1px ${pominiety ? "dashed" : "solid"} ${pominiety && w.training ? barwa : kolor.ramka}`,
                            color: kolor.tekst,
                            ...(ciasny ? { borderTopWidth: 0, borderBottomWidth: 0 } : {}),
                            ...(pominiety ? {} : { borderLeftWidth: 3 }),
                            boxShadow: openRenewalKey === w.key ? `0 0 0 2px ${KOLOR_ZAZNACZENIA}` : undefined,
                          }}
                        >
                          <span className="flex min-w-0 items-center gap-[5px] text-xs leading-4 font-semibold whitespace-nowrap">
                            {pominiety && w.training && <Activity size={11} strokeWidth={2.5} aria-hidden="true" className="flex-none" />}
                            <span className={`min-w-0 truncate${pominiety ? " line-through" : ""}`}>{w.title}</span>
                          </span>
                          {wysokosc >= 40 && (
                            <span className="block truncate font-mono text-[11px] leading-[14px] tabular-nums">
                              {godzinyWpisu}
                            </span>
                          )}
                        </button>
                        {punkt && czas >= 30 && (
                          <div
                            data-testid={`uchwyt-${w.key}`}
                            data-uchwyt
                            aria-hidden="true"
                            title="Przeciągnij, żeby zmienić długość"
                            onPointerDown={(e) => zacznij(e, "resize", { occurrence: w })}
                            className="absolute right-1 bottom-0 left-1 h-[7px] cursor-ns-resize"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
