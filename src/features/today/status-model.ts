// Status wystąpienia bloku na Dziś (zrobione / niezrobione / do potwierdzenia / trwa / zaplanowane)
// i sugestia z postępu zadań. Reguły: spec „Dziś v3”, sekcja „Status wystąpienia”.
import type { IsoDate } from "@/components/controls/calendar-math";
import type { Occurrence } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import type { HabitBlockItem } from "@/features/habits/block-items";
import { occurrenceProgress, type TaskRow } from "@/features/tasks/model";

export type MissReason = "no_time" | "tired" | "unexpected" | "forgot";

// Kolejność jak chipy w makiecie
export const POWODY: Record<MissReason, string> = {
  no_time: "Brak czasu",
  tired: "Zmęczenie",
  unexpected: "Coś wypadło",
  forgot: "Zapomniałem",
};

// Wiersz block_statuses; date = ORYGINALNA data wystąpienia (część klucza `${blockId}:${date}`)
export type BlockStatusRow = {
  blockId: string;
  date: IsoDate;
  // „partial” = częściowo (od migracji 20261217100000; stara baza zapisuje „done”)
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
  // Tylko prawdziwe zadania: od nich zależy status, podpowiedź i okno przeniesienia
  tasksDone: number;
  tasksTotal: number;
  // Nawyki w bloku: dochodzą tylko do wyświetlanego postępu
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
  // 1. Decyzja użytkownika wygrywa (także „Zakończ”/„Pomiń” w trakcie bloku)
  if (row?.status) return row.status;
  // 2. Jeszcze się nie zaczął
  if (o.day > ctx.today || (o.day === ctx.today && ctx.nowMin < o.startMin)) return "planned";
  // 3. Trwa
  if (o.day === ctx.today && ctx.nowMin < o.startMin + o.durationMin) return "running";
  // 4. Sprzed granicy historii: status pochodny jak blockStatus (decyzja Mejsona 1)
  if (o.day < ctx.since) return o.tasksTotal > 0 && o.tasksDone === 0 ? "missed" : "done";
  // 5. Skończony i niepotwierdzony — nie potwierdza się sam (decyzja Mejsona z 8.12)
  return "pending";
}

export function buildTodayBlocks(input: {
  occurrences: Occurrence[];
  tasks: TaskRow[];
  statuses: BlockStatusRow[];
  today: IsoDate;
  nowMin: number;
  since: IsoDate;
  // Z habitItemsByOccurrence; bez tego bloki nie mają nawyków
  habitItems?: Map<string, HabitBlockItem[]>;
}): TodayBlock[] {
  const wiersze = new Map(input.statuses.map((w) => [`${w.blockId}:${w.date}`, w]));
  return input.occurrences.map((o) => {
    // Klucz trzyma oryginalną datę; o.date to dzień po ewentualnym przeniesieniu
    const origDate = o.key.slice(o.blockId.length + 1);
    const postep = occurrenceProgress(input.tasks, o.blockId, origDate);
    const row = wiersze.get(o.key);
    const nawyki = input.habitItems?.get(o.key) ?? [];
    const blok = {
      day: o.date,
      startMin: o.startMin,
      durationMin: o.durationMin,
      tasksDone: postep.done,
      tasksTotal: postep.total,
    };
    return {
      key: o.key,
      blockId: o.blockId,
      origDate,
      ...blok,
      habitsDone: nawyki.filter((n) => n.done).length,
      habitsTotal: nawyki.length,
      title: o.title,
      categoryId: o.categoryId,
      status: occurrenceStatus(blok, row, input),
      reason: row?.reason ?? null,
      moves: row?.moves ?? 0,
      movedAt: row?.movedAt ?? null,
      decidedAt: row?.decidedAt ?? null,
    };
  });
}

// „Do potwierdzenia”: pending z dziś i wczoraj (tak samo liczy dayCounts), dzień malejąco, w dniu start rosnąco
export function pendingBlocks(blocks: TodayBlock[], today: IsoDate): TodayBlock[] {
  const od = addDays(today, -1);
  return blocks
    .filter((b) => b.status === "pending" && b.day >= od && b.day <= today)
    .sort((a, b) => (a.day === b.day ? a.startMin - b.startMin : a.day < b.day ? 1 : -1));
}

export type Suggestion = {
  verdict: "zrobiony" | "niezrobiony" | "częściowo" | "przenieś resztę";
  detail: string;
  pick: "done" | "missed" | "move";
};

export function suggestion(b: { tasksDone: number; tasksTotal: number }): Suggestion {
  const d = b.tasksDone;
  const t = b.tasksTotal;
  if (t === 0) return { verdict: "zrobiony", detail: "blok bez zadań", pick: "done" };
  // „z N zadania” dla N = 1, inaczej „z N zadań”
  const zT = `z ${t} ${t === 1 ? "zadania" : "zadań"}`;
  if (3 * d >= 2 * t) return { verdict: "zrobiony", detail: `${d} ${zT} odhaczone`, pick: "done" };
  if (2 * d >= t) return { verdict: "przenieś resztę", detail: `${t - d} ${zT} zostały`, pick: "move" };
  if (d > 0) return { verdict: "częściowo", detail: `${d} ${zT}`, pick: "move" };
  return { verdict: "niezrobiony", detail: `0 ${zT}`, pick: "missed" };
}
