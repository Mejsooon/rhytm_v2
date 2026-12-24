// Pure: returns a plan that the server actions carry out
import type { IsoDate } from "@/components/controls/calendar-math";
import {
  expandOccurrences,
  type BlockRow,
  type ExceptionRow,
  type Occurrence,
  type Recurrence,
} from "./occurrences";
import { addDays } from "./view-range";

export type Scope = "this" | "following" | "all";

export type BlockPatch = {
  title?: string;
  categoryId?: string | null;
  note?: string | null;
  remind?: boolean;
  date?: IsoDate;
  startMin?: number;
  durationMin?: number;
  recurrence?: Recurrence | null;
  // null unlinks; without the field the project and its origin stay. Skipped, like the category, for "only this" in a
  // series.
  project?: { id: string; origin: "series" | "project" | "calendar" } | null;
};

export type ScopePlan =
  | { kind: "upsertException"; row: Omit<ExceptionRow, "trip_id"> }
  | { kind: "updateBlock"; patch: BlockPatch }
  | { kind: "deleteBlock" }
  // The patch uses the keys of the split_block_series SQL (snake_case, start_time 'HH:MM')
  | {
      kind: "split";
      from: IsoDate;
      patch: Record<string, unknown>;
      delete: boolean;
    }
  | { kind: "deleteTasksAndCancel"; date: IsoDate }
  // "Only this" with values equal to the series: the exception goes away, so that it does not freeze the occurrence
  | { kind: "deleteException"; date: IsoDate }
  // An impossible change (for example another day for a daily series): the action returns the message
  | { kind: "reject"; message: string };

// A delete that still waits for a possible undo
export type DeleteJob = {
  id: string;
  blockId: string;
  // The original date of the occurrence (from the key), where the scope starts
  date: IsoDate;
  scope: Scope;
};

export function isHiddenByJob(o: Pick<Occurrence, "blockId" | "key">, j: DeleteJob): boolean {
  if (o.blockId !== j.blockId) return false;
  const originalDate = o.key.slice(o.blockId.length + 1);
  if (j.scope === "all") return true;
  return j.scope === "following" ? originalDate >= j.date : originalDate === j.date;
}

// The scope dialog shows the same hints
export const DAY_CHANGE_WEEKLY_ONLY =
  "Zmiana dnia działa dla tego wystąpienia albo dla całej serii tygodniowej.";
export const DAY_CHANGE_NOT_FOLLOWING =
  "Zmiana dnia działa dla tego wystąpienia albo dla całej serii.";

// A day change with "all" (or "following" on the first occurrence). The shift is counted from the VISIBLE date of the
// occurrence, the one the user saw and moved. Weekly: the series start moves by the same number of days. Custom: the
// start moves and the weekdays rotate by the same number (wrapping Sun → Mon). Daily and weekdays: rejected, because
// the pattern would bring the block back to its old place. A new "no repetition": the block becomes a one-off one on
// the picked day.
function patchWholeSeries(
  block: BlockRow,
  visibleDate: IsoDate,
  patch: BlockPatch,
):
  | { kind: "updateBlock"; patch: BlockPatch }
  | { kind: "reject"; message: string } {
  const { date, ...rest } = patch;
  if (date === undefined || date === visibleDate)
    return { kind: "updateBlock", patch: rest };

  const rec =
    patch.recurrence !== undefined
      ? patch.recurrence
      : (block.recurrence as Recurrence | null);
  if (rec === null) return { kind: "updateBlock", patch: { ...rest, date } };
  if (rec.freq === "daily" || rec.freq === "weekdays") {
    return { kind: "reject", message: DAY_CHANGE_WEEKLY_ONLY };
  }

  const shift = Math.round(
    (Date.parse(`${date}T00:00:00Z`) -
      Date.parse(`${visibleDate}T00:00:00Z`)) /
      86_400_000,
  );
  const newStart = addDays(block.start_local.slice(0, 10), shift);
  if (rec.freq === "weekly")
    return { kind: "updateBlock", patch: { ...rest, date: newStart } };

  // Custom: the weekdays are rotated only when the user did not change them in this patch
  if (patch.recurrence !== undefined) {
    return { kind: "updateBlock", patch: { ...rest, date: newStart } };
  }
  // 1 = Mon … 7 = Sun; ((d - 1 + shift) mod 7) + 1, also for a negative shift
  const rotated = (rec.byWeekday ?? [])
    .map((d) => ((((d - 1 + shift) % 7) + 7) % 7) + 1)
    .sort((a, b) => a - b);
  return {
    kind: "updateBlock",
    patch: {
      ...rest,
      date: newStart,
      recurrence: { ...rec, byWeekday: rotated },
    },
  };
}

