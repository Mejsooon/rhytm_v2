// Times are wall-clock times (no time zones), so a DST change does not shift blocks
import type { Database } from "@/types/database";
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, clampDay, FIRST_DAY, weekdayOf } from "./view-range";

export type BlockRow = Database["public"]["Tables"]["blocks"]["Row"];
export type ExceptionRow =
  Database["public"]["Tables"]["block_exceptions"]["Row"];

// The shape of the blocks.recurrence column (jsonb); byWeekday: 1 = Mon … 7 = Sun
export type Recurrence = {
  freq: "daily" | "weekdays" | "weekly" | "custom";
  byWeekday?: number[];
  until?: IsoDate;
};

export type Occurrence = {
  key: string; // `${blockId}:${date}`
  blockId: string;
  date: IsoDate;
  startMin: number; // minutes from midnight
  durationMin: number;
  title: string;
  categoryId: string | null;
  note: string | null;
  remind: boolean;
  recurring: boolean;
  recurrence: Recurrence | null;
  modified: boolean;
};

export function startMinutes(startLocal: string): number {
  const [h, m] = startLocal.slice(11, 16).split(":").map(Number);
  return h * 60 + m;
}

const FREQ_WEEKDAYS: Partial<Record<Recurrence["freq"], number[]>> = { daily: [1, 2, 3, 4, 5, 6, 7], weekdays: [1, 2, 3, 4, 5] };

// Ascending, 1 = Mon … 7 = Sun
export function recurrenceDays(rec: Recurrence, startLocal: string): number[] {
  return FREQ_WEEKDAYS[rec.freq] ?? (rec.freq === "weekly" ? [weekdayOf(startLocal.slice(0, 10))] : [...(rec.byWeekday ?? [])].sort((a, b) => a - b));
}

// As in end_future_blocks: not started yet and without a decision (decidedKeys: occurrence keys)
export function isUpcoming(o: Occurrence, today: IsoDate, nowMin: number, decidedKeys: Set<string>): boolean {
  return (o.date > today || (o.date === today && o.startMin > nowMin)) && !decidedKeys.has(o.key);
}

// From `from` to `to` inclusive
export function expandOccurrences(
  blocks: BlockRow[],
  exceptions: ExceptionRow[],
  from: IsoDate,
  to: IsoDate,
): Occurrence[] {
  const exceptionsByKey = new Map<string, ExceptionRow>();
  for (const exception of exceptions) {
    exceptionsByKey.set(`${exception.block_id}:${exception.occurrence_date}`, exception);
  }

  const result: Occurrence[] = [];

  for (const block of blocks) {
    const rec = block.recurrence as Recurrence | null;
    const startDate = block.start_local.slice(0, 10);
    const startWeekday = weekdayOf(startDate);

    const lastActiveDay = !rec ? startDate : (rec.until ?? "9999-12-31");

    // Before exceptions. An unknown frequency matches nothing.
    const matchesPattern = (day: IsoDate): boolean => {
      if (day < startDate || day > lastActiveDay) return false;
      if (!rec) return true;
      const weekday = weekdayOf(day);
      if (rec.freq === "daily") return true;
      if (rec.freq === "weekdays") return weekday <= 5;
      if (rec.freq === "weekly") return weekday === startWeekday;
      if (rec.freq === "custom")
        return (rec.byWeekday ?? []).includes(weekday);
      return false;
    };

    const build = (
      originalDate: IsoDate,
      exception: ExceptionRow | undefined,
    ): Occurrence => {
      const isModified = exception?.kind === "modified";
      const newStart = isModified ? exception.new_start_local : null;
      return {
        // The key always has the original date, so that editing and cancelling hit the same occurrence
        key: `${block.id}:${originalDate}`,
        blockId: block.id,
        date: newStart ? newStart.slice(0, 10) : originalDate,
        startMin: newStart
          ? startMinutes(newStart)
          : startMinutes(block.start_local),
        durationMin: isModified
          ? (exception.new_duration_min ?? block.duration_min)
          : block.duration_min,
        title: isModified ? (exception.new_title ?? block.title) : block.title,
        categoryId: block.category_id,
        note: block.note,
        remind: block.remind,
        recurring: rec !== null,
        recurrence: rec,
        modified: isModified,
      };
    };

    // 1) Days in the range: regular occurrences and ones changed within the same day
    const firstDay = from > startDate ? from : startDate;
    const lastDay = clampDay(lastActiveDay < to ? lastActiveDay : to);
    for (let day = firstDay < FIRST_DAY ? FIRST_DAY : firstDay; day <= lastDay; day = addDays(day, 1)) {
      if (!matchesPattern(day)) continue;
      const exception = exceptionsByKey.get(`${block.id}:${day}`);
      if (exception?.kind === "cancelled") continue;

      const occurrence = build(day, exception);
      // One moved to another day is added by the second step (if the new day is in the range)
      if (occurrence.date !== day) continue;
      result.push(occurrence);
    }

    // 2) Occurrences moved to another day: the NEW date counts, the original one can be outside the range
    for (const exception of exceptions) {
      if (
        exception.block_id !== block.id ||
        exception.kind !== "modified" ||
        !exception.new_start_local
      ) {
        continue;
      }
      const day = exception.occurrence_date;
      if (!matchesPattern(day)) continue;
      const occurrence = build(day, exception);
      if (occurrence.date === day) continue; // the same day, handled in step 1
      if (occurrence.date >= from && occurrence.date <= to)
        result.push(occurrence);
    }
  }

  result.sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
  return result;
}
