// Free slots for "Zostaw albo przenieś" and the suggestions of a free day.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { Checks, Habit } from "@/features/habits/model";
import { dueToday } from "@/features/habits/overview-model";
import { formatClockTime } from "@/lib/time/timezones";
import type { TodayBlock } from "./status-model";

export type Busy = { day: IsoDate; startMin: number; endMin: number };
export type Proposal = { date: IsoDate; startMin: number; label: string; short: string; why: string };

const DAYS = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];

function shortDay(date: IsoDate): string {
  return `${DAYS[weekdayOf(date) - 1]} ${Number(date.slice(8))}.${Number(date.slice(5, 7))}`;
}

function timeText(min: number, clock: "24" | "12"): string {
  return formatClockTime(Math.floor(min / 60), min % 60, clock);
}

export function gaps(busy: Busy[], day: IsoDate, fromMin: number, toMin: number): [number, number][] {
  const taken = busy
    .filter((b) => b.day === day)
    .sort((a, b) => a.startMin - b.startMin);
  const result: [number, number][] = [];
  let cursor = fromMin;
  for (const b of taken) {
    if (b.startMin > cursor) result.push([cursor, Math.min(b.startMin, toMin)]);
    cursor = Math.max(cursor, b.endMin);
    if (cursor >= toMin) break;
  }
  if (cursor < toMin) result.push([cursor, toMin]);
  return result.filter(([a, b]) => b > a);
}

export function slotShort(date: IsoDate, startMin: number, today: IsoDate, clock: "24" | "12"): string {
  const dayText = date === today ? "dziś" : shortDay(date);
  return `${dayText}, ${timeText(startMin, clock)}`;
}

export function dayChoices(today: IsoDate): { date: IsoDate; label: string }[] {
  return Array.from({ length: 6 }, (_, i) => {
    const date = addDays(today, i);
    const prefix = i === 0 ? "dziś, " : i === 1 ? "jutro, " : "";
    return { date, label: `${prefix}${shortDay(date)}` };
  });
}

export function freeStarts(input: {
  day: IsoDate;
  durationMin: number;
  busy: Busy[];
  today: IsoDate;
  nowMin: number;
}): number[] {
  // Today not earlier than now + 15 min, rounded up to 15 min (the TimePicker grid)
  const fromMin = input.day === input.today ? Math.max(360, Math.ceil((input.nowMin + 15) / 15) * 15) : 360;
  return gaps(input.busy, input.day, fromMin, 1380)
    .filter(([a, b]) => b - a >= input.durationMin)
    .slice(0, 3)
    .map(([a]) => a);
}

// Start times the user finishes most blocks at ("Wniosek")
export type BestSpan = { from: number; to: number; rate: number };

const fits = (busy: Busy[], day: IsoDate, start: number, durationMin: number) =>
  !busy.some((b) => b.day === day && b.startMin < start + durationMin && b.endMin > start);

// The first free start in the best span within 7 days
export function bestSlot(input: {
  best: BestSpan;
  durationMin: number;
  busy: Busy[];
  today: IsoDate;
  nowMin: number;
}): { date: IsoDate; startMin: number } | null {
  const { best, durationMin, busy, today, nowMin } = input;
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i);
    for (let startMin = best.from * 60; startMin < best.to * 60; startMin += 30) {
      if (i === 0 && startMin < nowMin + 15) continue;
      if (startMin + durationMin <= 1380 && fits(busy, date, startMin, durationMin)) return { date, startMin };
    }
  }
  return null;
}

export function moveProposals(input: {
  durationMin: number;
  sameStartMin: number;
  busy: Busy[];
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  best?: BestSpan | null;
}): Proposal[] {
  const { durationMin, busy, today, clock } = input;
  const earliestToday = input.nowMin + 15;
  const isFree = (day: IsoDate, start: number) =>
    start >= 420 &&
    start + durationMin <= 1380 &&
    (day !== today || start >= earliestToday) &&
    fits(busy, day, start, durationMin);

  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const result: Proposal[] = [];
  const add = (date: IsoDate, startMin: number, why: string) => {
    if (result.some((p) => p.date === date && p.startMin === startMin)) return;
    const prefix = date === today ? "Dziś" : date === addDays(today, 1) ? `Jutro, ${shortDay(date)}` : shortDay(date);
    const label = prefix.charAt(0).toUpperCase() + prefix.slice(1);
    result.push({
      date,
      startMin,
      label: `${label} · ${timeText(startMin, clock)}–${timeText(startMin + durationMin, clock)}`,
      short: slotShort(date, startMin, today, clock),
      why,
    });
  };

  const { best } = input;
  const preferred = best && bestSlot({ ...input, best });
  if (best && preferred) add(preferred.date, preferred.startMin, `start ${best.from}–${best.to}: kończysz ${best.rate}% bloków`);

  // 1. the same time
  const sameTimeDay = days.find((d) => isFree(d, input.sameStartMin));
  if (sameTimeDay) add(sameTimeDay, input.sameStartMin, "ta sama pora");

  // 2. the first free one (candidates every 30 min, start 07:00–22:00)
  for (const d of days) {
    let found = false;
    for (let s = 420; s <= 1320; s += 30) {
      if (!isFree(d, s)) continue;
      const h = Math.floor(durationMin / 60);
      const m = durationMin % 60;
      const lengthText = h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
      add(d, s, `pierwsze wolne ${lengthText}`);
      found = true;
      break;
    }
    if (found) break;
  }

  // 3. the start of the longest free gap in 7 days (the earliest on a tie)
  let longest: { date: IsoDate; start: number; length: number } | null = null;
  for (const d of days) {
    const fromMin = d === today ? Math.ceil(earliestToday / 30) * 30 : 420;
    for (const [a, b] of gaps(busy, d, Math.max(420, fromMin), 1380)) {
      if (b - a >= durationMin && (!longest || b - a > longest.length)) {
        longest = { date: d, start: a, length: b - a };
      }
    }
  }
  if (longest) add(longest.date, longest.start, "najdłuższy wolny czas w tym tygodniu");

  return result.slice(0, 3);
}

