"use client";

// A recurring block asks about the scope, a one-off one for a confirmation. The block popover deletes one-off blocks at
// once with an Undo toast, so mostly recurring ones get here.
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/controls";
import type { ActionResult } from "@/lib/action-result";
import { formatClockTime } from "@/lib/time/timezones";
import { changeOccurrence } from "./actions";
import type { Occurrence } from "./occurrences";
import { repeatsText } from "./recurrence-text";
import { ScopeDialog } from "./scope-dialog";
import type { Scope } from "./scope";
import { weekdayOf } from "./view-range";

const WEEKDAYS_SHORT = ["", "pon", "wt", "śr", "czw", "pt", "sob", "nd"];

export function DeleteBlockDialog({
  occurrence: o,
  clock,
  onDeleted,
  onCancel,
  onSchedule,
}: {
  occurrence: Occurrence;
  clock: "24" | "12";
  onDeleted: () => void;
  onCancel: () => void;
  // A delayed delete with Undo (5 s): the parent hides the block and calls the action itself; without this it is
  // deleted at once
  onSchedule?: (scope: Scope) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  // Guards against a double delete (two quick clicks)
  const deletingRef = useRef(false);

  // The key holds the original date of the occurrence (the block may have been moved)
  const originalDate = o.key.slice(o.blockId.length + 1);

  async function remove(scope: Scope) {
    if (onSchedule) {
      onSchedule(scope);
      onDeleted();
      return;
    }
    if (deletingRef.current) return;
    deletingRef.current = true;
    setPending(true);
    setError("");
    let result: ActionResult;
    try {
      result = await changeOccurrence({
        blockId: o.blockId,
        date: originalDate,
        scope,
        delete: true,
      });
    } finally {
      deletingRef.current = false;
      setPending(false);
    }
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onDeleted();
  }

  if (o.recurrence) {
    const end = o.startMin + o.durationMin;
    return (
      <ScopeDialog
        intent="delete"
        subtitle={`„${o.title}” powtarza się ${repeatsText(o.recurrence)}.`}
        date={originalDate}
        timeLabel={`${formatClockTime(Math.floor(o.startMin / 60), o.startMin % 60, clock)}–${formatClockTime(Math.floor(end / 60), end % 60, clock)}`}
        pending={pending}
        error={error}
        onPick={remove}
        onCancel={onCancel}
      />
    );
  }

  // The day on which the block is shown, not the original one
  const duration = Math.min(o.durationMin, 1440 - o.startMin);
  const end = o.startMin + duration;
  const timeRange = `${formatClockTime(Math.floor(o.startMin / 60), o.startMin % 60, clock)}–${formatClockTime(Math.floor(end / 60), end % 60, clock)}`;
  const [, month, day] = o.date.split("-").map(Number);
  const description = `„${o.title}” · ${WEEKDAYS_SHORT[weekdayOf(o.date)]} ${day}.${String(month).padStart(2, "0")} · ${timeRange}`;

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onCancel()}
      title="Usunąć blok?"
      description={description}
      error={error}
      confirmLabel="Usuń"
      pending={pending}
      onConfirm={() => remove("all")}
    >
      Trafi do Kosza na 30 dni, razem z zadaniami.
      {onSchedule && " Przez 5 sekund możesz cofnąć."}
    </ConfirmDialog>
  );
}
