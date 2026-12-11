"use client";

// „02 · Przebieg dnia” (CMTodayFlow: .lg-o, .lg-bar, .lg, .lg-r, .lg-x, .lg-pop; spec makiety §3):
// pasek 06–24, tabela bloków, nawyków i snu według godzin, rozwijane zadania (otwarty jeden blok),
// ✓/× potwierdzania, „Zakończ” i „⋯” trwającego bloku, „Przenieś” bloków w planie i niezrobionych.
// Okno „Zakończyć „{blok}”?” (FinishDialog) też tu. Zapis podpina rodzic (today-view).
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Ellipsis, X } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import { minutesNow } from "@/features/calendar/load-calendar";
import { DNI_SKROT } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import type { TaskRow } from "@/features/tasks/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import type { FinishTarget, FlowRow, flowBar } from "./flow-model";
import { moveProposals, type Busy, type Proposal } from "./slots-model";
import type { TodayBlock } from "./status-model";
import { PASTEL } from "./today-stats";

const pad = (n: number) => String(n).padStart(2, "0");
// Sekundy → „12 min przed czasem” / „o czasie” / „3 min po czasie” (skrypt makiety: early)
export const przedCzasem = (s: number) =>
  s > 90 ? `${Math.round(s / 60)} min przed czasem` : s < -60 ? `${Math.round(-s / 60)} min po czasie` : "o czasie";

// .btn.s z makiety (32 px, px 12) na shadcn Button
const BTN_S = "h-8 rounded-md px-3 text-sm shadow-xs";
// .ck: kwadratowy checkbox 16 px (nawyk, zadanie)
const CK =
  "grid size-4 flex-none cursor-pointer place-content-center rounded-[4px] border border-[#e4e4e7] bg-white p-0 text-transparent shadow-xs outline-none focus-visible:border-[#3f7350] focus-visible:shadow-[0_0_0_3px_rgba(63,115,80,.25)] aria-pressed:border-[#3f7350] aria-pressed:bg-[#3f7350] aria-pressed:text-white";

// Ikona stanu wiersza (.lst): kółko 16 px
const LST: Record<FlowRow["state"], string> = {
  done: "border-[#3f7350] bg-[#3f7350] text-white",
  partial: "border-[#3f7350] bg-[linear-gradient(90deg,#3f7350_50%,#fff_50%)]",
  missed: "border-[#b42318] bg-white after:h-[1.5px] after:w-2 after:bg-[#b42318]",
  pending: "border-[#d08a2a] after:text-[10px] after:leading-[10px] after:font-semibold after:text-[#b45309] after:content-['?']",
  ask: "border-[#d08a2a] after:text-[10px] after:leading-[10px] after:font-semibold after:text-[#b45309] after:content-['?']",
  running: "border-0 bg-[#d0682a] animate-[rh-pulse_1s_ease-in-out_infinite]",
  planned: "border-dashed",
  sleep: "border-[#c3ccdb] bg-[#c3ccdb] text-white",
  sleepPlan: "border-dashed",
  habit: "",
  habitDone: "",
};

// Kolor tekstu „co dalej” (.lg-m)
const INFO: Partial<Record<FlowRow["state"], string>> = {
  done: "text-[#2f5239]",
  habitDone: "text-[#2f5239]",
  partial: "text-[#8a6a1f]",
  missed: "text-[#b42318]",
  pending: "text-[#b45309]",
  ask: "text-[#b45309]",
  running: "font-medium text-[#d0682a]",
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
};

