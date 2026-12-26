"use client";

// "02 · Przebieg dnia": the 06–24 bar and the table of blocks, habits and sleep by time. The parent (today-view) does
// the saving; the "Zakończyć…?" dialog is in finish-dialog.tsx.
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronDown, Ellipsis, X } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { SECTION_LINK, SectionCard } from "@/components/section-card";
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
import { refOf } from "@/features/assistant/ref";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { pastRows, pastSummary, TRIP_CATEGORY, type FlowRow, type flowBar } from "./flow-model";
import type { StartInsight } from "./insight-model";
import { moveProposals, type BestSpan, type Busy, type Proposal } from "./slots-model";
import { ProjectTaskLink } from "./project-task-link";
import { MISS_REASONS, suggestion, type TodayBlock } from "./status-model";
import { PASTEL } from "./today-stats";

const pad = (n: number) => String(n).padStart(2, "0");
export const finishTiming = (s: number) =>
  s > 90 ? `${Math.round(s / 60)} min przed czasem` : s < -60 ? `${Math.round(-s / 60)} min po czasie` : "o czasie";

const BTN_S = "h-8 rounded-md px-3 text-sm shadow-xs";
export const CK =
  "relative grid size-4 flex-none cursor-pointer place-content-center rounded-[4px] border border-[#8a8a86] after:absolute after:-inset-1.5 bg-white p-0 text-transparent shadow-xs outline-none focus-visible:border-[#3f7350] focus-visible:shadow-[0_0_0_3px_rgba(63,115,80,.25)] aria-pressed:border-[#3f7350] aria-pressed:bg-[#3f7350] aria-pressed:text-white";

// A click on the text checks the item too
export const CHECK_LABEL = "flex min-h-8 cursor-pointer items-center gap-2 rounded-md pr-2 hover:bg-black/[.04]";

