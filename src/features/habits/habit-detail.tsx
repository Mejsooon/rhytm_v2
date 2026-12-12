"use client";

// Szczegóły nawyku na komputerze (NWHabitDetail.dc.html): okruszki, karta skuteczności, klikalny kalendarz,
// notatki i zwijana historia harmonogramu.
import { useState } from "react";
import { toast } from "sonner";
import Link from "next/link";
import {
  BellIcon,
  CalendarIcon,
  PenLineIcon,
  EllipsisIcon,
} from "lucide-react";

import {
  Button,
  KpiStrip,
  Segment,
  StatusBadge,
  ActionPopover,
  MENU_ITEM,
  MENU_ITEM_DANGER,
  type KpiItem,
} from "@/components/controls";
import { DNI_PELNE, MIESIACE_DOP } from "@/features/calendar/pl";
import { rowsForm } from "@/features/pages/rows-label";
import { formatDatePl } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { DeleteHabitDialog } from "./delete-habit-dialog";
import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { NotificationBell } from "@/features/notifications/inbox";
import { HabitDialog } from "./habit-dialog";
import { HabitMonth } from "./habit-month";
import { HabitNotes } from "./habit-notes";
import type { HabitDetailData } from "./load-habits";
import {
  archivedSince,
  habitColor,
  habitInitials,
  isPlanned,
  scheduleOn,
  weeklyRates,
  currentStreak,
  longestStreak,
  successRate30,
  totalChecks,
} from "./model";
import { cn } from "@/lib/utils";
import { setHabitArchived, setHabitPinned, undoHabitArchive } from "./actions";
import { useHabitsStore } from "./use-habits-store";
import { describeSchedule, streakLabel } from "./text";
import { showLimit } from "@/features/plan/limits";

// „12 dni” → wartość „12” i jednostka „dni” (jednostka mniejszą czcionką jak „razy” w makiecie)
function wartoscSerii(seria: { value: number; unit: "days" | "weeks" }) {
  const [wartosc, ...jednostka] = streakLabel(seria).split(" ");
  return { wartosc, jednostka: jednostka.join(" ") };
}

