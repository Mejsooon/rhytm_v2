"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ellipsis, PenLine } from "lucide-react";
import { toast } from "sonner";

import { ChangeBadge } from "@/components/change-badge";
import { MONTHS, type IsoDate } from "@/components/controls/calendar-math";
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
import { SAVE_ERROR, useUndoToast } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { ReadoutValue } from "@/features/sport/sport-readouts";
import { useSportClock } from "@/features/sport/use-sport-clock";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { addHabitNote, deleteHabitNote, setHabitArchived, setHabitPinned, undoHabitArchive } from "./actions";
import { DeleteHabitDialog } from "./delete-habit-dialog";
import { HabitDayPanel, DAY_STATE_LABELS, type HabitNote } from "./habit-day-panel";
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

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const CRUMB = "rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus";
const MENU_ITEM = "rounded-[6px] px-2 py-1.5 text-[13px] leading-5 font-medium text-foreground focus:bg-black/[.04]";
const BADGE = "inline-flex h-5 items-center rounded-[4px] px-1.5 text-[11px] font-medium tracking-[.04em] normal-case";
const RANGES = [
  [7, "7 dni"],
  [30, "30 dni"],
  ["all", "Od początku"],
] as const;

export function HabitDetail({ data }: { data: HabitDetailData }) {
  const { today, weekStart, clock, series } = data;
  const habit = data.habits[0];
  const { push } = useRouter();
  const undoToast = useUndoToast();
  // Only to refresh after midnight, so that yesterday is not still shown as today
  useSportClock({ today, nowMin: data.nowMin, timezone: data.timezone });
  const { checks, progress, save } = useHabitsStore(data);
  const [range, setRange] = useState<7 | 30 | "all">(30);
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const menu = useRef<HTMLButtonElement>(null);
  // null = the current month and its last planned day
  const [view, setView] = useState<{ month: string | null; date: IsoDate | null; moved: boolean }>({
    month: null,
    date: null,
    moved: false,
  });
  // Deleted notes disappear at once; an error brings them back
  const [hidden, setHidden] = useState<string[]>([]);
  const notes = data.notes.filter((n) => !hidden.includes(n.id));

  const month = view.month ?? today.slice(0, 7);
  const lastDay = month === today.slice(0, 7) ? today : addDays(`${addDays(`${month}-28`, 4).slice(0, 7)}-01`, -1);
  let day = view.date;
  for (let d = lastDay; day === null && d.slice(0, 7) === month; d = addDays(d, -1)) {
    if (canCheck(habit, d, today)) day = d;
  }
  const selected = day ?? lastDay;
  const showDay = (date: IsoDate) =>
    setView((previous) => ({ month: date.slice(0, 7), date, moved: previous.moved || date.slice(0, 7) !== month }));

  const isArchived = archivedSince(habit, today) !== null;
  const version = activeVersion(habit, today) ?? habit.schedules[0];
  const scheduleText = version ? describeSchedule(version).replaceAll(", ", " · ") : "";
  const startDate = habit.schedules[0]?.validFrom;
  const block = isArchived ? undefined : series.find((s) => s.id === linkOn(habit, today)?.blockId);
  const reminder = habit.remindAt && formatClockTime(Number(habit.remindAt.slice(0, 2)), Number(habit.remindAt.slice(3, 5)), clock);

  function changeDay(date: IsoDate, value: DayValue) {
    const before = dayState(habit, checks, progress, date, today);
    // A checked day may have more minutes than the goal, so entering the goal is a change too
    if (before.done === value.done && before.qty === value.qty && !(value.done && isMinutes(habit.goalUnit ?? null))) return;
    const id = `${habit.id}|${date}`;
    const saveValue = (v: DayValue) => {
      const saving = save(habit.id, date, v);
      void saving.then(({ ok }) => !ok && toast.dismiss(id));
      return saving;
    };
    const undoes = saveValue(value);
    const stateText = value.done
      ? DAY_STATE_LABELS.done
      : value.qty
        ? `${formatQty(value.qty)} z ${formatQty(habit.goalQty ?? 0)} ${habit.goalUnit}`
        : DAY_STATE_LABELS[monthDayState(habit, new Map(), date, today)];
    toast(`${shortDate(date)}: ${stateText}`, {
      id,
      // The server will not take back checks outside the current plan
      action: canCheck(habit, date, today)
        ? {
            label: "Cofnij",
            onClick: () => void saveValue(before.done ? { done: true, qty: null, undoes } : { done: false, qty: before.qty }),
          }
        : undefined,
    });
  }

  async function addNote(date: IsoDate, text: string) {
    const result = await addHabitNote(habit.id, date, text).catch(() => null);
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR);
      return false;
    }
    const { id } = result;
    undoToast(`Dodano notatkę do ${longDate(date, today)}`, id ? () => deleteHabitNote(id) : undefined);
    return true;
  }

  async function removeNote(n: HabitNote) {
    setHidden((ids) => [...ids, n.id]);
    const result = await deleteHabitNote(n.id).catch(() => null);
    if (!result?.ok) {
      setHidden((ids) => ids.filter((id) => id !== n.id));
      toast.error(result?.message ?? SAVE_ERROR);
      return;
    }
    undoToast(`Usunięto notatkę z ${shortDate(n.date)}`, () => addHabitNote(habit.id, n.date, n.text));
  }

  async function setArchived(archived: boolean) {
    const result = await setHabitArchived(habit.id, archived, archived ? {} : { fitToday: true }).catch(() => null);
    if (!result?.ok) {
      if (!showLimit(result)) toast.error(result?.message ?? SAVE_ERROR);
      return { ok: false };
    }
    const { undo, hiddenFromToday } = result;
    undoToast(
      archived
        ? `Zarchiwizowano „${habit.name}”. Znajdziesz go w Archiwum.`
        : `Przywrócono „${habit.name}”${restoredNote(hiddenFromToday)}`,
      undo && (() => undoHabitArchive(habit.id, undo)),
    );
    return { ok: true };
  }

  async function togglePin() {
    const result = await setHabitPinned(habit.id, !habit.pinned).catch(() => null);
    if (!result?.ok) return void toast.error(result?.message ?? SAVE_ERROR);
    undoToast(habit.pinned ? "Odpięto z paska bocznego" : "Przypięto w pasku bocznym");
  }

  const streak = currentStreak(habit, checks, today, weekStart);
  const record = recordStreak(habit, checks, today, weekStart);
  const total = totalChecks(habit.id, checks);
  const rate = successRate(habit, checks, today, range);
  let plannedDays = 0;
  let tri: Parameters<typeof ChangeBadge>[0]["tri"] | undefined;
  if (range !== "all") {
    for (let i = 0; i < range; i++) if (isPlanned(habit, addDays(today, -i))) plannedDays++;
    // Compare only with a whole previous period; a habit started during it has nothing to compare with
    const fullPeriod = startDate !== undefined && startDate <= addDays(today, 1 - 2 * range);
    const previousRate = fullPeriod ? successRate(habit, checks, addDays(today, -range), range) : null;
    // An unchecked plan for today lowers the result, so a drop shows only after it (like the week readout on the
    // dashboard)
    const inProgress = isPlanned(habit, today) && !checks.get(habit.id)?.has(today);
    const diff = rate === null || previousRate === null ? null : rate - previousRate;
    if (diff !== null && (diff >= 0 || !inProgress)) {
      tri = {
        dir: diff > 0 ? "up" : diff < 0 ? "dn" : "eq",
        h: diff === 0 ? `Tyle samo co w poprzednich ${range} dniach` : `${diff > 0 ? "+" : "−"}${Math.abs(diff)} pkt ${diff > 0 ? "więcej" : "mniej"} niż w poprzednich ${range} dniach`,
        d: `Teraz ${rate}%, w poprzednich ${range} dniach ${previousRate}%.`,
      };
    }
  }
  // The two last months; the previous one only if the habit already existed
  const dates = [...(checks.get(habit.id) ?? [])];
  const monthTexts = [addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7), today.slice(0, 7)]
    .filter((m, i) => i === 1 || (startDate && m >= startDate.slice(0, 7)))
    .map((m) => `${MONTHS[Number(m.slice(5)) - 1].slice(0, 3)} ${dates.filter((d) => d.startsWith(m)).length}`);
  const sinceStart = startDate ? `od ${longDate(startDate, today)}` : "";
  const readouts = [
    {
      k: "Seria",
      v: String(streak.value),
      u: streakUnit(version?.type, streak.value),
      d: scheduleText,
      sub: version?.type === "times_per_week" ? "z rzędu ze spełnionym celem" : "z rzędu w dni z planu",
    },
    {
      k: "Skuteczność",
      v: rate === null ? "—" : String(rate),
      u: rate === null ? "" : "%",
      tri,
      d: range === "all" ? sinceStart : "",
      sub:
        range === "all"
          ? "od początku śledzenia"
          : rate === null
            ? "bez dni z planu w tym czasie"
            : `ostatnie ${range} dni${scheduleOn(habit, today)?.type === "times_per_week" ? "" : `, ${plannedDays} z planu`}`,
    },
    { k: "Odhaczeń łącznie", v: String(total), u: total === 1 ? "raz" : "razy", d: monthTexts.join(" · "), sub: sinceStart },
    {
      k: "Najdłuższa seria",
      v: String(record.value),
      u: streakUnit(version?.type, record.value),
      d: record.value ? longRange(record.from, record.to, today) : "",
      sub: record.value ? "rekord nawyku" : "po pierwszym odhaczeniu",
    },
  ];

  return (
    <div data-testid="web-habit" className="flex min-w-0 flex-col">
      <header data-ask-keep="" className="flex min-h-14 items-center justify-between gap-3 border-b border-border bg-white px-8 py-2">
        <nav aria-label="Okruszki" className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <HeaderSidebarToggle />
          <Link href="/dzis" className={CRUMB}>
            rhytm
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/nawyki" className={cn(CRUMB, "flex-none")}>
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
            onClick={() => setDialog("edit")}
          >
            <PenLine aria-hidden="true" className="size-[15px]" />
            Edytuj
          </Button>
          {/* modal={false}: deleting opens a dialog, and a modal menu would block clicks under it */}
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
              <DropdownMenuItem className={MENU_ITEM} onSelect={() => void togglePin()}>
                {habit.pinned ? "Odepnij z paska bocznego" : "Przypnij w pasku bocznym"}
              </DropdownMenuItem>
              <DropdownMenuItem className={cn(MENU_ITEM, "block")} onSelect={() => void setArchived(!isArchived)}>
                {isArchived ? "Przywróć" : "Archiwizuj"}
                {!isArchived && (
                  <span className="block text-xs leading-4 font-normal text-[#52525b]">historia zostaje, przestaje przypominać</span>
                )}
              </DropdownMenuItem>
              <DropdownMenuSeparator className="-mx-1.5 my-1 bg-black/[.07]" />
              <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => setDialog("delete")}>
                Usuń nawyk…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <div className={cn("mb-4 flex items-end justify-between gap-4", ENTRANCE)}>
          <div className="min-w-0">
            <span className="kk inline-flex items-center gap-2">
              <HabitIcon icon={habit.icon} color={habit.color} size="xs" />
              :: 01 · Nawyki · szczegóły
              {habit.pinned && <span className={cn(BADGE, "bg-[#f4f4f5] text-[#52525b]")}>przypięty</span>}
              {isArchived && <span className={cn(BADGE, "bg-[#fdf4d7] text-[#7a5a06]")}>zarchiwizowany</span>}
            </span>
            <h1 className="m-0 mt-1.5 -mb-1 truncate pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              {habit.name}
              <span aria-hidden="true" className="text-[#8a8a86]">
                {" / szczegóły"}
              </span>
            </h1>
            <p className="m-0 mt-1.5 text-sm leading-5 break-words text-[#52525b]">
              {[
                scheduleText,
                block && `zadanie w bloku ${block.title}`,
                !isArchived && reminder && `przypomnienie ${reminder}`,
                startDate && `śledzony ${sinceStart}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <ToggleGroup
            type="single"
            aria-label="Zakres statystyk"
            value={String(range)}
            onValueChange={(v) => {
              const option = RANGES.find(([value]) => String(value) === v);
              if (option) setRange(option[0]);
            }}
            className={cn(SEG, "flex-none")}
          >
            {RANGES.map(([value, label]) => (
              <ToggleGroupItem key={value} value={String(value)} className={cn(SEG_ITEM, "text-sm")}>
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <TooltipProvider>
          <section
            aria-label="Podsumowanie"
            className={cn("grid grid-cols-4 rounded-[12px] border border-black/[.07] bg-white shadow-xs [animation-delay:60ms] max-[1100px]:grid-cols-2", ENTRANCE)}
          >
            {readouts.map((r) => (
              <div key={r.k} role="group" aria-label={r.k} className="flex min-w-0 flex-col gap-1.5 border-l border-black/[.07] px-6 py-5 first:border-l-0 max-[1100px]:nth-3:border-l-0 max-[1100px]:nth-[n+3]:border-t">
                <span className="kk truncate">{r.k}</span>
                <ReadoutValue v={r.v} u={r.u} tri={r.tri} />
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
            <div className={cn("[animation-delay:120ms]", ENTRANCE)}>
              <HabitMonth
                habit={habit}
                checks={checks}
                progress={progress}
                noteDays={new Set(notes.map((n) => n.date))}
                today={today}
                weekStart={weekStart}
                month={month}
                date={selected}
                animate={view.moved}
                onMonth={(month) => setView({ month, date: null, moved: true })}
                onDate={showDay}
              >
                <HabitDayPanel
                  habit={habit}
                  date={selected}
                  today={today}
                  status={monthDayState(habit, checks, selected, today)}
                  day={dayState(habit, checks, progress, selected, today)}
                  notes={notes.filter((n) => n.date === selected)}
                  // The day selected by default must not change at midnight under the user's hand
                  onPin={() => showDay(selected)}
                  onChange={(v) => {
                    showDay(selected);
                    changeDay(selected, v);
                  }}
                  onAddNote={addNote}
                  onDeleteNote={(n) => void removeNote(n)}
                />
              </HabitMonth>
            </div>
            <div className={cn("[animation-delay:180ms]", ENTRANCE)}>
              <HabitNotes habit={habit} checks={checks} notes={notes} today={today} onDate={showDay} />
            </div>
          </div>
          <aside className="flex min-w-0 flex-col gap-4">
            <div className={cn("[animation-delay:100ms]", ENTRANCE)}>
              <NextTime habit={habit} checks={checks} series={series} remindAt={reminder} today={today} weekStart={weekStart} clock={clock} />
            </div>
            <div className={cn("[animation-delay:140ms]", ENTRANCE)}>
              <LastWeeks habit={habit} checks={checks} today={today} weekStart={weekStart} />
            </div>
            <div className={cn("[animation-delay:180ms]", ENTRANCE)}>
              <ScheduleTimeline habit={habit} series={series} today={today} clock={clock} />
            </div>
          </aside>
        </div>
      </div>

      {dialog === "edit" && (
        <HabitDialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          habit={habit}
          weekStart={weekStart}
          clock={clock}
          today={today}
          series={series}
          archived={[]}
          // todayCount covers only active habits, so an archived one is not in it
          othersOnToday={data.todayCount - (habit.showOnToday && !isArchived ? 1 : 0)}
        />
      )}
      {dialog === "delete" && (
        <DeleteHabitDialog
          habitId={habit.id}
          name={habit.name}
          checks={total}
          notes={notes.length}
          blockTitle={block?.title}
          onArchive={isArchived ? undefined : () => setArchived(true)}
          onDeleted={() => push("/nawyki")}
          onClose={() => {
            setDialog(null);
            // The menu item that opened the dialog is already gone
            window.setTimeout(() => menu.current?.focus());
          }}
        />
      )}
    </div>
  );
}
