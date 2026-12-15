"use client";

// Szczegóły nawyku (CMHabitDetail): nagłówek z zakresem, odczyt czterech liczb, miesiąc z panelem dnia, notatki,
// a po prawej następny raz, 8 tygodni i harmonogram. Tu jest cały stan: widoczny dzień, okna i komunikaty z „Cofnij”.
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ellipsis, PenLine } from "lucide-react";
import { toast } from "sonner";

import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TooltipProvider } from "@/components/ui/tooltip";
import { addDays } from "@/features/calendar/view-range";
import { NotificationBell } from "@/features/notifications/inbox";
import { showLimit } from "@/features/plan/limits";
import { BLAD_ZAPISU, useUndoToast } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { Wynik, Znaczek } from "@/features/sport/sport-readouts";
import { useSportClock } from "@/features/sport/use-sport-clock";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { addHabitNote, deleteHabitNote, setHabitArchived, setHabitPinned, undoHabitArchive } from "./actions";
import { DeleteHabitDialog } from "./delete-habit-dialog";
import { HabitDayPanel, STAN_DNIA, type HabitNote } from "./habit-day-panel";
import { dayState } from "./habit-day-toggle";
import { LastWeeks, NextTime, ScheduleTimeline } from "./habit-detail-side";
import { HabitDialog } from "./habit-dialog";
import { HabitIcon } from "./habit-icon";
import { HabitMonth } from "./habit-month";
import { HabitNotes } from "./habit-notes";
import { formatQty } from "./habit-qty-popover";
import type { HabitDetailData } from "./load-habits";
import {
  activeVersion,
  archivedSince,
  canCheck,
  currentStreak,
  isMinutes,
  isPlanned,
  linkOn,
  monthDayState,
  recordStreak,
  scheduleOn,
  successRate,
  totalChecks,
} from "./model";
import { describeSchedule, longDate, longRange, restoredNote, shortDate, streakUnit } from "./text";
import { useHabitsStore, type DayValue } from "./use-habits-store";

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const OKRUSZEK = "rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus";
const POZYCJA = "rounded-[6px] px-2 py-1.5 text-[13px] leading-5 font-medium text-foreground focus:bg-black/[.04]";
const PLAKIETKA = "inline-flex h-5 items-center rounded-[4px] px-1.5 text-[11px] font-medium tracking-[.04em] normal-case";
const ZAKRESY = [
  [7, "7 dni"],
  [30, "30 dni"],
  ["all", "Od początku"],
] as const;

