"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { extendRun, undoSession } from "./session-actions";
import { BLAD_ZAPISU, useUndoToast } from "./sport-dialog";
import { formatNumber, type ExtendableRun, type WeekGoal } from "./week-model";

// "plan pokrywa cel" when the extension leaves nothing missing for other goals (it covers km itself)
export function extendText(item: ExtendableRun, km: number, goals: WeekGoal[]) {
  const covered = goals.every((g) => g.key === "km" || g.missing === 0);
  return `„${item.title}” wydłużony do ${formatNumber(km)} km${covered ? " · plan pokrywa cel" : ""}`;
}

// A save outside `change` of the Sport screen; true = saved
export function useExtendRun() {
  const router = useRouter();
  const undoToast = useUndoToast();
  return async (item: ExtendableRun, km: number, goals: WeekGoal[]) => {
    const result = await extendRun(item.sessionId, km).catch(() => null);
    if (result?.ok) undoToast(extendText(item, km, goals), () => undoSession(result.id, result.before));
    else toast.error(result?.message ?? BLAD_ZAPISU);
    router.refresh();
    return Boolean(result?.ok);
  };
}
