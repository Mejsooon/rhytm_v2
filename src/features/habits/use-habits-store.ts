"use client";

// State = server data with the changes that still wait for the action response applied on top. Saves of one habit day
// go in order and the last choice wins, so the order of server responses does not matter.
import { useRef, useState } from "react";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { ActionResult } from "@/lib/action-result";
import { setHabitCheck, setHabitProgress } from "./actions";
import type { HabitQty, HabitsPageData } from "./load-habits";
import type { Checks } from "./model";

// qty = the amount of a habit with an amount goal (setHabitProgress), null = an ordinary check (setHabitCheck). undoes
// = the save that the undo reverts: a day checked again gets the minutes which that save removed
export type DayValue = { done: boolean; qty: number | null; undoes?: Promise<{ removedMinutes?: number }> };
type Change = DayValue & { habitId: string; date: IsoDate };
type Data = { checks: Checks; progress: HabitQty[] };

type State = Data & {
  source: HabitsPageData["checks"]; // the current checks from the server
  pending: Change[]; // at most one per habit day
};

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

function toChecks(list: HabitsPageData["checks"]): Checks {
  const map: Checks = new Map();
  for (const { habitId, date } of list) {
    const dates = map.get(habitId) ?? new Set<IsoDate>();
    dates.add(date);
    map.set(habitId, dates);
  }
  return map;
}

// Does not mutate the previous state, because React compares references
export function applyChange({ checks, progress }: Data, change: Change): Data {
  const map = new Map(checks);
  const dates = new Set(checks.get(change.habitId) ?? []);
  if (change.done) dates.add(change.date);
  else dates.delete(change.date);
  map.set(change.habitId, dates);
  // An ordinary check deletes the amount, as the server actions do; an entered one stays, also minutes above the goal
  const rest = progress.filter((p) => p.habitId !== change.habitId || p.date !== change.date);
  return {
    checks: map,
    progress: change.qty ? [...rest, { habitId: change.habitId, date: change.date, qty: change.qty }] : rest,
  };
}

// The key "habit|day" → the choice that waits for the running save to finish
type Entry = { waiting: { change: Change; resolve: (result: DayResult) => void } | null };
export type DayQueue = Map<string, Entry>;
// superseded = there is a newer choice for this day, so this one has nothing left to announce (no toast)
export type DayResult = (ActionResult & { removedMinutes?: number }) | { ok: false; message: string; superseded: true };
const SUPERSEDED = { ok: false, message: "", superseded: true } as const;

// Shared by Habits, the calendar and the today screen: saves of one day go in order, and of the waiting clicks only the
// newest is sent.
export function saveDay(queue: DayQueue, change: Change): Promise<DayResult> {
  const key = `${change.habitId}|${change.date}`;
  return new Promise((resolve) => {
    const running = queue.get(key);
    if (running) {
      running.waiting?.resolve(SUPERSEDED);
      running.waiting = { change, resolve };
      return;
    }
    const entry: Entry = { waiting: { change, resolve } };
    queue.set(key, entry);
    void (async () => {
      for (let next = entry.waiting; next; next = entry.waiting) {
        entry.waiting = null;
        const { habitId, date, done, qty, undoes } = next.change;
        // The save being undone has already finished (it went earlier in this queue), so this does not wait for the
        // network
        const minutes = undoes && (await undoes).removedMinutes;
        let result: DayResult;
        try {
          // A redirect to the login page may return an empty result
          result = (await (qty !== null
            ? setHabitProgress(habitId, date, qty)
            : minutes === undefined
              ? setHabitCheck(habitId, date, done)
              : setHabitCheck(habitId, date, done, minutes))) ?? {
            ok: false,
            message: SAVE_ERROR,
          };
        } catch {
          result = { ok: false, message: SAVE_ERROR };
        }
        next.resolve(!result.ok && entry.waiting ? SUPERSEDED : result);
      }
      queue.delete(key);
    })();
  });
}

export function useHabitsStore(data: HabitsPageData) {
  const [state, setState] = useState<State>(() => ({
    source: data.checks,
    checks: toChecks(data.checks),
    progress: data.progress,
    pending: [],
  }));
  const queue = useRef<DayQueue>(new Map());

  // New server data (another array identity) becomes the base: Next 16 (Activity) keeps a hidden route in memory and
  // does not mount it again. Running changes stay applied on the new base. Finished ones go away with the old base,
  // which is safe, because the server saved them before the refresh (revalidatePath after the action), so the new data
  // already have them.
  let current = state;
  if (state.source !== data.checks) {
    current = { source: data.checks, checks: toChecks(data.checks), progress: data.progress, pending: state.pending };
    setState(current);
  }
  const { checks, progress } = current.pending.reduce<Data>(applyChange, current);

  // ok = saved or replaced by a newer choice; an error reverts the change and shows a toast
  async function save(habitId: string, date: IsoDate, value: DayValue): Promise<{ ok: boolean; removedMinutes?: number }> {
    const change: Change = { ...value, habitId, date };
    setState((s) => ({
      ...s,
      pending: [...s.pending.filter((o) => o.habitId !== habitId || o.date !== date), change],
    }));
    const result = await saveDay(queue.current, change);
    // A saved change enters the base, even if the base is newer by now: the server already has this value
    setState((s) => ({
      ...s,
      ...(result.ok && applyChange(s, change)),
      pending: s.pending.filter((o) => o !== change),
    }));
    if (result.ok) return result;
    if ("superseded" in result) return { ok: true };
    toast.error(SAVE_ERROR);
    return { ok: false };
  }

  // A click reverses what the user sees right now
  const toggle = (habitId: string, date: IsoDate) =>
    save(habitId, date, { done: !(checks.get(habitId)?.has(date) ?? false), qty: null });

  return { checks, progress, save, toggle };
}
