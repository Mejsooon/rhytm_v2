import type { IsoDate } from "@/components/controls/calendar-math";
import type { Occurrence } from "./occurrences";

// The free time window: 8:00–20:00
const FREE_FROM = 8 * 60;
const FREE_TO = 20 * 60;

// Overlapping blocks split the width: each one gets a column `col` out of the group's `cols`. A group is a run of
// blocks where each one starts before the previous ones end. It also lays out workouts (the key, start and duration are
// enough).
export function layoutDay(
  items: Pick<Occurrence, "key" | "startMin" | "durationMin">[],
): { key: string; col: number; cols: number }[] {
  const sorted = [...items].sort(
    (a, b) => a.startMin - b.startMin || b.durationMin - a.durationMin,
  );
  const result: { key: string; col: number; cols: number }[] = [];

  let group: { key: string; col: number; cols: number }[] = [];
  let columnEnds: number[] = []; // the end minute of the last block in each column
  let groupEnd = -1;

  for (const block of sorted) {
    if (block.startMin >= groupEnd && group.length > 0) {
      for (const item of group) item.cols = columnEnds.length;
      result.push(...group);
      group = [];
      columnEnds = [];
    }

    let column = columnEnds.findIndex((end) => end <= block.startMin);
    if (column === -1) column = columnEnds.length;

    const end = block.startMin + block.durationMin;
    columnEnds[column] = end;
    groupEnd = Math.max(groupEnd, end);
    group.push({ key: block.key, col: column, cols: 1 });
  }

  for (const item of group) item.cols = columnEnds.length;
  result.push(...group);
  return result;
}

export function dayNumbers(
  items: Occurrence[],
  tasks: { done: boolean }[],
): {
  plannedMin: number;
  freeMin: number;
  tasksDone: number;
  tasksTotal: number;
} {
  const plannedMin = items.reduce((sum, b) => sum + b.durationMin, 0);

  // Busy minutes are counted once even when blocks overlap
  const intervals = items
    .map((b) => [
      Math.max(b.startMin, FREE_FROM),
      Math.min(b.startMin + b.durationMin, FREE_TO),
    ])
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0]);

  let busy = 0;
  let end = FREE_FROM;
  for (const [from, to] of intervals) {
    const start = Math.max(from, end);
    if (to > start) busy += to - start;
    end = Math.max(end, to);
  }

  return {
    plannedMin,
    freeMin: FREE_TO - FREE_FROM - busy,
    tasksDone: tasks.filter((t) => t.done).length,
    tasksTotal: tasks.length,
  };
}

// Minutes from midnight, or null when it is not this day
export function nowLine(
  nowInTz: { date: IsoDate; minutes: number },
  day: IsoDate,
): number | null {
  return nowInTz.date === day ? nowInTz.minutes : null;
}
