"use client";

// Usuwanie bloku: cykliczny — okno zakresu (web i telefon); jednorazowy — potwierdzenie „Usunąć blok?”
// tylko na telefonie (arkusze MBlockSheet, Dziś). Web usuwa blok jednorazowy od razu z toastem „Cofnij”.
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/controls";
import type { ActionResult } from "@/lib/action-result";
import { formatClockTime } from "@/lib/time/timezones";
import { changeOccurrence } from "./actions";
import type { Occurrence } from "./occurrences";
import { recurrenceBadge, repeatsText } from "./recurrence-text";
import { ScopeDialog } from "./scope-dialog";
import type { Scope } from "./scope";
import { weekdayOf } from "./view-range";

const DNI_KROTKO = ["", "pon", "wt", "śr", "czw", "pt", "sob", "nd"];

export function DeleteBlockDialog({
  occurrence: o,
  clock,
  onDeleted,
  onCancel,
  onSchedule,
  tel = false,
}: {
  occurrence: Occurrence;
  clock: "24" | "12";
  onDeleted: () => void;
  onCancel: () => void;
  // Odroczone usunięcie z „Cofnij” (5 s): rodzic ukrywa blok i sam woła akcję; bez tego usuwamy od razu
  onSchedule?: (zakres: Scope) => void;
  // Telefon: okno zakresu jako arkusz (CMScopeSheet)
  tel?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [blad, setBlad] = useState("");
  // Blokada podwójnego usunięcia (szybkie dwa kliknięcia)
  const usuwa = useRef(false);

  // Oryginalna data wystąpienia siedzi w kluczu (blok mógł zostać przesunięty)
  const dataOryginalna = o.key.slice(o.blockId.length + 1);

  async function usun(zakres: Scope) {
    if (onSchedule) {
      onSchedule(zakres);
      onDeleted();
      return;
    }
    if (usuwa.current) return;
    usuwa.current = true;
    setPending(true);
    setBlad("");
    let wynik: ActionResult;
    try {
      wynik = await changeOccurrence({
        blockId: o.blockId,
        date: dataOryginalna,
        scope: zakres,
        delete: true,
      });
    } finally {
      usuwa.current = false;
      setPending(false);
    }
    if (!wynik.ok) {
      setBlad(wynik.message);
      return;
    }
    onDeleted();
  }

  if (o.recurrence) {
    const koniec = o.startMin + o.durationMin;
    return (
      <ScopeDialog
        intent="delete"
        tel={tel}
        subtitle={
          tel
            ? `„${o.title}” · ${recurrenceBadge(o.recurrence).slice(2)}`
            : `„${o.title}” powtarza się ${repeatsText(o.recurrence)}.`
        }
        date={dataOryginalna}
        timeLabel={`${formatClockTime(Math.floor(o.startMin / 60), o.startMin % 60, clock)}–${formatClockTime(Math.floor(koniec / 60), koniec % 60, clock)}`}
        pending={pending}
        error={blad}
        onPick={usun}
        onCancel={onCancel}
      />
    );
  }

  // Opis jak w makiecie: „„Bieg 10 km” · wt 17.11 · 16:00–17:00” (dzień, w którym blok widać)
  const czas = Math.min(o.durationMin, 1440 - o.startMin);
  const koniec = o.startMin + czas;
  const godziny = `${formatClockTime(Math.floor(o.startMin / 60), o.startMin % 60, clock)}–${formatClockTime(Math.floor(koniec / 60), koniec % 60, clock)}`;
  const [, miesiac, dzien] = o.date.split("-").map(Number);
  const opis = `„${o.title}” · ${DNI_KROTKO[weekdayOf(o.date)]} ${dzien}.${String(miesiac).padStart(2, "0")} · ${godziny}`;

  return (
    <ConfirmDialog
      open
      onOpenChange={(otwarte) => !otwarte && onCancel()}
      title="Usunąć blok?"
      description={opis}
      error={blad}
      confirmLabel="Usuń"
      pending={pending}
      onConfirm={() => usun("all")}
    >
      Zadania bloku, jeśli są, zostaną usunięte razem z nim.
      {onSchedule && " Przez 5 sekund możesz cofnąć."}
    </ConfirmDialog>
  );
}
