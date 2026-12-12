"use client";

// Potwierdzenie usunięcia nawyku (CMHabitDetail .dlg.sm2).
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { BTN, FERR, SportDialog, useSave } from "@/features/sport/sport-dialog";
import { deleteHabit } from "./actions";

export function DeleteHabitDialog({
  habitId,
  name,
  checks,
  notes,
  blockTitle,
  onArchive,
  onDeleted,
  onClose,
}: {
  habitId: string;
  name: string;
  // Ile historii zniknie; lista archiwum nie wczytuje notatek
  checks: number;
  notes?: number;
  // Blok, do którego nawyk dziś należy
  blockTitle?: string;
  // Brak = nawyk już jest w archiwum
  onArchive?: () => Promise<{ ok: boolean }>;
  // Po usunięciu okno zostaje zablokowane; zamyka je ekran (przejściem albo sam)
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [blad, setBlad] = useState("");
  const { pending, zapisz } = useSave();

  async function usun() {
    setBlad("");
    const w = await zapisz(() => deleteHabit(habitId));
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
      title={`Usunąć „${name}”?`}
      description={[
        `Zniknie też historia: ${plPlural(checks, "odhaczenie", "odhaczenia", "odhaczeń")} i notatki${notes === undefined ? "" : ` (${notes})`}.`,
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
          <Button className="bg-[#b42318] px-4 text-white hover:bg-[#9a1c12]" disabled={pending} onClick={() => void usun()}>
            Usuń na zawsze
          </Button>
        </>
      }
    >
      {blad && (
        <p role="alert" className={FERR}>
          {blad}
        </p>
      )}
    </SportDialog>
  );
}
