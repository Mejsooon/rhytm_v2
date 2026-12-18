"use client";

// The block disappears at once; the server action runs after `delayMs`, or when the tab closes or the view unmounts. An
// undo before that cancels the action. An action error restores the block and shows a toast.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { ActionResult } from "@/lib/action-result";
import type { Occurrence } from "./occurrences";
import type { Scope } from "./scope";

export type DeleteJob = {
  id: string;
  blockId: string;
  // The original date of the occurrence (from the key), where the scope starts
  date: IsoDate;
  scope: Scope;
};

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

export function isHiddenByJob(o: Occurrence, j: DeleteJob): boolean {
  if (o.blockId !== j.blockId) return false;
  const originalDate = o.key.slice(o.blockId.length + 1);
  if (j.scope === "all") return true;
  return j.scope === "following" ? originalDate >= j.date : originalDate === j.date;
}

// A job is any object with an `id` (Calendar: DeleteJob, Sport: workouts and the entry draft)
export function useDeferredDelete<J extends { id: string } = DeleteJob>({
  delayMs = 5000,
  commit,
  onCommitted,
}: {
  delayMs?: number;
  commit: (job: J) => Promise<ActionResult>;
  onCommitted?: (job: J) => void;
}) {
  // Waiting for the action and already done (after a data refresh their occurrences are gone anyway)
  const [hidden, setHidden] = useState<J[]>([]);
  const waiting = useRef(
    new Map<string, { job: J; timer: ReturnType<typeof setTimeout>; toastId: string | number }>(),
  );
  const commitRef = useRef(commit);
  const onCommittedRef = useRef(onCommitted);
  useEffect(() => {
    commitRef.current = commit;
    onCommittedRef.current = onCommitted;
  });

  // Deletes already sent, so that flush waits for them; true = succeeded
  const sent = useRef(new Set<Promise<boolean>>());

  const run = useCallback((id: string) => {
    const entry = waiting.current.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    waiting.current.delete(id);
    // The Undo toast disappears when the delete runs (sonner pauses its countdown on hover)
    toast.dismiss(entry.toastId);
    const work = (async () => {
      let result: ActionResult;
      try {
        result = await commitRef.current(entry.job);
      } catch {
        result = { ok: false, message: SAVE_ERROR };
      }
      if (!result.ok) {
        setHidden((h) => h.filter((j) => j.id !== id));
        toast.error(result.message || SAVE_ERROR);
        return false;
      }
      onCommittedRef.current?.(entry.job);
      return true;
    })();
    sent.current.add(work);
    void work.finally(() => sent.current.delete(work));
  }, []);

  const undo = useCallback((id: string) => {
    const entry = waiting.current.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    waiting.current.delete(id);
    setHidden((h) => h.filter((j) => j.id !== id));
  }, []);

  const schedule = useCallback(
    (job: J, label: string) => {
      setHidden((h) => [...h, job]);
      const timer = setTimeout(() => run(job.id), delayMs);
      const toastId = toast(label, {
        duration: delayMs,
        action: { label: "Cofnij", onClick: () => undo(job.id) },
      });
      waiting.current.set(job.id, { job, timer, toastId });
    },
    [delayMs, run, undo],
  );

  // Also waits for the ones sent earlier; false = one of them failed (its toast is already shown)
  const flush = useCallback(async () => {
    for (const id of [...waiting.current.keys()]) run(id);
    return (await Promise.all(sent.current)).every(Boolean);
  }, [run]);

  useEffect(() => {
    const onPageHide = () => void flush();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      void flush();
    };
  }, [flush]);

  return { hidden, schedule, undo, flush };
}