export function HabitDetail({ data }: { data: HabitDetailData }) {
  const habit = data.habits[0];
  const [edycja, setEdycja] = useState(false);
  const [usuwanie, setUsuwanie] = useState(false);
  const [menu, setMenu] = useState(false);
  const [zakres, setZakres] = useState<"30" | "all">("30");
  const [historiaOtwarta, setHistoriaOtwarta] = useState(false);
  // Odhaczenia z optymistycznymi zmianami (klik w kalendarzu); błąd zapisu cofa zmianę i pokazuje toast
  const { checks, toggle } = useHabitsStore(data);
  const zArchiwum = archivedSince(habit, data.today) !== null;

  async function archiwizuj(czy: boolean) {
    const wynik = await setHabitArchived(habit.id, czy).catch(() => null);
    if (!wynik?.ok) {
      if (!showLimit(wynik)) toast.error(wynik?.message ?? "Nie udało się zapisać. Spróbuj ponownie.");
      return;
    }
    setUsuwanie(false);
    toast.success(czy ? "Nawyk zarchiwizowany. Historia zostaje." : "Nawyk przywrócony.", {
      action: {
        label: "Cofnij",
        onClick: async () => {
          const cofniete = await undoHabitArchive(habit.id, wynik.undo).catch(() => null);
          if (!cofniete?.ok && !showLimit(cofniete))
            toast.error(cofniete?.message ?? "Nie udało się zapisać. Spróbuj ponownie.");
        },
      },
    });
  }

  async function przypnij(czy: boolean) {
    const wynik = await setHabitPinned(habit.id, czy).catch(() => null);
    if (!wynik?.ok) {
      if (!showLimit(wynik)) toast.error(wynik?.message ?? "Nie udało się zapisać. Spróbuj ponownie.");
    }
  }

  const dniOdhaczone = checks.get(habit.id) ?? new Set<string>();

  const obecnaSeria = currentStreak(habit, checks, data.today, data.weekStart);
  const najdluzszaSeria = longestStreak(habit, checks, data.today, data.weekStart);
  const seria = wartoscSerii(obecnaSeria);
  const najdluzsza = wartoscSerii(najdluzszaSeria);
  const lacznie = totalChecks(habit.id, checks);

  // Obowiązująca dziś wersja; gdy wszystkie są w przyszłości — pierwsza
  const biezaca = scheduleOn(habit, data.today) ?? habit.schedules[0];
  const pierwszaData = habit.schedules[0]?.validFrom;

  // Podtytuł jako odznaki: harmonogram, przypomnienie (gdy włączone), „od” pierwszej wersji
  const harmonogram = biezaca ? describeSchedule(biezaca) : "";
  let przypomnienie: string | null = null;
  let godzinaPrzypomnienia: string | null = null;
  if (habit.remindAt) {
    const [g, m] = habit.remindAt.split(":").map(Number);
    godzinaPrzypomnienia = formatClockTime(g, m, data.clock);
    przypomnienie = `przypomnienie ${godzinaPrzypomnienia}`;
  }

  // Skuteczność od początku: odhaczenia / oczekiwane od pierwszej wersji do dziś
  // (dni z planu liczą się po 1, X/tydz. po X/7 na dzień — jak successRate30); odhaczenie poza planem
  // (osierocone zmianą harmonogramu) się nie liczy, jak w successRate30; bez oczekiwanych → brak danych
  let oczekiwaneOdPoczatku = 0;
  let zrobioneOdPoczatku = 0;
  for (let d = pierwszaData ?? data.today; pierwszaData && d <= data.today; d = addDays(d, 1)) {
    const wersja = scheduleOn(habit, d);
    if (wersja === null) continue;
    const xNaTydzien = wersja.type === "times_per_week";
    if (xNaTydzien) oczekiwaneOdPoczatku += (wersja.timesPerWeek ?? 0) / 7;
    else if (isPlanned(habit, d)) oczekiwaneOdPoczatku++;
    if (dniOdhaczone.has(d) && (xNaTydzien || isPlanned(habit, d))) zrobioneOdPoczatku++;
  }
  const skutecznoscOdPoczatku =
    oczekiwaneOdPoczatku > 0
      ? Math.min(100, Math.round((zrobioneOdPoczatku / oczekiwaneOdPoczatku) * 100))
      : null;
  const skutecznosc30 = successRate30(habit, checks, data.today);
  const skutecznosc = zakres === "30" ? skutecznosc30 : skutecznoscOdPoczatku;
  // Plakietka przy „Skuteczność”: zmiana względem poprzednich 30 dni albo „od początku”
  const poprzednie30 = successRate30(habit, checks, addDays(data.today, -30));
  let plakietka: { tekst: string; klasy: string } | null = null;
  if (zakres === "all") {
    plakietka = { tekst: "od początku", klasy: "bg-subtle text-[#52525b]" };
  } else if (skutecznosc30 !== null && poprzednie30 !== null) {
    const roznica = skutecznosc30 - poprzednie30;
    plakietka = {
      tekst: `${roznica > 0 ? "+" : roznica < 0 ? "−" : ""}${Math.abs(roznica)} pkt vs wcześniej`,
      klasy:
        roznica > 0
          ? "bg-[#e3ede5] text-brand-foreground"
          : roznica < 0
            ? "bg-warning-soft text-warning-foreground"
            : "bg-subtle text-[#52525b]",
    };
  }

  // W tym miesiącu: odhaczone i pominięte (zaplanowane do wczoraj bez odhaczenia)
  let zrobioneWMiesiacu = 0;
  let pominieteWMiesiacu = 0;
  for (let d = `${data.today.slice(0, 7)}-01`; d <= data.today; d = addDays(d, 1)) {
    if (dniOdhaczone.has(d)) zrobioneWMiesiacu++;
    else if (d < data.today && isPlanned(habit, d)) pominieteWMiesiacu++;
  }
  const formaPominietych = rowsForm(pominieteWMiesiacu);
  const pominieteTekst = `${pominieteWMiesiacu} ${formaPominietych === "one" ? "pominięty" : formaPominietych === "few" ? "pominięte" : "pominiętych"}`;

  // Tygodnie od startu (01.10 → 17.11 = 48 dni = 7 tygodni); start w przyszłości → 0 (bez plakietki)
  const tygodnieOdStartu = pierwszaData
    ? Math.max(0, Math.ceil(((Date.parse(data.today) - Date.parse(pierwszaData)) / 86_400_000 + 1) / 7))
    : 0;
  const formaTygodni = rowsForm(tygodnieOdStartu);

  // „Nowy rekord” (makieta: streak > poprzedni rekord): rekord sprzed obecnej serii liczymy z odhaczeń
  // bez tych, które tworzą obecną serię; plakietka tylko przy serii ≥ 3 („w formie”) ostro dłuższej od niego
  const bezObecnejSerii = new Set(dniOdhaczone);
  if (obecnaSeria.unit === "days") {
    // seria dzienna = ostatnie N odhaczonych dni z planu
    const dniSerii = [...dniOdhaczone].filter((d) => d <= data.today && isPlanned(habit, d)).sort().reverse();
    for (const d of dniSerii.slice(0, obecnaSeria.value)) bezObecnejSerii.delete(d);
  } else {
    // seria tygodniowa = ostatnie N tygodni ze spełnionym celem
    let doUsuniecia = obecnaSeria.value;
    const wszystkieTygodnie = weeklyRates(habit, checks, data.today, data.weekStart, tygodnieOdStartu + 1);
    for (const t of [...wszystkieTygodnie].reverse()) {
      if (doUsuniecia === 0) break;
      if (t.target === 0 || t.done < t.target) continue;
      for (const d of dniOdhaczone) if (d >= t.from && d <= addDays(t.from, 6)) bezObecnejSerii.delete(d);
      doUsuniecia--;
    }
  }
  const poprzedniRekord = longestStreak(
    habit,
    new Map([[habit.id, bezObecnejSerii]]),
    data.today,
    data.weekStart,
  ).value;
  const nowyRekord = obecnaSeria.value >= 3 && obecnaSeria.value > poprzedniRekord;

  // 3 kafelki (makieta bez „Skuteczność”, ta jest w pierścieniu)
  const kafelki: KpiItem[] = [
    {
      label: "Obecna seria",
      value: seria.wartosc,
      unit: seria.jednostka,
      delta: obecnaSeria.value >= 3 ? "w formie" : "odbuduj",
      tone: obecnaSeria.value >= 3 ? "up" : "dn",
    },
    {
      label: "Najdłuższa seria",
      value: najdluzsza.wartosc,
      unit: najdluzsza.jednostka,
      ...(nowyRekord ? { delta: "nowy rekord", tone: "up" as const } : { tone: "eq" as const }),
    },
    zakres === "30"
      ? biezaca?.type === "times_per_week"
        ? { label: "W tym miesiącu", value: String(zrobioneWMiesiacu), unit: "razy", tone: "eq" }
        : {
            label: "W tym miesiącu",
            value: String(zrobioneWMiesiacu),
            unit: `z ${zrobioneWMiesiacu + pominieteWMiesiacu}`,
            delta: pominieteTekst,
            tone: pominieteWMiesiacu > 0 ? "dn" : "up",
          }
      : {
          label: "Łącznie",
          value: String(lacznie),
          unit: "razy",
          delta: tygodnieOdStartu === 0 ? undefined : `${tygodnieOdStartu} ${formaTygodni === "one" ? "tydzień" : formaTygodni === "few" ? "tygodnie" : "tygodni"}`,
          tone: "lime",
        },
  ];

  const kolor = habitColor(habit.name);
  const tygodnie = weeklyRates(habit, checks, data.today, data.weekStart, 8);
  const celTygodnia = tygodnie[tygodnie.length - 1].target;

  // Następny dzień z harmonogramu: dziś, jeśli jest w planie i niezrobiony, inaczej najbliższy w ciągu 14 dni
  let nastepny: string | null = null;
  let dzisWPlanie = false;
  for (let i = 0; i <= 14; i++) {
    const d = addDays(data.today, i);
    if (!isPlanned(habit, d)) continue;
    if (i === 0) {
      dzisWPlanie = true;
      if (dniOdhaczone.has(d)) continue;
    }
    nastepny = d;
    break;
  }
  // Numer dnia tygodnia 1 = pn … 7 = nd
  const dzienTygodnia = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() || 7;

  // Historia: od najnowszej; zakres kończy się dzień przed początkiem następnej wersji.
  // Bieżąca wersja jest w nagłówku karty, po rozwinięciu widać pozostałe.
  const historia = [...habit.schedules]
    .reverse()
    .map((wersja, i, wszystkie) => {
      const nastepna = i === 0 ? null : wszystkie[i - 1];
      let zakres = `od ${formatDatePl(wersja.validFrom)}`;
      if (nastepna) {
        zakres = `${formatDatePl(wersja.validFrom).slice(0, 5)} – ${formatDatePl(addDays(nastepna.validFrom, -1))}`;
      }
      return {
        klucz: wersja.validFrom,
        zakres,
        opis: describeSchedule(wersja),
      };
    })
    .filter((w) => w.klucz !== biezaca?.validFrom);

  return (
    <>
      <div
        data-testid="web-nawyk"
        className="flex min-w-0 flex-col"
      >
        {/* .topbar z coss.css: okruszki .crumb (rodzic jako link, nazwa skracana wielokropkiem) i akcje */}
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border bg-white px-8 py-2">
          <div className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
            <HeaderSidebarToggle />
            <span>rhytm</span>
            <span>/</span>{" "}
            <Link
              href="/nawyki"
              className="flex-none rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus"
            >
              Nawyki i sen
            </Link>{" "}
            <span>/</span>{" "}
            <b className="min-w-0 truncate font-medium text-foreground">
              {habit.name}
            </b>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <NotificationBell />
            {/* .btndo i .btnp z ikonami jak w makiecie */}
            <Button onClick={() => setEdycja(true)}>
              <PenLineIcon aria-hidden="true" className="size-4" />
              Edytuj
            </Button>
            <ActionPopover
              open={menu}
              onOpenChange={setMenu}
              align="end"
              width={200}
              className="p-1"
              trigger={
                <Button icon aria-label="Więcej akcji">
                  <EllipsisIcon aria-hidden="true" className="size-4" />
                </Button>
              }
            >
              <button
                type="button"
                className={MENU_ITEM}
                onClick={() => {
                  setMenu(false);
                  void przypnij(!habit.pinned);
                }}
              >
                {habit.pinned ? "Odepnij" : "Przypnij"}
              </button>
              <button
                type="button"
                className={MENU_ITEM}
                onClick={() => {
                  setMenu(false);
                  void archiwizuj(!zArchiwum);
                }}
              >
                {zArchiwum ? "Przywróć" : "Archiwizuj"}
              </button>
              <button
                type="button"
                className={cn(MENU_ITEM, MENU_ITEM_DANGER)}
                onClick={() => {
                  setMenu(false);
                  setUsuwanie(true);
                }}
              >
                Usuń nawyk…
              </button>
            </ActionPopover>
          </div>
        </header>

        {/* .nw-page: 30px 32px 40px, odstęp 20 px, do 1400 px */}
        <div className="box-border flex w-full max-w-[1400px] flex-col gap-5 px-8 pt-[30px] pb-10">
          {/* .nw-head: tytuł z odznakami po lewej, zakres po prawej */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3.5">
              <span
                aria-hidden="true"
                className="flex size-11 flex-none items-center justify-center rounded-xl text-sm font-semibold"
                style={{ background: kolor.bg, color: kolor.fg }}
              >
                {habitInitials(habit.name)}
              </span>
              <div className="min-w-0">
              <h1 className="m-0 truncate text-2xl font-semibold tracking-[-0.02em]">
                {habit.name}
              </h1>
              {/* Odznaki .bdg.sec.lg z ikonami (kalendarz, dzwonek) i .bdg.out.lg z datą startu */}
              <div
                data-testid="web-podtytul"
                className="mt-2 flex flex-wrap gap-1.5 tabular-nums"
              >
                {harmonogram && (
                  <StatusBadge tone="gray" size="lg">
                    <CalendarIcon aria-hidden="true" className="size-3" />
                    {harmonogram}
                  </StatusBadge>
                )}
                {przypomnienie && (
                  <StatusBadge tone="gray" size="lg">
                    <BellIcon aria-hidden="true" className="size-3" />
                    {przypomnienie}
                  </StatusBadge>
                )}
                {pierwszaData && (
                  <StatusBadge tone="outline" size="lg">
                    {`od ${formatDatePl(pierwszaData)}`}
                  </StatusBadge>
                )}
                {habit.pinned && (
                  <StatusBadge tone="outline" size="lg">
                    w pasku bocznym
                  </StatusBadge>
                )}
              </div>
              </div>
            </div>
            <Segment
              ariaLabel="Zakres statystyk"
              value={zakres}
              onChange={setZakres}
              options={[
                { value: "30", label: "30 dni" },
                { value: "all", label: "Od początku" },
              ]}
            />
          </div>

          {/* Karta „hh”: lewa kolumna 304 px (pierścień i Następny raz), prawa: 3 kafelki i 8 tygodni */}
          <section
            aria-label="Podsumowanie nawyku"
            className="grid grid-cols-[304px_minmax(0,1fr)] overflow-hidden rounded-lg border border-border bg-white max-[1100px]:grid-cols-1"
          >
            <div className="flex flex-col gap-3.5 border-r border-black/[.07] bg-brand-soft px-6 py-5 max-[1100px]:border-r-0 max-[1100px]:border-b">
              <div className="flex items-center justify-between gap-2">
                <h2 className="m-0 text-[15px] font-semibold">Skuteczność</h2>
                {plakietka && (
                  <span
                    className={cn(
                      "inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium whitespace-nowrap tabular-nums",
                      plakietka.klasy,
                    )}
                  >
                    {plakietka.tekst}
                  </span>
                )}
              </div>
              <div className="relative size-[132px] self-center">
                <svg
                  width="132"
                  height="132"
                  viewBox="0 0 132 132"
                  role="img"
                  aria-label={skutecznosc === null ? "Skuteczność: brak danych" : `Skuteczność ${skutecznosc}%`}
                >
                  <circle cx="66" cy="66" r="55" fill="none" stroke="#ffffff" strokeWidth="11" />
                  <circle
                    cx="66"
                    cy="66"
                    r="55"
                    fill="none"
                    className="stroke-brand"
                    strokeWidth="11"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={`${skutecznosc ?? 0} 100`}
                    transform="rotate(-90 66 66)"
                  />
                </svg>
                <div aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
                  <b className="text-[32px] leading-[34px] font-semibold tracking-[-0.03em] text-brand-foreground tabular-nums">
                    {skutecznosc === null ? "—" : `${skutecznosc}%`}
                  </b>
                  <span className="text-xs text-[#52525b]">
                    {zakres === "30" || !pierwszaData ? "30 dni" : `od ${formatDatePl(pierwszaData).slice(0, 5)}`}
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-2.5 border-t border-[rgba(47,82,57,.14)] pt-3.5">
                <h3 className="m-0 text-[13px] font-medium text-[#52525b]">Następny raz</h3>
                {nastepny ? (
                  <div className="flex items-center gap-3">
                    <span className="grid size-11 flex-none place-items-center rounded-xl bg-[#18181b] font-semibold text-[#fde68a] tabular-nums">
                      {Number(nastepny.slice(8))}
                    </span>
                    <span className="min-w-0 flex-1">
                      <b className="block font-semibold">
                        {`${DNI_PELNE[dzienTygodnia(nastepny)]}, ${Number(nastepny.slice(8))} ${MIESIACE_DOP[Number(nastepny.slice(5, 7)) - 1]}`}
                      </b>
                      {godzinaPrzypomnienia && (
                        <span className="text-xs text-muted-foreground">{`przypomnienie o ${godzinaPrzypomnienia}`}</span>
                      )}
                    </span>
                  </div>
                ) : (
                  <p className="m-0 text-[15px] font-medium">Brak w planie</p>
                )}
                {!dzisWPlanie && (
                  <p className="m-0 text-[13px] text-[#52525b]">
                    {`Dziś (${DNI_PELNE[dzienTygodnia(data.today)].toLowerCase()}) nie ma go w planie, więc seria się nie psuje.`}
                  </p>
                )}
              </div>
            </div>
            <div className="flex min-w-0 flex-col">
              <KpiStrip bare items={kafelki} />
              <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-1">
                <span className="font-medium">Skuteczność tygodniowa</span>
                <span className="text-xs text-muted-foreground">
                  {celTygodnia > 0 ? `ostatnie 8 tygodni · cel ${celTygodnia} z ${celTygodnia}` : "ostatnie 8 tygodni"}
                </span>
              </div>
              <div
                role="img"
                aria-label={`Skuteczność w ostatnich 8 tygodniach: ${tygodnie.map((t) => `${formatDatePl(t.from).slice(0, 5)} ${t.done} z ${t.target}`).join(", ")} (bieżący tydzień w toku).`}
                className="grid flex-1 grid-cols-8 items-end gap-3 px-5 pt-2 pb-[18px]"
              >
                {tygodnie.map((t, i) => {
                  const procent = t.target > 0 ? Math.round((Math.min(t.done, t.target) / t.target) * 100) : 0;
                  const biezacy = i === tygodnie.length - 1;
                  return (
                    <div
                      key={t.from}
                      className={cn(
                        "flex min-w-0 flex-col items-center gap-1.5 text-xs",
                        biezacy ? "font-semibold text-foreground" : "text-[#52525b]",
                      )}
                    >
                      <span className="tabular-nums">{`${t.done}/${t.target}`}</span>
                      <span className="flex h-[150px] w-full max-w-14 items-end overflow-hidden rounded-md bg-subtle">
                        {/* Bieżący tydzień żółty jak w skrypcie makiety; reszta: cel → brand, ≥ 2/3 → data, mniej → brand-border */}
                        <i
                          className={cn(
                            "block w-full rounded-t-md",
                            biezacy ? "bg-[#facc15]" : procent >= 100 ? "bg-brand" : procent >= 66 ? "bg-data" : "bg-brand-border",
                          )}
                          style={{ height: `${Math.max(4, procent)}%` }}
                        />
                      </span>
                      <span className={cn("whitespace-nowrap", !biezacy && "text-[#6b6b73]")}>
                        {formatDatePl(t.from).slice(0, 5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* .hd: kalendarz | Notatki + Harmonogram (360 px) */}
          <div className="grid grid-cols-[minmax(0,1fr)_360px] items-start gap-4 max-[1100px]:grid-cols-1">
            <HabitMonth
              // Klucz resetuje widok po przejściu północy na nowy miesiąc
              key={data.today.slice(0, 7)}
              habit={habit}
              checks={dniOdhaczone}
              today={data.today}
              weekStart={data.weekStart}
              maxMonth={data.today.slice(0, 7)}
              onToggle={(date) => void toggle(habit.id, date)}
              partial={new Set(data.progress.filter((p) => p.qty > 0).map((p) => p.date))}
            />
            <div className="flex min-w-0 flex-col gap-4">
              <HabitNotes habitId={habit.id} today={data.today} notes={data.notes} />
              {/* Harmonogram: bieżąca wersja, „Historia” rozwija poprzednie */}
              <section
                aria-labelledby="harmonogram-t"
                className="relative flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-white bg-clip-padding shadow-card"
              >
                <div className="flex items-center justify-between gap-2.5 px-5 py-3.5">
                  <span className="min-w-0">
                    <span id="harmonogram-t" className="block text-xs text-muted-foreground tabular-nums">
                      {biezaca ? `Harmonogram · od ${formatDatePl(biezaca.validFrom)}` : "Harmonogram"}
                    </span>
                    <b className="font-medium">{harmonogram || "brak"}</b>
                  </span>
                  {historia.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={historiaOtwarta}
                      onClick={() => setHistoriaOtwarta(!historiaOtwarta)}
                    >
                      {historiaOtwarta ? "Ukryj historię" : "Historia"}
                    </Button>
                  )}
                </div>
                {historiaOtwarta && (
                  <>
                    {historia.map((w) => (
                      <div
                        key={w.klucz}
                        className="flex items-center justify-between gap-3 border-t border-black/[.06] px-5 py-[11px]"
                      >
                        <span className="min-w-0">
                          <span className="block text-xs text-muted-foreground tabular-nums">{w.zakres}</span>
                          <b className="font-medium">{w.opis}</b>
                        </span>
                        <StatusBadge tone="gray">{w.klucz > data.today ? "następny" : "poprzedni"}</StatusBadge>
                      </div>
                    ))}
                    <p className="m-0 border-t border-black/[.06] px-5 pt-2.5 pb-3.5 text-xs text-muted-foreground">
                      Zmiana harmonogramu nie przelicza przeszłych dni.
                    </p>
                  </>
                )}
              </section>
            </div>
          </div>
        </div>

        <HabitDialog
          open={edycja}
          onOpenChange={setEdycja}
          habit={habit}
          weekStart={data.weekStart}
          clock={data.clock}
          today={data.today}
          series={data.series}
          archived={[]}
          // todayCount liczy tylko aktywne nawyki, więc ten z archiwum w nim nie siedzi
          naDzisTeraz={data.todayCount - (habit.showOnToday && !zArchiwum ? 1 : 0)}
        />
        <DeleteHabitDialog
          habitId={habit.id}
          name={habit.name}
          history={{ checks: lacznie, notes: data.notes.length }}
          onArchive={zArchiwum ? undefined : () => archiwizuj(true)}
          open={usuwanie}
          onOpenChange={setUsuwanie}
        />
      </div>
    </>
  );
}
