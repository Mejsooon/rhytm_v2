import { useEffect, useRef, useState } from "react";

import { applyChange, applyFill, applyMenu, applyPlan, chooseChange, declineChange, redoChange, refreshChange, undoChange, type ChangeResult } from "./change-actions";
import { CLICK_SAID, isWorking, LOST, spoken, STAYS, titleOf, type CardClick } from "./card-texts";
import type { ChangeState, ChangeView } from "./change-store";
import type { FilledRow } from "./fill";
import type { MenuPicks } from "./menu";

const LOOK_MS = 5000;

const CLICKS = {
  apply: applyChange,
  decline: declineChange,
  redo: redoChange,
  undo: (id: string) => undoChange(id),
  force: (id: string) => undoChange(id, { force: true }),
} satisfies Record<Exclude<CardClick, number>, (id: string) => Promise<ChangeResult>>;
// A number is the option of a choice, a list the filled rows, an object the picks of a meal plan, { plan } those of a made plan
export type Click = CardClick | FilledRow[] | MenuPicks | { plan: MenuPicks };

// The clicks on one card. What it shows comes only from the server: onResult gets the card from the reply, reload reads
// it again when there is none.
export function useChange(change: ChangeView, { onResult, reload, say }: { onResult: (change: ChangeView, made?: ChangeView) => void; reload: () => Promise<void>; say: (text: string) => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const isRunning = useRef(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<{ message: string; isConflict: boolean; state: ChangeState } | null>(null);
  const { id, state, card } = change;

  // true = the server has done it
  async function click(kind: Click): Promise<boolean> {
    // A second click can come before the buttons are drawn as disabled
    if (isRunning.current) return false;
    isRunning.current = true;
    // The pressed button is going to be disabled or gone, and the focus would go with it
    boxRef.current?.focus();
    setPending(true);
    setProblem(null);
    const result = await (typeof kind === "number" ? chooseChange(id, kind) : Array.isArray(kind) ? applyFill(id, kind) : typeof kind === "object" ? ("plan" in kind ? applyPlan(id, kind.plan) : applyMenu(id, kind)) : CLICKS[kind](id)).catch(() => null);
    isRunning.current = false;
    setPending(false);
    if (!result) {
      setProblem({ message: LOST, isConflict: false, state });
      await reload();
      return false;
    }
    if (result.change) onResult(result.change, result.ok ? result.made : undefined);
    if (!result.ok) setProblem({ message: result.message, isConflict: result.conflict !== undefined, state: result.change?.state ?? state });
    else if (typeof kind === "object") say(titleOf(result.change));
    else say(typeof kind === "number" && card.type === "choice" ? [card.options[result.change.chosen ?? kind].text, result.made && spoken(result.made)].filter(Boolean).join(" ") : CLICK_SAID[kind as Exclude<CardClick, number>]);
    // The change that the option made is known only from the database: an earlier click made it, or it was left half done
    if (typeof kind === "number" && result.change && result.change.state !== "open" && !(result.ok && result.made)) await reload();
    return result.ok;
  }

  // Carried out by another window or by a function that may be dead. refreshChange finishes what such a function left.
  const isWaiting = isWorking(change) && !pending;
  useEffect(() => {
    if (!isWaiting) return;
    let isGone = false;
    let timer: ReturnType<typeof setTimeout>;
    async function look() {
      await refreshChange(id).catch(() => null);
      if (!isGone) await reload();
      if (!isGone) timer = setTimeout(look, LOOK_MS);
    }
    timer = setTimeout(look, LOOK_MS);
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, [isWaiting, id, reload]);

  return {
    boxRef,
    pending,
    click,
    // Only of the state that the card is still in
    problem: problem?.state === state ? problem : null,
    // "Zostaw" under a conflict
    leave() {
      boxRef.current?.focus();
      setProblem(null);
      say(STAYS);
    },
  };
}
