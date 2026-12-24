// The day in numbers and rows, counted on the phone with the web's models, so that check-offs without the internet and
// the passing time change everything at once.
import { habitItemsByOccurrence } from "@/features/habits/block-items";
import type { Checks } from "@/features/habits/model";
import type { PhoneToday } from "@/features/phone/contract";
import { dayCounts, flowMode, flowRows, type FlowRow, pastRows } from "@/features/today/flow-model";
import { startInsight } from "@/features/today/insight-model";
import { todayHabits, weekStart } from "@/features/today/model";
import { bestSlot, type Busy } from "@/features/today/slots-model";
import { buildTodayBlocks, pendingBlocks, type TodayBlock } from "@/features/today/status-model";
import { PASTEL, weekTable } from "@/features/today/today-stats";
import { localClock, todayTrip, tripEvents } from "@/features/travel/model";
import { addDays } from "@/features/calendar/view-range";

import type { Entry } from "~/data/changes";

export type LoadedDay = Omit<PhoneToday, "checks"> & { checks: Checks };

// What the sheets and actions of one block need; the calendar has it too
export type BlockData = Pick<LoadedDay, "tasks" | "statuses" | "progress" | "checks" | "habits" | "occurrences" | "categories" | "taskProjects"> & { profile: Pick<LoadedDay["profile"], "clock" | "autoRoutines"> };
export type BlockDay = Pick<Day, "today" | "nowMin" | "blocks" | "blockHabits" | "busy" | "best">;

// Among the postponed: the summary left the meals for tomorrow, so the evening does not ask about them again
export const MEALS_LATER = "meals";

// The newest a copy may be to still say something about today: the loader takes 7 days ahead at least
const MOST_DAYS_OLD = 6;

// The screen as it will be once everything from the queue is saved
export function withChanges<Data extends Pick<PhoneToday, "tasks" | "statuses" | "progress" | "checks">>(data: Data, entries: Iterable<Entry>, loadedAt: number): Omit<Data, "checks"> & { checks: Checks } {
  const day = { ...data, tasks: [...data.tasks], statuses: [...data.statuses], progress: [...data.progress], checks: new Map(data.checks.map(([id, dates]) => [id, new Set(dates)])) as Checks };
  for (const { thing, target, at, savedAt } of entries) {
    if (savedAt !== null && savedAt < loadedAt) continue;
    if (thing.kind === "task" && "done" in target) {
      day.tasks = day.tasks.map((task) => (task.id === thing.id ? { ...task, done: target.done } : task));
    } else if (thing.kind === "block" && "status" in target) {
      const isOther = (row: { blockId: string; date: string }) => row.blockId !== thing.blockId || row.date !== thing.date;
      const old = day.statuses.find((row) => !isOther(row));
      day.statuses = [...day.statuses.filter(isOther), { moves: 0, movedAt: null, ...old, blockId: thing.blockId, date: thing.date, ...target, decidedAt: target.status && at }];
    } else if (thing.kind === "habit" && "amount" in target) {
      const dates = new Set(day.checks.get(thing.habitId));
      if (target.done) dates.add(thing.date);
      else dates.delete(thing.date);
      day.checks.set(thing.habitId, dates);
      day.progress = day.progress.filter((row) => row.habitId !== thing.habitId || row.date !== thing.date);
      if (target.amount !== null) day.progress.push({ habitId: thing.habitId, date: thing.date, qty: target.amount });
    }
  }
  return day;
}

