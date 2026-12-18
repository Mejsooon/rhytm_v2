"use client";

// View = sets from the server, then changes waiting for an action response, and field texts on top. The text of a field
// disappears only when the server has saved its value, so an error never loses it. Saves go one by one (a single
// queue), and `flush` sends the rest and says whether everything is in the database.
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useDeferredDelete } from "@/features/calendar/use-deferred-delete";
import type { ActionResult } from "@/lib/action-result";
import {
  addExercise as addExerciseAction,
  addSet as addSetAction,
  deleteSets as deleteSetsAction,
  moveExercise as moveExerciseAction,
  updateExercise,
  updateSet,
  type SetPatch,
} from "./actions";
import { fromLibrary } from "./library";
import type { WorkoutData } from "./load-sport";
import {
  formatDuration,
  formatKg,
  isBodyweightKind,
  kindOf,
  parseDuration,
  parseKgInput,
  parseKm,
  parseRepsInput,
  sessionVolume,
  setLabels,
  type ExerciseKind,
  type GymSetRow,
  type SetType,
} from "./model";

// bodyweight: kg of a set is the added weight (profile weight + kg)
export type GymExercise = {
  id: string;
  name: string;
  kind: ExerciseKind;
  bodyweight: boolean;
  sets: GymSetRow[];
};
export type DraftField = "kg" | "reps" | "time" | "km";
type Draft = Partial<Record<DraftField, string>>;

// "1:30" or seconds alone "45"
const readTime = (text: string) => {
  const t = text.trim();
  if (t === "") return null;
  const s = /^\d{1,4}$/.test(t) ? Number(t) : parseDuration(t);
  return s === null || s < 1 || s > 86400 ? undefined : s;
};
const readKm = (text: string) => {
  if (text.trim() === "") return null;
  const km = parseKm(text);
  return km === null || km <= 0 || km > 300 ? undefined : km;
};

// undefined = bad text
const FIELDS = {
  kg: { column: "weight_kg", read: parseKgInput },
  reps: { column: "reps", read: parseRepsInput },
  time: { column: "duration_s", read: readTime },
  km: { column: "distance_km", read: readKm },
} as const;

// Sets and exercises created on the screen before the server gives them an id
const TEMP = "tmp-";
export const isTempId = (id: string) => id.startsWith(TEMP);

type Operation =
  | { type: "change"; setId: string; patch: SetPatch }
  | { type: "set"; setId: string; exerciseId: string }
  | { type: "removeSets"; setIds: string[] }
  | { type: "move"; exerciseId: string; beforeId: string }
  | {
      type: "exercise";
      exerciseId: string;
      name: string;
      setIds: string[];
      sessionId: string;
    };

// source = server data the change was made on (so as not to absorb it again into a new base); confirmed = the server
// saved the change, but new data arrived in the meantime: it stays applied until the next data (the refresh after this
// action), so that the screen does not flash the old value
type Change = {
  id: number;
  op: Operation;
  source: WorkoutData;
  confirmed: boolean;
};

type Db = { sets: GymSetRow[]; names: Map<string, string> };

type State = {
  source: WorkoutData; // current server data
  base: Db; // source + changes confirmed before new data arrived
  waiting: Change[];
  drafts: Map<string, Draft>; // set id → typed field texts, until the server saves them
  notes: Map<string, string>; // exercise id → note text changed on this screen
  errors: Set<string>; // ids of sets and exercises whose last save failed
};

// A whole exercise or one set (exerciseId = null). Hides and deletes exactly the sets from setIds: a set restored on
// its own and an exercise added again stay.
type Deletion = { id: string; exerciseId: string | null; setIds: string[] };

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

function baseFrom(data: WorkoutData): Db {
  return {
    sets: data.sets,
    names: new Map(data.exercises.map((e) => [e.id, e.name])),
  };
}

