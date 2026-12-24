import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import type { CallResult } from "~/api/call";
import { useToast, VISIBLE_MS } from "~/components/toast";

import { markChanged } from "./freshness";
import { isOnline } from "./network";
import { isSaved, type Reply, SAVE_ERROR } from "./use-send";

// `savedAt`: data asked for later no longer has the thing. null: still can be undone, or is being deleted.
type Hidden<Job> = { id: string; job: Job; savedAt: number | null };

// A deleted thing goes away at once, and the server hears about it when "Cofnij" is gone or the app is left: most
// deletes have no way back from there. `keyOf` tells the same job tapped twice.
export function useDeferred<Job>(send: (job: Job) => Promise<CallResult<Reply>>, keyOf: (job: Job) => string, refresh: () => Promise<void>) {
  const toast = useToast();
  const [hidden, setHidden] = useState<Hidden<Job>[]>([]);
  const waiting = useRef(new Map<string, { job: Job; timer: ReturnType<typeof setTimeout> }>());
  const sending = useRef(new Set<Promise<unknown>>());
  const nextId = useRef(0);

  const show = useCallback((id: string) => setHidden((jobs) => jobs.filter((job) => job.id !== id)), []);
  const take = (id: string) => {
    const entry = waiting.current.get(id);
    clearTimeout(entry?.timer);
    waiting.current.delete(id);
    return entry?.job;
  };
  const commit = async (id: string) => {
    const job = take(id);
    if (!job) return;
    const own = send(job);
    sending.current.add(own);
    const answer = await own.finally(() => sending.current.delete(own));
    if (isSaved(answer)) markChanged();
    if (isSaved(answer)) setHidden((jobs) => jobs.map((other) => (other.id === id ? { ...other, savedAt: Date.now() } : other)));
    else {
      show(id);
      toast(answer.ok && "result" in answer && !answer.result.ok ? answer.result.message : SAVE_ERROR);
    }
    await refresh();
  };
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => {
    const jobs = waiting.current;
    const flush = () => [...jobs.keys()].forEach((id) => void latest.current(id));
    const left = AppState.addEventListener("change", (state) => state === "background" && flush());
    return () => {
      left.remove();
      flush();
    };
  }, []);

  return {
    // For a save that counts on these things being gone
    async flush() {
      [...waiting.current.keys()].forEach((id) => void latest.current(id));
      await Promise.allSettled(sending.current);
    },
    hiding: (loadedAt: number) => hidden.filter(({ savedAt }) => savedAt === null || loadedAt < savedAt).map(({ job }) => job),
    // True when it is gone from the screen
    remove(job: Job, message: string): boolean {
      if (!isOnline()) {
        toast("Do tego potrzebujesz internetu.");
        return false;
      }
      if ([...waiting.current.values()].some((other) => keyOf(other.job) === keyOf(job))) return false;
      const id = String(nextId.current++);
      waiting.current.set(id, { job, timer: setTimeout(() => void latest.current(id), VISIBLE_MS) });
      setHidden((jobs) => [...jobs, { id, job, savedAt: null }]);
      toast(message, () => (take(id) ? show(id) : toast("Tego już nie można cofnąć.")));
      return true;
    },
  };
}
