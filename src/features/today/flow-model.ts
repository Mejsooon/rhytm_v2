import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import { minutesNow } from "@/features/calendar/load-calendar";
import type { Occurrence } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import type { HabitBlockItem } from "@/features/habits/block-items";
import type { Checks, Habit } from "@/features/habits/model";
import { dueToday } from "@/features/habits/overview-model";
import { sleepMinutes, type SleepLog } from "@/features/habits/sleep";
import type { TodayTripData } from "@/features/travel/load-travel";
import { rowsForm } from "@/features/pages/rows-label";
import { clockInstant, flightLegs, legInstants, planInstant } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import type { TodayBlock } from "./status-model";

export type FlowMode = "new" | "free" | "evening" | "ended" | "day";

export type FlowState =
  | "done"
  | "partial"
  | "missed"
  | "pending"
  | "ask"
  | "running"
  | "planned"
  | "habit"
  | "habitDone"
  | "sleep"
  | "sleepPlan"
  | "trip"
  | "tripPast";

// Trip blocks have their own filter entry and color, because they have no user category
export const TRIP_CATEGORY = { id: "travel", name: "Podróże", pastel: "#7fb4c2" };

export type FlowRow = {
  key: string;
  kind: "block" | "habit" | "sleep" | "trip";
  state: FlowState;
  // Minutes from midnight of the current day (last night's sleep starts below zero); for a habit endMin = startMin
  startMin: number;
  endMin: number;
  time: string;
  title: string;
  sub: string;
  categoryId: string | null;
  dur: string;
  next: string;
  isNext: boolean;
  future: boolean;
  yesterday: boolean;
  block: TodayBlock | null;
  habitId: string | null;
  goal?: { qty: number; unit: string };
};

const pad = (n: number) => String(n).padStart(2, "0");
const hm = (min: number) => `${Math.floor(min / 60)}:${pad(min % 60)}`;
const hoursLabel = (min: number) => `${String(Math.round(min / 15) / 4).replace(".", ",")} h`;
const clockText = (min: number, clock: "24" | "12") => {
  const m = ((min % 1440) + 1440) % 1440;
  return formatClockTime(Math.floor(m / 60), m % 60, clock);
};
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// Numbers of the day. done includes partial; pending also counts the unconfirmed ones from yesterday.
export function dayCounts(blocks: TodayBlock[], today: IsoDate) {
  const todayBlocks = blocks.filter((b) => b.day === today);
  const doneBlocks = todayBlocks.filter((b) => b.status === "done" || b.status === "partial");
  const pendingYesterday = blocks.filter((b) => b.day === addDays(today, -1) && b.status === "pending").length;
  const pendingToday = todayBlocks.filter((b) => b.status === "pending").length;
  return {
    total: todayBlocks.length,
    done: doneBlocks.length,
    running: todayBlocks.filter((b) => b.status === "running").length,
    planned: todayBlocks.filter((b) => b.status === "planned").length,
    pending: pendingToday + pendingYesterday,
    doneMin: doneBlocks.reduce((s, b) => s + b.durationMin, 0),
    planMin: todayBlocks.reduce((s, b) => s + b.durationMin, 0),
  };
}

export function summaryLine(c: ReturnType<typeof dayCounts>, onTrip = false): string {
  if (c.total === 0) return onTrip ? "dziś tylko wyjazd" : "dzień bez bloków";
  const runningText = c.running === 0 ? "" : c.running === 1 ? "1 trwa · " : `${c.running} trwają · `;
  return `${c.done} zrobione · ${runningText}${c.planned} przed Tobą${c.pending ? ` · ${c.pending} do potwierdzenia` : ""}`;
}

