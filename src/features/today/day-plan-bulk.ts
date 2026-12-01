// Akcje zbiorcze na zaznaczonych blokach „Planu dnia”: przesunięcie na jutro, duplikat na dziś, usunięcie.
// Blok z serii dotyczy tylko dzisiejszego wystąpienia (zakres „this”). Akcje idą po kolei, błąd jednej
// nie przerywa reszty; wynik to liczby udanych i nieudanych.
import type { IsoDate } from "@/components/controls/calendar-math";
import { changeOccurrence, createBlock } from "@/features/calendar/actions";
import type { Occurrence } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";

export type BulkKind = "move" | "duplicate" | "delete";

export async function runBulk(
  kind: BulkKind,
  occurrences: Occurrence[],
  today: IsoDate,
): Promise<{ done: number; failed: number }> {
  let done = 0;
  let failed = 0;
  for (const o of occurrences) {
    // Oryginalna data wystąpienia siedzi w kluczu (blok mógł zostać przesunięty wyjątkiem)
    const dataOryginalna = o.key.slice(o.blockId.length + 1) as IsoDate;
    try {
      const wynik =
        kind === "move"
          ? await changeOccurrence({
              blockId: o.blockId,
              date: dataOryginalna,
              scope: "this",
              patch: { date: addDays(today, 1) },
            })
          : kind === "delete"
            ? await changeOccurrence({
                blockId: o.blockId,
                date: dataOryginalna,
                scope: "this",
                delete: true,
              })
            : await createBlock({
                title: o.title,
                categoryId: o.categoryId,
                date: today,
                startMin: o.startMin,
                durationMin: o.durationMin,
                recurrence: null,
                note: o.note ?? "",
                remind: o.remind,
              });
      if (wynik.ok) done++;
      else failed++;
    } catch {
      failed++;
    }
  }
  return { done, failed };
}
