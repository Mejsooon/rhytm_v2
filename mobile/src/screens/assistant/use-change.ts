import { useEffect, useRef, useState } from "react";

import { type CardClick, CLICK_SAID, isWorking, LOST, spoken, STAYS, titleOf } from "@/features/assistant/changes/card-texts";
import type { ChangeState, ChangeView } from "@/features/assistant/changes/change-store";
import type { FilledRow } from "@/features/assistant/changes/fill";
import type { MenuPicks } from "@/features/assistant/changes/menu";

import { type Chat, changeCard } from "./chat";

const LOOK_MS = 5000;

// A number is the option of a choice, a list the filled rows, an object the picks of a meal plan, { plan } those of a made plan
export type Click = CardClick | FilledRow[] | MenuPicks | { plan: MenuPicks };

const call = (id: string, kind: Click) => {
  if (Array.isArray(kind)) return changeCard("applyFill", id, kind);
  if (typeof kind === "object") return "plan" in kind ? changeCard("applyPlan", id, kind.plan) : changeCard("applyMenu", id, kind);
  if (typeof kind === "number") return changeCard("chooseChange", id, kind);
  if (kind === "undo" || kind === "force") return changeCard("undoChange", id, { force: kind === "force" });
  return changeCard(kind === "apply" ? "applyChange" : kind === "decline" ? "declineChange" : "redoChange", id);
};

// What a card needs from the screen it is on
export type CardHost = Pick<Chat, "putChanges" | "reloadChanges" | "say">;

// The clicks on one card, as on the web (use-change.ts there). What it shows comes only from the server.
export function useChange(change: ChangeView, chat: CardHost) {
  const isRunning = useRef(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<{ message: string; isConflict: boolean; state: ChangeState } | null>(null);
  const { id, state, card } = change;

  // true = the server has done it
  async function click(kind: Click): Promise<boolean> {
    // A second tap can come before the buttons are drawn as disabled
    if (isRunning.current) return false;
    isRunning.current = true;
    setPending(true);
    setProblem(null);
    const result = await call(id, kind);
    isRunning.current = false;
    setPending(false);
    if (!result) {
      setProblem({ message: LOST, isConflict: false, state });
      await chat.reloadChanges();
      return false;
    }
    if (result.change) chat.putChanges(result.change, result.ok ? result.made : undefined);
    if (!result.ok) setProblem({ message: result.message, isConflict: result.conflict !== undefined, state: result.change?.state ?? state });
    else if (typeof kind === "object") chat.say(titleOf(result.change));
    else if (typeof kind !== "number") chat.say(CLICK_SAID[kind]);
    else if (card.type === "choice") chat.say([card.options[result.change.chosen ?? kind].text, result.made && spoken(result.made)].filter(Boolean).join(" "));
    // The change that the option made is known only from the database: an earlier tap made it, or it was left half done
    if (typeof kind === "number" && result.change && result.change.state !== "open" && !(result.ok && result.made)) await chat.reloadChanges();
    return result.ok;
  }

  // Carried out elsewhere or by a function that may be dead. refreshChange finishes what such a function left.
  const isWaiting = isWorking(change) && !pending;
  useEffect(() => {
    if (!isWaiting) return;
    let isGone = false;
    let timer: ReturnType<typeof setTimeout>;
    async function look() {
      await changeCard("refreshChange", id);
      if (!isGone) await chat.reloadChanges();
      if (!isGone) timer = setTimeout(look, LOOK_MS);
    }
    timer = setTimeout(look, LOOK_MS);
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, [isWaiting, id, chat]);

  return {
    pending,
    click,
    // Only of the state that the card is still in
    problem: problem?.state === state ? problem : null,
    // "Zostaw" under a conflict
    leave: () => {
      setProblem(null);
      chat.say(STAYS);
    },
  };
}