export function DayFlow({
  rows,
  bar,
  summary,
  nowMin,
  timezone,
  clock,
  today,
  tasks,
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
}: {
  rows: FlowRow[];
  bar: ReturnType<typeof flowBar>;
  summary: string;
  nowMin: number;
  timezone: string;
  clock: "24" | "12";
  today: IsoDate;
  tasks: TaskRow[];
  categories: CategoryRow[];
  busy: Busy[];
  // Dopiski po akcji z tej sesji („2 zadania → jutro”), po kluczu wystąpienia
  notes: Record<string, string>;
  onToggleHabit: (habitId: string) => void;
  onToggleTask: (taskId: string, done: boolean) => void;
  onConfirm: (b: TodayBlock) => void;
  onReject: (b: TodayBlock) => void;
  // leftSec: sekundy do końca bloku (tekst „N min przed czasem”)
  onFinish: (b: TodayBlock, leftSec: number) => void;
  onExtend: (b: TodayBlock) => void;
  onSkip: (b: TodayBlock) => void;
  onMove: (b: TodayBlock, p: Proposal) => void;
}) {
  // Rozwinięty blok: undefined = domyślnie trwający (jeśli ma zadania), null = żaden
  const [otwarty, setOtwarty] = useState<string | null | undefined>(undefined);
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
    const k = categories.find((c) => c.id === categoryId);
    return k ? (PASTEL[k.color.toLowerCase()] ?? "#c4c4cc") : "#c4c4cc";
  };
  const zadaniaBloku = (b: TodayBlock) =>
    tasks
      .filter((t) => t.block_id === b.blockId && t.occurrence_date === b.origDate)
      .sort((a, c) => a.position - c.position);
  const godz = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);

  return (
    <section aria-labelledby="lg-t" className="relative rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <span className="kk whitespace-nowrap" id="lg-t">
          :: 02 · <b>Przebieg dnia</b> · {summary}
        </span>
        <Link href="/kalendarz" className="kk text-[#71717a] underline hover:text-[#18181b]">
          Kalendarz →
        </Link>
      </div>

      {/* Pasek 06–24 (.lg-o), tylko obraz: treść jest w tabeli */}
      <div aria-hidden="true" className="px-6 pt-3.5 pb-1.5">
        <div className="relative h-2.5 overflow-hidden rounded-full bg-black/5">
          <span className="absolute inset-y-0 left-0 bg-black/[.04]" style={{ width: `${bar.now}%` }} />
          {bar.segments.map((s, i) => (
            <i
              key={s.key}
              className={cn(
                "absolute inset-y-0 origin-left animate-[rh-sgin_.7s_cubic-bezier(.16,1,.3,1)_both] rounded-[2px] transition-[left,width,opacity] duration-400",
                SEG[s.state],
              )}
              style={{
                left: `${s.left}%`,
                width: `${s.width}%`,
                background: s.kind === "sleep" ? "#d9dfe9" : kolor(s.categoryId),
                animationDelay: `${200 + i * 60}ms`,
              }}
            />
          ))}
          <b className="absolute -inset-y-0.5 w-0.5 -translate-x-px bg-[#d0682a]" style={{ left: `${bar.now}%` }} />
        </div>
        <div className="relative mt-1 h-4 font-mono text-[11px] text-[#8a8a86]">
          <span className="absolute left-0">06:00</span>
          <span className="absolute left-1/3 -translate-x-1/2">12:00</span>
          <span className="absolute left-2/3 -translate-x-1/2">18:00</span>
          <span className="absolute right-0">24:00</span>
        </div>
      </div>

      <ol aria-label="Plan dnia w kolejności godzin" className="m-0 list-none px-0 pt-1 pb-2">
        {rows.map((r, k) => {
          const b = r.block;
          const lista = b ? zadaniaBloku(b) : [];
          const ma = lista.length > 0;
          const zrobione = lista.filter((t) => t.done).length;
          const otw = ma && (otwarty === undefined ? r.state === "running" : otwarty === r.key);
          const nawyk = r.kind === "habit";
          const zrobionyNawyk = r.state === "habitDone";
          const live = r.state === "running";
          const zostalo = live ? r.endMin * 60 - sek : 0;
          const wszystkie = live && ma && zrobione === lista.length;
          const info = live
            ? zostalo >= 0
              ? `zostało ${Math.floor(zostalo / 60)}:${pad(zostalo % 60)}`
              : `po czasie ${Math.floor(-zostalo / 60)}:${pad(-zostalo % 60)}`
            : notes[r.key]
              ? `${r.next} · ${notes[r.key]}`
              : r.next;
          // „ask” (blok skończył się przed chwilą) też z ✓/×, dopóki nie ma panelu „Sugestia” w rozwinięciu
          const doPotwierdzenia = r.state === "pending" || r.state === "ask";
          const przenies = b && (r.state === "planned" || r.state === "missed" || doPotwierdzenia);
          return (
            <li
              key={r.key}
              className={cn(
                "group/r relative grid grid-cols-[104px_24px_minmax(0,1fr)_120px_48px_232px] grid-rows-[48px_auto] items-center gap-x-3 border-t border-black/[.07] px-6 text-sm transition-colors first:border-t-0 hover:bg-black/[.02]",
                "animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both]",
                nawyk && "grid-rows-[40px_auto]",
                live && "bg-[rgba(208,104,42,.05)] shadow-[inset_3px_0_0_#d0682a] hover:bg-[rgba(208,104,42,.05)]",
                r.state === "ask" && "bg-[rgba(208,138,42,.04)] shadow-[inset_3px_0_0_#d08a2a]",
              )}
              style={{ animationDelay: `${120 + k * 35}ms` }}
            >
              <span
                className={cn(
                  "font-mono text-[12.5px] whitespace-nowrap text-[#52525b] tabular-nums transition-colors",
                  live && "text-[#d0682a]",
                  r.future && "text-[#8a8a86]",
                )}
              >
                {r.time}
              </span>

              <span className="grid place-items-center">
                {nawyk ? (
                  <button
                    type="button"
                    className={CK}
                    aria-pressed={zrobionyNawyk}
                    aria-label={`${zrobionyNawyk ? "Odznacz" : "Odhacz"}: ${r.title}`}
                    onClick={() => onToggleHabit(r.habitId!)}
                  >
                    <Check size={14} aria-hidden="true" />
                  </button>
                ) : (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "relative grid size-4 place-content-center rounded-full border border-black/10 bg-white text-transparent transition-colors",
                      LST[r.state],
                    )}
                  >
                    {(r.state === "done" || r.state === "sleep") && <Check className="size-2.5" />}
                  </span>
                )}
              </span>

              <button
                type="button"
                aria-expanded={ma ? otw : undefined}
                onClick={() => {
                  if (nawyk) onToggleHabit(r.habitId!);
                  else if (ma) setOtwarty(otw ? null : r.key);
                }}
                className={cn(
                  "flex min-w-0 cursor-default items-center gap-2.5 border-0 bg-transparent p-0 text-left outline-none focus-visible:shadow-focus",
                  (ma || nawyk) && "cursor-pointer",
                )}
              >
                <b
                  className={cn(
                    "truncate font-medium transition-colors",
                    (nawyk || r.kind === "sleep") && "font-normal",
                    ma && "group-hover/r:underline group-hover/r:decoration-[#d4d4d8] group-hover/r:underline-offset-3",
                    (r.state === "done" || r.state === "partial" || zrobionyNawyk) && "text-[#52525b]",
                    r.state === "missed" && "text-[#71717a] line-through decoration-[#d4d4d8]",
                  )}
                >
                  {r.title}
                </b>
                <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-[#71717a]">
                  <i
                    className="size-2 rounded-[3px]"
                    style={{ background: nawyk ? "#3f7350" : r.kind === "sleep" ? "#c3ccdb" : kolor(r.categoryId) }}
                  />
                  {r.sub}
                </span>
                {ma && (
                  <ChevronDown
                    size={14}
                    aria-hidden="true"
                    className={cn("flex-none text-[#a1a1aa] transition-transform duration-250", otw && "rotate-180")}
                  />
                )}
              </button>

              <span className={cn("grid grid-cols-[minmax(0,1fr)_34px] items-center gap-2 text-xs text-[#52525b]", !ma && "invisible")}>
                {ma && (
                  <>
                    <Progress
                      value={Math.round((100 * zrobione) / lista.length)}
                      aria-label={`Zadania ${r.title}: ${zrobione} z ${lista.length}`}
                      className="bg-[rgba(63,115,80,.2)] *:data-[slot=progress-indicator]:bg-[#3f7350]"
                    />
                    <span className="text-right font-mono tabular-nums">
                      {zrobione}/{lista.length}
                    </span>
                  </>
                )}
              </span>

              <span className="text-right font-mono text-[12.5px] text-[#52525b] tabular-nums">{r.dur}</span>

              <span className="relative flex items-center justify-end gap-4 text-xs whitespace-nowrap text-[#71717a]">
                <span
                  className={cn(
                    "font-mono tabular-nums transition-colors",
                    INFO[r.state],
                    r.isNext && "font-medium text-[#18181b]",
                    live && zostalo < 0 && "text-[#b42318]",
                    doPotwierdzenia && "group-focus-within/r:hidden group-hover/r:hidden",
                  )}
                >
                  {info}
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
                          <small className="font-mono text-[11.5px] text-[#8a8a86]">do {godz(r.endMin + 15)}</small>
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
              {ma && (
                <div
                  inert={!otw}
                  className={cn(
                    "col-[3/-1] grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(.16,1,.3,1)]",
                    otw ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                  )}
                >
                  <div className="min-h-0 overflow-hidden">
                    <ul className="m-0 flex list-none flex-col gap-2 p-0 pt-0.5 pb-3">
                      {lista.map((t) => (
                        <li
                          key={t.id}
                          className={cn("flex items-center gap-2 text-[13px] transition-colors", t.done && "text-[#a1a1aa] line-through")}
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
                        </li>
                      ))}
                    </ul>
                    {wszystkie && b && (
                      <div className="mb-3.5 flex items-center gap-3 rounded-lg border border-[rgba(63,115,80,.25)] bg-[rgba(63,115,80,.06)] py-2 pr-2 pl-3 text-[13px] text-[#2f5239]">
                        <span className="flex-1">Wszystkie zadania zrobione. Zakończyć blok {przedCzasem(zostalo)}?</span>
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
    </section>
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
        {propozycje.length === 0 && <p className="m-0 px-1 text-[13px] text-[#71717a]">Brak wolnych terminów w 7 dniach.</p>}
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
            <small className={cn("text-xs text-[#71717a]", i === 0 && "text-[#2f5239]")}>{p.why}</small>
          </button>
        ))}
        <Link href="/kalendarz" className="px-1 pt-1.5 pb-0.5 text-[12.5px] text-[#52525b] no-underline hover:text-[#18181b]">
          Wybierz w kalendarzu →
        </Link>
      </PopoverContent>
    </Popover>
  );
}

export type FinishChoice = {
  // Zadania odhaczone w oknie (zapisuje rodzic przez toggleTask przed finishBlock)
  checked: string[];
  rest: "tomorrow" | "next" | "drop";
  status: "done" | "partial" | "missed";
};

const dzienKrotko = (d: IsoDate) => `${DNI_SKROT[weekdayOf(d)]} ${Number(d.slice(8))}.${d.slice(5, 7)}`;

// Okno „Zakończyć „{blok}”?” (makieta: .dlg, .rg, .tg, .dlg-ok)
export function FinishDialog({
  block,
  tasks,
  total,
  leftSec,
  targets,
  onSubmit,
  onClose,
}: {
  block: TodayBlock;
  // Niezrobione zadania z chwili otwarcia
  tasks: TaskRow[];
  total: number;
  leftSec: number;
  targets: { tomorrow: FinishTarget | null; next: FinishTarget | null };
  onSubmit: (c: FinishChoice) => void;
  onClose: () => void;
}) {
  const [odhaczone, setOdhaczone] = useState<string[]>([]);
  const [reszta, setReszta] = useState<FinishChoice["rest"]>(
    targets.tomorrow ? "tomorrow" : targets.next ? "next" : "drop",
  );
  const [status, setStatus] = useState<FinishChoice["status"]>("partial");
  const zostalo = tasks.length - odhaczone.length;
  const wszystkie = zostalo === 0;
  const opcje: { v: FinishChoice["rest"]; t: string; m: string; off: boolean }[] = [
    {
      v: "tomorrow",
      t: "Przenieś na jutro",
      m: targets.tomorrow ? `${dzienKrotko(targets.tomorrow.day)} · trafią do zadań dnia` : "Jutro nie ma bloku tej kategorii",
      off: !targets.tomorrow,
    },
    {
      v: "next",
      t: "Dołącz do następnego bloku",
      m: targets.next ? `${dzienKrotko(targets.next.day)} · ${targets.next.title}` : "Brak następnego bloku tej kategorii",
      off: !targets.next,
    },
    { v: "drop", t: "Usuń z planu", m: "Zadania znikną, blok zostanie", off: false },
  ];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent aria-describedby="zak-d" className="flex w-[480px] flex-col gap-2.5 sm:max-w-[480px]">
        <DialogTitle className="text-lg leading-6 font-medium tracking-[-.01em]">Zakończyć „{block.title}”?</DialogTitle>
        <p id="zak-d" className="m-0 mb-1.5 text-sm text-[#6b6b73]">
          {wszystkie ? "Wszystkie zadania zrobione" : `${zostalo} z ${total} zadań niezrobione`} · kończysz {przedCzasem(leftSec)}.
        </p>
        <span className="kk">Niezrobione zadania · odhacz, jeśli jednak zrobione</span>
        <ul className="m-0 mb-1.5 flex list-none flex-col gap-2 p-0">
          {tasks.map((t) => {
            const on = odhaczone.includes(t.id);
            return (
              <li key={t.id} className={cn("flex items-center gap-2 text-sm", on && "text-[#a1a1aa] line-through")}>
                <button
                  type="button"
                  className={CK}
                  aria-pressed={on}
                  aria-label={`${on ? "Odznacz" : "Odhacz"}: ${t.title}`}
                  onClick={() => setOdhaczone(on ? odhaczone.filter((x) => x !== t.id) : [...odhaczone, t.id])}
                >
                  <Check size={14} aria-hidden="true" />
                </button>
                {t.title}
              </li>
            );
          })}
        </ul>
        {wszystkie ? (
          <p className="m-0 flex items-center gap-2 rounded-lg bg-[rgba(63,115,80,.08)] px-3 py-2.5 text-sm text-[#2f5239]">
            <Check size={14} aria-hidden="true" />
            Wszystkie zadania zrobione, blok zapiszemy jako zrobiony.
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            <span className="kk">Co z resztą?</span>
            <RadioGroup
              aria-label="Co z niezrobionymi zadaniami"
              value={reszta}
              onValueChange={(v) => setReszta(v as FinishChoice["rest"])}
              className="mb-1.5 gap-1.5"
            >
              {opcje.map((o) => (
                <label
                  key={o.v}
                  className={cn(
                    "flex cursor-pointer items-start gap-2.5 rounded-lg border border-black/[.07] bg-white px-3 py-2.5 hover:bg-black/[.02] has-data-[state=checked]:border-[#18181b]",
                    o.off && "cursor-not-allowed opacity-50",
                  )}
                >
                  <RadioGroupItem value={o.v} disabled={o.off} className="mt-0.5" />
                  <span>
                    <b className="block text-sm font-medium whitespace-nowrap">{o.t}</b>
                    <small className="mt-0.5 block text-[12.5px] whitespace-nowrap text-[#71717a]">{o.m}</small>
                  </span>
                </label>
              ))}
            </RadioGroup>
            <span className="kk">Zapisz blok jako</span>
            <ToggleGroup
              type="single"
              variant="outline"
              aria-label="Status bloku"
              value={status}
              onValueChange={(v) => v && setStatus(v as FinishChoice["status"])}
              className="self-start"
            >
              <ToggleGroupItem value="partial" className="h-8 px-3">Częściowo</ToggleGroupItem>
              <ToggleGroupItem value="done" className="h-8 px-3">Zrobiony</ToggleGroupItem>
              <ToggleGroupItem value="missed" className="h-8 px-3">Niezrobiony</ToggleGroupItem>
            </ToggleGroup>
          </div>
        )}
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Wróć
          </Button>
          <Button onClick={() => onSubmit({ checked: odhaczone, rest: reszta, status: wszystkie ? "done" : status })}>
            {wszystkie ? "Zakończ jako zrobiony" : "Zakończ blok"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