// Does not mutate the previous base: React compares references
function applyOperation(b: Db, op: Operation): Db {
  switch (op.type) {
    case "change":
      return {
        ...b,
        sets: b.sets.map((s) =>
          s.id === op.setId ? { ...s, ...op.patch } : s,
        ),
      };
    case "set": {
      let last: GymSetRow | null = null;
      for (const s of b.sets) {
        if (s.exercise_id !== op.exerciseId) continue;
        if (last === null || s.set_no > last.set_no) last = s;
      }
      // New data may already have this set (a confirmed change applied until the next data)
      if (last === null || b.sets.some((s) => s.id === op.setId)) return b;
      const newSet = {
        ...last,
        id: op.setId,
        set_no: last.set_no + 1,
        weight_kg: null,
        reps: null,
        duration_s: null,
        distance_km: null,
        set_type: "N",
        done: false,
      };
      return { ...b, sets: [...b.sets, newSet] };
    }
    case "removeSets":
      return { ...b, sets: b.sets.filter((s) => !op.setIds.includes(s.id)) };
    case "move": {
      const order = [...new Set([...b.sets].sort((x, y) => x.exercise_position - y.exercise_position).map((s) => s.exercise_id))].filter(
        (id) => id !== op.exerciseId,
      );
      const index = order.indexOf(op.beforeId);
      if (index < 0) return b;
      order.splice(index, 0, op.exerciseId);
      return { ...b, sets: b.sets.map((s) => ({ ...s, exercise_position: order.indexOf(s.exercise_id) + 1 })) };
    }
    case "exercise": {
      // New server data may already contain this exercise: do not duplicate it
      const name = op.name.toLowerCase();
      if (
        b.sets.some(
          (s) => (b.names.get(s.exercise_id) ?? "").toLowerCase() === name,
        )
      )
        return b;
      const position =
        Math.max(0, ...b.sets.map((s) => s.exercise_position)) + 1;
      const names = new Map(b.names);
      names.set(op.exerciseId, op.name);
      return {
        names,
        sets: [
          ...b.sets,
          ...op.setIds.map((id, i) => ({
            id,
            user_id: "",
            session_id: op.sessionId,
            exercise_id: op.exerciseId,
            exercise_position: position,
            set_no: i + 1,
            weight_kg: null,
            reps: null,
            done: false,
            set_type: "N",
            duration_s: null,
            distance_km: null,
          })),
        ],
      };
    }
  }
}

