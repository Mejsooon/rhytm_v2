"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { plPlural } from "@/features/sport/model";
import { BTN, FERR, SportDialog, useSave } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { deleteHabit, discardHabit } from "./actions";

export function DeleteHabitDialog({
  habitId,
  name,
  checks,
  notes,
  blockTitle,
  consent = false,
  onArchive,
  onDeleted,
  onClose,
}: {
  habitId: string;
  name: string;
  checks: number;
  notes?: number;
  blockTitle?: string;
  // Archive: deleting is possible only after ticking the consent box
  consent?: boolean;
  // Missing = the habit is already archived
  onArchive?: () => Promise<{ ok: boolean }>;
  // The dialog stays locked after deleting; the screen closes it (by navigation or on its own)
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [error, setError] = useState("");
  const [agreed, setAgreed] = useState(false);
  const blocked = consent && !agreed;
  const { pending, save } = useSave();

  async function remove() {
    if (blocked) return;
    setError("");
    const result = await save(() => (consent ? discardHabit(habitId) : deleteHabit(habitId)));
    if (!result) return;
    if (!result.ok) return setError(result.message);
    onDeleted();
  }

  async function archive(action: () => Promise<{ ok: boolean }>) {
    const result = await save(action);
    if (result?.ok) onClose();
  }

  return (
    <SportDialog
      alert
      closable
      title={`Usunąć „${name}”${consent ? " na zawsze" : ""}?`}
      description={[
        consent
          ? `Zniknie historia: ${plPlural(checks, "odhaczenie", "odhaczenia", "odhaczeń")} i wszystkie notatki. Tego nie da się cofnąć.`
          : `Trafi do Kosza razem z historią: ${plPlural(checks, "odhaczenie", "odhaczenia", "odhaczeń")} i notatki${notes === undefined ? "" : ` (${notes})`}. Przywrócisz go przez 30 dni.`,
        blockTitle && `Zadanie zniknie z bloku ${blockTitle}.`,
        onArchive && "Jeśli chcesz tylko przestać go śledzić, wybierz Archiwizuj.",
      ]
        .filter(Boolean)
        .join(" ")}
      pending={pending}
      onClose={onClose}
      actions={
        <>
          {onArchive && (
            <Button variant="outline" className={BTN} disabled={pending} onClick={() => void archive(onArchive)}>
              Archiwizuj
            </Button>
          )}
          <Button
            className="bg-[#b42318] px-4 text-white hover:bg-[#9a1c12] aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-[#b42318]"
            aria-disabled={blocked || undefined}
            disabled={pending}
            onClick={() => void remove()}
          >
            {consent ? "Usuń na zawsze" : "Usuń nawyk"}
          </Button>
        </>
      }
    >
      {consent && (
        <label className="-mt-2 -mb-2.5 flex cursor-pointer items-center gap-2 self-start text-[13px] leading-5">
          <Checkbox
            checked={agreed}
            disabled={pending}
            onCheckedChange={(v) => setAgreed(v === true)}
            className="size-[18px] shadow-none data-[state=checked]:border-[#b42318] data-[state=checked]:bg-[#b42318]"
          />
          Rozumiem, historia zniknie
        </label>
      )}
      {error && (
        <p role="alert" className={cn(FERR, consent && "mt-2.5")}>
          {error}
        </p>
      )}
    </SportDialog>
  );
}
