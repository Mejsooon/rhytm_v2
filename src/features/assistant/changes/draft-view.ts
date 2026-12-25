// The states of a made plan (meals, a week, training) before and after it is saved, for the web and the phone
import { isWorking, statusOf, type Tone } from "./card-texts";
import type { ChangeView } from "./change-store";
import type { MenuPicks } from "./menu";

const draftKind = ({ menu, plan }: ChangeView) => (menu ? "menu" : plan?.card.kind === "training" ? plan.card.sport : plan?.card.kind);
// A newer draft replaces the older ones of its kind
export const isOldDraft = (change: ChangeView, changes: ChangeView[]) => draftKind(change) !== undefined && changes.findLast((c) => draftKind(c) === draftKind(change)) !== change;

export const togglePick = (picks: MenuPicks, i: number): MenuPicks => ({ ...picks, off: picks.off.includes(i) ? picks.off.filter((x) => x !== i) : [...picks.off, i].sort((a, b) => a - b) });
export const swapPick = (picks: MenuPicks, i: number, option: number): MenuPicks => ({ ...picks, swaps: { ...picks.swaps, [i]: option } });

type Shown = { isOld: boolean; isReopened: boolean };
export function draftState(change: ChangeView, { isOld, isReopened }: Shown) {
  const { state, canUndo, isExpired } = change;
  const isDraft = !isExpired && !canUndo && !isWorking(change) && (((state === "open" || state === "failed") && !isOld) || isReopened);
  return { isDraft, isOff: !isDraft && (isOld || state === "declined" || state === "undone") && !canUndo };
}

// added: "7 bloków"
export function draftStatus(change: ChangeView, { isDraft, isOff, isOld, pending, added }: { isDraft: boolean; isOff: boolean; isOld: boolean; pending: boolean; added: string }): [text: string, tone: Tone] {
  const { state, canUndo } = change;
  if (pending || isWorking(change)) return statusOf({ ...change, state: pending && !isWorking(change) ? "applying" : state });
  if (canUndo && state === "applied") return [`dodane: ${added}`, "ok"];
  if (isDraft && state !== "failed") return ["szkic", "gray"];
  if (isOff && isOld && (state === "open" || state === "failed")) return ["niżej jest nowszy", "gray"];
  return state === "declined" ? ["nic nie dodane", "gray"] : statusOf(change);
}