const STATE_ICON: Record<FlowRow["state"], string> = {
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

const INFO: Partial<Record<FlowRow["state"], string>> = {
  done: "text-[#2f5239]",
  habitDone: "text-[#2f5239]",
  partial: "text-[#8a6a1f]",
  missed: "text-[#b42318]",
  pending: "text-[#b45309]",
  ask: "text-[#b45309]",
  running: "font-medium text-[#b54708]",
};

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
const hasCategory = (r: { kind: FlowRow["kind"] }) => r.kind === "block" || r.kind === "trip";

// What the "Zapytaj" mode says about a row of the day (trips stay plain rows)
function askMarks(r: FlowRow, doneCount: number, total: number) {
  const day = r.yesterday ? "wczoraj" : "dziś";
  if (r.kind === "block" && r.block)
    return {
      "data-ask": "block",
      "data-ask-module": "calendar",
      "data-ask-label": r.title,
      "data-ask-detail": `${day} ${r.time}${total > 0 ? ` · ${doneCount} z ${total} zadań` : ""}`,
      "data-ask-ref": refOf(r.block.blockId),
    };
  if (r.kind === "habit" && r.habitId)
    return {
      "data-ask": "habit",
      "data-ask-module": "habits",
      "data-ask-label": r.title,
      "data-ask-detail": `${day} ${r.time}`,
      "data-ask-ref": refOf(r.habitId),
    };
  if (r.kind === "sleep") return { "data-ask": "row", "data-ask-module": "habits", "data-ask-label": r.title, "data-ask-detail": r.time };
  return {};
}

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
  insight = null,
  notes,
  onToggleHabit,
  onToggleTask,
  onConfirm,
  onReject,
  onFinish,
  onExtend,
  onSkip,
  onMove,
  onPickSlot,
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
  projectTasks?: CalendarData["projectTasks"];
  habitItems: Map<string, HabitBlockItem[]>;
  progress: HabitQty[];
  categories: CategoryRow[];
  busy: Busy[];
  // Only once there is enough data for a conclusion
  insight?: StartInsight | null;
  // Notes left by actions of this session ("2 zadania → jutro"), by occurrence key
  notes: Record<string, string>;
  // date = the day of the occurrence (yesterday's block checks yesterday); qty = the typed amount of a quantity habit
  onToggleHabit: (habitId: string, date: IsoDate, qty?: number) => void;
  onToggleTask: (taskId: string, done: boolean) => void;
  onConfirm: (b: TodayBlock) => void;
  onReject: (b: TodayBlock) => void;
  onFinish: (b: TodayBlock, leftSec: number) => void;
  onExtend: (b: TodayBlock) => void;
  onSkip: (b: TodayBlock) => void;
  onMove: (b: TodayBlock, p: Proposal) => void;
  onPickSlot: (b: TodayBlock) => void;
  onLater: (key: string) => void;
  // A new account shifts the section numbers by 1
  num?: string;
  banner?: ReactNode;
  empty?: boolean;
  skipped?: { names: string; href: string } | null;
  onAdd: () => void;
}) {
  // undefined = the running block by default (if it has tasks), null = none
  const [openKey, setOpenKey] = useState<string | null | undefined>(undefined);
  // null = no filter, "" = blocks without a category (a null categoryId cannot mean two things at once)
  const [filter, setFilter] = useState<string | null>(null);
  // After the first use of the filter the rows come back without the entry delay
  const [hasFiltered, setHasFiltered] = useState(false);
  const categoryKey = (id: string | null) => id ?? "";
  const categoryNameOf = (id: string | null) =>
    id === TRIP_CATEGORY.id ? TRIP_CATEGORY.name : (categories.find((c) => c.id === id)?.name ?? "Bez kategorii");
  const applyFilter = (f: string | null) => {
    setFilter(f);
    setHasFiltered(true);
  };
  // Rows that are over are folded into one row from two up
  const [showsPast, setShowsPast] = useState(false);
  const past = pastRows(rows, nowMin);
  const folds = past.length > 1;
  const firstToday = rows.findIndex((r) => !r.yesterday);
  const pastOpen = showsPast && filter === null;
  const best = insight?.best ?? null;
  const evening = best && insight?.evening && insight.evening.rate < best.rate ? insight.evening : null;
  const runningRow = rows.find((r) => r.state === "running");

  // Starts from the server's minute, so the HTML is the same during hydration; a new minute from the parent replaces
  // the counter.
  const [seconds, setSeconds] = useState(nowMin * 60);
  const [syncedMin, setSyncedMin] = useState(nowMin);
  if (syncedMin !== nowMin) {
    setSyncedMin(nowMin);
    setSeconds(nowMin * 60);
  }
  const ticking = runningRow !== undefined;
  useEffect(() => {
    if (!ticking) return;
    const id = window.setInterval(() => setSeconds(minutesNow(timezone) * 60 + new Date().getSeconds()), 1000);
    return () => window.clearInterval(id);
  }, [ticking, timezone]);

  const colorOf = (categoryId: string | null) => {
    if (categoryId === TRIP_CATEGORY.id) return TRIP_CATEGORY.pastel;
    const category = categories.find((c) => c.id === categoryId);
    return category ? (PASTEL[category.color.toLowerCase()] ?? "#c4c4cc") : "#c4c4cc";
  };
  const tasksOf = (b: TodayBlock) =>
    tasks
      .filter((t) => t.block_id === b.blockId && t.occurrence_date === b.origDate)
      .sort((a, c) => a.position - c.position);
  const time = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  // An "X times a week" habit above its goal moves after a click (leaves the block or returns to it): focus stays in the
  // table
  const list = useRef<HTMLOListElement>(null);
  // Was the amount popover of this habit open when the mouse went down on its name
  const qtyWasOpen = useRef(false);
  const keepFocus = () =>
    window.setTimeout(() => {
      const focused = document.activeElement;
      if (focused === document.body || focused?.closest("[inert]")) list.current?.focus({ preventScroll: true });
    });
  const checkHabit = (habitId: string, date: IsoDate, qty?: number) => {
    onToggleHabit(habitId, date, qty);
    keepFocus();
  };
  const confirm = (b: TodayBlock) => {
    onConfirm(b);
    keepFocus();
  };

  const pastRow = folds && (
          <li key="past" className="border-t border-black/[.07] text-sm first:border-t-0">
            <button
              type="button"
              aria-expanded={pastOpen}
              onClick={() => {
                setShowsPast(!pastOpen);
                applyFilter(null);
              }}
              className="grid h-12 w-full cursor-pointer grid-cols-[104px_24px_minmax(0,1fr)_auto] items-center gap-x-3 border-0 bg-transparent px-6 text-left outline-none hover:bg-black/[.02] focus-visible:shadow-[inset_0_0_0_2px_#18181b]"
            >
              <span className="font-mono text-[12.5px] whitespace-nowrap text-[#52525b] tabular-nums">do {time(nowMin)}</span>
              <span className="grid place-items-center">
                <span aria-hidden="true" className={cn("grid size-4 place-content-center rounded-full border", STATE_ICON.done)}>
                  <Check className="size-2.5" />
                </span>
              </span>
              <span className="flex min-w-0 items-center gap-2.5">
                <b className="font-medium">Do tej pory</b>
                <span className="truncate text-[13px] text-[#52525b]">{pastSummary(past)}</span>
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className={cn("flex-none text-muted-foreground transition-transform duration-250", pastOpen && "rotate-180")}
                />
              </span>
              <span className="font-mono text-xs text-muted-foreground">{pastOpen ? "zwiń" : "pokaż"}</span>
            </button>
          </li>
        );

  return (
    <SectionCard
      num={num}
      name="Przebieg dnia"
      meta={empty ? "brak bloków" : summary}
      className="relative"
      side={
        <span className="flex items-center gap-3">
          {filter !== null && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 rounded-md px-3 text-[13px] shadow-xs"
              aria-label={`Usuń filtr: ${categoryNameOf(filter)}`}
              onClick={() => applyFilter(null)}
            >
              <i aria-hidden="true" className="size-2 rounded-[3px]" style={{ background: colorOf(filter) }} />
              {categoryNameOf(filter)}
              <X size={14} aria-hidden="true" />
            </Button>
          )}
          <Link href="/kalendarz" className={SECTION_LINK}>
            Kalendarz →
          </Link>
        </span>
      }
    >
      <div className="px-6 pt-3.5 pb-1.5">
        <div role="group" aria-label="Filtr kategorii" className="relative h-2.5 overflow-hidden rounded-full bg-black/5">
          <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-black/[.04]" style={{ width: `${bar.now}%` }} />
          {bar.segments.map((s, i) => {
            const className = cn(
              "absolute inset-y-0 origin-left animate-[rh-sgin_.7s_cubic-bezier(.16,1,.3,1)_both] rounded-[2px] transition-[left,width,opacity] duration-400",
              SEG[s.state],
              filter !== null && hasCategory(s) && categoryKey(s.categoryId) !== filter && "opacity-15!",
            );
            const style = {
              left: `${s.left}%`,
              width: `${s.width}%`,
              background: s.kind === "sleep" ? "#d9dfe9" : colorOf(s.categoryId),
              animationDelay: `${200 + i * 60}ms`,
            };
            if (!hasCategory(s)) return <i key={s.key} aria-hidden="true" className={className} style={style} />;
            const name = categoryNameOf(s.categoryId);
            const isOn = filter === categoryKey(s.categoryId);
            const description =
              isOn
                ? `Usuń filtr: ${name}`
                : `Pokaż tylko: ${name} (${rows.find((x) => x.key === s.key)?.title ?? ""})`;
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={isOn}
                aria-label={description}
                title={description}
                className={cn(className, "cursor-pointer border-0 p-0 outline-none hover:brightness-[.88] focus-visible:shadow-[inset_0_0_0_2px_#18181b]")}
                style={style}
                onClick={() => applyFilter(isOn ? null : categoryKey(s.categoryId))}
              />
            );
          })}
          <b aria-hidden="true" className="pointer-events-none absolute -inset-y-0.5 w-0.5 -translate-x-px bg-[#d0682a]" style={{ left: `${bar.now}%` }} />
        </div>
        <div aria-hidden="true" className="relative mt-1 h-4 font-mono text-xs text-muted-foreground">
          <span className="absolute left-0">06:00</span>
          <span className="absolute left-1/3 -translate-x-1/2">12:00</span>
          <span className="absolute left-2/3 -translate-x-1/2">18:00</span>
          <span className="absolute right-0">24:00</span>
        </div>
      </div>

      {banner}

      {empty ? (
        <div className="flex flex-col items-start gap-1.5 px-6 py-5">
          <span className="kk-12">Nic teraz nie trwa</span>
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
              <kbd className="rounded-[4px] border border-black/10 bg-white px-1 font-mono text-xs text-[#52525b]">Ctrl ⇧ K</kbd>{" "}
              i wpisz „bieg 10 km jutro 7:00”
            </span>
          </div>
        </div>
      ) : (
      <ol ref={list} tabIndex={-1} aria-label="Plan dnia w kolejności godzin" className="m-0 list-none px-0 pt-1 pb-2 outline-none">
        {rows.flatMap((r, index) => {
          const b = r.block;
          const blockTasks = b ? tasksOf(b) : [];
          const blockHabits = (b && habitItems.get(b.key)) ?? [];
          const total = blockTasks.length + blockHabits.length;
          const hasItems = total > 0;
          // A block that has just ended: it expands with the "Sugestia" panel even without tasks
          const asks = r.state === "ask" && b !== null;
          const expandable = hasItems || asks;
          const doneCount = blockTasks.filter((t) => t.done).length + blockHabits.filter((n) => n.done).length;
          const expanded = expandable && (openKey === undefined ? r.state === "running" || asks : openKey === r.key);
          const isHabit = r.kind === "habit";
          const isHabitDone = r.state === "habitDone";
          const live = r.state === "running";
          const secondsLeft = live ? r.endMin * 60 - seconds : 0;
          const allDone = live && hasItems && doneCount === total;
          const reasonTip =
            r.state !== "missed" ? null : b?.reason ? { k: "Powód", v: MISS_REASONS[b.reason] } : notes[r.key] ? { k: "Zostało", v: notes[r.key] } : null;
          const info = live
            ? secondsLeft >= 0
              ? `zostało ${Math.floor(secondsLeft / 60)}:${pad(secondsLeft % 60)}`
              : `po czasie ${Math.floor(-secondsLeft / 60)}:${pad(-secondsLeft % 60)}`
            : notes[r.key] && !reasonTip
              ? `${r.next} · ${notes[r.key]}`
              : r.next;
          const needsConfirm = r.state === "pending";
          const canMove = b && (r.state === "planned" || r.state === "missed" || needsConfirm || asks);
          const isHidden =
            filter !== null ? !hasCategory(r) || categoryKey(r.categoryId) !== filter : folds && !pastOpen && past.includes(r);
          const showsEveningRate = evening !== null && b !== null && b.blockId === insight?.candidate?.blockId && b.origDate === insight.candidate.origDate;
          const row = (
            <li
              key={r.key}
              inert={isHidden}
              aria-hidden={isHidden || undefined}
              {...askMarks(r, doneCount, total)}
              className={cn(
                "group/r relative grid h-auto grid-cols-[104px_24px_minmax(0,1fr)_120px_48px_232px] grid-rows-[48px_auto] items-center gap-x-3 border-t border-black/[.07] px-6 text-sm transition-[background-color,height,opacity,transform,border-width] duration-[420ms] ease-[cubic-bezier(.16,1,.3,1)] [interpolate-size:allow-keywords] first:border-t-0 hover:bg-black/[.02]",
                isHidden
                  ? "pointer-events-none h-0 -translate-y-1.5 overflow-hidden border-t-0 opacity-0"
                  : "animate-[rh-rise_.16s_cubic-bezier(.16,1,.3,1)_both]",
                isHabit && "grid-rows-[40px_auto]",
                live && "bg-[rgba(208,104,42,.05)] shadow-[inset_3px_0_0_#d0682a] hover:bg-[rgba(208,104,42,.05)]",
                r.state === "ask" && "bg-[rgba(208,138,42,.04)] shadow-[inset_3px_0_0_#d08a2a]",
              )}
              style={{ animationDelay: hasFiltered ? "0ms" : `${index * 3}ms` }}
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
                {isHabit ? (
                  <HabitField
                    name={r.title}
                    goal={r.goal ?? null}
                    qty={progress.find((p) => p.habitId === r.habitId && p.date === today)?.qty ?? 0}
                    done={isHabitDone}
                    onToggle={(qty) => checkHabit(r.habitId!, today, qty)}
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "relative grid size-4 place-content-center rounded-full border border-black/10 bg-white text-transparent transition-colors",
                      STATE_ICON[r.state],
                    )}
                  >
                    {(r.state === "done" || r.state === "sleep" || r.state === "tripPast") && <Check className="size-2.5" />}
                  </span>
                )}
              </span>

              <button
                type="button"
                aria-expanded={expandable ? expanded : undefined}
                onPointerDown={(e) => {
                  qtyWasOpen.current =
                    e.currentTarget.closest("li")?.querySelector('[data-habit-field][aria-expanded="true"]') != null;
                }}
                // A press that no click follows (the pointer left, the page scrolled) must not swallow the next click
                onPointerLeave={() => {
                  qtyWasOpen.current = false;
                }}
                onPointerCancel={() => {
                  qtyWasOpen.current = false;
                }}
                onClick={(e) => {
                  // The name works like the habit's field (a quantity habit opens the popover). The press outside has
                  // already closed an open popover, so clicking the field would open it again
                  const wasOpen = qtyWasOpen.current;
                  qtyWasOpen.current = false;
                  if (isHabit) {
                    if (!wasOpen) e.currentTarget.closest("li")?.querySelector<HTMLButtonElement>("[data-habit-field]")?.click();
                  } else if (expandable) setOpenKey(expanded ? null : r.key);
                }}
                className={cn(
                  "flex min-w-0 cursor-default items-center gap-2.5 border-0 bg-transparent p-0 text-left outline-none focus-visible:shadow-focus",
                  (expandable || isHabit) && "cursor-pointer",
                )}
              >
                <b
                  className={cn(
                    "truncate font-medium transition-colors",
                    (isHabit || r.kind === "sleep") && "font-normal",
                    hasItems && "group-hover/r:underline group-hover/r:decoration-[#d4d4d8] group-hover/r:underline-offset-3",
                    (r.state === "done" || r.state === "partial" || isHabitDone) && "text-[#52525b]",
                    r.state === "missed" && "text-muted-foreground line-through decoration-[#d4d4d8]",
                  )}
                >
                  {r.title}
                </b>
                <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
                  <i
                    className="size-2 rounded-[3px]"
                    style={{ background: isHabit ? "#3f7350" : r.kind === "sleep" ? "#c3ccdb" : colorOf(r.categoryId) }}
                  />
                  {r.sub}
                </span>
                {showsEveningRate && best && (
                  <span
                    title={`Bloki po 18:00 kończysz w ${evening.rate}%, start ${best.from}–${best.to} w ${best.rate}%`}
                    className="inline-flex h-[22px] flex-none items-center rounded-[4px] bg-[rgba(208,138,42,.12)] px-2 text-xs font-medium whitespace-nowrap text-[#8a4b08]"
                  >
                    <span className="whitespace-pre max-[1380px]:hidden">o tej porze </span>kończysz {evening.rate}%
                  </span>
                )}
                {expandable && (
                  <ChevronDown
                    size={14}
                    aria-hidden="true"
                    className={cn("flex-none text-muted-foreground transition-transform duration-250", expanded && "rotate-180")}
                  />
                )}
              </button>

              <span className={cn("grid grid-cols-[minmax(0,1fr)_34px] items-center gap-2 text-xs text-[#52525b]", !hasItems && "invisible")}>
                {hasItems && (
                  <>
                    <Progress
                      value={Math.round((100 * doneCount) / total)}
                      aria-label={`${blockHabits.length > 0 ? "Zadania i nawyki" : "Zadania"} ${r.title}: ${doneCount} z ${total}`}
                      className="bg-[rgba(63,115,80,.2)] *:data-[slot=progress-indicator]:bg-[#3f7350]"
                    />
                    <span className="text-right font-mono tabular-nums">
                      {doneCount}/{total}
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
                    live && secondsLeft < 0 && "text-[#b42318]",
                    needsConfirm && "group-focus-within/r:hidden group-hover/r:hidden",
                  )}
                >
                  {reasonTip ? (
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span
                            tabIndex={0}
                            role="note"
                            aria-label={`${info}. ${reasonTip.k}: ${reasonTip.v}`}
                            className="relative cursor-help rounded-[2px] underline decoration-dotted underline-offset-4 outline-none before:absolute before:-inset-x-2 before:-inset-y-3 focus-visible:shadow-focus"
                          >
                            {info}
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="top" sideOffset={6}>
                          <b className="block font-semibold">{reasonTip.k}</b>
                          {reasonTip.v}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  ) : (
                    info
                  )}
                </span>
                {canMove && (
                  <MovePopover
                    block={b}
                    busy={busy}
                    today={today}
                    nowMin={nowMin}
                    clock={clock}
                    best={best}
                    always={r.state === "missed"}
                    onMove={(p) => onMove(b, p)}
                    onPickSlot={() => onPickSlot(b)}
                  />
                )}
                {needsConfirm && b && (
                  <span className="flex gap-1">
                    <button type="button" className={CONFIRM_BUTTON} aria-label={`Zrobione: ${r.title}`} onClick={() => confirm(b)}>
                      <Check size={14} aria-hidden="true" className="text-[#2f5239]" />
                    </button>
                    <button type="button" className={CONFIRM_BUTTON} aria-label={`Niezrobione: ${r.title}`} onClick={() => onReject(b)}>
                      <X size={14} aria-hidden="true" className="text-[#b42318]" />
                    </button>
                  </span>
                )}
                {live && b && (
                  <span className="flex gap-1.5">
                    <Button
                      size="sm"
                      className={cn(BTN_S, "shadow-none", allDone && "animate-[rh-ring_1s_ease-out_infinite]")}
                      onClick={() => onFinish(b, secondsLeft)}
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
                          <small className="font-mono text-xs text-muted-foreground">do {time(r.endMin + 15)}</small>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onFinish(b, secondsLeft)}>Zakończ teraz…</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => onSkip(b)}>
                          Pomiń blok
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </span>
                )}
              </span>

              {expandable && (
                <div
                  inert={!expanded}
                  className={cn(
                    "col-[3/-1] grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(.16,1,.3,1)]",
                    expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                  )}
                >
                  <div className="min-h-0 overflow-hidden">
                    <ul className={cn("m-0 flex list-none flex-col p-0 pt-0.5 pb-3", !hasItems && "hidden")}>
                      {blockTasks.map((t) => (
                        <li
                          key={t.id}
                          className={cn("flex items-center gap-2 text-[13px] transition-colors", t.done && "text-muted-foreground line-through")}
                        >
                          <label className={CHECK_LABEL}>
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
                          </label>
                          <ProjectTaskLink source={projectTasks?.get(t.project_task_id ?? "")} />
                        </li>
                      ))}
                      {blockHabits.map((n) => (
                        <BlockHabit
                          key={n.habit.id}
                          item={n}
                          qty={progress.find((p) => p.habitId === n.habit.id && p.date === n.date)?.qty ?? 0}
                          onToggle={(qty) => checkHabit(n.habit.id, n.date, qty)}
                        />
                      ))}
                    </ul>
                    {asks && (
                      <div className="mb-3.5 flex items-center gap-2 rounded-lg border border-[rgba(208,138,42,.35)] bg-[rgba(208,138,42,.07)] py-2 pr-2 pl-3 text-[13px] text-[#7a5a06]">
                        <span className="flex-1">
                          <b className="font-semibold">Sugestia: {suggestion(b).verdict}.</b>{" "}
                          {suggestion(b).detail.charAt(0).toUpperCase() + suggestion(b).detail.slice(1)}.
                        </span>
                        <Button size="sm" className={cn(BTN_S, "shadow-none")} onClick={() => confirm(b)}>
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
                    {allDone && b && (
                      <div className="mb-3.5 flex items-center gap-3 rounded-lg border border-[rgba(63,115,80,.25)] bg-[rgba(63,115,80,.06)] py-2 pr-2 pl-3 text-[13px] text-[#2f5239]">
                        <span className="flex-1">
                          {blockHabits.length > 0 ? "Wszystko zrobione." : "Wszystkie zadania zrobione."} Zakończyć blok{" "}
                          {finishTiming(secondsLeft)}?
                        </span>
                        <Button size="sm" className={cn(BTN_S, "shadow-none")} onClick={() => onFinish(b, secondsLeft)}>
                          Zakończ blok
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {live && (
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-[rgba(208,104,42,.12)]">
                  <i
                    className="block h-full bg-[#d0682a] transition-[width] duration-1000 ease-linear"
                    style={{
                      width: `${Math.max(0, Math.min(100, (1 - secondsLeft / ((r.endMin - r.startMin) * 60)) * 100)).toFixed(2)}%`,
                    }}
                  />
                </span>
              )}
            </li>
          );
          // After the undecided ones from yesterday
          return index === firstToday ? [pastRow, row] : [row];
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
    </SectionCard>
  );
}

function HabitField({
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
  const field = (
    <button
      type="button"
      data-habit-field=""
      className={CK}
      aria-pressed={done}
      aria-label={`${done ? "Odznacz" : "Odhacz"}: ${name}`}
      onClick={goal ? undefined : () => onToggle()}
    >
      <Check size={14} aria-hidden="true" />
    </button>
  );
  if (!goal) return field;
  return (
    <HabitQtyPopover
      habit={{ name, goalQty: goal.qty, goalUnit: goal.unit }}
      qty={qty}
      done={done}
      trigger={field}
      align="start"
      onSave={onToggle}
    />
  );
}

function BlockHabit({ item, qty, onToggle }: { item: HabitBlockItem; qty: number; onToggle: (qty?: number) => void }) {
  const { habit, done } = item;
  const goal = habit.goalQty && habit.goalUnit ? { qty: habit.goalQty, unit: habit.goalUnit } : null;
  return (
    <li className={cn("flex min-h-8 items-center gap-2 text-[13px] transition-colors", done && "text-muted-foreground")}>
      <HabitField name={habit.name} goal={goal} qty={qty} done={done} onToggle={onToggle} />
      <Link
        href={`/nawyki/${habit.id}`}
        className={cn(
          "rounded-[4px] outline-none hover:underline focus-visible:shadow-focus",
          done && "line-through hover:[text-decoration-line:underline_line-through]",
        )}
      >
        {habit.name}
      </Link>
      {goal && (
        <span className="text-xs text-muted-foreground tabular-nums">
          {formatQty(done ? goal.qty : qty)} z {formatQty(goal.qty)} {goal.unit}
        </span>
      )}
    </li>
  );
}

const CONFIRM_BUTTON =
  "grid size-8 cursor-pointer place-content-center rounded-md border border-black/10 bg-white p-0 shadow-xs transition-colors outline-none hover:bg-[rgba(63,115,80,.08)] focus-visible:shadow-focus";

function MovePopover({
  block,
  busy,
  today,
  nowMin,
  clock,
  best,
  always,
  onMove,
  onPickSlot,
}: {
  block: TodayBlock;
  busy: Busy[];
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  best: BestSpan | null;
  always: boolean;
  onMove: (p: Proposal) => void;
  onPickSlot: () => void;
}) {
  const [open, setOpen] = useState(false);
  const proposals = open
    ? moveProposals({
        durationMin: block.durationMin,
        sameStartMin: block.startMin,
        busy: busy.filter((other) => !(other.day === block.day && other.startMin === block.startMin)),
        today,
        nowMin,
        clock,
        best,
      })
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
        <span className="kk-12 px-1 pb-1">Przenieś · {block.title}</span>
        {proposals.length === 0 && <p className="m-0 px-1 text-[13px] text-muted-foreground">Brak wolnych terminów w 7 dniach.</p>}
        {proposals.map((p, i) => (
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
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onPickSlot();
          }}
          className="cursor-pointer self-start rounded-md px-1 pt-1.5 pb-0.5 text-[12.5px] text-[#52525b] outline-none hover:text-[#18181b] focus-visible:shadow-focus"
        >
          Wybierz inny termin →
        </button>
      </PopoverContent>
    </Popover>
  );
}
