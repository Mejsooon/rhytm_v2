import type { IsoDate } from "@/components/controls/calendar-math";
import type { CalendarData } from "@/features/calendar/load-calendar";
import { expandOccurrences } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import { sportStatus, type SportClock } from "@/features/sport/model";
import { MIN_DONE_BLOCKS } from "@/features/today/insight-model";
import { blocksCountLabel } from "@/features/today/model";
import { gaps, type Busy } from "@/features/today/slots-model";
import { buildTodayBlocks, type TodayBlock } from "@/features/today/status-model";
import { clean, day, hours, listed, namedDay, periodDays, share, sourceContext, time, WITH_PARTIAL, type Budget, type SourceContext } from "./facts";

export type CalendarInput = Pick<CalendarData, "blocks" | "exceptions" | "tasks" | "statuses" | "categories" | "sport"> & { moved?: MovedBlock[] };
// moves: how many times to a later day, over all days of a series and since the beginning: only the day of the last move
// is known
export type MovedBlock = { title: string; moves: number };

// Days ahead: the plan and free windows
const AHEAD = 7;
export const MOVED_DAYS = 30;
export const calendarRange = (today: IsoDate, deep: boolean) => ({ from: addDays(today, 1 - periodDays(deep)), to: addDays(today, AHEAD) });

export const isDone = (b: TodayBlock) => b.status === "done" || b.status === "partial";
// An unconfirmed block is neither done nor undone.
export const isDecided = (b: TodayBlock) => isDone(b) || b.status === "missed";
const isAhead = (b: TodayBlock) => b.status === "planned" || b.status === "running";
const minutes = (blocks: TodayBlock[]) => blocks.reduce((a, b) => a + b.durationMin, 0);

// The screens show an old block without a decision as done (block_status_since). Here that would be an invented result,
// so the boundary is before every date and such a block stays unconfirmed.
export function calendarBlocks(c: CalendarInput, { today, nowMin }: SportClock, deep: boolean): TodayBlock[] {
  const { from, to } = calendarRange(today, deep);
  return buildTodayBlocks({ occurrences: expandOccurrences(c.blocks, c.exceptions, from, to), tasks: c.tasks, statuses: c.statuses, today, nowMin, since: "0000-01-01" });
}

export function calendarContext(c: CalendarInput, { today, nowMin, deep, maxChars }: SportClock & Budget): SourceContext {
  const { from } = calendarRange(today, deep);
  const blocks = calendarBlocks(c, { today, nowMin }, deep);
  const past = blocks.filter((b) => b.day <= today);
  const decided = past.filter(isDecided);
  const done = past.filter(isDone);
  const count = (status: TodayBlock["status"]) => past.filter((b) => b.status === status).length;
  const doneOf = (list: TodayBlock[]) => (list.length > 0 ? share(list.filter(isDone).length, list.length) : "brak rozliczonych");

  const names = new Map(c.categories.map((row) => [row.id, clean(row.name)]));
  const categoryOf = (b: TodayBlock) => names.get(b.categoryId ?? "") ?? "bez kategorii";
  const byCategory = [...new Set(decided.map(categoryOf))]
    .map((name) => ({ name, list: decided.filter((b) => categoryOf(b) === name) }))
    .sort((a, b) => minutes(b.list) - minutes(a.list));

  const moved = new Map<string, number>();
  for (const { title, moves } of c.moved ?? []) moved.set(clean(title), (moved.get(clean(title)) ?? 0) + moves);

  // Workouts only take up time here: their names belong to the Sport source
  const taken = [
    ...blocks.filter((b) => b.status !== "missed"),
    ...c.sport.filter((i) => sportStatus(i, { today, nowMin }) !== "missed").map((i) => ({ day: i.date, startMin: i.startMin, durationMin: i.durationMin })),
  ];
  const busy = taken.flatMap((b): Busy[] => {
    const endMin = b.startMin + b.durationMin;
    // The part past midnight takes the next morning
    return [{ day: b.day, startMin: b.startMin, endMin }, ...(endMin > 1440 ? [{ day: addDays(b.day, 1), startMin: 0, endMin: endMin - 1440 }] : [])];
  });
  const days = Array.from({ length: AHEAD + 1 }, (_, i) => addDays(today, i));

  return sourceContext("calendar", { today, deep, maxChars }, blocksCountLabel(past.length), [
    ...(done.length < MIN_DONE_BLOCKS ? [`Za mało danych do wniosku: ${done.length} z ${MIN_DONE_BLOCKS} zrobionych bloków ${WITH_PARTIAL}.`] : []),
    `Ostatnie ${periodDays(deep)} dni (${day(from)}–${day(today)}): ${blocksCountLabel(past.length)}. Zrobione: ${count("done")}, częściowo: ${count("partial")}, niezrobione: ${count("missed")}, bez potwierdzenia: ${count("pending")}, dziś jeszcze w planie lub w trakcie: ${past.filter(isAhead).length}.`,
    ...(decided.length > 0
      ? [
          `Udział zrobionych ${WITH_PARTIAL} w rozliczonych blokach: ${share(done.length, decided.length)}. Bloki bez potwierdzenia się nie liczą.`,
          `Zrobione ${WITH_PARTIAL} według godziny startu: przed 12:00 ${doneOf(decided.filter((b) => b.startMin < 720))}, od 12:00 do 18:00 ${doneOf(decided.filter((b) => b.startMin >= 720 && b.startMin < 1080))}, od 18:00 ${doneOf(decided.filter((b) => b.startMin >= 1080))}.`,
          `Czas w rozliczonych blokach: ${hours(minutes(decided))}, z tego zrobione ${WITH_PARTIAL} ${hours(minutes(done))}.`,
          `Zrobione ${WITH_PARTIAL} według kategorii: ${listed(
            byCategory.map(({ name, list }) => `${name} ${hours(minutes(list.filter(isDone)))} z ${hours(minutes(list))} (bloki: ${list.filter(isDone).length} z ${list.length})`),
            8,
          )}.`,
        ]
      : []),
    ...(moved.size > 0
      ? [`Bloki przełożone na późniejszy dzień, liczone łącznie od początku, a nie z ostatnich dni: ${listed([...moved].sort((a, b) => b[1] - a[1]).map(([title, n]) => `„${title}” co najmniej ${n === 1 ? "1 raz" : `${n} razy`}`), 8)}.`]
      : []),
    ...days.map((date) => {
      const start = date === today ? Math.max(420, Math.ceil(nowMin / 15) * 15) : 420;
      const windows = gaps(busy, date, start, 1320).filter(([a, b]) => b - a >= 60);
      const rule = "co najmniej 60 min bez bloków i treningów";
      const found = windows.length > 0 ? `, okna ${rule}: ${windows.map(([a, b]) => `${time(a)}–${time(b)}`).join(", ")}` : `: brak okna ${rule}`;
      return `Wolne ${namedDay(date, today)} ${date === today ? "" : "od 7:00 "}do 22:00${found}.`;
    }),
    ...days.map((date) => {
      const list = blocks.filter((b) => b.day === date && isAhead(b));
      const rows = list.map((b) => `${time(b.startMin)}–${time(b.startMin + b.durationMin)} ${clean(b.title)} (${categoryOf(b)})${b.status === "running" ? ", trwa" : ""}`);
      return `Bloki ${namedDay(date, today)}: ${listed(rows, 10, "; ") || (date === today ? "nic więcej w planie" : "brak w planie")}.`;
    }),
  ]);
}
