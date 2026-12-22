// The status of a block occurrence on Today and the suggestion from its task progress.
import type { IsoDate } from "@/components/controls/calendar-math";
import type { Occurrence } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import type { HabitBlockItem } from "@/features/habits/block-items";
import { occurrenceProgress, type TaskRow } from "@/features/tasks/model";

export type MissReason = "no_time" | "tired" | "unexpected" | "forgot";

export const MISS_REASONS: Record<MissReason, string> = {
  no_time: "Brak czasu",
  tired: "Zmęczenie",
  unexpected: "Coś wypadło",
  forgot: "Wyleciało z głowy",
};

// A block_statuses row; date = the ORIGINAL date of the occurrence (a part of the key `${blockId}:${date}`)
export type BlockStatusRow = {
  blockId: string;
  date: IsoDate;
  status: "done" | "partial" | "missed" | null;
  reason: MissReason | null;
  moves: number;
  movedAt: string | null;
  decidedAt: string | null;
};

export type OccStatus = "done" | "partial" | "missed" | "pending" | "running" | "planned";

export type TodayBlock = {
  key: string;
  blockId: string;
  origDate: IsoDate;
  day: IsoDate;
  startMin: number;
  durationMin: number;
  title: string;
  categoryId: string | null;
  // Only real tasks: the status, the suggestion and the move dialog depend on them
  tasksDone: number;
  tasksTotal: number;
  // Habits in the block only add to the displayed progress
  habitsDone: number;
  habitsTotal: number;
  status: OccStatus;
  reason: MissReason | null;
  moves: number;
  movedAt: string | null;
  decidedAt: string | null;
};

export function occurrenceStatus(
  o: { day: IsoDate; startMin: number; durationMin: number; tasksDone: number; tasksTotal: number },
  row: BlockStatusRow | undefined,
  ctx: { today: IsoDate; nowMin: number; since: IsoDate },
): OccStatus {
  // The user's decision wins, also during the block
  if (row?.status) return row.status;
  if (o.day > ctx.today || (o.day === ctx.today && ctx.nowMin < o.startMin)) return "planned";
  if (o.day === ctx.today && ctx.nowMin < o.startMin + o.durationMin) return "running";
  // Before the history boundary: the derived status, as in blockStatus
  if (o.day < ctx.since) return o.tasksTotal > 0 && o.tasksDone === 0 ? "missed" : "done";
  // Ended and unconfirmed: it does not confirm itself
  return "pending";
}

export function buildTodayBlocks(input: {
  occurrences: Occurrence[];
  tasks: TaskRow[];
  statuses: BlockStatusRow[];
  today: IsoDate;
  nowMin: number;
  since: IsoDate;
  // From habitItemsByOccurrence; without it blocks have no habits
  habitItems?: Map<string, HabitBlockItem[]>;
}): TodayBlock[] {
  const rows = new Map(input.statuses.map((row) => [`${row.blockId}:${row.date}`, row]));
  return input.occurrences.map((o) => {
    // The key keeps the original date; o.date is the day after a possible move
    const origDate = o.key.slice(o.blockId.length + 1);
    const progress = occurrenceProgress(input.tasks, o.blockId, origDate);
    const row = rows.get(o.key);
    const habits = input.habitItems?.get(o.key) ?? [];
    const block = {
      day: o.date,
      startMin: o.startMin,
      durationMin: o.durationMin,
      tasksDone: progress.done,
      tasksTotal: progress.total,
    };
    return {
      key: o.key,
      blockId: o.blockId,
      origDate,
      ...block,
      habitsDone: habits.filter((n) => n.done).length,
      habitsTotal: habits.length,
      title: o.title,
      categoryId: o.categoryId,
      status: occurrenceStatus(block, row, input),
      reason: row?.reason ?? null,
      moves: row?.moves ?? 0,
      movedAt: row?.movedAt ?? null,
      decidedAt: row?.decidedAt ?? null,
    };
  });
}

// Pending from today and yesterday (dayCounts counts the same way), day descending, start ascending within a day
export function pendingBlocks(blocks: TodayBlock[], today: IsoDate): TodayBlock[] {
  const from = addDays(today, -1);
  return blocks
    .filter((b) => b.status === "pending" && b.day >= from && b.day <= today)
    .sort((a, b) => (a.day === b.day ? a.startMin - b.startMin : a.day < b.day ? 1 : -1));
}

export type Suggestion = {
  verdict: "zrobiony" | "niezrobiony" | "częściowo" | "przenieś resztę";
  detail: string;
  pick: "done" | "missed" | "move";
};

// A block whose only item is one habit ("Czytanie") is that habit: they get done together
export const isHabitBlock = (b: { tasksTotal: number; habitsTotal: number }) => b.tasksTotal === 0 && b.habitsTotal === 1;

export function suggestion(b: { tasksDone: number; tasksTotal: number; habitsDone: number; habitsTotal: number }): Suggestion {
  const d = b.tasksDone;
  const t = b.tasksTotal;
  if (isHabitBlock(b))
    return b.habitsDone
      ? { verdict: "zrobiony", detail: "nawyk odhaczony", pick: "done" }
      : { verdict: "niezrobiony", detail: "nawyk nieodhaczony", pick: "missed" };
  if (t === 0) return { verdict: "zrobiony", detail: "blok bez zadań", pick: "done" };
  const ofTasks = `z ${t} ${t === 1 ? "zadania" : "zadań"}`;
  if (3 * d >= 2 * t) return { verdict: "zrobiony", detail: `${d} ${ofTasks} odhaczone`, pick: "done" };
  if (2 * d >= t) return { verdict: "przenieś resztę", detail: `${t - d} ${ofTasks} zostały`, pick: "move" };
  if (d > 0) return { verdict: "częściowo", detail: `${d} ${ofTasks}`, pick: "move" };
  return { verdict: "niezrobiony", detail: `0 ${ofTasks}`, pick: "missed" };
}
