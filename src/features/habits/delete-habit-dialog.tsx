"use client";

// Potwierdzenie usunięcia nawyku (CMHabitDetail .dlg.sm2), w archiwum z polem zgody (CMHabitsArchive .cfm).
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
  // Ile historii zniknie
  checks: number;
  notes?: number;
  // Blok, do którego nawyk dziś należy
  blockTitle?: string;
  // Archiwum: usunąć można dopiero po zaznaczeniu „Rozumiem, historia zniknie”
  consent?: boolean;
  // Brak = nawyk już jest w archiwum
  onArchive?: () => Promise<{ ok: boolean }>;
  // Po usunięciu okno zostaje zablokowane; zamyka je ekran (przejściem albo sam)
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [blad, setBlad] = useState("");
  const [zgoda, setZgoda] = useState(false);
  const zablokowane = consent && !zgoda;
  const { pending, save: zapisz } = useSave();

  async function usun() {
    if (zablokowane) return;
    setBlad("");
    const w = await zapisz(() => (consent ? discardHabit(habitId) : deleteHabit(habitId)));
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    onDeleted();
  }

  async function archiwizuj(akcja: () => Promise<{ ok: boolean }>) {
    const w = await zapisz(akcja);
    if (w?.ok) onClose();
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
            <Button variant="outline" className={BTN} disabled={pending} onClick={() => void archiwizuj(onArchive)}>
              Archiwizuj
            </Button>
          )}
          <Button
            className="bg-[#b42318] px-4 text-white hover:bg-[#9a1c12] aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-[#b42318]"
            aria-disabled={zablokowane || undefined}
            disabled={pending}
            onClick={() => void usun()}
          >
            {consent ? "Usuń na zawsze" : "Usuń nawyk"}
          </Button>
        </>
      }
    >
      {consent && (
        <label className="-mt-2 -mb-2.5 flex cursor-pointer items-center gap-2 self-start text-[13px] leading-5">
          <Checkbox
            checked={zgoda}
            disabled={pending}
            onCheckedChange={(v) => setZgoda(v === true)}
            className="size-[18px] shadow-none data-[state=checked]:border-[#b42318] data-[state=checked]:bg-[#b42318]"
          />
          Rozumiem, historia zniknie
        </label>
      )}
      {blad && (
        <p role="alert" className={cn(FERR, consent && "mt-2.5")}>
          {blad}
        </p>
      )}
    </SportDialog>
  );
}