export function HabitDetail({ data }: { data: HabitDetailData }) {
  const { today, weekStart, clock, series } = data;
  const habit = data.habits[0];
  const { push } = useRouter();
  const undoToast = useUndoToast();
  // Tylko odświeżenie po północy, żeby wczoraj nie zostało „dziś”
  useSportClock({ today, nowMin: data.nowMin, timezone: data.timezone });
  const { checks, progress, save } = useHabitsStore(data);
  const [zakres, setZakres] = useState<7 | 30 | "all">(30);
  const [okno, setOkno] = useState<"edycja" | "usuwanie" | null>(null);
  const menu = useRef<HTMLButtonElement>(null);
  // Widoczny miesiąc i wybrany dzień; null = bieżący miesiąc i jego ostatni dzień z planu
  const [widok, setWidok] = useState<{ month: string | null; date: IsoDate | null; moved: boolean }>({
    month: null,
    date: null,
    moved: false,
  });
  // Usunięte notatki znikają od razu; błąd je przywraca
  const [ukryte, setUkryte] = useState<string[]>([]);
  const notes = data.notes.filter((n) => !ukryte.includes(n.id));

  const miesiac = widok.month ?? today.slice(0, 7);
  const ostatni = miesiac === today.slice(0, 7) ? today : addDays(`${addDays(`${miesiac}-28`, 4).slice(0, 7)}-01`, -1);
  let dzien = widok.date;
  for (let d = ostatni; dzien === null && d.slice(0, 7) === miesiac; d = addDays(d, -1)) {
    if (canCheck(habit, d, today)) dzien = d;
  }
  const wybrany = dzien ?? ostatni;
  const pokazDzien = (date: IsoDate) =>
    setWidok((w) => ({ month: date.slice(0, 7), date, moved: w.moved || date.slice(0, 7) !== miesiac }));

  const wArchiwum = archivedSince(habit, today) !== null;
  const wersja = activeVersion(habit, today) ?? habit.schedules[0];
  const harmonogram = wersja ? describeSchedule(wersja).replaceAll(", ", " · ") : "";
  const poczatek = habit.schedules[0]?.validFrom;
  const blok = wArchiwum ? undefined : series.find((s) => s.id === linkOn(habit, today)?.blockId);
  const przypomnienie = habit.remindAt && formatClockTime(Number(habit.remindAt.slice(0, 2)), Number(habit.remindAt.slice(3, 5)), clock);

  // Zmiana dnia od razu na całym ekranie; „Cofnij” oddaje poprzednie odhaczenie albo część ilości
  function zmien(date: IsoDate, value: DayValue) {
    const bylo = dayState(habit, checks, progress, date, today);
    // Odhaczony dzień może mieć więcej minut niż cel, więc wpisany cel też jest zmianą
    if (bylo.done === value.done && bylo.qty === value.qty && !(value.done && isMinutes(habit.goalUnit ?? null))) return;
    const id = `${habit.id}|${date}`;
    const zapisz = (v: DayValue) => {
      const zapis = save(habit.id, date, v);
      void zapis.then(({ ok }) => !ok && toast.dismiss(id));
      return zapis;
    };
    const undoes = zapisz(value);
    const stan = value.done
      ? STAN_DNIA.done
      : value.qty
        ? `${formatQty(value.qty)} z ${formatQty(habit.goalQty ?? 0)} ${habit.goalUnit}`
        : STAN_DNIA[monthDayState(habit, new Map(), date, today)];
    toast(`${shortDate(date)}: ${stan}`, {
      id,
      // Odhaczenia spoza obecnego planu serwer nie przyjmie z powrotem
      action: canCheck(habit, date, today)
        ? {
            label: "Cofnij",
            onClick: () => void zapisz(bylo.done ? { done: true, qty: null, undoes } : { done: false, qty: bylo.qty }),
          }
        : undefined,
    });
  }

  async function dodajNotatke(date: IsoDate, tekst: string) {
    const w = await addHabitNote(habit.id, date, tekst).catch(() => null);
    if (!w?.ok) {
      toast.error(w?.message ?? BLAD_ZAPISU);
      return false;
    }
    const { id } = w;
    undoToast(`Dodano notatkę do ${longDate(date, today)}`, id ? () => deleteHabitNote(id) : undefined);
    return true;
  }

  async function usunNotatke(n: HabitNote) {
    setUkryte((u) => [...u, n.id]);
    const w = await deleteHabitNote(n.id).catch(() => null);
    if (!w?.ok) {
      setUkryte((u) => u.filter((id) => id !== n.id));
      toast.error(w?.message ?? BLAD_ZAPISU);
      return;
    }
    undoToast(`Usunięto notatkę z ${shortDate(n.date)}`, () => addHabitNote(habit.id, n.date, n.text));
  }

  async function archiwizuj(czy: boolean) {
    const w = await setHabitArchived(habit.id, czy, czy ? {} : { fitToday: true }).catch(() => null);
    if (!w?.ok) {
      if (!showLimit(w)) toast.error(w?.message ?? BLAD_ZAPISU);
      return { ok: false };
    }
    const { undo, hiddenFromToday } = w;
    undoToast(
      czy
        ? `Zarchiwizowano „${habit.name}”. Znajdziesz go w Archiwum.`
        : `Przywrócono „${habit.name}”${restoredNote(hiddenFromToday)}`,
      undo && (() => undoHabitArchive(habit.id, undo)),
    );
    return { ok: true };
  }

  async function przypnij() {
    const w = await setHabitPinned(habit.id, !habit.pinned).catch(() => null);
    if (!w?.ok) return void toast.error(w?.message ?? BLAD_ZAPISU);
    undoToast(habit.pinned ? "Odpięto z paska bocznego" : "Przypięto w pasku bocznym");
  }

  // Odczyt
  const seria = currentStreak(habit, checks, today, weekStart);
  const rekord = recordStreak(habit, checks, today, weekStart);
  const lacznie = totalChecks(habit.id, checks);
  const skutecznosc = successRate(habit, checks, today, zakres);
  let dniZPlanu = 0;
  let tri: Parameters<typeof Znaczek>[0]["tri"] | undefined;
  if (zakres !== "all") {
    for (let i = 0; i < zakres; i++) if (isPlanned(habit, addDays(today, -i))) dniZPlanu++;
    // Porównujemy tylko z całym poprzednim okresem; nawyk założony w jego trakcie nie ma z czym
    const pelne = poczatek !== undefined && poczatek <= addDays(today, 1 - 2 * zakres);
    const poprzednio = pelne ? successRate(habit, checks, addDays(today, -zakres), zakres) : null;
    // Nieodhaczony dzisiejszy plan zaniża wynik, więc spadek pokazujemy dopiero po nim (jak „Ten tydzień” na pulpicie)
    const wToku = isPlanned(habit, today) && !checks.get(habit.id)?.has(today);
    const roznica = skutecznosc === null || poprzednio === null ? null : skutecznosc - poprzednio;
    if (roznica !== null && (roznica >= 0 || !wToku)) {
      tri = {
        dir: roznica > 0 ? "up" : roznica < 0 ? "dn" : "eq",
        h: roznica === 0 ? `Tyle samo co w poprzednich ${zakres} dniach` : `${roznica > 0 ? "+" : "−"}${Math.abs(roznica)} pkt ${roznica > 0 ? "więcej" : "mniej"} niż w poprzednich ${zakres} dniach`,
        d: `Teraz ${skutecznosc}%, w poprzednich ${zakres} dniach ${poprzednio}%.`,
      };
    }
  }
  // Dwa ostatnie miesiące; poprzedni tylko, gdy nawyk już wtedy był
  const daty = [...(checks.get(habit.id) ?? [])];
  const miesiace = [addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7), today.slice(0, 7)]
    .filter((m, i) => i === 1 || (poczatek && m >= poczatek.slice(0, 7)))
    .map((m) => `${MIESIACE[Number(m.slice(5)) - 1].slice(0, 3)} ${daty.filter((d) => d.startsWith(m)).length}`);
  const odPoczatku = poczatek ? `od ${longDate(poczatek, today)}` : "";
  const odczyt = [
    {
      k: "Seria",
      v: String(seria.value),
      u: streakUnit(wersja?.type, seria.value),
      d: harmonogram,
      sub: wersja?.type === "times_per_week" ? "z rzędu ze spełnionym celem" : "z rzędu w dni z planu",
    },
    {
      k: "Skuteczność",
      v: skutecznosc === null ? "—" : String(skutecznosc),
      u: skutecznosc === null ? "" : "%",
      tri,
      d: zakres === "all" ? odPoczatku : "",
      sub:
        zakres === "all"
          ? "od początku śledzenia"
          : skutecznosc === null
            ? "bez dni z planu w tym czasie"
            : `ostatnie ${zakres} dni${scheduleOn(habit, today)?.type === "times_per_week" ? "" : `, ${dniZPlanu} z planu`}`,
    },
    { k: "Odhaczeń łącznie", v: String(lacznie), u: lacznie === 1 ? "raz" : "razy", d: miesiace.join(" · "), sub: odPoczatku },
    {
      k: "Najdłuższa seria",
      v: String(rekord.value),
      u: streakUnit(wersja?.type, rekord.value),
      d: rekord.value ? longRange(rekord.from, rekord.to, today) : "",
      sub: rekord.value ? "rekord nawyku" : "po pierwszym odhaczeniu",
    },
  ];

  return (
    <div data-testid="web-nawyk" className="flex min-w-0 flex-col">
      <header className="flex min-h-14 items-center justify-between gap-3 border-b border-border bg-white px-8 py-2">
        <nav aria-label="Okruszki" className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <HeaderSidebarToggle />
          <Link href="/dzis" className={OKRUSZEK}>
            rhytm
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/nawyki" className={cn(OKRUSZEK, "flex-none")}>
            Nawyki i sen
          </Link>
          <span aria-hidden="true">/</span>
          <b className="min-w-0 truncate font-medium text-foreground">{habit.name}</b>
        </nav>
        <div className="flex flex-none items-center gap-2">
          <NotificationBell />
          <Button
            variant="outline"
            className="gap-1.5 border-black/10 bg-white hover:bg-[#f6f6f6] hover:text-foreground has-[>svg]:px-4"
            onClick={() => setOkno("edycja")}
          >
            <PenLine aria-hidden="true" className="size-[15px]" />
            Edytuj
          </Button>
          {/* modal={false}: „Usuń nawyk…” otwiera okno, a menu modalne blokowałoby kliknięcia pod nim */}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                ref={menu}
                variant="outline"
                aria-label="Więcej akcji"
                className="border-black/10 bg-white hover:bg-[#f6f6f6] hover:text-foreground has-[>svg]:px-4"
              >
                <Ellipsis aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={6}
              className="flex w-60 flex-col gap-0.5 rounded-lg border-black/[.07] p-1.5 shadow-lg data-[state=open]:[animation:rh-mnin_.18s_cubic-bezier(.16,1,.3,1)_both]!"
            >
              <DropdownMenuItem className={POZYCJA} onSelect={() => void przypnij()}>
                {habit.pinned ? "Odepnij z paska bocznego" : "Przypnij w pasku bocznym"}
              </DropdownMenuItem>
              <DropdownMenuItem className={cn(POZYCJA, "block")} onSelect={() => void archiwizuj(!wArchiwum)}>
                {wArchiwum ? "Przywróć" : "Archiwizuj"}
                {!wArchiwum && (
                  <span className="block text-xs leading-4 font-normal text-[#52525b]">historia zostaje, przestaje przypominać</span>
                )}
              </DropdownMenuItem>
              <DropdownMenuSeparator className="-mx-1.5 my-1 bg-black/[.07]" />
              <DropdownMenuItem className={cn(POZYCJA, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => setOkno("usuwanie")}>
                Usuń nawyk…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <div className={cn("mb-4 flex items-end justify-between gap-4", WEJSCIE)}>
          <div className="min-w-0">
            <span className="kk inline-flex items-center gap-2">
              <HabitIcon icon={habit.icon} color={habit.color} size="xs" />
              :: 01 · Nawyki · szczegóły
              {habit.pinned && <span className={cn(PLAKIETKA, "bg-[#f4f4f5] text-[#52525b]")}>przypięty</span>}
              {wArchiwum && <span className={cn(PLAKIETKA, "bg-[#fdf4d7] text-[#7a5a06]")}>zarchiwizowany</span>}
            </span>
            <h1 className="m-0 mt-1.5 -mb-1 truncate pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              {habit.name}
              <span aria-hidden="true" className="text-[#8a8a86]">
                {" / szczegóły"}
              </span>
            </h1>
            <p className="m-0 mt-1.5 text-sm leading-5 break-words text-[#52525b]">
              {[
                harmonogram,
                blok && `zadanie w bloku ${blok.title}`,
                !wArchiwum && przypomnienie && `przypomnienie ${przypomnienie}`,
                poczatek && `śledzony ${odPoczatku}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <ToggleGroup
            type="single"
            aria-label="Zakres statystyk"
            value={String(zakres)}
            onValueChange={(v) => {
              const nowy = ZAKRESY.find(([z]) => String(z) === v);
              if (nowy) setZakres(nowy[0]);
            }}
            className={cn(SEG, "flex-none")}
          >
            {ZAKRESY.map(([z, t]) => (
              <ToggleGroupItem key={z} value={String(z)} className={cn(SEG_ITEM, "text-sm")}>
                {t}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <TooltipProvider>
          <section
            aria-label="Podsumowanie"
            className={cn("grid grid-cols-4 rounded-[12px] border border-black/[.07] bg-white shadow-xs [animation-delay:60ms] max-[1100px]:grid-cols-2", WEJSCIE)}
          >
            {odczyt.map((r) => (
              <div key={r.k} role="group" aria-label={r.k} className="flex min-w-0 flex-col gap-1.5 border-l border-black/[.07] px-6 py-5 first:border-l-0 max-[1100px]:nth-3:border-l-0 max-[1100px]:nth-[n+3]:border-t">
                <span className="kk truncate">{r.k}</span>
                <Wynik v={r.v} u={r.u} tri={r.tri} />
                {r.d && (
                  <span title={r.d} className={cn("truncate font-mono text-[13px] leading-5", r.k === "Seria" ? "text-[#7a5a06]" : "text-[#52525b]")}>
                    {r.d}
                  </span>
                )}
                {r.sub && <span className="truncate font-mono text-xs leading-5 text-muted-foreground">{r.sub}</span>}
              </div>
            ))}
          </section>
        </TooltipProvider>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <div className={cn("[animation-delay:120ms]", WEJSCIE)}>
              <HabitMonth
                habit={habit}
                checks={checks}
                progress={progress}
                noteDays={new Set(notes.map((n) => n.date))}
                today={today}
                weekStart={weekStart}
                month={miesiac}
                date={wybrany}
                animate={widok.moved}
                onMonth={(month) => setWidok({ month, date: null, moved: true })}
                onDate={pokazDzien}
              >
                <HabitDayPanel
                  habit={habit}
                  date={wybrany}
                  today={today}
                  status={monthDayState(habit, checks, wybrany, today)}
                  day={dayState(habit, checks, progress, wybrany, today)}
                  notes={notes.filter((n) => n.date === wybrany)}
                  // Wybrany domyślnie dzień nie może się zmienić o północy pod ręką użytkownika
                  onPin={() => pokazDzien(wybrany)}
                  onChange={(v) => {
                    pokazDzien(wybrany);
                    zmien(wybrany, v);
                  }}
                  onAddNote={dodajNotatke}
                  onDeleteNote={(n) => void usunNotatke(n)}
                />
              </HabitMonth>
            </div>
            <div className={cn("[animation-delay:180ms]", WEJSCIE)}>
              <HabitNotes habit={habit} checks={checks} notes={notes} today={today} onDate={pokazDzien} />
            </div>
          </div>
          <aside className="flex min-w-0 flex-col gap-4">
            <div className={cn("[animation-delay:100ms]", WEJSCIE)}>
              <NextTime habit={habit} checks={checks} series={series} remindAt={przypomnienie} today={today} weekStart={weekStart} clock={clock} />
            </div>
            <div className={cn("[animation-delay:140ms]", WEJSCIE)}>
              <LastWeeks habit={habit} checks={checks} today={today} weekStart={weekStart} />
            </div>
            <div className={cn("[animation-delay:180ms]", WEJSCIE)}>
              <ScheduleTimeline habit={habit} series={series} today={today} clock={clock} />
            </div>
          </aside>
        </div>
      </div>

      {okno === "edycja" && (
        <HabitDialog
          open
          onOpenChange={(o) => !o && setOkno(null)}
          habit={habit}
          weekStart={weekStart}
          clock={clock}
          today={today}
          series={series}
          archived={[]}
          // todayCount liczy tylko aktywne nawyki, więc ten z archiwum w nim nie siedzi
          naDzisTeraz={data.todayCount - (habit.showOnToday && !wArchiwum ? 1 : 0)}
        />
      )}
      {okno === "usuwanie" && (
        <DeleteHabitDialog
          habitId={habit.id}
          name={habit.name}
          checks={lacznie}
          notes={notes.length}
          blockTitle={blok?.title}
          onArchive={wArchiwum ? undefined : () => archiwizuj(true)}
          onDeleted={() => push("/nawyki")}
          onClose={() => {
            setOkno(null);
            // Pozycja menu, która otworzyła okno, już zniknęła
            window.setTimeout(() => menu.current?.focus());
          }}
        />
      )}
    </div>
  );
}