// `isNew` = no blocks, habits or sleep at all. endedKey: a block that ended less than 2 h ago and waits for a decision
// (the "ask" row).
export function flowMode(input: {
  blocks: TodayBlock[];
  today: IsoDate;
  nowMin: number;
  isNew: boolean;
  confirmAsk?: boolean;
  eveningSummary?: boolean;
  eveningSummaryMin?: number;
  meals?: number;
  // A trip is on: a day without blocks is neither a free day nor an empty account
  onTrip?: boolean;
}): { mode: FlowMode; endedKey: string | null; summarized: boolean } {
  const { blocks, today, nowMin, confirmAsk = true, eveningSummary = true, eveningSummaryMin = 1260, meals = 0, onTrip = false } = input;
  const c = dayCounts(blocks, today);
  const endedBlock = blocks
    .filter((b) => b.day === today && b.status === "pending")
    .filter((b) => b.startMin + b.durationMin <= nowMin && nowMin < b.startMin + b.durationMin + 120)
    .sort((a, b) => b.startMin + b.durationMin - (a.startMin + a.durationMin))[0];
  const allDecided = c.total > 0 && c.running + c.planned + c.pending === 0;
  if (input.isNew && c.total === 0 && !onTrip) return { mode: "new", endedKey: null, summarized: false };
  const isEvening = eveningSummary && nowMin >= eveningSummaryMin;
  if (c.total === 0 && !(isEvening && meals > 0)) return { mode: onTrip ? "day" : "free", endedKey: null, summarized: false };
  if (isEvening && (c.pending + meals > 0 || allDecided)) {
    return { mode: "evening", endedKey: null, summarized: c.pending + meals === 0 };
  }
  // "ended" only when nothing is running: it is the moment between blocks
  if (confirmAsk && endedBlock && c.running === 0) return { mode: "ended", endedKey: endedBlock.key, summarized: false };
  return { mode: "day", endedKey: null, summarized: false };
}

