"use client";

// The Today screen. Statuses and tasks change optimistically; each action has a toast with "Cofnij".
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Clock, Plus } from "lucide-react";
import { toast } from "sonner";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { HEADING_BUTTON, PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { ModuleHeader } from "@/components/shell/module-header";
import type { BlockDialogInitial } from "@/features/calendar/block-dialog";
import { minutesNow } from "@/features/calendar/load-calendar";
import { WEEKDAYS } from "@/features/calendar/pl";
import { addDays, isoWeekNumber, weekdayOf } from "@/features/calendar/view-range";
import { changeEntries, undoEntries } from "@/features/food/entry-actions";
import { habitItemsByOccurrence, type HabitBlockItem } from "@/features/habits/block-items";
import { isMinutes } from "@/features/habits/model";
import { useHealthConsent } from "@/features/health/health-gate";
import { openGymLog } from "@/features/sport/gym-actions";
import { sportStatus } from "@/features/sport/model";
import { toggleTask } from "@/features/tasks/actions";
import { awayTimezone } from "@/features/travel/model";
import { formatClockTime, timezoneOptions } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { DayFlow, finishTiming } from "./day-flow";
import { DaySummaryDialog, type MealChoice } from "./day-summary-dialog";
import { FinishDialog, type FinishChoice } from "./finish-dialog";
import { FirstSteps } from "./first-steps";
import { dayCounts, finishTargets, flowBar, flowMode, flowRows, summaryLine, templateBlocks } from "./flow-model";
import { EveningBanner, FreeDayBanner } from "./free-day";
import type { TodayData } from "./load-today";
import { todayHabits } from "./model";
import { SlotDialog } from "@/features/calendar/slot-dialog";
import { MoveDialog } from "./move-dialog";
import { takeQuickRequest, type QuickAction } from "./quick-request";
import { Readouts } from "./readouts";
import { ReminderPrompt } from "./reminder-prompt";
import { startInsight } from "./insight-model";
import type { Busy, Proposal } from "./slots-model";
import { slotShort } from "./slots-model";
import {
  extendOccurrence,
  finishBlock,
  moveOccurrence,
  restoreOccurrence,
  saveDaySummary,
  setBlockStatus,
  undoFinishBlock,
  type PrevStatus,
} from "./status-actions";
import { buildTodayBlocks, isHabitBlock, MISS_REASONS, type MissReason, type TodayBlock } from "./status-model";
import { AddButton, AddDialogs, type AddWindow } from "./today-add";
import { TripDayCard } from "./trip-card";
import { useTodayStore } from "./use-today-store";
import { TodayHabits } from "./today-habits";
import { TodayPanels } from "./today-panels";
import { weekTable } from "./today-stats";
import { WeekTable } from "./week-table";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const PARTIAL_UNAVAILABLE = "Zapisano jako zrobiony (częściowo będzie dostępne po aktualizacji)";
const BTN_P = "h-9 rounded-md px-4 shadow-none hover:bg-primary/90 has-[>svg]:px-3.5";
const SHORT_MONTHS = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

export function TodayView({
  data: serverData,
  name,
  openOnLoad = null,
  returnCard,
}: {
  data: TodayData;
  name: string;
  // "?szybko=…" (⌘K, shortcuts, the search screen) opens a dialog at once
  openOnLoad?: QuickAction | null;
  // The assistant comes back to something
  returnCard?: ReactNode;
}) {
  const router = useRouter();
  const { data, pendingItems, applyOptimistic, saveHabit } = useTodayStore(serverData);
  const { profile, today, trip } = data;
  const health = useHealthConsent();
  const { timezone } = profile;
  const onTrip = trip?.trip.mode === "on";

  // One clock for the whole screen: starts from the server value (the same HTML during hydration), then ticks at the
  // start of each full minute in the screen's time zone; a new server value replaces it. After midnight the data is
  // from yesterday → one page refresh.
  const [now, setNow] = useState(data.nowMin);
  const [serverNow, setServerNow] = useState(data.nowMin);
  if (serverNow !== data.nowMin) {
    setServerNow(data.nowMin);
    setNow(data.nowMin);
  }
  useEffect(() => {
    const tick = () => {
      // A new day: only a refresh; the clock stays on yesterday so that yesterday's blocks do not become future ones.
      // Departure or landing: the screen switches to the time of the other place
      if (todayIso(timezone) !== today || (trip && awayTimezone(trip.trip.data, new Date(), trip.context.timezone) !== trip.trip.timezone)) {
        router.refresh();
        return;
      }
      setNow(minutesNow(timezone));
    };
    let interval: number | undefined;
    const start = window.setTimeout(
      () => {
        tick();
        interval = window.setInterval(tick, 60_000);
      },
      60_000 - (Date.now() % 60_000),
    );
    return () => {
      window.clearTimeout(start);
      window.clearInterval(interval);
    };
  }, [timezone, today, trip, router]);
  const [dialog, setDialog] = useState<AddWindow>(null);
  const [newBlock, setNewBlock] = useState<BlockDialogInitial | null>(null);
  const [newHabit, setNewHabit] = useState(false);
  const [moving, setMoving] = useState<{ block: TodayBlock; initial?: { date: IsoDate; startMin: number } } | null>(null);
  // "Wybierz termin" opened directly; `initial` = the suggestion of "Wniosek"
  const [picking, setPicking] = useState<{ block: TodayBlock; initial?: { date: IsoDate; startMin: number } } | null>(null);
  // After a partial save the dialog stays with only the part to retry
  const [summary, setSummary] = useState<"all" | "blocks" | "meals" | null>(null);
  // The block, its tasks and habits still open when the dialog opened, seconds to the end
  const [finishing, setFinishing] = useState<{
    block: TodayBlock;
    tasks: TodayData["tasks"];
    habits: HabitBlockItem[];
    total: number;
    leftSec: number;
  } | null>(null);
  // Notes left by actions of this session ("2 zadania → jutro"), by occurrence key
  const [notes, setNotes] = useState<Record<string, string>>({});
  // "Później" after the end of a block: keys of the blocks to ask about again (until the page reloads)
  const [postponed, setPostponed] = useState<string[]>([]);
  // Routines marked automatically in this session: occurrence key → the status from before (unchecking an item restores
  // it). A ref, not state: an uncheck may come before the done save returns from the server.
  const autoMarked = useRef(new Map<string, PrevStatus | null>());
  // Finished check saves: the blocks to look at and whether something got newly checked; `processedCount` = how many
  // are handled
  const [savedChecks, setSavedChecks] = useState<{ keys: string[]; newlyChecked: boolean }[]>([]);
  const processedCount = useRef(0);
  // Blocks with a new check that wait for another item's save to end
  const freshlyChecked = useRef(new Set<string>());
  // The number of the block's "Zakończ" and the current blocks: "Ponów" of an old finish does not resume the former
  // choice
  const finishAttempts = useRef(new Map<string, number>());
  // One-habit blocks being finished: the row stays "running" until the habit is saved, so "Zakończ" can be clicked again
  const finishingHabitBlocks = useRef(new Set<string>());
  const currentBlocks = useRef<TodayBlock[]>([]);

  // The day and time are taken at the moment of the click, because the page may have been open for long.
  function openNewBlock(start: number | null = null) {
    const clickMin = minutesNow(profile.timezone);
    setNewBlock({
      title: "",
      categoryId: null,
      date: todayIso(profile.timezone),
      startMin: Math.min(start ?? (Math.floor(clickMin / 60) + 1) * 60, 23 * 60),
      durationMin: 60,
      recurrence: null,
      note: "",
      remind: true,
    });
  }

  // The menu closes on a click, so there is no way to click twice
  async function logWorkout() {
    const result = await openGymLog({ date: todayIso(timezone) }).catch(() => null);
    if (result?.ok && result.id) router.push(`/sport/trening/${result.id}`);
    else toast.error(result && !result.ok ? result.message : SAVE_ERROR);
  }

  const city = trip?.trip.away
    ? [trip.trip.data.trip.title, trip.shift].filter(Boolean).join(", ")
    : (timezoneOptions(new Date(), timezone).find((o) => o.value === timezone)?.city ?? timezone.split("/").pop()!.replace(/_/g, " "));
  const clockText = `${String(Math.floor(now / 60)).padStart(2, "0")}:${String(now % 60).padStart(2, "0")}`;

  // The address is cleared so that neither a refresh nor going back opens the dialog again.
  useEffect(() => {
    if (!openOnLoad) return;
    const request = takeQuickRequest();
    /* eslint-disable react-hooks/set-state-in-effect -- opening the dialog reacts to the address parameter */
    if (openOnLoad === "blok") {
      openNewBlock();
    } else if (openOnLoad === "dodaj") {
      // Quick add is the shell's dialog (QuickAddHost). After the current step, because on a full page load the shell's
      // effect (the listener) runs after the screen's effects
      window.setTimeout(() => window.dispatchEvent(new CustomEvent("rhytm:quick-add", { detail: { text: request ?? "" } })));
    } else if (!health && openOnLoad !== "nawyk") {
      toast.error("Najpierw włącz dane o zdrowiu w Ustawieniach, w zakładce Konto.");
    } else if (openOnLoad === "aktywnosc" || openOnLoad === "bieg" || openOnLoad === "sen") {
      setDialog(openOnLoad);
    } else if (openOnLoad === "nawyk") {
      setNewHabit(true);
    } else if (request !== null) {
      // A workout is saved at once, so only on a request from the app, not from the address alone
      void logWorkout();
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    router.replace("/dzis");
    // openNewBlock and logWorkout read only the profile time zone and always the current clock
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openOnLoad]);

  function openStep(step: "blok" | "nawyk" | "sen") {
    if (step === "blok") openNewBlock();
    else if (step === "sen") setDialog("sen");
    else setNewHabit(true);
  }

  // The new account layout: the list is visible and nothing is done yet
  const showSteps =
    !data.firstSteps.hidden && !Object.values(data.firstSteps.done).every(Boolean);
  const newAccount = showSteps && !data.hasStats;

  const weekday = weekdayOf(today);
  const weekEnd = addDays(data.weekStartDate, 6);
  const weekRange = `${Number(data.weekStartDate.slice(8))}–${Number(weekEnd.slice(8))} ${SHORT_MONTHS[Number(weekEnd.slice(5, 7)) - 1]}`;
  const dayOfWeek = Math.round((Date.parse(today) - Date.parse(data.weekStartDate)) / 86_400_000) + 1;
  const time = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, profile.clock);

  // Computed from the optimistic checks, so the table and the block change together
  const blockHabits = habitItemsByOccurrence({
    occurrences: data.occurrences.filter((o) => o.date === today || o.date === addDays(today, -1)),
    habits: data.habits,
    checks: data.checks,
    today,
    weekStart: profile.weekStart,
  });
  const blocks = buildTodayBlocks({
    occurrences: data.occurrences,
    tasks: data.tasks,
    statuses: data.statuses,
    today,
    nowMin: now,
    since: data.statusSince,
    habitItems: blockHabits,
  });
  useEffect(() => {
    currentBlocks.current = blocks;
  });
  const counts = dayCounts(blocks, today);
  const flow = flowMode({
    blocks,
    today,
    nowMin: now,
    isNew: newAccount,
    confirmAsk: profile.confirmAsk,
    eveningSummary: profile.eveningSummary,
    eveningSummaryMin: profile.eveningSummaryMin,
    meals: data.meals.length,
    onTrip,
  });
  const meals = flow.mode === "evening" ? data.meals : [];
  const toDecide = counts.pending + meals.length;
  const rows = flowRows({
    blocks,
    categories: data.categories,
    habits: data.habits,
    checks: data.checks,
    weekStart: profile.weekStart,
    habitItems: blockHabits,
    sleepLogs: data.sleepLogs,
    sleepGoalMin: profile.sleepGoalMin,
    sleepBedtime: profile.sleepBedtime,
    today,
    nowMin: now,
    timezone,
    clock: profile.clock,
    mode: flow.mode,
    endedKey: flow.endedKey && !postponed.includes(flow.endedKey) ? flow.endedKey : null,
    trip,
  })
    .filter((r) => health || r.kind !== "sleep")
    .map((r) => (postponed.includes(r.key) && r.state === "pending" ? { ...r, next: "potwierdź później" } : r));

  const insight = startInsight(blocks, today);
  const best = insight.ready ? insight.best : null;

  // Taken slots for the proposals
  const busy: Busy[] = [
    ...data.occurrences
      .filter((o) => o.key !== moving?.block.key)
      .map((o) => ({ day: o.date, startMin: o.startMin, endMin: o.startMin + o.durationMin })),
    ...data.sportItems
      .filter((i) => sportStatus(i, { today, nowMin: now }) !== "missed")
      .map((i) => ({ day: i.date, startMin: i.startMin, endMin: i.startMin + i.durationMin })),
    ...(trip?.events ?? []).flatMap((e) => (e.startMin === null || e.endMin === null ? [] : { day: e.date, startMin: e.startMin, endMin: e.endMin })),
  ];

  const week = weekTable(blocks, data.categories, data.weekStartDate, today);

  // A day planned in onboarding: the plan goes before the first steps
  const planReady = newAccount && counts.total > 0;
  const firstBlock = blocks.filter((b) => b.day === today && b.status === "planned").sort((a, b) => a.startMin - b.startMin)[0];
  const tomorrow = data.occurrences.filter((o) => o.date === addDays(today, 1)).sort((a, b) => a.startMin - b.startMin)[0];
  const sectionNo = (n: number) => `0${n + (newAccount ? 1 : 0)}`;

  function announce(text: string, undo: (() => void) | null) {
    if (undo) toast(text, { duration: 6000, action: { label: "Cofnij", onClick: undo } });
    else toast(text, { duration: 6000 });
  }
  function afterUndo(result: { ok: boolean; message?: string } | null) {
    if (!result?.ok) toast.error(result?.message ?? SAVE_ERROR);
    router.refresh();
  }
  function previousStatus(b: TodayBlock): PrevStatus | null {
    const row = data.statuses.find((s) => s.blockId === b.blockId && s.date === b.origDate);
    return row ? { status: row.status, reason: row.reason, decidedAt: row.decidedAt, moves: row.moves, movedAt: row.movedAt } : null;
  }

  // The status shows at once; an error reverts it with a toast (useTodayStore)
  function saveStatus(
    b: TodayBlock,
    status: "done" | "partial" | "missed" | null,
    reason: MissReason | null,
    onRetried?: () => void,
    retry?: () => void,
  ) {
    const decidedAt = status === null ? null : new Date().toISOString();
    return applyOptimistic(
      (d) => ({
        ...d,
        statuses: [
          ...d.statuses.filter((row) => !(row.blockId === b.blockId && row.date === b.origDate)),
          { blockId: b.blockId, date: b.origDate, status, reason, moves: b.moves, movedAt: b.movedAt, decidedAt },
        ],
      }),
      () => setBlockStatus({ blockId: b.blockId, date: b.origDate, status, reason }),
      onRetried,
      { repeatable: true, retry },
    );
  }

  // "4 z 10 stron": a done block does not make up the rest, so the habit and its streak stay as they are
  function isBelowGoal({ habit, date }: HabitBlockItem) {
    const qty = data.progress?.find((p) => p.habitId === habit.id && p.date === date)?.qty ?? 0;
    return habit.goalQty != null && qty < habit.goalQty;
  }

  // A done block of one habit ("Czytanie") checks that habit too. Returns the undo, null when nothing was checked
  async function checkOwnHabit(b: TodayBlock): Promise<(() => Promise<boolean>) | null> {
    const item = isHabitBlock(b) ? blockHabits.get(b.key)?.[0] : undefined;
    if (!item || item.done || !item.canToggle || isBelowGoal(item)) return null;
    const { habit, date } = item;
    // A check clears the partial amount, so the undo has to give it back
    const qty = data.progress?.find((p) => p.habitId === habit.id && p.date === date)?.qty ?? null;
    if (!(await saveHabit(habit.id, date, { done: true, qty: null }))) return null;
    return () => saveHabit(habit.id, date, { done: false, qty });
  }

  async function applyStatus(b: TodayBlock, status: "done" | "missed") {
    const prev = previousStatus(b);
    const text =
      status === "missed" ? `${b.title} · pominięty` : `${b.title}${b.day < today ? " (wczoraj)" : ""} · zrobione`;
    const onSuccess = async () => {
      const undoHabit = status === "done" ? await checkOwnHabit(b) : null;
      announce(undoHabit ? `${text}, nawyk też` : text, () => {
        void undoHabit?.();
        void saveStatus(b, prev?.status ?? null, prev?.reason ?? null);
      });
    };
    if (!(await saveStatus(b, status, null, () => void onSuccess()))) return;
    await onSuccess();
  }

  // Saves a check of a task or habit; after it (also after "Ponów") the effect below checks the routines in `keys`
  async function saveCheck(
    { keys, newlyChecked }: { keys: string[]; newlyChecked: boolean },
    save: (retry: (isCurrent: boolean) => void) => Promise<boolean>,
  ) {
    const ok = await save((isCurrent) => {
      if (isCurrent) void saveCheck({ keys, newlyChecked }, save);
    });
    setSavedChecks((p) => [...p, { keys, newlyChecked: ok && newlyChecked }]);
  }
  // The setting "Rutyny oznaczaj automatycznie": when a running or waiting recurring block has no open item left, it is
  // marked as done with a toast and "Cofnij"; an open item removes this status. The state after the save counts, not
  // the one at the click, hence an effect: it already sees reverted errors and newer clicks.
  useEffect(() => {
    const recent = savedChecks.slice(processedCount.current);
    processedCount.current = savedChecks.length;
    const marks = autoMarked.current;
    for (const b of blocks.filter((x) => recent.some((p) => p.keys.includes(x.key)))) {
      if (recent.some((p) => p.newlyChecked && p.keys.includes(b.key))) freshlyChecked.current.add(b.key);
      const itemIds = [
        ...data.tasks.filter((t) => t.block_id === b.blockId && t.occurrence_date === b.origDate).map((t) => t.id),
        ...(blockHabits.get(b.key) ?? []).map((n) => `${n.habit.id}|${n.date}`),
      ];
      // Another item is still saving: the end of its save will check this
      if (itemIds.some((p) => pendingItems.has(p))) continue;
      const wasChecked = freshlyChecked.current.delete(b.key);
      const remaining = b.tasksTotal - b.tasksDone + b.habitsTotal - b.habitsDone;
      if (remaining > 0 && marks.has(b.key)) {
        const prev = marks.get(b.key);
        marks.delete(b.key);
        // Another decision (such as from the calendar) is left alone
        if (b.status !== "missed" && b.status !== "partial") void saveStatus(b, prev?.status ?? null, prev?.reason ?? null);
      } else if (
        wasChecked &&
        remaining === 0 &&
        profile.autoRoutines &&
        (b.status === "running" || b.status === "pending") &&
        data.occurrences.some((o) => o.key === b.key && o.recurring)
      ) {
        void markRoutine(b);
      }
    }
    // Only after a save; the other values come from the same render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedChecks]);
  async function markRoutine(b: TodayBlock) {
    const marks = autoMarked.current;
    const prev = previousStatus(b);
    // Set before the save: an uncheck during the save also removes the status
    marks.set(b.key, prev);
    const ok = await saveStatus(b, "done", null, undefined, () =>
      // "Ponów" checks the block again: something may have been unchecked since the error
      setSavedChecks((p) => [...p, { keys: [b.key], newlyChecked: true }]),
    );
    if (!ok) {
      marks.delete(b.key);
      return;
    }
    // Unchecked during the save: the status is already reverted, no toast
    if (!marks.has(b.key)) return;
    announce(`${b.title}${b.day < today ? " (wczoraj)" : ""} · zrobione automatycznie`, () => {
      marks.delete(b.key);
      void saveStatus(b, prev?.status ?? null, prev?.reason ?? null);
    });
  }

  function checkTask(taskId: string, done: boolean) {
    const t = data.tasks.find((task) => task.id === taskId);
    void saveCheck(
      { keys: t?.block_id ? [`${t.block_id}:${t.occurrence_date}`] : [], newlyChecked: done && !t?.done },
      (retry) => saveTask(taskId, done, retry),
    );
  }
  function saveTask(id: string, done: boolean, retry?: (isCurrent: boolean) => void) {
    return applyOptimistic(
      (d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, done } : t)) }),
      () => toggleTask({ id, done }),
      undefined,
      { repeatable: true, item: id, retry },
    );
  }

  // A click inverts what is visible, qty = the typed amount
  function checkHabit(habitId: string, date: IsoDate, qty?: number) {
    const habit = data.habits.find((h) => h.id === habitId);
    const goal = habit?.goalQty ?? 0;
    // Minutes above the goal are saved too
    const savedQty = qty === undefined ? null : isMinutes(habit?.goalUnit ?? null) ? qty : Math.min(qty, goal);
    const wasDone = data.checks.get(habitId)?.has(date) ?? false;
    const done = qty === undefined ? !wasDone : qty >= goal;
    const keys = [...blockHabits].filter(([, n]) => n.some((x) => x.habit.id === habitId && x.date === date)).map(([key]) => key);
    void saveCheck({ keys, newlyChecked: done && !wasDone }, (retry) =>
      saveHabit(habitId, date, { done, qty: savedQty }, retry),
    );
  }

  function finish(b: TodayBlock, leftSec: number) {
    if (finishingHabitBlocks.current.has(b.key)) return;
    finishAttempts.current.set(b.key, (finishAttempts.current.get(b.key) ?? 0) + 1);
    const tasks = data.tasks.filter((t) => t.block_id === b.blockId && t.occurrence_date === b.origDate);
    const openTasks = tasks.filter((t) => !t.done);
    const openHabits = (blockHabits.get(b.key) ?? []).filter((n) => !n.done);
    const isOwnHabitOpen = isHabitBlock(b) && openHabits.length > 0;
    if (isOwnHabitOpen && !isBelowGoal(openHabits[0])) {
      finishingHabitBlocks.current.add(b.key);
      void finishWith(
        { block: b, tasks: [], habits: openHabits },
        { checked: [], checkedHabits: [openHabits[0].habit.id], rest: "drop", status: "done" },
      ).finally(() => finishingHabitBlocks.current.delete(b.key));
    } else if (isOwnHabitOpen || openTasks.length + openHabits.length === 0) {
      void saveFinish(b, "done", null, `${b.title} · zrobione, ${finishTiming(leftSec)}`, null);
    } else {
      setFinishing({ block: b, tasks: openTasks, habits: openHabits, total: tasks.length, leftSec });
    }
  }

  // Whether "Ponów" may still resume this finish: the block has no decision and no newer "Zakończ"
  function resumable(b: TodayBlock) {
    const attempt = finishAttempts.current.get(b.key);
    return () => {
      const status = currentBlocks.current.find((x) => x.key === b.key)?.status;
      return finishAttempts.current.get(b.key) === attempt && (status === "running" || status === "pending");
    };
  }

  async function saveFinish(
    b: TodayBlock,
    status: "done" | "partial" | "missed",
    rest: Parameters<typeof finishBlock>[0]["rest"],
    text: string,
    note: string | null,
    // "Cofnij" also unchecks what was checked in the dialog
    undoChecks?: () => void,
  ) {
    const canResume = resumable(b);
    // A box for the action's result from inside applyOptimistic
    const result: { v: Awaited<ReturnType<typeof finishBlock>> | null } = { v: null };
    const onSuccess = () => {
      const finished = result.v;
      if (!finished?.ok) return;
      if (note) setNotes((d) => ({ ...d, [b.key]: note }));
      if (finished.fallback) toast(PARTIAL_UNAVAILABLE);
      announce(text, () => {
        setNotes((d) => {
          const remaining = { ...d };
          delete remaining[b.key];
          return remaining;
        });
        undoChecks?.();
        void undoFinishBlock({ blockId: b.blockId, date: b.origDate, undo: finished.undo }).catch(() => null).then(afterUndo);
      });
      if (rest) router.refresh();
    };
    const saved = await applyOptimistic(
      (d) => ({
        ...d,
        statuses: [
          ...d.statuses.filter((row) => !(row.blockId === b.blockId && row.date === b.origDate)),
          { blockId: b.blockId, date: b.origDate, status, reason: null, moves: b.moves, movedAt: b.movedAt, decidedAt: new Date().toISOString() },
        ],
      }),
      async () => (result.v = await finishBlock({ blockId: b.blockId, date: b.origDate, status, rest })),
      undefined,
      {
        repeatable: true,
        retry: () => {
          if (canResume()) void saveFinish(b, status, rest, text, note, undoChecks);
        },
      },
    );
    if (!saved) return;
    onSuccess();
  }

  // First the tasks and habits checked in the dialog, then the status and the rest of the tasks
  async function finishWith(
    { block: b, tasks: openTasks, habits }: { block: TodayBlock; tasks: TodayData["tasks"]; habits: HabitBlockItem[] },
    c: FinishChoice,
  ) {
    const canResume = resumable(b);
    setFinishing(null);
    const checkedHabits = habits
      .filter((n) => c.checkedHabits.includes(n.habit.id))
      .map((n) => ({
        id: n.habit.id,
        date: n.date,
        // A check clears the partial amount, so "Cofnij" has to give it back
        qty: data.progress?.find((p) => p.habitId === n.habit.id && p.date === n.date)?.qty ?? null,
      }));
    const checkOffs = [
      ...c.checked.map((id) => (retry: (isCurrent: boolean) => void) => saveTask(id, true, retry)),
      ...checkedHabits.map((n) => (retry: (isCurrent: boolean) => void) => saveHabit(n.id, n.date, { done: true, qty: null }, retry)),
    ];
    // Checks from the i-th one; an error leaves "Ponów", which completes the rest and ends the block
    async function runChecks(from: number): Promise<void> {
      for (let i = from; i < checkOffs.length; i++) {
        const ok = await checkOffs[i]((isCurrent) => {
          // An item clicked later stays as it is; the rest goes on
          if (canResume()) void runChecks(isCurrent ? i : i + 1);
        });
        if (!ok) return;
      }
      await completeBlock();
    }
    async function completeBlock() {
      const n = openTasks.length - c.checked.length;
      const targets = finishTargets({
        occurrences: data.occurrences,
        current: { key: b.key, blockId: b.blockId, categoryId: b.categoryId },
        today,
        nowMin: now,
      });
      const target = c.rest === "tomorrow" ? targets.tomorrow : c.rest === "next" ? targets.next : null;
      const rest = n === 0 ? null : c.rest === "drop" ? ({ kind: "delete" } as const) : target ? ({ kind: "move", to: { blockId: target.blockId, date: target.date } } as const) : null;
      const tasksText = n === 1 ? "1 zadanie" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? `${n} zadania` : `${n} zadań`;
      const note =
        n === 0 ? null : c.rest === "drop" ? `${tasksText} usunięte` : target ? `${tasksText} → ${target.day === addDays(today, 1) ? "jutro" : WEEKDAYS[weekdayOf(target.day)].toLowerCase()}` : null;
      const outcome = isHabitBlock(b) && checkedHabits.length > 0 ? "zrobione, nawyk też" : { partial: "częściowo zrobiony", done: "zrobiony", missed: "niezrobiony" }[c.status];
      await saveFinish(b, c.status, rest, `${b.title} · ${outcome}${note ? ` · ${note}` : ""}`, note, () => {
        for (const id of c.checked) void saveTask(id, false);
        for (const n of checkedHabits) void saveHabit(n.id, n.date, { done: false, qty: n.qty });
      });
    }
    await runChecks(0);
  }

  async function extend(b: TodayBlock) {
    const result = await extendOccurrence({ blockId: b.blockId, date: b.origDate }).catch(() => null);
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR, { action: { label: "Ponów", onClick: () => void extend(b) } });
      return;
    }
    announce(`${b.title} · przedłużony do ${time(b.startMin + b.durationMin + 15)}`, () =>
      void restoreOccurrence({ blockId: b.blockId, date: b.origDate, to: result.undo }).catch(() => null).then(afterUndo),
    );
    router.refresh();
  }

  const isSeries = (b: TodayBlock) => data.occurrences.find((o) => o.key === b.key)?.recurring ?? false;
  async function quickMove(b: TodayBlock, p: Proposal) {
    const prev = previousStatus(b);
    const result = await moveOccurrence({ blockId: b.blockId, date: b.origDate, to: { date: p.date, startMin: p.startMin }, scope: "all" }).catch(
      () => null,
    );
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR, { action: { label: "Ponów", onClick: () => void quickMove(b, p) } });
      return;
    }
    // A series occurrence keeps its key, a one-off block gets the new date
    const inSeries = isSeries(b);
    announce(`${b.title} → ${p.short}`, () =>
      void restoreOccurrence({
        blockId: b.blockId,
        date: inSeries ? b.origDate : p.date,
        to: { date: b.day, startMin: b.startMin, durationMin: b.durationMin },
        status: prev,
      })
        .catch(() => null)
        .then(afterUndo),
    );
    router.refresh();
  }

  // Not optimistic: an error leaves the dialog open
  async function leaveUndone(b: TodayBlock, reason: MissReason | null) {
    const prev = previousStatus(b);
    const result = await setBlockStatus({ blockId: b.blockId, date: b.origDate, status: "missed", reason }).catch(() => null);
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR, { action: { label: "Ponów", onClick: () => void leaveUndone(b, reason) } });
      return;
    }
    setMoving(null);
    announce(
      `„${b.title}” niezrobione${reason ? ` · ${MISS_REASONS[reason].toLowerCase()}` : ""}`,
      () => void saveStatus(b, prev?.status ?? null, prev?.reason ?? null),
    );
    router.refresh();
  }

  // Not optimistic: an error leaves the dialog open. "Cofnij" only for a whole block; moving just the open tasks has no
  // reverse action.
  async function move(b: TodayBlock, to: { date: IsoDate; startMin: number }, scope: "all" | "rest") {
    const prev = previousStatus(b);
    const inSeries = isSeries(b);
    const result = await moveOccurrence({ blockId: b.blockId, date: b.origDate, to, scope }).catch(() => null);
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR, { action: { label: "Ponów", onClick: () => void move(b, to, scope) } });
      return;
    }
    setMoving(null);
    setPicking(null);
    announce(
      `„${b.title}” przeniesione na ${slotShort(to.date, to.startMin, today, profile.clock)}`,
      scope === "all"
        ? () =>
            void restoreOccurrence({
              blockId: b.blockId,
              date: inSeries ? b.origDate : to.date,
              to: { date: b.day, startMin: b.startMin, durationMin: b.durationMin },
              status: prev,
            })
              .catch(() => null)
              .then(afterUndo)
        : null,
    );
    router.refresh();
  }

  // Blocks and meals are saved separately. When one fails, the other stays saved and the dialog waits to retry the
  // rest.
  async function saveSummary(allItems: Parameters<typeof saveDaySummary>[0]["items"], chosenMeals: MealChoice[]) {
    const [blocksSave, mealsSave] = await Promise.all([
      allItems.length ? saveDaySummary({ items: allItems }).catch(() => null) : null,
      chosenMeals.length ? changeEntries(chosenMeals.map((m) => ({ op: "status", ...m }))).catch(() => null) : null,
    ]);
    const blocksError = allItems.length > 0 && !blocksSave?.ok ? (blocksSave?.message ?? SAVE_ERROR) : null;
    const mealsError = chosenMeals.length > 0 && !mealsSave?.ok ? (mealsSave?.message ?? SAVE_ERROR) : null;
    const items = blocksError ? [] : allItems;
    const savedMeals = mealsSave?.ok ? chosenMeals : [];
    if (items.length + savedMeals.length === 0) {
      toast.error(blocksError ?? mealsError);
      return;
    }
    setSummary(blocksError ? "blocks" : mealsError ? "meals" : null);
    const countOf = (s: string) => items.filter((i) => i.status === s).length;
    const parts = ([["done", "zrobione"], ["move", "przeniesione"], ["missed", "niezrobione"]] as const)
      .filter(([s]) => countOf(s) > 0)
      .map(([s, t]) => `${countOf(s)} ${t}`);
    for (const [s, t] of [["eaten", "posiłki zjedzone"], ["skipped", "pominięte"]] as const) {
      const n = savedMeals.filter((m) => m.status === s).length;
      if (n > 0) parts.push(`${t}: ${n}`);
    }
    // "Cofnij" restores the full state: statuses back to unconfirmed, moved blocks to the old slot
    const undos: (() => Promise<{ ok: boolean }>)[] = items.map((i) => {
      if (i.status !== "move" || !i.to) return () => setBlockStatus({ blockId: i.blockId, date: i.date, status: null, reason: null });
      const b = blocks.find((x) => x.blockId === i.blockId && x.origDate === i.date);
      const isSeries = data.occurrences.find((o) => o.key === b?.key)?.recurring ?? false;
      const newDate = i.to.date;
      const prev = b ? previousStatus(b) : null;
      return () =>
        b
          ? restoreOccurrence({
              blockId: i.blockId,
              date: isSeries ? i.date : newDate,
              to: { date: b.day, startMin: b.startMin, durationMin: b.durationMin },
              status: prev,
            })
          : Promise.resolve({ ok: true as const });
    });
    for (const i of items.filter((x) => x.status === "done")) {
      const b = blocks.find((x) => x.blockId === i.blockId && x.origDate === i.date);
      const undoHabit = b && (await checkOwnHabit(b));
      if (undoHabit) undos.push(async () => ({ ok: await undoHabit() }));
    }
    if (mealsSave?.ok) undos.push(() => undoEntries(mealsSave.undo));
    if (blocksError) toast.error(`Posiłki zapisane. Bloki: ${blocksError}`);
    if (mealsError) toast.error(`Bloki zapisane. Posiłki: ${mealsError}`);
    announce(`Zapisano podsumowanie: ${parts.join(", ")}`, () =>
      void Promise.all(undos.map((c) => c().catch(() => null))).then((results) => {
        if (results.some((result) => !result?.ok)) toast.error(SAVE_ERROR);
        router.refresh();
      }),
    );
    router.refresh();
  }

  return (
    <>
      <div data-testid="web-today" className="flex min-w-0 flex-1 flex-col">
        <ModuleHeader
          ask
          title="Dziś"
          webBefore={
            <span className="mr-1 inline-flex items-center gap-1.5 text-[13px] leading-[18px] text-[#52525b] tabular-nums">
              <Clock size={14} aria-hidden="true" />
              {`${clockText} · ${city}`}
            </span>
          }
          webAction={
            <>
              <Button asChild variant="outline" className={HEADING_BUTTON}>
                <Link href="/kalendarz">
                  <CalendarDays size={15} aria-hidden="true" />
                  {weekRange}
                </Link>
              </Button>
              {newAccount ? (
                <Button onClick={() => openNewBlock()} className={BTN_P}>
                  <Plus size={15} aria-hidden="true" />
                  Dodaj blok
                </Button>
              ) : (
                <AddButton
                  onBlock={() => openNewBlock()}
                  onWindow={setDialog}
                  onHabit={() => setNewHabit(true)}
                  onGym={() => void logWorkout()}
                />
              )}
            </>
          }
        />

        <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
          <PageHeading
            label={`01 · Dziś · tydz. ${isoWeekNumber(today)} · ${newAccount ? "nowe konto" : `dzień ${dayOfWeek} z 7`}`}
            title={newAccount ? `Cześć, ${name}!` : `${WEEKDAYS[weekday]} ${today.slice(8)}.${today.slice(5, 7)}`}
            after={clockText}
            spaceBelow={newAccount}
          >
            <TodayPanels
              data={data}
              blocks={blocks}
              nowMin={now}
              busy={busy}
              // With some tasks done, the dialog first asks what to move
              onMove={(block, initial) => (block.tasksDone > 0 && block.tasksDone < block.tasksTotal ? setMoving : setPicking)({ block, initial })}
            />
            {!newAccount && (
              <Button
                variant={flow.mode === "evening" && toDecide > 0 ? "default" : "outline"}
                className={cn(flow.mode === "evening" && toDecide > 0 ? BTN_P : HEADING_BUTTON, "aria-disabled:cursor-not-allowed aria-disabled:opacity-50")}
                aria-haspopup="dialog"
                // Not `disabled`: the focus comes back here after the summary is saved
                aria-disabled={toDecide === 0}
                title={toDecide === 0 ? "Nic nie czeka na potwierdzenie" : undefined}
                onClick={() => toDecide > 0 && setSummary("all")}
              >
                Podsumuj dzień
                {toDecide > 0 && <span className="kk-12 ml-1">{toDecide}</span>}
              </Button>
            )}
          </PageHeading>

          {returnCard}

          <div className="animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:40ms]">
            <Readouts data={data} blocks={blocks} empty={newAccount} />
          </div>

          {/* A hidden list stays in the tree to show the bar with "Pokaż" */}
          <FirstStepsSlot show={showSteps}>
            <div className={cn("animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:80ms]", planReady && "order-1")}>
              <FirstSteps landscape={newAccount} done={data.firstSteps.done} onOpen={openStep} num={planReady ? "03" : "02"} />
            </div>
          </FirstStepsSlot>

          {trip && onTrip && <TripDayCard trip={trip} nowMin={now} />}

          <div className="animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:80ms]">
            <DayFlow
              rows={rows}
              bar={flowBar(rows, now)}
              summary={summaryLine(counts, onTrip)}
              nowMin={now}
              timezone={timezone}
              clock={profile.clock}
              today={today}
              tasks={data.tasks}
              projectTasks={data.projectTasks}
              habitItems={blockHabits}
              progress={data.progress ?? []}
              categories={data.categories}
              busy={busy}
              insight={insight.ready ? insight : null}
              notes={notes}
              num={planReady ? "02" : sectionNo(2)}
              empty={flow.mode === "new"}
              skipped={
                trip && onTrip && trip.skipped.length > 0
                  ? { names: [...new Set(trip.skipped.map((s) => s.title))].join(", "), href: `/podroze/${trip.trip.data.trip.id}?okno=edycja` }
                  : null
              }
              onAdd={() => openNewBlock()}
              banner={
                planReady && firstBlock && data.firstSteps.done.push === false ? (
                  <ReminderPrompt title={firstBlock.title} />
                ) : flow.mode === "evening" ? (
                  <EveningBanner
                    clock={clockText}
                    pending={counts.pending}
                    meals={meals.length}
                    tomorrow={tomorrow ? { time: time(tomorrow.startMin), title: tomorrow.title } : null}
                    onSummary={() => setSummary("all")}
                  />
                ) : flow.mode === "free" ? (
                  // The banner only on a day without blocks: it disappears once a block is added, the undo is in the
                  // toast
                  <FreeDayBanner
                    today={today}
                    nowMin={now}
                    clock={profile.clock}
                    blocks={blocks}
                    occurrences={data.occurrences}
                    habits={data.habits}
                    checks={data.checks}
                    weekStart={profile.weekStart}
                    categories={data.categories}
                    templates={templateBlocks(data.occurrences, today)}
                    weekdayName={WEEKDAYS[weekday]}
                    onAdd={() => openNewBlock()}
                  />
                ) : null
              }
              onToggleHabit={checkHabit}
              onToggleTask={checkTask}
              onConfirm={(b) => void applyStatus(b, "done")}
              onReject={(b) => setMoving({ block: b })}
              onFinish={finish}
              onExtend={(b) => void extend(b)}
              onSkip={(b) => void applyStatus(b, "missed")}
              onMove={(b, p) => void quickMove(b, p)}
              onPickSlot={(b) => setPicking({ block: b })}
              onLater={(key) => {
                setPostponed((p) => [...p, key]);
                announce("Później zapytamy ponownie", null);
              }}
            />
          </div>

          <div className={cn("flex flex-col gap-4", planReady && "order-2")}>
            <WeekTable
              table={week}
              empty={week.rows.length === 0}
              range={`${Number(data.weekStartDate.slice(8))}–${Number(weekEnd.slice(8))}.${weekEnd.slice(5, 7)}`}
              num={sectionNo(3)}
            />
            <TodayHabits
              habits={todayHabits({ today, weekStart: profile.weekStart, habits: data.habits, checks: data.checks })}
              allHabits={data.habits}
              checks={data.checks}
              onToggle={(habitId, qty) => checkHabit(habitId, today, qty)}
              onCreate={() => setNewHabit(true)}
              today={today}
              clock={profile.clock}
              num={sectionNo(4)}
              progress={data.progress}
            />
          </div>
        </div>
      </div>

      {finishing && (
        <FinishDialog
          block={finishing.block}
          tasks={finishing.tasks}
          projectTasks={data.projectTasks}
          habits={finishing.habits}
          progress={data.progress ?? []}
          total={finishing.total}
          leftSec={finishing.leftSec}
          targets={finishTargets({
            occurrences: data.occurrences,
            current: { key: finishing.block.key, blockId: finishing.block.blockId, categoryId: finishing.block.categoryId },
            today,
            nowMin: now,
          })}
          onSubmit={(c) => void finishWith(finishing, c)}
          onClose={() => setFinishing(null)}
        />
      )}
      {moving && (
        <MoveDialog
          block={moving.block}
          busy={busy}
          best={best}
          today={today}
          nowMin={now}
          clock={profile.clock}
          categoryName={data.categories.find((c) => c.id === moving.block.categoryId)?.name ?? null}
          weekStart={profile.weekStart}
          recurring={isSeries(moving.block)}
          initial={moving.initial}
          onLeave={(reason) => leaveUndone(moving.block, reason)}
          onMove={(to, scope) => move(moving.block, to, scope)}
          onClose={() => setMoving(null)}
        />
      )}
      {picking && (
        <SlotDialog
          item={{ ...picking.block, date: picking.block.day, workout: false, recurring: isSeries(picking.block) }}
          initial={picking.initial}
          today={today}
          nowMin={now}
          clock={profile.clock}
          weekStart={profile.weekStart}
          onPick={(to) => move(picking.block, to, "all")}
          onClose={() => setPicking(null)}
        />
      )}
      {summary && (
        <DaySummaryDialog
          blocks={summary === "meals" ? [] : blocks}
          meals={summary === "blocks" ? [] : meals}
          busy={busy}
          best={best}
          today={today}
          nowMin={now}
          clock={profile.clock}
          evening={flow.mode === "evening"}
          categories={data.categories}
          onSave={saveSummary}
          onClose={() => setSummary(null)}
        />
      )}
      <AddDialogs
        data={data}
        clockText={clockText}
        dialog={dialog}
        setDialog={setDialog}
        newBlock={newBlock}
        setNewBlock={setNewBlock}
        newHabit={newHabit}
        setNewHabit={setNewHabit}
      />
    </>
  );
}

// A list shown once stays mounted until the page refreshes (the bar with "Pokaż" after hiding)
function FirstStepsSlot({ show, children }: { show: boolean; children: React.ReactNode }) {
  const [wasShown, setWasShown] = useState(show);
  if (show && !wasShown) setWasShown(true);
  return wasShown ? children : null;
}
