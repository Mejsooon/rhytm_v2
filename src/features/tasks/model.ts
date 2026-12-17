import type { Database } from "@/types/database";
import type { IsoDate } from "@/components/controls/calendar-math";

export type TaskRow = Database["public"]["Tables"]["tasks"]["Row"];

// `date` is the original date of the occurrence
export function occurrenceProgress(
  tasks: TaskRow[],
  blockId: string,
  date: IsoDate,
): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const task of tasks) {
    if (task.block_id !== blockId || task.occurrence_date !== date) {
      continue;
    }
    total += 1;
    if (task.done) done += 1;
  }
  return { done, total };
}
