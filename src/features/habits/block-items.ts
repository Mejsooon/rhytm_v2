// Habits as items in blocks: computed while rendering from habits and checks, with no state of their own.
import type { IsoDate } from "@/components/controls/calendar-math";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import {
  minutyZStartu,
  type BlockRow,
  type Occurrence,
  type Recurrence,
} from "@/features/calendar/occurrences";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import {
  canCheck,
  isPlanned,
  linkOn,
  scheduleOn,
  startOfWeek,
  type Checks,
  type Habit,
} from "./model";

export type HabitBlockItem = {
  habit: Habit;
  date: IsoDate; // the day the occurrence lies on; a check is saved under it
  done: boolean;
  canToggle: boolean;
};

// Occurrence.key → habits in the order of `habits`; occurrences without habits have no entry
export function habitItemsByOccurrence({
  occurrences,
  habits,
  checks,
  today,
  weekStart,
}: {
  occurrences: Occurrence[];
  habits: Habit[];
  checks: Checks;
  today: IsoDate;
  weekStart: "mon" | "sun";
}): Map<string, HabitBlockItem[]> {
  // A block may have two occurrences in one day (its own and a moved one): the habit belongs to its own, and when all
  // are moved, to the earliest
  const chosen = new Map<string, Occurrence>();
  for (const o of occurrences) {
    const dayKey = `${o.blockId}:${o.date}`;
    const existing = chosen.get(dayKey);
    if (
      !existing ||
      o.key === dayKey ||
      (existing.key !== dayKey && o.startMin < existing.startMin)
    ) {
      chosen.set(dayKey, o);
    }
  }

  const result = new Map<string, HabitBlockItem[]>();
  for (const o of chosen.values()) {
    const items: HabitBlockItem[] = [];
    for (const habit of habits) {
      if (linkOn(habit, o.date)?.blockId !== o.blockId) continue;
      const checkedDates = checks.get(habit.id) ?? new Set<IsoDate>();
      const done = checkedDates.has(o.date);
      const v = scheduleOn(habit, o.date);

      if (v?.type === "times_per_week") {
        // From today on it disappears once the week goal is met; a past or checked day stays
        if (o.date >= today && !done) {
          const start = startOfWeek(o.date, weekStart);
          let count = 0;
          for (let i = 0; i < 7; i++)
            if (checkedDates.has(addDays(start, i))) count++;
          if (count >= (v.timesPerWeek ?? 0)) continue;
        }
      } else if (!isPlanned(habit, o.date)) {
        continue;
      }

      items.push({
        habit,
        date: o.date,
        done,
        canToggle: o.date <= today && (done || canCheck(habit, o.date, today)),
      });
    }
    if (items.length > 0) result.set(o.key, items);
  }
  return result;
}

export type BlockSeries = {
  id: string;
  title: string;
  startMin: number;
  durationMin: number;
  color: string | null;
  weekdays: number[]; // 1 = Monday … 7 = Sunday
  until: IsoDate | null; // the last day of the series; null = no end
};

export function activeSeries(
  blocks: BlockRow[],
  categories: CategoryRow[],
  today: IsoDate,
): BlockSeries[] {
  const result: BlockSeries[] = [];
  for (const b of blocks) {
    const recurrence = b.recurrence as Recurrence | null;
    if (!recurrence || (recurrence.until && recurrence.until < today)) continue;
    let weekdays = recurrence.byWeekday ?? [];
    if (recurrence.freq === "daily") weekdays = [1, 2, 3, 4, 5, 6, 7];
    if (recurrence.freq === "weekdays") weekdays = [1, 2, 3, 4, 5];
    if (recurrence.freq === "weekly") weekdays = [weekdayOf(b.start_local.slice(0, 10))];
    result.push({
      id: b.id,
      title: b.title,
      startMin: minutyZStartu(b.start_local),
      durationMin: b.duration_min,
      color: categories.find((category) => category.id === b.category_id)?.color ?? null,
      weekdays,
      until: recurrence.until ?? null,
    });
  }
  return result.sort((a, b) => a.startMin - b.startMin);
}
