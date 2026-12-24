import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { type DeleteJob, isHiddenByJob } from "@/features/calendar/scope";

import { run } from "~/auth/session";
import { useToast, VISIBLE_MS } from "~/components/toast";
import { isOnline } from "~/data/network";
import { isSaved, SAVE_ERROR } from "~/screens/today/use-block-actions";

import type { LoadedCalendar } from "./model";

// `savedAt`: data asked for later no longer has the block. null: still can be undone, or is being deleted.
type Deleted = DeleteJob & { savedAt: number | null };

// A deleted block goes away at once, and the server hears about it when "Cofnij" is gone or the app is left: most
// deletes have no way back from there.
export function useDeletes(refresh: () => Promise<void>) {
  const toast = useToast();
  const [deleted, setDeleted] = useState<Deleted[]>([]);
  const waiting = useRef(new Map<string, { job: DeleteJob; timer: ReturnType<typeof setTimeout> }>());
  const nextId = useRef(0);

  const show = useCallback((id: string) => setDeleted((jobs) => jobs.filter((job) => job.id !== id)), []);
  const take = (id: string) => {
    const entry = waiting.current.get(id);
    clearTimeout(entry?.timer);
    waiting.current.delete(id);
    return entry?.job;
  };
  const commit = async (id: string) => {
    const job = take(id);
    if (!job) return;
    const { blockId, date, scope } = job;
    const answer = await run("changeOccurrence", { blockId, date, scope, delete: true });
    if (isSaved(answer)) setDeleted((jobs) => jobs.map((other) => (other.id === id ? { ...other, savedAt: Date.now() } : other)));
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
    without: (data: Pick<LoadedCalendar, "occurrences">, loadedAt: number) => {
      const hiding = deleted.filter(({ savedAt }) => savedAt === null || loadedAt < savedAt);
      return hiding.length ? data.occurrences.filter((o) => !hiding.some((job) => isHiddenByJob(o, job))) : data.occurrences;
    },
    remove(job: Omit<DeleteJob, "id">, message: string) {
      if (!isOnline()) return toast("Do tego potrzebujesz internetu.");
      if ([...waiting.current.values()].some(({ job: other }) => other.blockId === job.blockId && other.date === job.date && other.scope === job.scope)) return;
      const id = String(nextId.current++);
      const entry = { ...job, id };
      waiting.current.set(id, { job: entry, timer: setTimeout(() => void latest.current(id), VISIBLE_MS) });
      setDeleted((jobs) => [...jobs, { ...entry, savedAt: null }]);
      toast(message, () => (take(id) ? show(id) : toast("Tego już nie można cofnąć.")));
    },
  };
}
export type Deletes = ReturnType<typeof useDeletes>;