export const DAYS_ACCUSATIVE = ["poniedziałek", "wtorek", "środę", "czwartek", "piątek", "sobotę", "niedzielę"];

export type DaySuggestion = {
  key: string;
  kind: "plan" | "overdue" | "habit";
  title: string;
  categoryId: string | null;
  meta: string;
  startMin: number;
  durationMin: number;
  // For moveOccurrence; date = the original date
  block: { blockId: string; date: IsoDate } | null;
  // For createBlock: a one-off block at the habit's time
  habitId: string | null;
};

// Suggestions of a free day, at most one per rule: the nearest block planned in 7 days, an overdue one from yesterday
// (undone or unconfirmed), an unchecked habit with a time. A block goes to its own time if it is free today, otherwise
// to the first free start.
export function todaySuggestions(input: {
  blocks: TodayBlock[];
  habits: Habit[];
  checks: Checks;
  weekStart: "mon" | "sun";
  today: IsoDate;
  nowMin: number;
}): DaySuggestion[] {
  const { blocks, today, nowMin } = input;
  const busy: Busy[] = blocks
    .filter((b) => b.day === today)
    .map((b) => ({ day: today, startMin: b.startMin, endMin: b.startMin + b.durationMin }));
  const earliest = Math.max(360, Math.ceil((nowMin + 15) / 15) * 15);
  const startToday = (b: TodayBlock): number | null => {
    const ownTimeFree =
      b.startMin >= earliest &&
      b.startMin + b.durationMin <= 1380 &&
      !busy.some((other) => other.startMin < b.startMin + b.durationMin && other.endMin > b.startMin);
    if (ownTimeFree) return b.startMin;
    return freeStarts({ day: today, durationMin: b.durationMin, busy, today, nowMin })[0] ?? null;
  };
  const lengthText = (min: number) => {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
  };
  const byStart = (a: TodayBlock, b: TodayBlock) => (a.day === b.day ? a.startMin - b.startMin : a.day < b.day ? -1 : 1);
  const result: DaySuggestion[] = [];
  const addBlock = (b: TodayBlock | undefined, kind: "plan" | "overdue", meta: string) => {
    if (!b) return;
    const start = startToday(b);
    if (start === null) return;
    result.push({
      key: b.key,
      kind,
      title: b.title,
      categoryId: b.categoryId,
      meta: `${meta} · ${lengthText(b.durationMin)}`,
      startMin: start,
      durationMin: b.durationMin,
      block: { blockId: b.blockId, date: b.origDate },
      habitId: null,
    });
  };

  const plan = blocks
    .filter((b) => b.status === "planned" && b.day > today && b.day <= addDays(today, 7))
    .sort(byStart)
    .find((b) => startToday(b) !== null);
  addBlock(plan, "plan", plan ? `z planu na ${DAYS_ACCUSATIVE[weekdayOf(plan.day) - 1]}` : "");

  const overdue = blocks
    .filter((b) => b.day === addDays(today, -1) && (b.status === "missed" || b.status === "pending"))
    .sort(byStart)
    .find((b) => startToday(b) !== null);
  addBlock(overdue, "overdue", "zaległe z wczoraj");

  const habit = input.habits
    .filter((h) => h.remindAt && dueToday(h, input.checks, today, input.weekStart) && !input.checks.get(h.id)?.has(today))
    .map((h) => ({ h, start: Number(h.remindAt!.slice(0, 2)) * 60 + Number(h.remindAt!.slice(3, 5)) }))
    .filter((x) => x.start >= nowMin && x.start + 30 <= 1440)
    .sort((a, b) => a.start - b.start)[0];
  if (habit) {
    result.push({
      key: `habit:${habit.h.id}`,
      kind: "habit",
      title: habit.h.name,
      categoryId: null,
      meta: "nawyk na dziś · 30 min",
      startMin: habit.start,
      durationMin: 30,
      block: null,
      habitId: habit.h.id,
    });
  }
  return result;
}