export function flowRows(input: {
  blocks: TodayBlock[];
  categories: CategoryRow[];
  habits: Habit[];
  checks: Checks;
  weekStart: "mon" | "sun";
  habitItems?: Map<string, HabitBlockItem[]>;
  sleepLogs: SleepLog[];
  sleepGoalMin: number;
  sleepBedtime: string;
  today: IsoDate;
  nowMin: number;
  timezone: string;
  clock: "24" | "12";
  mode: FlowMode;
  endedKey: string | null;
  trip?: TodayTripData | null;
}): FlowRow[] {
  const { today, nowMin, clock } = input;
  const categoryNames = new Map(input.categories.map((c) => [c.id, c.name]));
  const rows: FlowRow[] = [];
  const blank = { isNext: false, future: false, yesterday: false, block: null, habitId: null, categoryId: null };

  // Unconfirmed from yesterday: they disappear once decided
  for (const b of input.blocks) {
    if (b.day !== addDays(today, -1) || b.status !== "pending") continue;
    rows.push({
      ...blank,
      key: b.key,
      kind: "block",
      state: "pending",
      startMin: -1,
      endMin: -1,
      time: "wczoraj",
      title: b.title,
      sub: (b.categoryId && categoryNames.get(b.categoryId)) || "",
      categoryId: b.categoryId,
      dur: hoursLabel(b.durationMin),
      next: "potwierdź",
      yesterday: true,
      block: b,
    });
  }

  const night = input.sleepLogs.find((l) => l.date === today);
  const goal = input.sleepGoalMin;
  if (night) {
    const sleptMin = sleepMinutes(night.sleptAt, night.wokeAt) ?? 0;
    const wakeMin = minutesOf(night.wokeAt);
    rows.push({
      ...blank,
      key: `sleep:${today}`,
      kind: "sleep",
      state: "sleep",
      startMin: wakeMin - sleptMin,
      endMin: wakeMin,
      time: `${clockText(minutesOf(night.sleptAt), clock)}–${clockText(wakeMin, clock)}`,
      title: "Sen",
      sub: sleptMin < goal ? `${goal - sleptMin} min poniżej celu ${hm(goal)}` : `cel ${hm(goal)} osiągnięty`,
      dur: `${hm(sleptMin)} h`,
      next: "",
    });
  }

  for (const b of input.blocks) {
    if (b.day !== today) continue;
    const endMin = b.startMin + b.durationMin;
    const state: FlowState =
      b.status === "pending" && input.mode === "ended" && b.key === input.endedKey ? "ask" : b.status;
    let next = "";
    if (state === "done") {
      next = "zrobione";
      if (b.decidedAt && todayIso(input.timezone, new Date(b.decidedAt)) === b.day) {
        const decidedMin = minutesNow(input.timezone, new Date(b.decidedAt));
        if (decidedMin >= b.startMin && decidedMin <= endMin) {
          next += endMin - decidedMin > 1 ? ` · ${endMin - decidedMin} min przed czasem` : " · o czasie";
        }
      }
    } else if (state === "partial") next = "częściowo";
    else if (state === "missed") next = "niezrobione";
    else if (state === "pending") next = "potwierdź";
    else if (state === "ask") next = `skończył się o ${clockText(endMin, clock)}`;
    else if (state === "planned") next = b.startMin > nowMin ? `za ${hm(b.startMin - nowMin)}` : "";
    rows.push({
      ...blank,
      key: b.key,
      kind: "block",
      state,
      startMin: b.startMin,
      endMin,
      time: `${clockText(b.startMin, clock)}–${clockText(endMin, clock)}`,
      title: b.title,
      sub: (b.categoryId && categoryNames.get(b.categoryId)) || "",
      categoryId: b.categoryId,
      dur: hoursLabel(b.durationMin),
      next,
      block: b,
    });
  }

  // Habits without a time are only in "04 · Nawyki", and one that belongs to today's block has no row of its own
  const inBlocks = new Set(
    input.blocks.filter((b) => b.day === today).flatMap((b) => (input.habitItems?.get(b.key) ?? []).map((n) => n.habit.id)),
  );
  for (const h of input.habits) {
    if (!h.remindAt || inBlocks.has(h.id) || !dueToday(h, input.checks, today, input.weekStart)) continue;
    const start = minutesOf(h.remindAt);
    const isDone = input.checks.get(h.id)?.has(today) ?? false;
    rows.push({
      ...blank,
      key: `habit:${h.id}`,
      kind: "habit",
      state: isDone ? "habitDone" : "habit",
      startMin: start,
      endMin: start,
      time: clockText(start, clock),
      title: h.name,
      sub: "nawyk",
      dur: "",
      next: isDone ? "zrobiony" : start > nowMin ? `za ${hm(start - nowMin)}` : "po czasie",
      habitId: h.id,
      ...(h.goalQty && h.goalUnit ? { goal: { qty: h.goalQty, unit: h.goalUnit } } : {}),
    });
  }

  // A bedtime after midnight goes to the end of the day
  let bedtime = minutesOf(input.sleepBedtime);
  if (bedtime < 720) bedtime += 1440;
  rows.push({
    ...blank,
    key: `sleep-plan:${today}`,
    kind: "sleep",
    state: "sleepPlan",
    startMin: bedtime,
    endMin: bedtime + goal,
    time: `od ${clockText(bedtime, clock)}`,
    title: "Sen",
    sub: `cel ${hm(goal)} · pobudka ${clockText(bedtime + goal, clock)}`,
    dur: `${hm(goal)} h`,
    next: bedtime > nowMin ? `za ${hm(bedtime - nowMin)}` : "",
  });

  // Trip blocks: no confirmation, not counted in the day's numbers
  const { trip } = input;
  const flights = trip ? flightLegs(trip.trip.data, trip.context.timezone) : [];
  // The clock and the entry can be in different time zones (before landing, after the flight home), so instants are
  // compared
  const now = trip ? clockInstant({ today, nowMin, timezone: input.timezone }) : 0;
  for (const e of trip?.events ?? []) {
    if (!trip || e.startMin === null || e.endMin === null) continue;
    const flight = flights.find((l) => l.bookingId === e.bookingId && l.leg === e.leg);
    const start = planInstant(trip.trip.data, e.date, e.startMin, trip.context.timezone);
    const instants = flight ? legInstants(flight) : { start, end: start + e.endMin - e.startMin };
    const [startsIn, endsIn] = [instants.start - now, instants.end - now];
    rows.push({
      ...blank,
      key: e.key,
      kind: "trip",
      state: endsIn <= 0 ? "tripPast" : "trip",
      startMin: e.startMin,
      endMin: e.endMin,
      time: e.time,
      title: e.title,
      sub: TRIP_CATEGORY.name,
      categoryId: TRIP_CATEGORY.id,
      dur: flight?.durationMin && e.part !== "second" ? `${hm(flight.durationMin)} h` : hoursLabel(e.endMin - e.startMin),
      next: startsIn > 0 ? `za ${hm(startsIn)}` : endsIn <= 0 ? "za Tobą" : "teraz",
    });
  }

  // Yesterday, last night's sleep, then by start; a habit goes after a block of the same time
  const sortKey = (r: FlowRow) =>
    r.yesterday ? -2 : r.state === "sleep" ? -1 : r.kind === "habit" ? r.startMin + 0.01 : r.startMin;
  rows.sort((a, b) => sortKey(a) - sortKey(b));

  // "następny" only when nothing is running
  const hasRunning = rows.some((r) => r.state === "running");
  const upNext = hasRunning ? undefined : rows.find((r) => r.state === "planned" || (r.state === "trip" && r.next !== "teraz"));
  if (upNext) {
    upNext.isNext = true;
    upNext.next = `następny · ${upNext.next}`;
  }
  let afterRunning = false;
  for (const r of rows) {
    if (r.state === "running") afterRunning = true;
    else if (afterRunning) r.future = true;
  }
  return rows;
}

