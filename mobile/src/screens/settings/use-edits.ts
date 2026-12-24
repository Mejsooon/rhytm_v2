import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";

import type { CallResult } from "~/api/call";
import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { markChanged } from "~/data/freshness";
import { isOnline } from "~/data/network";
import { isSaved, type Reply, SAVE_ERROR } from "~/data/use-send";

import type { EditGroup, EditGroups, Edits } from "./model";

const DELAY_MS = 600;
type Patch = Record<string, unknown>;
type Saver<Group extends EditGroup> = (patch: Partial<EditGroups[Group]>) => Promise<CallResult<Reply>>;

const SAVERS: { [Group in EditGroup]: Saver<Group> } = {
  profile: ({ name, tz, kg, cm }) => run("saveProfile", { ...(name !== undefined && { display_name: name }), ...(tz !== undefined && { timezone: tz }), ...(kg !== undefined && { weight_kg: kg }), ...(cm !== undefined && { height_cm: cm }) }),
  goals: (goals) =>
    run("saveGoals", {
      ...(goals.sleep !== undefined && { sleep_goal_min: goals.sleep }),
      ...(goals.bed !== undefined && { sleep_bedtime: goals.bed }),
      ...(goals.workoutsOn !== undefined && { workouts_goal_on: goals.workoutsOn }),
      ...(goals.workouts !== undefined && { weekly_workouts_goal: goals.workouts }),
      ...(goals.week !== undefined && { week_start: goals.week }),
      ...(goals.learn !== undefined && { learn_goal_hours: goals.learn }),
    }),
  // One row a day in the database, so the screen always gives the whole goal
  food: (food) => {
    const { kcal, goal, ownMacro, protein, fat } = food as EditGroups["food"];
    return run("saveFoodGoal", { baseKcal: kcal, goal, own: ownMacro, proteinG: protein, fatG: fat });
  },
  run: ({ kmOn, km }) => run("saveGoals", { ...(kmOn !== undefined && { km_goal_on: kmOn }), ...(km !== undefined && { weekly_km_goal: km }) }),
  calendar: (calendar) => run("saveCalendarSettings", calendar),
  notifications: ({ quiet, quietFrom, quietTo, habits, block, renewals, ...kinds }) =>
    run("saveNotificationSettings", {
      ...(quiet !== undefined && { quiet_enabled: quiet }),
      ...(quietFrom !== undefined && { quiet_from: quietFrom }),
      ...(quietTo !== undefined && { quiet_to: quietTo }),
      ...(habits !== undefined && { habits_enabled: habits }),
      ...(block !== undefined && { before_block_min: block ? 5 : null }),
      ...(renewals !== undefined && { renewals_enabled: renewals }),
      ...Object.fromEntries(Object.entries(kinds).map(([kind, isOn]) => [`${kind}_enabled`, isOn])),
    }),
  look: async ({ clock, currency }) => {
    if (clock !== undefined) {
      const answer = await run("saveClock", clock);
      if (currency === undefined || !isSaved(answer)) return answer;
    }
    return run("saveGoals", { currency });
  },
  sports: ({ sports }) => run("saveTrackedSports", sports!),
};
const save = (group: EditGroup, patch: Patch) => (SAVERS[group] as (patch: Patch) => Promise<CallResult<Reply>>)(patch);

type Entry = { value: unknown; savedAt: number | null };
type Shown = { [Group in EditGroup]?: Record<string, Entry> };
type Waiting = { group: EditGroup; entries: Record<string, Entry> };
type Screen = { refresh: () => Promise<void>; toast: ReturnType<typeof useToast> };
export type SetEdit = <Group extends EditGroup>(group: Group, patch: Partial<EditGroups[Group]>) => void;

const mapEntries = <Value, Next>(record: Record<string, Value>, change: (value: Value, key: string) => Next) => Object.fromEntries(Object.entries(record).map(([key, value]) => [key, change(value, key)]));

// Settings save themselves: a change is on the screen at once and goes to the server a moment after the last tap. A
// failure takes back only its own fields, unless they were changed again.
function createQueue() {
  let shown: Shown = {};
  let screen: Screen | null = null;
  let waiting: Waiting[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();
  const show = (group: EditGroup, fields: Record<string, Entry>) => {
    shown = { ...shown, [group]: fields };
    listeners.forEach((listener) => listener());
  };

  async function send({ group, entries }: Waiting) {
    const answer = await save(group, mapEntries(entries, ({ value }) => value)).catch((): CallResult<Reply> => ({ ok: false, code: "offline" }));
    const isDone = isSaved(answer);
    // Not the fields that were changed again in the meantime
    const isOwn = (key: string, entry: Entry) => entries[key] === entry;
    const now = Object.entries(shown[group] ?? {});
    const failed = isDone ? {} : Object.fromEntries(now.filter(([key, entry]) => isOwn(key, entry)).map(([key, { value }]) => [key, value]));
    show(group, Object.fromEntries(now.flatMap(([key, entry]) => (!isOwn(key, entry) ? [[key, entry]] : isDone ? [[key, { ...entry, savedAt: Date.now() }]] : []))));
    if (isDone) markChanged();
    else if (Object.keys(failed).length > 0) {
      const refused = answer.ok && "result" in answer && !answer.result.ok ? answer.result.message : null;
      screen?.toast(refused ?? SAVE_ERROR, () => set(group, failed), "Ponów");
    }
    // Not waited for: the next group would be sent only after a slow reload
    void screen?.refresh();
  }
  const flush = () => {
    clearTimeout(timer);
    for (const next of waiting) last = last.then(() => send(next));
    waiting = [];
  };
  const set: SetEdit = (group, patch) => {
    if (!isOnline()) return screen?.toast("Do tego potrzebujesz internetu.");
    const entries = mapEntries(patch as Patch, (value): Entry => ({ value, savedAt: null }));
    const same = waiting.find((next) => next.group === group);
    if (same) Object.assign(same.entries, entries);
    else waiting.push({ group, entries });
    show(group, { ...shown[group], ...entries });
    clearTimeout(timer);
    timer = setTimeout(flush, DELAY_MS);
  };

  return {
    set,
    flush,
    current: () => shown,
    connect: (next: Screen) => {
      screen = next;
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export function useEdits(loadedAt: number, refresh: () => Promise<void>): { edits: Edits; set: SetEdit } {
  const toast = useToast();
  const [queue] = useState(createQueue);
  useEffect(() => queue.connect({ refresh, toast }), [queue, refresh, toast]);
  // Leaving the settings or the app must not lose a change
  useEffect(() => {
    const app = AppState.addEventListener("change", (state) => state !== "active" && queue.flush());
    return () => {
      app.remove();
      queue.flush();
    };
  }, [queue]);

  const shown = useSyncExternalStore(queue.subscribe, queue.current, queue.current);
  // A saved field stays until a newer copy has it
  const edits = mapEntries(shown, (fields) => Object.fromEntries(Object.entries(fields).flatMap(([key, { value, savedAt }]) => (savedAt === null || savedAt >= loadedAt ? [[key, value]] : [])))) as Edits;
  return { edits, set: queue.set };
}