export function useGymStore(data: WorkoutData) {
  const [state, setState] = useState<State>(() => ({
    source: data,
    base: baseFrom(data),
    waiting: [],
    drafts: new Map(),
    notes: new Map(),
    errors: new Set(),
  }));
  const counter = useRef(0);
  // End of the save queue, and the saves flush waits for (true = succeeded)
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pendingSaves = useRef(new Set<Promise<boolean>>());
  // The last sent and unconfirmed value of a set or note (by id), so as not to send it again
  const sent = useRef(new Map<string, string>());
  // The last saved note of an exercise: server data may come later
  const savedNotes = useRef(new Map<string, string>());
  const sessionId = data.session.id;

  // New server data (another object identity) becomes the base: Next 16 (Activity) keeps a hidden route in memory and
  // does not mount it again. Changes in progress and field drafts stay applied on the new base; confirmed changes are
  // dropped (with the old base or from the list), because the new data came after they were saved.
  let current = state;
  if (state.source !== data) {
    current = {
      ...state,
      source: data,
      base: baseFrom(data),
      waiting: state.waiting.filter((c) => !c.confirmed),
    };
    setState(current);
  }

  const deferred = useDeferredDelete<Deletion>({
    delayMs: 6000,
    commit: ({ setIds }) => run({ type: "removeSets", setIds }, () => deleteSetsAction(setIds)),
  });
  const hidden = new Set(deferred.hidden.flatMap((j) => j.setIds));

  // Sets after changes in progress (without drafts): committing fields compares with them
  const afterChanges = current.waiting.reduce(
    (b, c) => applyOperation(b, c.op),
    current.base,
  );
  // Readable drafts count at once. The result decides whether a set is done, as on the server.
  const sets = afterChanges.sets.flatMap((s) => {
    if (hidden.has(s.id)) return [];
    const result = { ...s };
    for (const [field, text] of Object.entries(current.drafts.get(s.id) ?? {}) as [DraftField, string][]) {
      const value = FIELDS[field].read(text);
      if (value !== undefined) result[FIELDS[field].column] = value;
    }
    return [{ ...result, done: [result.reps, result.duration_s, result.distance_km].some((v) => v !== null && v > 0) }];
  });
  const isFilled = (s: GymSetRow) =>
    [s.weight_kg, s.reps, s.duration_s, s.distance_km].some((v) => v !== null) ||
    Object.values(current.drafts.get(s.id) ?? {}).some((t) => t.trim() !== "");

  const sorted = [...sets].sort((a, b) =>
    a.exercise_position !== b.exercise_position
      ? a.exercise_position - b.exercise_position
      : a.set_no - b.set_no,
  );
  // The flag comes from server data (by id, and by name for an exercise added on the screen); a new exercise the server
  // has not returned yet takes the flag from the library
  const bodyweightIds = new Set<string>();
  const exercises: GymExercise[] = [];
  for (const s of sorted) {
    let exercise = exercises.find((e) => e.id === s.exercise_id);
    if (!exercise) {
      const name = afterChanges.names.get(s.exercise_id) ?? "";
      const fromBase =
        data.exercises.find((e) => e.id === s.exercise_id) ??
        data.exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
      const libraryExercise = fromLibrary(name);
      const kind: ExerciseKind = fromBase
        ? kindOf(fromBase)
        : (libraryExercise?.kind ?? "wr");
      const bodyweight = isBodyweightKind(kind);
      if (bodyweight) bodyweightIds.add(s.exercise_id);
      exercise = { id: s.exercise_id, name, kind, bodyweight, sets: [] };
      exercises.push(exercise);
    }
    exercise.sets.push(s);
  }

  // Saves go one by one: after quick corrections of the same set the database keeps the last value
  function enqueue<T extends { ok: boolean }>(action: () => Promise<T>) {
    const job = queue.current.then(action).catch(() => ({ ok: false as const, message: SAVE_ERROR }));
    queue.current = job;
    const succeeded = job.then((r) => r.ok);
    pendingSaves.current.add(succeeded);
    void succeeded.finally(() => pendingSaves.current.delete(succeeded));
    return job;
  }

  // The change is visible at once; success goes into the base (if the base comes from the same server data), an error
  // reverts it. `confirmedOp` replaces temporary ids with ids from the server.
  async function run(
    op: Operation,
    send: () => Promise<ActionResult>,
    confirmedOp: (result: ActionResult) => Operation = () => op,
  ): Promise<ActionResult> {
    const id = ++counter.current;
    const source = data;
    setState((s) => ({ ...s, waiting: [...s.waiting, { id, op, source, confirmed: false }] }));
    const result = await enqueue(send);
    setState((s) => {
      const rest = s.waiting.filter((o) => o.id !== id);
      if (!result.ok) return { ...s, waiting: rest };
      // Success with the same server data: the change goes into the base
      if (s.source === source) return { ...s, base: applyOperation(s.base, confirmedOp(result)), waiting: rest };
      // Success after new data: it stays applied (with the server id) until the next data
      return { ...s, waiting: s.waiting.map((o) => (o.id === id ? { ...o, op: confirmedOp(result), confirmed: true } : o)) };
    });
    return result;
  }
  // For changes without a place of their own for the message
  async function runWithToast(...args: Parameters<typeof run>) {
    const result = await run(...args);
    if (!result.ok) toast.error(result.message);
  }

  function setDraft(setId: string, field: DraftField, text: string) {
    setState((s) => ({ ...s, drafts: new Map(s.drafts).set(setId, { ...s.drafts.get(setId), [field]: text }) }));
  }

  // All readable fields of the set at once. Unreadable text stays in the field.
  async function commitSet(setId: string, draft: Draft = current.drafts.get(setId) ?? {}) {
    const set = afterChanges.sets.find((s) => s.id === setId);
    const patch: SetPatch = {};
    for (const [field, text] of Object.entries(draft) as [DraftField, string][]) {
      const value = FIELDS[field].read(text);
      if (value !== undefined) patch[FIELDS[field].column] = value;
    }
    if (!set || isTempId(setId) || Object.keys(patch).length === 0) return;

    // Texts already saved are dropped; one changed in the meantime stays
    const withoutSaved = (s: State): State => {
      const drafts = new Map(s.drafts);
      const rest = Object.fromEntries(
        Object.entries(s.drafts.get(setId) ?? {}).filter(([field, text]) => {
          const { column, read } = FIELDS[field as DraftField];
          return !(column in patch) || read(text) !== patch[column];
        }),
      );
      if (Object.keys(rest).length > 0) drafts.set(setId, rest);
      else drafts.delete(setId);
      const errors = new Set(s.errors);
      errors.delete(setId);
      return { ...s, drafts, errors };
    };
    const sending = sent.current.get(setId);
    // After an error send the old value too: a save without a response may have reached the database
    if (sending === undefined && !current.errors.has(setId) && Object.entries(patch).every(([k, v]) => v === set[k as "reps"])) {
      setState(withoutSaved);
      return;
    }
    // The server judges a set by time and distance together
    if (patch.distance_km === undefined && patch.duration_s !== undefined && set.distance_km !== null) patch.distance_km = set.distance_km;
    if (patch.duration_s === undefined && patch.distance_km !== undefined && set.duration_s !== null) patch.duration_s = set.duration_s;
    const key = JSON.stringify(patch);
    if (sending === key) return;
    sent.current.set(setId, key);

    const result = await run({ type: "change", setId, patch }, () => updateSet(setId, patch));
    if (sent.current.get(setId) === key) sent.current.delete(setId);
    setState((s) => (result.ok ? withoutSaved(s) : { ...s, errors: new Set(s.errors).add(setId) }));
  }

  function copyPrevious(setId: string, p: GymSetRow, kind: ExerciseKind) {
    const numberText = (n: number | null) => (n === null ? "" : formatKg(n));
    const timeText = p.duration_s === null ? "" : formatDuration(p.duration_s);
    const draft: Draft = {
      ...current.drafts.get(setId),
      ...(kind === "dur"
        ? { time: timeText }
        : kind === "dist"
          ? { km: numberText(p.distance_km), time: timeText }
          : { ...(kind !== "bw" && { kg: numberText(p.weight_kg) }), reps: numberText(p.reps) }),
    };
    setState((s) => ({ ...s, drafts: new Map(s.drafts).set(setId, draft) }));
    void commitSet(setId, draft);
  }

  const setType = (setId: string, set_type: SetType) =>
    runWithToast({ type: "change", setId, patch: { set_type } }, () => updateSet(setId, { set_type }));

  const noteOf = (exerciseId: string) => current.notes.get(exerciseId) ?? data.exercises.find((e) => e.id === exerciseId)?.note ?? "";
  const setNote = (exerciseId: string, text: string) =>
    setState((s) => ({ ...s, notes: new Map(s.notes).set(exerciseId, text) }));
  async function commitNote(exerciseId: string) {
    const note = current.notes.get(exerciseId);
    const savedNote = savedNotes.current.get(exerciseId) ?? data.exercises.find((e) => e.id === exerciseId)?.note ?? "";
    const sending = sent.current.get(exerciseId);
    if (note === undefined || sending === note) return;
    // After an error send the old text too, as in commitSet
    if (sending === undefined && note === savedNote && !current.errors.has(exerciseId)) return;
    sent.current.set(exerciseId, note);
    const result = await enqueue(() => updateExercise(exerciseId, { note }));
    if (sent.current.get(exerciseId) === note) sent.current.delete(exerciseId);
    if (result.ok) savedNotes.current.set(exerciseId, note);
    setState((s) => {
      const errors = new Set(s.errors);
      if (result.ok) errors.delete(exerciseId);
      else errors.add(exerciseId);
      return { ...s, errors };
    });
  }

  async function addSet(exerciseId: string) {
    const op: Operation = { type: "set", setId: `${TEMP}${++counter.current}`, exerciseId };
    await runWithToast(
      op,
      () => addSetAction(sessionId, exerciseId),
      (result) => (result.ok && result.id ? { ...op, setId: result.id } : op),
    );
  }

  function removeExercise({ id, name, sets }: GymExercise) {
    deferred.schedule({ id: `${id}:${++counter.current}`, exerciseId: id, setIds: sets.map((s) => s.id) }, `Usunięto „${name}” z treningu`);
  }

  // An empty set disappears at once, a filled one with undo. An exercise without sets does not exist, so the last set
  // removes it whole.
  function deleteSet(setId: string) {
    const exercise = exercises.find((e) => e.sets.some((s) => s.id === setId));
    const setIndex = exercise?.sets.findIndex((s) => s.id === setId) ?? -1;
    if (!exercise || isTempId(setId)) return;
    if (exercise.sets.length === 1) removeExercise(exercise);
    else if (isFilled(exercise.sets[setIndex]))
      deferred.schedule({ id: setId, exerciseId: null, setIds: [setId] }, `Usunięto serię ${setLabels(exercise.sets)[setIndex]} · ${exercise.name}`);
    else void runWithToast({ type: "removeSets", setIds: [setId] }, () => deleteSetsAction([setId]));
  }

  async function moveUp(exerciseId: string) {
    const beforeId = exercises[exercises.findIndex((e) => e.id === exerciseId) - 1]?.id;
    if (beforeId) await runWithToast({ type: "move", exerciseId, beforeId }, () => moveExerciseAction(sessionId, exerciseId, beforeId));
  }

  // The set ids come with the refresh of server data
  async function addExercise(name: string) {
    // Removed a moment ago and added again: finish the removal first, because the server does not add an exercise that
    // still has sets
    const deleting = deferred.hidden.some((j) => j.exerciseId && current.base.names.get(j.exerciseId)?.toLowerCase() === name.toLowerCase());
    if (deleting && !(await deferred.flush())) return;
    const n = ++counter.current;
    const op: Operation = {
      type: "exercise",
      exerciseId: `${TEMP}${n}`,
      name,
      setIds: [1, 2, 3].map((setNo) => `${TEMP}${n}-${setNo}`),
      sessionId,
    };
    await runWithToast(
      op,
      () => addExerciseAction(sessionId, name),
      (result) => (result.ok && result.id ? { ...op, exerciseId: result.id } : op),
    );
  }

  function sendDrafts() {
    for (const s of sets) if (current.drafts.has(s.id)) void commitSet(s.id);
    for (const e of exercises) void commitNote(e.id);
  }
  const sendDraftsRef = useRef(sendDrafts);
  useEffect(() => {
    sendDraftsRef.current = sendDrafts;
  });
  // Hiding or closing the tab and going to another screen without leaving the field: send what is possible
  useEffect(() => {
    const send = () => sendDraftsRef.current();
    const onHide = () => document.visibilityState === "hidden" && send();
    window.addEventListener("pagehide", send);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", send);
      document.removeEventListener("visibilitychange", onHide);
      send();
    };
  }, []);

  // Sends unsent fields and deferred deletions and waits for all saves in progress. false = something was not saved or
  // a field has an unreadable value; the texts stay in the fields.
  async function flush(): Promise<boolean> {
    sendDrafts();
    const deletions = deferred.flush();
    // The list before the first await: a save that fails during the wait leaves pendingSaves
    const results = await Promise.all([deletions, ...pendingSaves.current]);
    return results.every(Boolean) && !sets.some((s) => isInvalid(s.id));
  }

  // Unsent fields are dropped only after success
  async function replaceAll(action: () => Promise<ActionResult>): Promise<ActionResult> {
    await deferred.flush();
    const result = await enqueue(action);
    if (result.ok) {
      setState((s) => ({ ...s, drafts: new Map(), errors: new Set() }));
      // The screen may disappear before it renders again: abandoned texts must not return to the database then
      sendDraftsRef.current = () => {};
    }
    return result;
  }

  const isInvalid = (setId: string, field?: DraftField) =>
    Object.entries(current.drafts.get(setId) ?? {}).some(
      ([key, text]) => (!field || key === field) && FIELDS[key as DraftField].read(text) === undefined,
    );

  return {
    exercises,
    drafts: current.drafts,
    failed: current.errors,
    volume: sessionVolume(sets, bodyweightIds, data.profile.weightKg),
    doneCount: sets.filter((s) => s.done).length,
    totalCount: sets.length,
    // Sets with anything in their fields (a weight alone too) that are lost when discarding
    filledCount: sets.filter(isFilled).length,
    isInvalid,
    setDraft,
    commitSet,
    copyPrevious,
    setType,
    noteOf,
    setNote,
    commitNote,
    addSet,
    deleteSet,
    moveUp,
    removeExercise,
    addExercise,
    flush,
    replaceAll,
  };
}

export type GymStore = ReturnType<typeof useGymStore>;
