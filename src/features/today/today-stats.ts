// Day and week statistics of Today from the confirmed block statuses. Unconfirmed blocks are neither done nor undone.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import type { TodayBlock } from "./status-model";

// Category color → pastel; others → #c4c4cc
export const PASTEL: Record<string, string> = {
  "#1d4ed8": "#8fb0f0",
  "#15803d": "#86cfa0",
  "#c2410c": "#f3a06f",
  "#a16207": "#f0cf72",
  "#7c3aed": "#b9a3f0",
  "#b91c1c": "#f09a9a",
  "#0e7490": "#7cc8d4",
};
const OTHER_COLOR = "#d4d4d8";

export function weekCounts(blocks: TodayBlock[], from: IsoDate, to: IsoDate) {
  const counts = { done: 0, pending: 0, missed: 0, planned: 0, total: 0 };
  for (const b of blocks) {
    if (b.day < from || b.day > to) continue;
    counts.total += 1;
    if (b.status === "running" || b.status === "planned") counts.planned += 1;
    // Partial counts as done
    else if (b.status === "partial") counts.done += 1;
    else counts[b.status] += 1;
  }
  return counts;
}

function endedShare(blocks: TodayBlock[], from: IsoDate, to: IsoDate) {
  const c = weekCounts(blocks, from, to);
  const ended = c.done + c.missed + c.pending;
  return { done: c.done, ended, percent: ended > 0 ? Math.round((100 * c.done) / ended) : null };
}

// % done (with partial) of this week's blocks past their time, and the difference to the 4 previous weeks (together,
// not an average of percentages). shortcut: 4 weeks back may go beyond the Today data window (the start of the previous
// month); then it counts what is there
export function weekPlanKpi(blocks: TodayBlock[], weekStartDate: IsoDate, today: IsoDate) {
  const current = endedShare(blocks, weekStartDate, today);
  const average = endedShare(blocks, addDays(weekStartDate, -28), addDays(weekStartDate, -1));
  return {
    percent: current.percent,
    done: current.done,
    ended: current.ended,
    avgPercent: average.percent,
    deltaPoints: current.percent !== null && average.percent !== null ? current.percent - average.percent : null,
  };
}

const TABLE_DAYS = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"];

export type WeekCell = { done: number; plan: number };
export type WeekTable = {
  days: { day: IsoDate; label: string; state: "past" | "today" | "plan" }[];
  rows: { key: string; name: string; color: string; cells: WeekCell[]; sum: WeekCell }[];
  total: { cells: WeekCell[]; sum: WeekCell };
};

// Hours in blocks, category × day. plan = all occurrences of the day, done = done and partial. Category rows with a
// plan this week (descending), without a category → "Inne".
export function weekTable(
  blocks: TodayBlock[],
  categories: CategoryRow[],
  from: IsoDate,
  today: IsoDate,
): WeekTable {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const known = new Map(categories.map((c) => [c.id, c]));
  const emptyCells = () => days.map(() => ({ done: 0, plan: 0 }));
  const cellsByKey = new Map<string, WeekCell[]>();
  for (const b of blocks) {
    const i = days.indexOf(b.day);
    if (i < 0) continue;
    const key = b.categoryId && known.has(b.categoryId) ? b.categoryId : "other";
    const cells = cellsByKey.get(key) ?? emptyCells();
    cells[i].plan += b.durationMin / 60;
    if (b.status === "done" || b.status === "partial") cells[i].done += b.durationMin / 60;
    cellsByKey.set(key, cells);
  }
  const sumCells = (cells: WeekCell[]) => cells.reduce((s, c) => ({ done: s.done + c.done, plan: s.plan + c.plan }), { done: 0, plan: 0 });
  const rows = [...cellsByKey.entries()]
    .map(([key, cells]) => {
      const c = known.get(key);
      return { key, name: c?.name ?? "Inne", color: c?.color ?? OTHER_COLOR, cells, sum: sumCells(cells) };
    })
    .sort((a, b) => (a.key === "other" ? 1 : b.key === "other" ? -1 : b.sum.plan - a.sum.plan));
  const totalCells = days.map((_, i) => sumCells(rows.map((r) => r.cells[i])));
  return {
    days: days.map((day) => ({
      day,
      label: `${TABLE_DAYS[weekdayOf(day) - 1]} ${Number(day.slice(8))}`,
      state: day < today ? "past" : day === today ? "today" : "plan",
    })),
    rows,
    total: { cells: totalCells, sum: sumCells(totalCells) },
  };
}