export function planScopeChange(input: {
  block: BlockRow;
  occurrence: Occurrence;
  scope: Scope;
  patch?: BlockPatch;
  delete?: boolean;
}): ScopePlan {
  const { block, occurrence, scope } = input;
  const patch = input.patch ?? {};
  const deleting = input.delete === true;

  // The key holds the original date of the occurrence (`date` can be the day it was moved to). Exceptions, tasks and
  // split_block_series use the original one.
  const originalDate = occurrence.key.slice(-10);

  if (block.recurrence === null) {
    return deleting ? { kind: "deleteBlock" } : { kind: "updateBlock", patch };
  }

  if (scope === "this") {
    if (deleting) {
      return { kind: "deleteTasksAndCancel", date: originalDate };
    }
    const day = patch.date ?? occurrence.date;
    const startMin = patch.startMin ?? occurrence.startMin;
    const hours = String(Math.floor(startMin / 60)).padStart(2, "0");
    const minutes = String(startMin % 60).padStart(2, "0");
    const newStart = `${day}T${hours}:${minutes}:00`;
    const newDuration = patch.durationMin ?? occurrence.durationMin;
    const newTitle = patch.title ?? occurrence.title;
    // A result equal to the series (for example an undo): delete the exception instead of saving a copy of the series,
    // otherwise a later "all" change would skip this occurrence
    if (
      newStart === `${originalDate}T${block.start_local.slice(11, 16)}:00` &&
      newDuration === block.duration_min &&
      newTitle === block.title
    ) {
      return { kind: "deleteException", date: originalDate };
    }
    return {
      kind: "upsertException",
      row: {
        block_id: block.id,
        user_id: block.user_id,
        occurrence_date: originalDate,
        kind: "modified",
        new_start_local: newStart,
        new_duration_min: newDuration,
        new_title: newTitle,
      },
    };
  }

  if (scope === "all") {
    if (deleting) return { kind: "deleteBlock" };
    return patchWholeSeries(block, occurrence.date, patch);
  }

  // The first occurrence comes from expanding the series, because the start date does not have to match the pattern
  const startDate = block.start_local.slice(0, 10);
  const first = expandOccurrences(
    [block],
    [],
    startDate,
    addDays(startDate, 14),
  )[0];
  const isFirst = first !== undefined && first.key === occurrence.key;

  // For the first occurrence "following" is the whole series (the SQL does not split at the first one)
  if (isFirst) {
    if (deleting) return { kind: "deleteBlock" };
    return patchWholeSeries(block, occurrence.date, patch);
  }

  // A middle occurrence cannot change the day (the new series starts on the day of this occurrence)
  if (!deleting && patch.date !== undefined && patch.date !== occurrence.date) {
    return { kind: "reject", message: DAY_CHANGE_NOT_FOLLOWING };
  }

  const patchSql: Record<string, unknown> = {};
  if (patch.title !== undefined) patchSql.title = patch.title;
  if (patch.categoryId !== undefined) patchSql.category_id = patch.categoryId;
  if (patch.note !== undefined) patchSql.note = patch.note;
  if (patch.remind !== undefined) patchSql.remind = patch.remind;
  if (patch.startMin !== undefined) {
    const hours = String(Math.floor(patch.startMin / 60)).padStart(2, "0");
    const minutes = String(patch.startMin % 60).padStart(2, "0");
    patchSql.start_time = `${hours}:${minutes}`;
  }
  if (patch.durationMin !== undefined)
    patchSql.duration_min = patch.durationMin;
  if (patch.recurrence !== undefined) patchSql.recurrence = patch.recurrence;
  if (patch.project !== undefined) patchSql.project = patch.project;

  return { kind: "split", from: originalDate, patch: patchSql, delete: deleting };
}