// null: the copy is too old to say anything about this day
export function readDay(data: LoadedDay, now: Date, postponed: readonly string[] = []) {
  const { profile, habits, checks, occurrences, categories } = data;
  const home = data.trip?.context.timezone ?? profile.timezone;
  const trip = data.trip && todayTrip([data.trip.trip.data], now, home);
  const timezone = trip?.timezone ?? home;
  const { today, nowMin } = localClock(timezone, now);
  if (today > addDays(data.today, MOST_DAYS_OLD)) return null;
  const events = data.trip && trip ? tripEvents(trip.data, trip.today, trip.today, data.trip.context).filter((event) => event.startMin !== null) : [];
  const onTrip = trip?.mode === "on";

  const { weekStart: firstWeekday } = profile;
  const blockHabits = habitItemsByOccurrence({ occurrences: occurrences.filter((o) => o.date === today || o.date === addDays(today, -1)), habits, checks, today, weekStart: firstWeekday });
  const blocks = buildTodayBlocks({ occurrences, tasks: data.tasks, statuses: data.statuses, today, nowMin, since: data.statusSince, habitItems: blockHabits });
  const counts = dayCounts(blocks, today);

  const steps = data.firstSteps.done;
  const hasSteps = !data.firstSteps.hidden && !Object.values(steps).every(Boolean);
  // Meals were loaded for another day when the copy is from yesterday
  const meals = data.today === today && !postponed.includes(MEALS_LATER) && data.mealList ? data.meals : 0;
  const flow = flowMode({ ...profile, blocks, today, nowMin, isNew: hasSteps && !data.hasStats, meals, onTrip });
  const endedKey = flow.endedKey && !postponed.includes(flow.endedKey) ? flow.endedKey : null;
  const rows = flowRows({
    ...profile,
    blocks,
    categories,
    habits,
    checks,
    habitItems: blockHabits,
    sleepLogs: data.sleepLogs,
    today,
    nowMin,
    timezone,
    mode: flow.mode,
    endedKey,
    trip: data.trip && trip ? { ...data.trip, trip, events } : null,
  }).filter((row) => data.hasHealth || row.kind !== "sleep");

  const todayBlocks = blocks.filter((b) => b.day === today).sort((a, b) => a.startMin - b.startMin);
  const live = todayBlocks.find((b) => b.status === "running") ?? null;
  const asked = todayBlocks.find((b) => b.key === endedKey) ?? null;
  const next = todayBlocks.find((b) => b.status === "planned") ?? null;
  // "Do tej pory" belongs to an ordinary day: a trip shows everything, a free day only what is ahead
  const past = onTrip ? [] : pastRows(rows, nowMin);
  const isUnfolded = (row: FlowRow) => !row.yesterday && row.kind !== "trip" && (!live || flow.mode === "evening" || row.block?.key !== live.key) && row.state !== "ask" && (row.state !== "pending" || flow.mode === "evening") && !past.includes(row);

  const busy: Busy[] = [
    ...occurrences.map((o) => ({ day: o.date, startMin: o.startMin, endMin: o.startMin + o.durationMin })),
    ...data.busy,
    ...events.map((event) => ({ day: event.date, startMin: event.startMin!, endMin: event.endMin! })),
  ];
  const insight = startInsight(blocks, today);
  const best = insight.ready ? insight.best : null;
  const isWorse = best !== null && insight.evening !== null && insight.evening.rate < best.rate;
  // Today's block after 18:00 that would have a better chance at another time
  const candidate = isWorse && !onTrip ? (blocks.find((b) => b.blockId === insight.candidate?.blockId && b.origDate === insight.candidate.origDate) ?? null) : null;
  const better = best && candidate && bestSlot({ best, durationMin: candidate.durationMin, busy: busyWithout(busy, candidate), today, nowMin });

  return {
    today,
    nowMin,
    timezone,
    home,
    trip,
    onTrip,
    ...flow,
    endedKey,
    blocks,
    blockHabits,
    counts,
    rows,
    past,
    flowList: rows.filter(isUnfolded),
    live,
    asked,
    next,
    toConfirm: pendingBlocks(blocks, today)
      .filter((b) => b.key !== endedKey)
      .sort((a, b) => a.day.localeCompare(b.day) || a.startMin - b.startMin),
    busy,
    insight: isWorse ? { ...insight, best, evening: insight.evening! } : null,
    candidate: candidate && better ? { block: candidate, slot: better } : null,
    best,
    habits: todayHabits({ today, weekStart: firstWeekday, habits, checks }),
    week: weekTable(blocks, categories, weekStart(today, firstWeekday), today),
    steps,
    hasSteps,
    meals,
    tomorrow: occurrences.filter((o) => o.date === addDays(today, 1)).sort((a, b) => a.startMin - b.startMin)[0] ?? null,
    night: data.sleepLogs.find((log) => log.date === today) ?? null,
    skipped: trip && data.trip?.trip.today === trip.today ? data.trip.skipped : [],
  };
}

export type Day = NonNullable<ReturnType<typeof readDay>>;

// For an undo: the row from before the change, null when there was none
export function previousStatus(data: Pick<PhoneToday, "statuses">, b: TodayBlock) {
  const row = data.statuses.find((status) => status.blockId === b.blockId && status.date === b.origDate);
  return row ? { status: row.status, reason: row.reason, decidedAt: row.decidedAt, moves: row.moves, movedAt: row.movedAt } : null;
}

// The slot a block leaves is free for it
export const busyWithout = (busy: Busy[], block: Pick<TodayBlock, "day" | "startMin">) => busy.filter((slot) => slot.day !== block.day || slot.startMin !== block.startMin);

export const HABIT_COLOR = "#3f7350";
const NO_CATEGORY = "#a5a5ab";

export function colorOf(data: Pick<PhoneToday, "categories">, categoryId: string | null): string {
  const category = data.categories.find((c) => c.id === categoryId);
  return category ? (PASTEL[category.color.toLowerCase()] ?? "#c4c4cc") : NO_CATEGORY;
}

