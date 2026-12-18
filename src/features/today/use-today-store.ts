"use client";

// Client state of the Today screen with optimistic changes (the pattern of useCalendarStore). All places count from the
// same `data.tasks` and `data.checks`, so one check changes them at once.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { IsoDate } from "@/components/controls/calendar-math";
import { applyChange, saveDay, type DayValue, type DayQueue } from "@/features/habits/use-habits-store";
import type { ActionResult } from "@/lib/action-result";
import type { TodayData } from "./load-today";

export type TodayChange = (data: TodayData) => TodayData;

// source = the server data the change was made on (so that it does not enter a new base twice); item = the task (id) or
// habit (habit|day) the save is about
type PendingChange = { id: number; change: TodayChange; source: TodayData; item?: string };

type State = {
  source: TodayData;
  base: TodayData; // source + changes confirmed before new data arrived
  pending: PendingChange[];
};

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

export function useTodayStore(initial: TodayData) {
  const [state, setState] = useState<State>({
    source: initial,
    base: initial,
    pending: [],
  });
  const lastId = useRef(0);
  // The number of the item's last change: "Ponów" of an older toast does not restore a choice changed since
  const latestIds = useRef(new Map<string, number>());
  // "Ponów" in a toast may come after router.refresh, and the closure holds older data
  const latest = useRef(initial);
  useEffect(() => {
    latest.current = initial;
  }, [initial]);

  // New server data (such as after router.refresh) becomes the base: Next 16 (Activity) does not mount the route again.
  // Changes whose actions are still running stay applied on the new base.
  let current = state;
  if (state.source !== initial) {
    current = { source: initial, base: initial, pending: state.pending };
    setState(current);
  }

  const applyOptimistic = useCallback(
    async function apply(
      change: TodayChange,
      action: () => Promise<ActionResult>,
      // What to do after a successful "Ponów"; after a successful first try the caller does it itself
      onRetried?: () => void,
      // repeatable: applying the change again changes nothing, so it also enters newer server data (otherwise it
      // is lost when the data of an earlier save arrived during this one); retry: a custom "Ponów"; isCurrent = false
      // when the item was clicked later and the old choice must not be saved
      { repeatable = false, retry, item }: { repeatable?: boolean; retry?: (isCurrent: boolean) => void; item?: string } = {},
    ): Promise<boolean> {
      const id = ++lastId.current;
      if (item) latestIds.current.set(item, id);
      const source = latest.current;
      setState((s) => ({
        ...s,
        pending: [...s.pending, { id, change, source, item }],
      }));

      let saved = false;
      // A newer choice replaced this save: the change disappears without a toast, the newer one announces the result
      let superseded = false;
      try {
        const result = await action();
        saved = result.ok;
        superseded = "superseded" in result;
      } catch {
        saved = false;
      }

      setState((s) => {
        const remaining = s.pending.filter((o) => o.id !== id);
        // Success: the change enters the base if the base comes from the same server data or the change is repeatable;
        // error: the change disappears and a toast shows
        return saved && (repeatable || s.source === source)
          ? { ...s, base: change(s.base), pending: remaining }
          : { ...s, pending: remaining };
      });
      if (!saved && !superseded) {
        toast.error(SAVE_ERROR, {
          action: {
            label: "Ponów",
            onClick: () => {
              const isNewest = !item || latestIds.current.get(item) === id;
              if (retry) retry(isNewest);
              else if (isNewest)
                void apply(change, action, onRetried, { repeatable, item }).then((ok) => ok && onRetried?.());
            },
          },
        });
      }
      return saved;
    },
    [],
  );

  const data = current.pending.reduce((d, o) => o.change(d), current.base);

  const pendingItems = new Set(current.pending.map((o) => o.item));

  // Habit checks: the saves of one day go one after another, the last choice wins
  const queue = useRef<DayQueue>(new Map());

  // true = saved or replaced by a newer choice of that day; retry as in applyOptimistic
  async function saveHabit(
    habitId: string,
    date: IsoDate,
    value: DayValue,
    retry?: (isCurrent: boolean) => void,
  ): Promise<boolean> {
    let superseded = false;
    const saved = await applyOptimistic(
      (d) => ({ ...d, ...applyChange({ checks: d.checks, progress: d.progress ?? [] }, { ...value, habitId, date }) }),
      async () => {
        const result = await saveDay(queue.current, { ...value, habitId, date });
        superseded = "superseded" in result;
        return result;
      },
      undefined,
      { repeatable: true, item: `${habitId}|${date}`, retry },
    );
    return saved || superseded;
  }

  return { data, pendingItems, applyOptimistic, saveHabit };
}
