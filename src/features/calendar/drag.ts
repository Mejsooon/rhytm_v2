// Pure dragging logic, so that it is easy to test; pointers are handled in use-grid-drag.ts
import type { IsoDate } from "@/components/controls/calendar-math";

// The snap step and the minimum block duration, in minutes
export const STEP = 15;
const DAY_MINUTES = 1440;

export type DragKind = "create" | "move" | "resize";
// The minute from midnight can be a fraction
export type DragPoint = { date: IsoDate; min: number };
export type DragResult = {
  date: IsoDate;
  startMin: number;
  durationMin: number;
};

export function snapMinutes(rawMin: number): number {
  return Math.round(rawMin / STEP) * STEP;
}

// Creating a range, moving (keeps the duration, can change the day) or resizing the bottom edge. null when the original
// block is missing.
export function dragResult(
  kind: DragKind,
  start: DragPoint,
  current: DragPoint,
  original?: { startMin: number; durationMin: number },
): DragResult | null {
  if (kind === "create") {
    // From the start point to the current one in either direction; at least one step
    const a = Math.min(Math.max(snapMinutes(start.min), 0), DAY_MINUTES);
    const b = Math.min(Math.max(snapMinutes(current.min), 0), DAY_MINUTES);
    const from = Math.min(a, b, DAY_MINUTES - STEP);
    const end = Math.max(Math.max(a, b), from + STEP);
    return { date: start.date, startMin: from, durationMin: end - from };
  }

  if (!original) return null;

  if (kind === "move") {
    const startMin = snapMinutes(original.startMin + (current.min - start.min));
    // A block longer than a day is limited to 0 anyway
    const maxStart = Math.max(0, DAY_MINUTES - original.durationMin);
    return {
      date: current.date,
      startMin: Math.min(Math.max(startMin, 0), maxStart),
      durationMin: original.durationMin,
    };
  }

  const end = snapMinutes(
    original.startMin + original.durationMin + (current.min - start.min),
  );
  const durationMin = Math.min(
    Math.max(end - original.startMin, STEP),
    DAY_MINUTES - original.startMin,
  );
  return { date: start.date, startMin: original.startMin, durationMin };
}
