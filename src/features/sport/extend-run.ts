"use client";

// „Wydłuż do X km” (ekran Sport i statystyki biegu): tekst toastu i zapis z „Cofnij”.
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { extendRun, undoSession } from "./session-actions";
import { BLAD_ZAPISU, useUndoToast } from "./sport-dialog";
import { liczba, type ExtendableRun, type WeekGoal } from "./week-model";

// Tekst toastu; „plan pokrywa cel”, gdy po wydłużeniu nic nie brakuje innym celom (km pokrywa to wydłużenie)
export function extendText(item: ExtendableRun, km: number, goals: WeekGoal[]) {
  const pokryte = goals.every((g) => g.key === "km" || g.missing === 0);
  return `„${item.title}” wydłużony do ${liczba(km)} km${pokryte ? " · plan pokrywa cel" : ""}`;
}

// Zapis poza `zmien` ekranu Sport: akcja, toast z „Cofnij”, odświeżenie; true = zapisane
export function useExtendRun() {
  const router = useRouter();
  const undoToast = useUndoToast();
  return async (item: ExtendableRun, km: number, goals: WeekGoal[]) => {
    const w = await extendRun(item.sessionId, km).catch(() => null);
    if (w?.ok) undoToast(extendText(item, km, goals), () => undoSession(w.id, w.before));
    else toast.error(w?.message ?? BLAD_ZAPISU);
    router.refresh();
    return Boolean(w?.ok);
  };
}