// Rows folded into "Do tej pory": what is already over and needs no decision
export function pastRows(rows: FlowRow[], nowMin: number): FlowRow[] {
  return rows.filter(
    (r) =>
      !r.yesterday &&
      r.startMin <= nowMin &&
      (r.state === "done" || r.state === "partial" || r.state === "habitDone" || r.state === "sleep" || r.state === "tripPast"),
  );
}

export function pastSummary(past: FlowRow[]): string {
  const counted = (kind: FlowRow["kind"], one: string, few: string, many: string) => {
    const n = past.filter((r) => r.kind === kind).length;
    return n > 0 && `${n} ${{ one, few, many }[rowsForm(n)]}`;
  };
  const night = past.find((r) => r.kind === "sleep");
  return [
    counted("block", "blok", "bloki", "bloków"),
    counted("trip", "punkt wyjazdu", "punkty wyjazdu", "punktów wyjazdu"),
    counted("habit", "nawyk", "nawyki", "nawyków"),
    night && `sen ${night.dur.replace(" h", "")}`,
  ]
    .filter(Boolean)
    .join(", ");
}

// Positions in % of the width (06:00 = 0, 24:00 = 100), clipped outside the range.
export function flowBar(rows: FlowRow[], nowMin: number) {
  const pos = (a: number, b: number) => {
    const A = Math.min(Math.max(a, 360), 1440);
    const B = Math.min(Math.max(b, 360), 1440);
    return { left: ((A - 360) / 1080) * 100, width: ((B - A) / 1080) * 100 };
  };
  const segments = rows
    .filter((r) => !r.yesterday && r.kind !== "habit")
    .map((r) => ({ key: r.key, kind: r.kind, state: r.state, categoryId: r.categoryId, ...pos(r.startMin, r.endMin) }))
    .filter((s) => s.width > 0);
  const habits = rows
    .filter((r) => r.kind === "habit")
    .map((r) => ({ key: r.key, habitId: r.habitId!, title: r.title, time: r.time, done: r.state === "habitDone", left: pos(r.startMin, r.startMin).left }));
  return { segments, habits, now: pos(nowMin, nowMin).left };
}

export type FinishTarget = { blockId: string; date: IsoDate; day: IsoDate; startMin: number; title: string };

// Tomorrow is the same occurrence of the block, or else tomorrow's first block of the category; next = the nearest
// future occurrence of a block of the category. null → the option is disabled. shortcut: looks only inside the Today
// data window (to the end of the current month or week), later blocks are not considered
export function finishTargets(input: {
  occurrences: Occurrence[];
  current: { key: string; blockId: string; categoryId: string | null };
  today: IsoDate;
  nowMin: number;
}): { tomorrow: FinishTarget | null; next: FinishTarget | null } {
  const { occurrences, current, today, nowMin } = input;
  const tomorrow = addDays(today, 1);
  const toTarget = (o: Occurrence | undefined): FinishTarget | null =>
    o ? { blockId: o.blockId, date: o.key.slice(-10), day: o.date, startMin: o.startMin, title: o.title } : null;
  const byStart = (a: Occurrence, b: Occurrence) => (a.date === b.date ? a.startMin - b.startMin : a.date < b.date ? -1 : 1);
  const sameCategory = occurrences
    .filter((o) => o.key !== current.key && current.categoryId !== null && o.categoryId === current.categoryId)
    .sort(byStart);
  const sameBlock = occurrences.find((o) => o.blockId === current.blockId && o.date === tomorrow && o.key !== current.key);
  return {
    tomorrow: toTarget(sameBlock ?? sameCategory.find((o) => o.date === tomorrow)),
    next: toTarget(sameCategory.find((o) => o.date > today || (o.date === today && o.startMin > nowMin))),
  };
}

export function templateBlocks(occurrences: Occurrence[], today: IsoDate) {
  const weekAgo = addDays(today, -7);
  return occurrences
    .filter((o) => o.date === weekAgo)
    .sort((a, b) => a.startMin - b.startMin)
    .map((o) => ({
      blockId: o.blockId,
      date: o.key.slice(-10),
      startMin: o.startMin,
      durationMin: o.durationMin,
      title: o.title,
      categoryId: o.categoryId,
    }));
}
