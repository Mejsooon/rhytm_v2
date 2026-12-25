import { useRef } from "react";

import type { CallResult } from "~/api/call";
import { useToast } from "~/components/toast";

import { markChanged } from "./freshness";
import { isOnline } from "./network";

export const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
// `once`: saving it twice would do it twice, so a lost answer gives no "Ponów"
// `waits`: goes after the running save; the others are dropped then, as a second tap on the same button
// `onFresh`: after a save, once the new copy is here. A form closed earlier could be opened again with the old one.
// `noRetry`: the screen goes back to the saved value, so an old "Ponów" could replace a newer choice
type Sending = { once?: boolean; waits?: boolean; noRetry?: boolean; onFresh?: () => void };
export type Reply = { ok: true } | { ok: false; message: string };
export const isSaved = (answer: CallResult<Reply>) => answer.ok && "result" in answer && answer.result.ok;

// Everything but check-offs: saved at once or not at all. `lostAnswer` says where to look when nobody knows whether it
// was saved; `onRefused` returns true when it has already told the user.
export function useSend(refresh: () => Promise<void>, lostAnswer: string, onRefused?: (result: Reply) => boolean) {
  const toast = useToast();
  const saving = useRef<Promise<unknown> | null>(null);

  // Calls the server now. A failure changes nothing and leaves "Ponów". Returns whether it was saved.
  async function send<Result extends Reply>(ask: () => Promise<CallResult<Result>>, onSaved?: (result: Extract<Result, { ok: true }>) => void, how: Sending = {}): Promise<boolean> {
    const before = saving.current;
    if (before && !how.waits) return false;
    if (!isOnline()) {
      toast("Do tego potrzebujesz internetu.");
      return false;
    }
    const own = before ? before.catch(() => {}).then(ask) : ask();
    saving.current = own;
    const answer = await own.finally(() => {
      if (saving.current === own) saving.current = null;
    });
    const result = answer.ok && "result" in answer ? answer.result : null;
    if (result?.ok) markChanged();
    if (result?.ok) onSaved?.(result as Extract<Result, { ok: true }>);
    else if (how.once && !answer.ok && answer.code === "offline") toast(lostAnswer);
    else if (!result || !onRefused?.(result)) toast(result && !result.ok ? result.message : SAVE_ERROR, how.noRetry ? undefined : () => void send(ask, onSaved, how), "Ponów");
    // Also after a failure: a lost answer may have been saved
    await refresh();
    if (result?.ok) how.onFresh?.();
    return result?.ok === true;
  }

  const isSubmitting = useRef(false);
  // A second tap on the same button is dropped, and any other change waits for the one being saved. With `onFresh` the
  // button is there until the new copy comes.
  const submit: typeof send = async (ask, onSaved, how) => {
    if (isSubmitting.current) return false;
    isSubmitting.current = true;
    // Once: by the end another one may be on its way
    let isFree = false;
    const free = () => {
      if (!isFree) isSubmitting.current = false;
      isFree = true;
    };
    const own = () =>
      ask().then(
        (answer) => {
          if (!how?.onFresh || !isSaved(answer)) free();
          return answer;
        },
        (error) => {
          free();
          throw error;
        },
      );
    return send(own, onSaved, { ...how, waits: true }).finally(free);
  };

  const undoing = <Result extends Reply>(ask: () => Promise<CallResult<Result>>, onUndone?: () => void) => void send(ask, onUndone, { waits: true });
  return { send, submit, undoing };
}
