import { type DeleteJob, isHiddenByJob } from "@/features/calendar/scope";

import { run } from "~/auth/session";
import { useDeferred } from "~/data/use-deferred";

import type { LoadedCalendar } from "./model";

type Job = Omit<DeleteJob, "id">;
const send = ({ blockId, date, scope }: Job) => run("changeOccurrence", { blockId, date, scope, delete: true });
const keyOf = ({ blockId, date, scope }: Job) => `${blockId}:${date}:${scope}`;

export function useDeletes(refresh: () => Promise<void>) {
  const { hiding, remove } = useDeferred(send, keyOf, refresh);
  return {
    without: (data: Pick<LoadedCalendar, "occurrences">, loadedAt: number) => {
      const jobs = hiding(loadedAt);
      return jobs.length ? data.occurrences.filter((o) => !jobs.some((job) => isHiddenByJob(o, { ...job, id: "" }))) : data.occurrences;
    },
    remove,
  };
}
export type Deletes = ReturnType<typeof useDeletes>;
