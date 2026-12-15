"use client";

// „02 · Przebieg dnia” (CMTodayFlow: .lg-o, .lg-bar, .lg, .lg-r, .lg-x, .lg-pop; spec makiety §3):
// pasek 06–24, tabela bloków, nawyków i snu według godzin, rozwijane zadania (otwarty jeden blok),
// ✓/× potwierdzania, „Zakończ” i „⋯” trwającego bloku, „Przenieś” bloków w planie i niezrobionych.
// Zapis podpina rodzic (today-view); okno „Zakończyć…?” jest w finish-dialog.tsx.
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronDown, Ellipsis, X } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { CalendarData, CategoryRow } from "@/features/calendar/load-calendar";
import { minutesNow } from "@/features/calendar/load-calendar";
import type { HabitBlockItem } from "@/features/habits/block-items";
import { formatQty, HabitQtyPopover } from "@/features/habits/habit-qty-popover";
import type { HabitQty } from "@/features/habits/load-habits";
import type { TaskRow } from "@/features/tasks/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { TRIP_CATEGORY, type FlowRow, type flowBar } from "./flow-model";
import { moveProposals, type Busy, type Proposal } from "./slots-model";
import { ProjectTaskLink } from "./project-task-link";
import { POWODY, suggestion, type TodayBlock } from "./status-model";
import { PASTEL } from "./today-stats";

const pad = (n: number) => String(n).padStart(2, "0");
// Sekundy → „12 min przed czasem” / „o czasie” / „3 min po czasie” (skrypt makiety: early)
export const przedCzasem = (s: number) =>
  s > 90 ? `${Math.round(s / 60)} min przed czasem` : s < -60 ? `${Math.round(-s / 60)} min po czasie` : "o czasie";

// .btn.s z makiety (32 px, px 12) na shadcn Button
const BTN_S = "h-8 rounded-md px-3 text-sm shadow-xs";
// .ck: kwadratowy checkbox 16 px (nawyk, zadanie)
export const CK =
  "relative grid size-4 flex-none cursor-pointer place-content-center rounded-[4px] border border-[#8a8a86] after:absolute after:-inset-1.5 bg-white p-0 text-transparent shadow-xs outline-none focus-visible:border-[#3f7350] focus-visible:shadow-[0_0_0_3px_rgba(63,115,80,.25)] aria-pressed:border-[#3f7350] aria-pressed:bg-[#3f7350] aria-pressed:text-white";

// Ikona stanu wiersza (.lst): kółko 16 px
const LST: Record<FlowRow["state"], string> = {
  done: "border-[#3f7350] bg-[#3f7350] text-white",
  partial: "border-[#3f7350] bg-[linear-gradient(90deg,#3f7350_50%,#fff_50%)]",
  missed: "border-[#b42318] bg-white after:h-[1.5px] after:w-2 after:bg-[#b42318]",
  pending: "border-[#d08a2a] after:text-[11px] after:leading-[10px] after:font-semibold after:text-[#b45309] after:content-['?']",
  ask: "border-[#d08a2a] after:text-[11px] after:leading-[10px] after:font-semibold after:text-[#b45309] after:content-['?']",
  running: "border-0 bg-[#d0682a] animate-[rh-pulse_1s_ease-in-out_infinite]",
  planned: "border-dashed border-[#8a8a86]",
  sleep: "border-[#c3ccdb] bg-[#c3ccdb] text-white",
  sleepPlan: "border-dashed border-[#8a8a86]",
  habit: "",
  habitDone: "",
  trip: "border-dashed border-[#0e7490]",
  tripPast: "border-[#0e7490] bg-[#0e7490] text-white",
};

// Kolor tekstu „co dalej” (.lg-m)
const INFO: Partial<Record<FlowRow["state"], string>> = {
  done: "text-[#2f5239]",
  habitDone: "text-[#2f5239]",
  partial: "text-[#8a6a1f]",
  missed: "text-[#b42318]",
  pending: "text-[#b45309]",
  ask: "text-[#b45309]",
  running: "font-medium text-[#b54708]",
};

// Przezroczystość segmentów paska (.lg-bar .sg.*)
const SEG: Partial<Record<FlowRow["state"], string>> = {
  planned: "opacity-45",
  pending: "opacity-70",
  ask: "opacity-70",
  missed:
    "opacity-35 bg-[image:repeating-linear-gradient(135deg,rgba(255,255,255,.7)_0_2px,transparent_2px_5px)]",
  partial: "bg-[image:linear-gradient(90deg,transparent_50%,rgba(255,255,255,.55)_50%)]",
  running: "shadow-[inset_0_0_0_1px_rgba(0,0,0,.08)]",
  sleepPlan: "opacity-45",
  trip: "opacity-45",
};
// Wiersze i segmenty, które można filtrować po kategorii
const maKategorie = (r: { kind: FlowRow["kind"] }) => r.kind === "block" || r.kind === "trip";

export function DayFlow({
  rows,
  bar,
  summary,
  nowMin,
  timezone,
  clock,
  today,
  tasks,
  projectTasks,
  habitItems,
  progress,
  categories,
  busy,
  notes,
  onToggleHabit,
  onToggleTask,
  onConfirm,
  onReject,
  onFinish,
  onExtend,
  onSkip,
  onMove,
  onLater,
  num = "02",
  banner = null,
  empty = false,
  skipped = null,
  onAdd,
}: {
  rows: FlowRow[];
  bar: ReturnType<typeof flowBar>;
  summary: string;
  nowMin: number;
  timezone: string;
  clock: "24" | "12";
  today: IsoDate;
  tasks: TaskRow[];
  // Projekt i kamień zadania (po project_task_id)
  projectTasks?: CalendarData["projectTasks"];
  // Nawyki w blokach po kluczu wystąpienia i częściowe ilości
  habitItems: Map<string, HabitBlockItem[]>;
  progress: HabitQty[];
  categories: CategoryRow[];
  busy: Busy[];
  // Dopiski po akcji z tej sesji („2 zadania → jutro”), po kluczu wystąpienia
  notes: Record<string, string>;
  // date = dzień wystąpienia (blok z wczoraj odhacza wczoraj); qty = wpisana ilość nawyku ilościowego
  onToggleHabit: (habitId: string, date: IsoDate, qty?: number) => void;
  onToggleTask: (taskId: string, done: boolean) => void;
  onConfirm: (b: TodayBlock) => void;
  onReject: (b: TodayBlock) => void;
  // leftSec: sekundy do końca bloku (tekst „N min przed czasem”)
  onFinish: (b: TodayBlock, leftSec: number) => void;
  onExtend: (b: TodayBlock) => void;
  onSkip: (b: TodayBlock) => void;
  onMove: (b: TodayBlock, p: Proposal) => void;
  // „Później” w panelu „Sugestia” bloku, który właśnie się skończył (tryb „koniec bloku”)
  onLater: (key: string) => void;
  // Numer sekcji (nowe konto przesuwa numerację o 1) i belka trybu (wieczór, dzień wolny) nad tabelą
  num?: string;
  banner?: ReactNode;
  // Nowe konto: zamiast tabeli stan pusty z „Dodaj blok”
  empty?: boolean;
  // Stałe zajęcia pominięte dziś przez wyjazd i adres, pod którym się je zmienia
  skipped?: { names: string; href: string } | null;
  onAdd: () => void;
}) {
  // Rozwinięty blok: undefined = domyślnie trwający (jeśli ma zadania), null = żaden
  const [otwarty, setOtwarty] = useState<string | null | undefined>(undefined);
  // Filtr kategorii (CMTodayFlow .lg-bar .sg jako przyciski): zostają bloki tej kategorii, reszta wierszy się zwija.
  // null = bez filtra, "" = bloki bez kategorii (categoryId null nie może znaczyć dwóch rzeczy naraz)
  const [filtr, setFiltr] = useState<string | null>(null);
  // Po pierwszym użyciu filtra wiersze wracają bez opóźnienia wejścia (makieta: .cfi animation-delay 0)
  const [filtrowano, setFiltrowano] = useState(false);
  const kat = (id: string | null) => id ?? "";
  const nazwaKategorii = (id: string | null) =>
    id === TRIP_CATEGORY.id ? TRIP_CATEGORY.name : (categories.find((c) => c.id === id)?.name ?? "Bez kategorii");
  const ustawFiltr = (f: string | null) => {
    setFiltr(f);
    setFiltrowano(true);
  };
  const trwajacy = rows.find((r) => r.state === "running");

  // Odliczanie trwającego bloku co sekundę. Start z minuty serwera (ten sam HTML przy hydratacji),
  // nowa minuta od rodzica zastępuje licznik.
  const [sek, setSek] = useState(nowMin * 60);
  const [sekDla, setSekDla] = useState(nowMin);
  if (sekDla !== nowMin) {
    setSekDla(nowMin);
    setSek(nowMin * 60);
  }
  const tyka = trwajacy !== undefined;
  useEffect(() => {
    if (!tyka) return;
    const id = window.setInterval(() => setSek(minutesNow(timezone) * 60 + new Date().getSeconds()), 1000);
    return () => window.clearInterval(id);
  }, [tyka, timezone]);

  const kolor = (categoryId: string | null) => {
    if (categoryId === TRIP_CATEGORY.id) return TRIP_CATEGORY.pastel;
    const k = categories.find((c) => c.id === categoryId);
    return k ? (PASTEL[k.color.toLowerCase()] ?? "#c4c4cc") : "#c4c4cc";
  };
  const zadaniaBloku = (b: TodayBlock) =>
    tasks
      .filter((t) => t.block_id === b.blockId && t.occurrence_date === b.origDate)
      .sort((a, c) => a.position - c.position);
  const godz = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  // „X razy w tygodniu” ponad cel zmienia miejsce po kliknięciu (znika z bloku albo do niego wraca): fokus zostaje w tabeli
  const lista = useRef<HTMLOListElement>(null);
  // Czy przy wciśnięciu myszy na nazwie nawyku jego okienko ilości było otwarte
  const okienkoOtwarte = useRef(false);
  const odhaczNawyk = (habitId: string, date: IsoDate, qty?: number) => {
    onToggleHabit(habitId, date, qty);
    window.setTimeout(() => {
      if (document.activeElement === document.body) lista.current?.focus({ preventScroll: true });
    });
  };

  return (
    <section aria-labelledby="lg-t" className="relative rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <span className="kk whitespace-nowrap" id="lg-t">
          :: {num} · <b>Przebieg dnia</b> · {empty ? "brak bloków" : summary}
        </span>
        <span className="flex items-center gap-3">
          {filtr !== null && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 rounded-md px-3 text-[13px] shadow-xs"
              aria-label={`Usuń filtr: ${nazwaKategorii(filtr)}`}
              onClick={() => ustawFiltr(null)}
            >
              <i aria-hidden="true" className="size-2 rounded-[3px]" style={{ background: kolor(filtr) }} />
              {nazwaKategorii(filtr)}
              <X size={14} aria-hidden="true" />
            </Button>
          )}
          <Link href="/kalendarz" className="kk underline hover:text-[#18181b]">
            Kalendarz →
          </Link>
        </span>
      </div>

      {/* Pasek 06–24 (.lg-o): segmenty bloków to przyciski filtra kategorii, sen i godziny tylko obraz */}
      <div className="px-6 pt-3.5 pb-1.5">
        <div role="group" aria-label="Filtr kategorii" className="relative h-2.5 overflow-hidden rounded-full bg-black/5">
          <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-black/[.04]" style={{ width: `${bar.now}%` }} />
          {bar.segments.map((s, i) => {
            const klasa = cn(
              "absolute inset-y-0 origin-left animate-[rh-sgin_.7s_cubic-bezier(.16,1,.3,1)_both] rounded-[2px] transition-[left,width,opacity] duration-400",
              SEG[s.state],
              filtr !== null && maKategorie(s) && kat(s.categoryId) !== filtr && "opacity-15!",
            );
            const styl = {
              left: `${s.left}%`,
              width: `${s.width}%`,
              background: s.kind === "sleep" ? "#d9dfe9" : kolor(s.categoryId),
              animationDelay: `${200 + i * 60}ms`,
            };
            if (!maKategorie(s)) return <i key={s.key} aria-hidden="true" className={klasa} style={styl} />;
            const nazwa = nazwaKategorii(s.categoryId);
            const wlaczony = filtr === kat(s.categoryId);
            const opis =
              wlaczony
                ? `Usuń filtr: ${nazwa}`
                : `Pokaż tylko: ${nazwa} (${rows.find((x) => x.key === s.key)?.title ?? ""})`;
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={wlaczony}
                aria-label={opis}
                title={opis}
                className={cn(klasa, "cursor-pointer border-0 p-0 outline-none hover:brightness-[.88] focus-visible:shadow-[inset_0_0_0_2px_#18181b]")}
                style={styl}
                onClick={() => ustawFiltr(wlaczony ? null : kat(s.categoryId))}
              />
            );
          })}
          <b aria-hidden="true" className="pointer-events-none absolute -inset-y-0.5 w-0.5 -translate-x-px bg-[#d0682a]" style={{ left: `${bar.now}%` }} />
        </div>
        <div aria-hidden="true" className="relative mt-1 h-4 font-mono text-[11px] text-muted-foreground">
          <span className="absolute left-0">06:00</span>
          <span className="absolute left-1/3 -translate-x-1/2">12:00</span>
          <span className="absolute left-2/3 -translate-x-1/2">18:00</span>
          <span className="absolute right-0">24:00</span>
        </div>
      </div>

      {banner}

      {empty ? (
        // Nowe konto (CMEmptyToday .emp)
        <div className="flex flex-col items-start gap-1.5 px-6 py-5">
          <span className="kk">Nic teraz nie trwa</span>
          <b className="text-[15px] font-semibold">Zaplanuj pierwszy blok</b>
          <p className="m-0 max-w-[520px] text-[13.5px] text-muted-foreground">
            Tutaj zobaczysz, co robisz, ile zostało i listę zadań na ten blok. Bloki, nawyki i sen ułożą się w jedną tabelę
            według godzin.
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <Button className="h-9 rounded-md px-4 shadow-none" onClick={onAdd}>
              Dodaj blok
            </Button>
            <span className="text-[13px] text-muted-foreground">
              albo wciśnij{" "}
              <kbd className="rounded-[4px] border border-black/10 bg-white px-1 font-mono text-[11px] text-[#52525b]">Ctrl ⇧ K</kbd>{" "}
              i wpisz „bieg 10 km jutro 7:00”
            </span>
          </div>
        </div>
      ) : (
      <ol ref={lista} tabIndex={-1} aria-label="Plan dnia w kolejności godzin" className="m-0 list-none px-0 pt-1 pb-2 outline-none">
        {rows.map((r, k) => {
          const b = r.block;
          const zadania = b ? zadaniaBloku(b) : [];
          const nawyki = (b && habitItems.get(b.key)) ?? [];
          // Postęp liczy zadania i nawyki bloku
          const razem = zadania.length + nawyki.length;
          const ma = razem > 0;
          // Blok, który właśnie się skończył: rozwinięcie z panelem „Sugestia” także bez zadań
          const pyta = r.state === "ask" && b !== null;
          const rozw = ma || pyta;
          const zrobione = zadania.filter((t) => t.done).length + nawyki.filter((n) => n.done).length;
          const otw = rozw && (otwarty === undefined ? r.state === "running" || pyta : otwarty === r.key);
          const nawyk = r.kind === "habit";
          const zrobionyNawyk = r.state === "habitDone";
          const live = r.state === "running";
          const zostalo = live ? r.endMin * 60 - sek : 0;
          const wszystkie = live && ma && zrobione === razem;
          // Niezrobiony blok: w wierszu samo słowo, powód albo dopisek w dymku
          const powod =
            r.state !== "missed" ? null : b?.reason ? { k: "Powód", v: POWODY[b.reason] } : notes[r.key] ? { k: "Zostało", v: notes[r.key] } : null;
          const info = live
            ? zostalo >= 0
              ? `zostało ${Math.floor(zostalo / 60)}:${pad(zostalo % 60)}`
              : `po czasie ${Math.floor(-zostalo / 60)}:${pad(-zostalo % 60)}`
            : notes[r.key] && !powod
              ? `${r.next} · ${notes[r.key]}`
              : r.next;
          const doPotwierdzenia = r.state === "pending";
          const przenies = b && (r.state === "planned" || r.state === "missed" || doPotwierdzenia || pyta);
          // Poza filtrem: wiersz zwija się do zera (height auto ↔ 0 dzięki interpolate-size) i wypada z fokusu
          const ukryty = filtr !== null && (!maKategorie(r) || kat(r.categoryId) !== filtr);
          return (
            <li
              key={r.key}
              inert={ukryty}
              aria-hidden={ukryty || undefined}
              className={cn(
                "group/r relative grid h-auto grid-cols-[104px_24px_minmax(0,1fr)_120px_48px_232px] grid-rows-[48px_auto] items-center gap-x-3 border-t border-black/[.07] px-6 text-sm transition-[background-color,height,opacity,transform,border-width] duration-[420ms] ease-[cubic-bezier(.16,1,.3,1)] [interpolate-size:allow-keywords] first:border-t-0 hover:bg-black/[.02]",
                ukryty
                  ? "pointer-events-none h-0 -translate-y-1.5 overflow-hidden border-t-0 opacity-0"
                  : "animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both]",
                nawyk && "grid-rows-[40px_auto]",
                live && "bg-[rgba(208,104,42,.05)] shadow-[inset_3px_0_0_#d0682a] hover:bg-[rgba(208,104,42,.05)]",
                r.state === "ask" && "bg-[rgba(208,138,42,.04)] shadow-[inset_3px_0_0_#d08a2a]",
              )}
              style={{ animationDelay: filtrowano ? "0ms" : `${120 + k * 35}ms` }}
            >
              <span
                className={cn(
                  "font-mono text-[12.5px] whitespace-nowrap text-[#52525b] tabular-nums transition-colors",
                  live && "text-[#b54708]",
                  r.future && "text-muted-foreground",
                )}
              >
                {r.time}
              </span>

              <span className="grid place-items-center">
                {nawyk ? (
                  <PoleNawyku
                    name={r.title}
                    goal={r.goal ?? null}
                    qty={progress.find((p) => p.habitId === r.habitId && p.date === today)?.qty ?? 0}
                    done={zrobionyNawyk}
                    onToggle={(qty) => odhaczNawyk(r.habitId!, today, qty)}
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "relative grid size-4 place-content-center rounded-full border border-black/10 bg-white text-transparent transition-colors",
                      LST[r.state],
                    )}
                  >
                    {(r.state === "done" || r.state === "sleep" || r.state === "tripPast") && <Check className="size-2.5" />}
                  </span>
                )}
              </span>

              <button
                type="button"
                aria-expanded={rozw ? otw : undefined}
                onPointerDown={(e) => {
                  okienkoOtwarte.current =
                    e.currentTarget.closest("li")?.querySelector('[data-pole-nawyku][aria-expanded="true"]') != null;
                }}
                // Wciśnięcie, po którym nie ma kliknięcia (wyjazd kursorem, przewijanie), nie może połknąć następnego
                onPointerLeave={() => {
                  okienkoOtwarte.current = false;
                }}
                onPointerCancel={() => {
                  okienkoOtwarte.current = false;
                }}
                onClick={(e) => {
                  // Nazwa nawyku działa jak jego pole (ilościowy: otwiera okienko). Otwarte okienko zamknęło już samo
                  // wciśnięcie myszy poza nim, więc klik pola otworzyłby je od nowa
                  const otwarte = okienkoOtwarte.current;
                  okienkoOtwarte.current = false;
                  if (nawyk) {
                    if (!otwarte) e.currentTarget.closest("li")?.querySelector<HTMLButtonElement>("[data-pole-nawyku]")?.click();
                  } else if (rozw) setOtwarty(otw ? null : r.key);
                }}
                className={cn(
                  "flex min-w-0 cursor-default items-center gap-2.5 border-0 bg-transparent p-0 text-left outline-none focus-visible:shadow-focus",
                  (rozw || nawyk) && "cursor-pointer",
                )}
              >
                <b
                  className={cn(
                    "truncate font-medium transition-colors",
                    (nawyk || r.kind === "sleep") && "font-normal",
                    ma && "group-hover/r:underline group-hover/r:decoration-[#d4d4d8] group-hover/r:underline-offset-3",
                    (r.state === "done" || r.state === "partial" || zrobionyNawyk) && "text-[#52525b]",
                    r.state === "missed" && "text-muted-foreground line-through decoration-[#d4d4d8]",
                  )}
                >
                  {r.title}
                </b>
                <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
                  <i
                    className="size-2 rounded-[3px]"
                    style={{ background: nawyk ? "#3f7350" : r.kind === "sleep" ? "#c3ccdb" : kolor(r.categoryId) }}
                  />
                  {r.sub}
                </span>
                {rozw && (
                  <ChevronDown
                    size={14}
                    aria-hidden="true"
                    className={cn("flex-none text-muted-foreground transition-transform duration-250", otw && "rotate-180")}
                  />
                )}
              </button>

              <span className={cn("grid grid-cols-[minmax(0,1fr)_34px] items-center gap-2 text-xs text-[#52525b]", !ma && "invisible")}>
                {ma && (
                  <>
                    <Progress
                      value={Math.round((100 * zrobione) / razem)}
                      aria-label={`${nawyki.length > 0 ? "Zadania i nawyki" : "Zadania"} ${r.title}: ${zrobione} z ${razem}`}
                      className="bg-[rgba(63,115,80,.2)] *:data-[slot=progress-indicator]:bg-[#3f7350]"
                    />
                    <span className="text-right font-mono tabular-nums">
                      {zrobione}/{razem}
                    </span>
                  </>
                )}
              </span>

              <span className="text-right font-mono text-[12.5px] text-[#52525b] tabular-nums">{r.dur}</span>

              <span className="relative flex items-center justify-end gap-4 text-xs whitespace-nowrap text-muted-foreground">
                <span
                  className={cn(
                    "font-mono tabular-nums transition-colors",
                    INFO[r.state],
                    r.isNext && "font-medium text-[#18181b]",
                    live && zostalo < 0 && "text-[#b42318]",
                    doPotwierdzenia && "group-focus-within/r:hidden group-hover/r:hidden",
                  )}
                >
                  {powod ? (
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span
                            tabIndex={0}
                            role="note"
                            aria-label={`${info}. ${powod.k}: ${powod.v}`}
                            className="relative cursor-help rounded-[2px] underline decoration-dotted underline-offset-4 outline-none before:absolute before:-inset-x-2 before:-inset-y-3 focus-visible:shadow-focus"
                          >
                            {info}
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="top" sideOffset={6}>
                          <b className="block font-semibold">{powod.k}</b>
                          {powod.v}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  ) : (
                    info
                  )}
                </span>
                {przenies && (
                  <PrzeniesPopover
                    block={b}
                    busy={busy}
                    today={today}
                    nowMin={nowMin}
                    clock={clock}
                    always={r.state === "missed"}
                    onMove={(p) => onMove(b, p)}
                  />
                )}
                {doPotwierdzenia && b && (
                  <span className="flex gap-1">
                    <button type="button" className={POTW} aria-label={`Zrobione: ${r.title}`} onClick={() => onConfirm(b)}>
                      <Check size={14} aria-hidden="true" className="text-[#2f5239]" />
                    </button>
                    <button type="button" className={POTW} aria-label={`Niezrobione: ${r.title}`} onClick={() => onReject(b)}>
                      <X size={14} aria-hidden="true" className="text-[#b42318]" />
                    </button>
                  </span>
                )}
                {live && b && (
                  <span className="flex gap-1.5">
                    <Button
                      size="sm"
                      className={cn(BTN_S, "shadow-none", wszystkie && "animate-[rh-ring_1s_ease-out_infinite]")}
                      onClick={() => onFinish(b, zostalo)}
                    >
                      Zakończ
                    </Button>
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="icon-sm" aria-label="Więcej działań" className="size-8 shadow-xs">
                          <Ellipsis size={16} aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-56">
                        <DropdownMenuItem onSelect={() => onExtend(b)} className="justify-between">
                          Przedłuż o 15 min
                          <small className="font-mono text-[11.5px] text-muted-foreground">do {godz(r.endMin + 15)}</small>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onFinish(b, zostalo)}>Zakończ teraz…</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => onSkip(b)}>
                          Pomiń blok
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </span>
                )}
              </span>

              {/* Rozwinięcie zadań (.lg-x): wysokość 0fr → 1fr; zwinięte jest nieaktywne dla klawiatury */}
              {rozw && (
                <div
                  inert={!otw}
                  className={cn(
                    "col-[3/-1] grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(.16,1,.3,1)]",
                    otw ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                  )}
                >
                  <div className="min-h-0 overflow-hidden">
                    <ul className={cn("m-0 flex list-none flex-col gap-2 p-0 pt-0.5 pb-3", !ma && "hidden")}>
                      {zadania.map((t) => (
                        <li
                          key={t.id}
                          className={cn("flex items-center gap-2 text-[13px] transition-colors", t.done && "text-muted-foreground line-through")}
                        >
                          <button
                            type="button"
                            className={CK}
                            aria-pressed={t.done}
                            aria-label={`${t.done ? "Odznacz" : "Odhacz"}: ${t.title}`}
                            onClick={() => onToggleTask(t.id, !t.done)}
                          >
                            <Check size={14} aria-hidden="true" />
                          </button>
                          {t.title}
                          <ProjectTaskLink source={projectTasks?.get(t.project_task_id ?? "")} />
                        </li>
                      ))}
                      {nawyki.map((n) => (
                        <NawykBloku
                          key={n.habit.id}
                          item={n}
                          qty={progress.find((p) => p.habitId === n.habit.id && p.date === n.date)?.qty ?? 0}
                          onToggle={(qty) => odhaczNawyk(n.habit.id, n.date, qty)}
                        />
                      ))}
                    </ul>
                    {pyta && (
                      // Panel „Sugestia” (.lg-ask): blok skończył się przed chwilą i czeka na decyzję
                      <div className="mb-3.5 flex items-center gap-2 rounded-lg border border-[rgba(208,138,42,.35)] bg-[rgba(208,138,42,.07)] py-2 pr-2 pl-3 text-[13px] text-[#7a5a06]">
                        <span className="flex-1">
                          <b className="font-semibold">Sugestia: {suggestion(b).verdict}.</b>{" "}
                          {suggestion(b).detail.charAt(0).toUpperCase() + suggestion(b).detail.slice(1)}.
                        </span>
                        <Button size="sm" className={cn(BTN_S, "shadow-none")} onClick={() => onConfirm(b)}>
                          Zrobione
                        </Button>
                        <Button size="sm" variant="outline" className={BTN_S} onClick={() => onReject(b)}>
                          Niezrobione…
                        </Button>
                        <Button size="sm" variant="ghost" className={cn(BTN_S, "shadow-none")} onClick={() => onLater(r.key)}>
                          Później
                        </Button>
                      </div>
                    )}
                    {wszystkie && b && (
                      <div className="mb-3.5 flex items-center gap-3 rounded-lg border border-[rgba(63,115,80,.25)] bg-[rgba(63,115,80,.06)] py-2 pr-2 pl-3 text-[13px] text-[#2f5239]">
                        <span className="flex-1">
                          {nawyki.length > 0 ? "Wszystko zrobione." : "Wszystkie zadania zrobione."} Zakończyć blok{" "}
                          {przedCzasem(zostalo)}?
                        </span>
                        <Button size="sm" className={cn(BTN_S, "shadow-none")} onClick={() => onFinish(b, zostalo)}>
                          Zakończ blok
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Postęp trwającego bloku (.lg-tbar) */}
              {live && (
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-[rgba(208,104,42,.12)]">
                  <i
                    className="block h-full bg-[#d0682a] transition-[width] duration-1000 ease-linear"
                    style={{
                      width: `${Math.max(0, Math.min(100, (1 - zostalo / ((r.endMin - r.startMin) * 60)) * 100)).toFixed(2)}%`,
                    }}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      )}
      {skipped && (
        <p className="m-0 flex justify-between gap-4 border-t border-black/[.07] px-6 py-3 text-[13px] text-muted-foreground">
          <span>{`Pominięte na czas wyjazdu: ${skipped.names}`}</span>
          <Link href={skipped.href} className="font-medium text-[#2f5239] no-underline hover:underline">
            Zmień
          </Link>
        </p>
      )}
    </section>
  );
}

// Pole nawyku (wiersz i lista zadań bloku): zwykły odhacza od razu, ilościowy otwiera okienko z ilością tego dnia
function PoleNawyku({
  name,
  goal,
  qty,
  done,
  onToggle,
}: {
  name: string;
  goal: { qty: number; unit: string } | null;
  qty: number;
  done: boolean;
  onToggle: (qty?: number) => void;
}) {
  const pole = (
    <button
      type="button"
      data-pole-nawyku=""
      className={CK}
      aria-pressed={done}
      aria-label={`${done ? "Odznacz" : "Odhacz"}: ${name}`}
      onClick={goal ? undefined : () => onToggle()}
    >
      <Check size={14} aria-hidden="true" />
    </button>
  );
  if (!goal) return pole;
  return (
    <HabitQtyPopover
      habit={{ name, goalQty: goal.qty, goalUnit: goal.unit }}
      qty={qty}
      done={done}
      trigger={pole}
      align="start"
      onSave={onToggle}
    />
  );
}

// Nawyk na liście zadań bloku: wiersz jak zadanie, nazwa prowadzi do szczegółów, ilościowy otwiera okienko ilości
function NawykBloku({ item, qty, onToggle }: { item: HabitBlockItem; qty: number; onToggle: (qty?: number) => void }) {
  const { habit, done } = item;
  const cel = habit.goalQty && habit.goalUnit ? { qty: habit.goalQty, unit: habit.goalUnit } : null;
  return (
    <li className={cn("flex items-center gap-2 text-[13px] transition-colors", done && "text-muted-foreground")}>
      <PoleNawyku name={habit.name} goal={cel} qty={qty} done={done} onToggle={onToggle} />
      <Link
        href={`/nawyki/${habit.id}`}
        className={cn(
          "rounded-[4px] outline-none hover:underline focus-visible:shadow-focus",
          done && "line-through hover:[text-decoration-line:underline_line-through]",
        )}
      >
        {habit.name}
      </Link>
      {cel && (
        <span className="text-xs text-muted-foreground tabular-nums">
          {formatQty(done ? cel.qty : qty)} z {formatQty(cel.qty)} {cel.unit}
        </span>
      )}
    </li>
  );
}

// ✓ / × przy bloku do potwierdzenia (32 × 32)
const POTW =
  "grid size-8 cursor-pointer place-content-center rounded-md border border-black/10 bg-white p-0 shadow-xs transition-colors outline-none hover:bg-[rgba(63,115,80,.08)] focus-visible:shadow-focus";

// Szybkie „Przenieś” (Popover .lg-slots): 3 propozycje terminu, pierwsza rekomendowana
function PrzeniesPopover({
  block,
  busy,
  today,
  nowMin,
  clock,
  always,
  onMove,
}: {
  block: TodayBlock;
  busy: Busy[];
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  always: boolean;
  onMove: (p: Proposal) => void;
}) {
  const [open, setOpen] = useState(false);
  const propozycje = open
    ? moveProposals({
        durationMin: block.durationMin,
        sameStartMin: block.startMin,
        busy: busy.filter((z) => !(z.day === block.day && z.startMin === block.startMin)),
        today,
        nowMin,
        clock,
      })
        // Bez obecnego terminu bloku
        .filter((p) => !(p.date === block.day && p.startMin === block.startMin))
        .slice(0, 3)
    : [];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-haspopup="dialog"
          className={cn(BTN_S, "hidden group-focus-within/r:inline-flex group-hover/r:inline-flex", (always || open) && "inline-flex")}
        >
          Przenieś
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverContent align="end" aria-label="Przenieś blok" className="flex w-auto min-w-72 flex-col gap-1.5 p-3">
        <span className="kk px-1 pb-1">Przenieś · {block.title}</span>
        {propozycje.length === 0 && <p className="m-0 px-1 text-[13px] text-muted-foreground">Brak wolnych terminów w 7 dniach.</p>}
        {propozycje.map((p, i) => (
          <button
            key={`${p.date}-${p.startMin}`}
            type="button"
            onClick={() => {
              setOpen(false);
              onMove(p);
            }}
            className={cn(
              "flex cursor-pointer flex-col items-start gap-0.5 rounded-md border border-black/[.07] bg-white px-2.5 py-2 text-left whitespace-nowrap transition-colors outline-none hover:bg-black/[.03] focus-visible:shadow-focus",
              i === 0 && "border-[rgba(63,115,80,.35)] bg-[rgba(63,115,80,.05)]",
            )}
          >
            <b className="text-[13.5px] font-medium text-[#18181b]">{p.label}</b>
            <small className={cn("text-xs text-muted-foreground", i === 0 && "text-[#2f5239]")}>{p.why}</small>
          </button>
        ))}
        <Link href="/kalendarz" className="px-1 pt-1.5 pb-0.5 text-[12.5px] text-[#52525b] no-underline hover:text-[#18181b]">
          Wybierz w kalendarzu →
        </Link>
      </PopoverContent>
    </Popover>
  );
}
