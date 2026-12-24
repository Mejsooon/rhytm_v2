import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { PhoneSport } from "@/features/phone/contract";
import type { PhoneWorkout } from "@/features/phone/workout";
import type { TemplateWithItems } from "@/features/sport/load-sport";
import { type CatalogItem, exerciseCatalog } from "@/features/sport/library";
import { DEFAULT_REST_S, type ExerciseKind, type ExerciseRow, formatVolume, type GymSetRow, hhmm, historyOrder, isBodyweightKind, previousSets, recordSetIds, sessionVolume, SET_TYPES, type SetType, type SportClock, type SportItem } from "@/features/sport/model";

export const EMPTY_TITLE = "Trening";
const MOST_MINUTES = 1440;

// `load`: kilograms, or kilometers of an exercise with a distance; `result`: repetitions or a time. Both as typed.
export type Field = "load" | "result";
export type GymSet = { type: SetType; load: string; result: string; isDone: boolean; previous: { load: number | null; result: number } | null };
export type GymExercise = { id: string | null; name: string; kind: ExerciseKind; restS: number; target: string; note: string; savedNote: string; sets: GymSet[] };
// One workout with sets that is open on this phone. "later": written down afterwards; "edit": a finished one.
export type Gym = {
  id: string;
  mode: "live" | "later" | "edit";
  title: string;
  templateId: string | null;
  plan: PhoneWorkout["plan"];
  day: IsoDate;
  startMin: number;
  // Of a live one only counted at the end
  minutes: number;
  startedAt: number;
  exercises: GymExercise[];
  rest: { endsAt: number; length: number } | null;
  stopwatch: { exercise: number; set: number; startedAt: number } | null;
  // What it began with: anything else is worth a question before it is lost
  initial: string;
  effort: number | null;
  note: string;
};
export type Place = { exercise: number; set: number };

export const isTimed = (kind: ExerciseKind) => kind === "dur" || kind === "dist";
export const hasLoad = (kind: ExerciseKind) => kind !== "bw" && kind !== "dur";
export const timer = (seconds: number) => {
  const all = Math.max(0, Math.round(seconds));
  const hours = Math.floor(all / 3600);
  const tail = String(all % 60).padStart(2, "0");
  return hours ? `${hours}:${String(Math.floor(all / 60) % 60).padStart(2, "0")}:${tail}` : `${Math.floor(all / 60)}:${tail}`;
};
const minutesText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const secondsFrom = (text: string) => text.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
const numberFrom = (text: string) => Number(text.replace(",", ".")) || 0;
export const loadText = (value: number | null) => (value === null ? "" : String(Math.round(value * 100) / 100).replace(".", ","));
export const resultText = (kind: ExerciseKind, value: number) => (isTimed(kind) ? minutesText(value) : String(value));
export const readResult = (kind: ExerciseKind, text: string) => (isTimed(kind) ? secondsFrom(text) : numberFrom(text)) || 0;

export function describeSet(kind: ExerciseKind, load: number | null, result: number): string {
  if (kind === "dur") return minutesText(result);
  if (kind === "dist") return `${loadText(load)} km, ${minutesText(result)}`;
  return load && kind !== "bw" ? `${kind === "wbw" ? "+" : ""}${loadText(load)} × ${result}` : `${result} powt.`;
}

const loadOf = (row: GymSetRow, kind: ExerciseKind) => (kind === "dist" ? row.distance_km : hasLoad(kind) ? row.weight_kg : null);
const resultOf = (row: GymSetRow, kind: ExerciseKind) => (isTimed(kind) ? row.duration_s : row.reps) ?? 0;

// The last finished sets of the exercise. A fourth set follows the last of three.
function previousOf(data: PhoneSport, sessionId: string, exerciseId: string | null, kind: ExerciseKind) {
  const rows = exerciseId ? previousSets(data.setsHistory, sessionId, exerciseId) : [];
  return (index: number): GymSet["previous"] => {
    const row = rows[Math.min(index, rows.length - 1)];
    return row ? { load: loadOf(row, kind), result: resultOf(row, kind) } : null;
  };
}

function exerciseOf(data: PhoneSport, sessionId: string, from: CatalogItem, count: number, plan?: { restS: number; target: string }): GymExercise {
  const { id, name, kind, note } = from;
  const previous = previousOf(data, sessionId, id, kind);
  return { id, name, kind, note, savedNote: note, restS: plan?.restS ?? from.restS ?? DEFAULT_REST_S, target: plan?.target ?? "", sets: Array.from({ length: count }, (_, i) => ({ type: "N", load: "", result: "", isDone: false, previous: previous(i) })) };
}

type Start = { id: string; now: number; clock: SportClock; data: PhoneSport; template?: TemplateWithItems | null; item?: SportItem; later?: { day: IsoDate; startMin: number; minutes: number } };

export function newGym({ id, now, clock, data, template: chosen, item, later }: Start): Gym {
  const template = chosen ?? data.templates.find((one) => one.id === item?.templateId) ?? null;
  const catalog = new Map(exerciseCatalog(data.exercises).map((exercise) => [exercise.id, exercise]));
  const items = template?.items.filter((one, i, all) => all.findIndex((other) => other.exercise_id === one.exercise_id) === i) ?? [];
  const planOf = (exerciseId: string) => {
    const found = items.find((one) => one.exercise_id === exerciseId);
    return found && { restS: found.rest_s, target: found.reps_text };
  };
  // A workout already in the plan has its own sets, which may differ from the template
  const planned = rowsOf(data, item?.sessionId ?? null);
  const exercises = planned.length > 0
    ? planned.flatMap(([exerciseId, rows]) => {
        const from = catalog.get(exerciseId);
        if (!from) return [];
        const exercise = exerciseOf(data, id, from, rows.length, planOf(exerciseId));
        return [{ ...exercise, sets: exercise.sets.map((set, i) => ({ ...set, type: rows[i].set_type as SetType, load: loadText(loadOf(rows[i], from.kind)) })) }];
      })
    : items.flatMap((one) => {
        const from = catalog.get(one.exercise_id);
        return from ? [exerciseOf(data, id, from, one.sets_count, planOf(one.exercise_id))] : [];
      });
  const plan = item ? (item.sessionId ? { sessionId: item.sessionId } : { templateId: item.templateId!, date: item.key.slice(-10) }) : null;
  const gym: Omit<Gym, "initial"> = {
    id,
    mode: later ? "later" : "live",
    title: item?.title ?? template?.name ?? EMPTY_TITLE,
    templateId: template?.id ?? null,
    plan,
    day: later?.day ?? clock.today,
    startMin: later?.startMin ?? clock.nowMin,
    minutes: later?.minutes ?? 0,
    startedAt: now,
    exercises,
    rest: null,
    stopwatch: null,
    effort: null,
    note: item?.note ?? "",
  };
  return { ...gym, initial: contentOf(gym) };
}

// The exercises of a saved workout in their order
function rowsOf(data: PhoneSport, sessionId: string | null): [string, GymSetRow[]][] {
  const rows = data.setsHistory.find((session) => session.sessionId === sessionId)?.sets.toSorted((a, b) => a.exercise_position - b.exercise_position || a.set_no - b.set_no) ?? [];
  return [...new Set(rows.map(({ exercise_id }) => exercise_id))].map((id) => [id, rows.filter(({ exercise_id }) => exercise_id === id)]);
}

const contentOf = ({ exercises, day, startMin, minutes }: Omit<Gym, "initial">) => JSON.stringify([day, startMin, minutes, exercises.map(({ name, note, sets }) => [name, note, sets.map(({ type, load, result, isDone }) => [type, load, result, isDone])])]);

export function editGym(item: SportItem, data: PhoneSport, now: number): Gym {
  const catalog = new Map(exerciseCatalog(data.exercises).map((exercise) => [exercise.id, exercise]));
  const gym: Omit<Gym, "initial"> = {
    id: item.sessionId!,
    mode: "edit",
    title: item.title,
    templateId: item.templateId,
    plan: null,
    day: item.date,
    startMin: item.startMin,
    minutes: item.durationMin,
    startedAt: now,
    exercises: rowsOf(data, item.sessionId).flatMap(([exerciseId, rows]) => {
      const from = catalog.get(exerciseId);
      if (!from) return [];
      const { kind } = from;
      const exercise = exerciseOf(data, item.sessionId!, from, rows.length);
      return [{ ...exercise, sets: rows.map((row, i): GymSet => ({ type: row.set_type as SetType, load: loadText(loadOf(row, kind)), result: resultOf(row, kind) ? resultText(kind, resultOf(row, kind)) : "", isDone: row.done, previous: exercise.sets[i].previous })) }];
    }),
    rest: null,
    stopwatch: null,
    effort: item.difficulty,
    note: item.note ?? "",
  };
  return { ...gym, initial: contentOf(gym) };
}

// Something would be lost by leaving it
export const hasContent = (gym: Gym) => gym.stopwatch !== null || contentOf(gym) !== gym.initial;
export const setsOf = ({ exercises }: Gym) => exercises.flatMap(({ sets }) => sets);
export const doneCount = (gym: Gym) => setsOf(gym).filter(({ isDone }) => isDone).length;

// ——— Changes ———
const mapSet = (gym: Gym, at: Place, change: (set: GymSet) => GymSet): Gym => ({ ...gym, exercises: gym.exercises.map((exercise, i) => (i === at.exercise ? { ...exercise, sets: exercise.sets.map((set, j) => (j === at.set ? change(set) : set)) } : exercise)) });
export const changeExercise = (gym: Gym, index: number, change: Partial<GymExercise>): Gym => ({ ...gym, exercises: gym.exercises.map((exercise, i) => (i === index ? { ...exercise, ...change } : exercise)) });

const TYPES = SET_TYPES.map(({ value }) => value);
export const nextType = (gym: Gym, at: Place) => mapSet(gym, at, (set) => ({ ...set, type: TYPES[(TYPES.indexOf(set.type) + 1) % TYPES.length] }));

const filled = (set: GymSet, kind: ExerciseKind): GymSet => ({
  ...set,
  load: hasLoad(kind) && set.load === "" ? loadText(set.previous?.load ?? null) : set.load,
  result: readResult(kind, set.result) || !set.previous ? set.result : resultText(kind, set.previous.result),
});
export const copyPrevious = (gym: Gym, at: Place) => {
  const { kind } = gym.exercises[at.exercise];
  return mapSet(gym, at, (set) => (set.previous ? filled({ ...set, load: "", result: "" }, kind) : set));
};

// An empty set takes the previous result. Without one there is nothing to take, so the answer is the field to fill in.
export function tick(gym: Gym, at: Place, now: number): Gym | Field {
  const { kind, sets, restS } = gym.exercises[at.exercise];
  const set = sets[at.set];
  if (set.isDone) return mapSet(gym, at, (old) => ({ ...old, isDone: false }));
  const next = filled(set, kind);
  if (hasLoad(kind) && kind !== "wbw" && next.load === "" && !set.previous) return "load";
  // A distance of zero cannot be saved
  if (kind === "dist" && !numberFrom(next.load)) return "load";
  if (!readResult(kind, next.result)) return "result";
  const done = mapSet(gym, at, () => ({ ...next, isDone: true }));
  const isRest = gym.mode === "live" && restS > 0 && setsOf(done).some(({ isDone }) => !isDone);
  return { ...done, rest: isRest ? { endsAt: now + restS * 1000, length: restS } : null };
}

export const addSet = (gym: Gym, index: number): Gym => {
  const { sets, kind } = gym.exercises[index];
  const last = sets.at(-1)!;
  const result = readResult(kind, last.result) || last.previous?.result;
  return changeExercise(gym, index, { sets: [...sets, { type: "N", load: "", result: "", isDone: false, previous: result ? { load: last.load === "" ? (last.previous?.load ?? null) : numberFrom(last.load), result } : null }] });
};
// The stopwatch stays with its set when others go, and stops when that set goes
function withExercises(gym: Gym, exercises: GymExercise[]): Gym {
  const { stopwatch } = gym;
  const timed = stopwatch && gym.exercises[stopwatch.exercise].sets[stopwatch.set];
  const exercise = timed ? exercises.findIndex(({ sets }) => sets.includes(timed)) : -1;
  return { ...gym, exercises, stopwatch: stopwatch && timed && exercise >= 0 ? { ...stopwatch, exercise, set: exercises[exercise].sets.indexOf(timed) } : null };
}
export const removeSet = (gym: Gym, at: Place): Gym => withExercises(gym, gym.exercises.map((exercise, i) => (i === at.exercise ? { ...exercise, sets: exercise.sets.filter((_, j) => j !== at.set) } : exercise)).filter(({ sets }) => sets.length > 0));

const isSame = (a: { id: string | null; name: string }, b: { id: string | null; name: string }) => (a.id !== null && a.id === b.id) || a.name.toLowerCase() === b.name.toLowerCase();
export const isInGym = (gym: Gym, exercise: CatalogItem) => gym.exercises.some((one) => isSame(one, exercise));
// One with a finished set stays
export function toggleExercise(gym: Gym, exercise: CatalogItem, data: PhoneSport): Gym {
  if (isInGym(gym, exercise)) return withExercises(gym, gym.exercises.filter((one) => !isSame(one, exercise) || one.sets.some(({ isDone }) => isDone)));
  return { ...gym, exercises: [...gym.exercises, exerciseOf(data, gym.id, exercise, exercise.kind === "dist" ? 1 : 3)] };
}

export const startStopwatch = (gym: Gym, { exercise, set }: Place, now: number): Gym => ({ ...gym, rest: null, stopwatch: { exercise, set, startedAt: now } });
export function stopStopwatch(gym: Gym, now: number, isSaved: boolean): Gym {
  const { stopwatch } = gym;
  if (!stopwatch) return gym;
  const next = { ...gym, stopwatch: null };
  if (!isSaved) return next;
  const { kind } = gym.exercises[stopwatch.exercise];
  const seconds = Math.min(86_400, Math.max(1, Math.round((now - stopwatch.startedAt) / 1000)));
  const ticked = tick(mapSet(next, stopwatch, (set) => ({ ...set, result: resultText(kind, seconds), isDone: false })), stopwatch, now);
  return typeof ticked === "string" ? next : ticked;
}

// ——— The keypad ———
export const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "<"] as const;
export type Key = (typeof KEYS)[number];

// `isFresh`: the first key replaces what was there. In a time the comma adds two zeros: 1, 05 -> "1:05".
export function typed(text: string, key: Key, isDigitsOnly: boolean, isTime: boolean, isFresh: boolean): string {
  if (isTime) {
    const digits = isFresh ? "" : text.replace(/\D/g, "").replace(/^0+/, "");
    const next = (key === "<" ? digits.slice(0, -1) : digits + (key === "," ? "00" : key)).replace(/^0+/, "");
    if (next.length > 5) return text;
    return next && `${next.padStart(3, "0").slice(0, -2)}:${next.padStart(3, "0").slice(-2)}`;
  }
  const now = isFresh ? "" : text;
  if (key === "<") return now.slice(0, -1);
  if (key === ",") return isDigitsOnly || now.includes(",") ? now : `${now || "0"},`;
  const [whole, fraction] = now.split(",");
  // The database takes up to 999 repetitions and two decimal places
  if (fraction === undefined ? whole.length >= 3 && whole !== "0" : fraction.length >= 2) return now;
  return (now === "0" ? "" : now) + key;
}

const MOST_KM = 300;
export function press(gym: Gym, at: Place & { field: Field }, key: Key, isFresh: boolean): Gym {
  const { kind } = gym.exercises[at.exercise];
  const isResult = at.field === "result";
  return mapSet(gym, at, (set) => {
    const text = typed(set[at.field], key, isResult, isResult && isTimed(kind), isFresh);
    // Meters typed as kilometers: the server takes no such distance
    return !isResult && kind === "dist" && numberFrom(text) > MOST_KM ? set : { ...set, [at.field]: text };
  });
}

export const stepOf = (kind: ExerciseKind, field: Field) => (field === "load" ? (kind === "dist" ? 0.1 : 2.5) : isTimed(kind) ? 5 : 1);
export function bump(gym: Gym, at: Place & { field: Field }, direction: 1 | -1): Gym {
  const { kind } = gym.exercises[at.exercise];
  const by = stepOf(kind, at.field) * direction;
  return mapSet(gym, at, (set) => {
    if (at.field === "load") return { ...set, load: loadText(Math.min(kind === "dist" ? MOST_KM : 999, Math.max(0, (set.load === "" ? (set.previous?.load ?? 0) : numberFrom(set.load)) + by))) };
    return { ...set, result: resultText(kind, Math.min(isTimed(kind) ? 5999 : 999, Math.max(isTimed(kind) ? 1 : 0, (readResult(kind, set.result) || (set.previous?.result ?? 0)) + by))) };
  });
}
// "45,", "1:75" and so on, once the field is left. A done set whose result was cleared is not done any more.
export const tidy = (gym: Gym, at: Place): Gym => {
  const { kind } = gym.exercises[at.exercise];
  return mapSet(gym, at, (set) => {
    const load = set.load === "" ? "" : loadText(numberFrom(set.load));
    const result = readResult(kind, set.result);
    return { ...set, load, result: result ? resultText(kind, result) : "", isDone: set.isDone && result > 0 && (kind !== "dist" || numberFrom(load) > 0) };
  });
};

// A closed app leaves a field in the middle of typing
export const tidyAll = (gym: Gym): Gym => gym.exercises.reduce((all, { sets }, exercise) => sets.reduce((next, _, set) => tidy(next, { exercise, set }), all), gym);

// ——— Numbers ———
const rowOf = (gym: Gym, exercise: GymExercise, set: GymSet, position: number, index: number): GymSetRow => {
  const result = readResult(exercise.kind, set.result);
  const timed = isTimed(exercise.kind);
  const load = !hasLoad(exercise.kind) || set.load === "" ? null : numberFrom(set.load);
  return {
    id: `${gym.id}:${position}:${index}`,
    user_id: "",
    session_id: gym.id,
    exercise_id: exercise.id ?? `new:${exercise.name}`,
    exercise_position: position + 1,
    set_no: index + 1,
    set_type: set.type,
    done: set.isDone,
    weight_kg: exercise.kind === "dist" ? null : load,
    distance_km: exercise.kind === "dist" ? load || null : null,
    reps: timed ? null : result,
    duration_s: timed ? result || null : null,
  };
};
const doneRows = (gym: Gym) => gym.exercises.flatMap((exercise, i) => exercise.sets.map((set, j) => rowOf(gym, exercise, set, i, j)).filter(({ done }) => done));
const startLocalOf = ({ day, startMin }: Gym) => `${day}T${hhmm(startMin)}:00`;

export function volumeOf(gym: Gym, weightKg: number | null): number {
  const bodyweight = new Set(gym.exercises.filter(({ kind }) => isBodyweightKind(kind)).map(({ id, name }) => id ?? `new:${name}`));
  return sessionVolume(doneRows(gym), bodyweight, weightKg);
}

// The middle number at the top, with what it is
export function amountOf(gym: Gym, data: PhoneSport): { value: string; label: string } {
  const { exercises } = gym;
  if (exercises.some(({ kind }) => kind === "dist") && exercises.every(({ kind }) => isTimed(kind))) {
    return { value: `${loadText(doneRows(gym).reduce((sum, { distance_km }) => sum + (distance_km ?? 0), 0))} km`, label: "dystans" };
  }
  const last = data.setsHistory.filter(({ sessionId, completed, templateId, title }) => completed && sessionId !== gym.id && (gym.templateId ? templateId === gym.templateId : title === gym.title)).sort(historyOrder).at(-1);
  const bodyweight = new Set(data.exercises.filter((exercise) => exercise.bodyweight).map(({ id }) => id));
  const before = last ? sessionVolume(last.sets, bodyweight, data.profile.weightKg) : 0;
  return { value: `${formatVolume(volumeOf(gym, data.profile.weightKg))} kg`, label: before ? `ostatnio ${formatVolume(before)}` : "objętość" };
}

const bestTime = (rows: GymSetRow[], kind: ExerciseKind) => rows.reduce((best, row) => Math.max(best, scoreOf(row, kind)), 0);
// Further, and the same distance faster
const scoreOf = (row: GymSetRow, kind: ExerciseKind) => (row.set_type === "W" || !row.done ? 0 : kind === "dist" ? (row.distance_km ?? 0) * 1e6 - (row.duration_s ?? 0) : (row.duration_s ?? 0));
const earlierRows = (gym: Gym, exerciseId: string | null, data: PhoneSport) => data.setsHistory.filter(({ completed, sessionId, startLocal }) => completed && sessionId !== gym.id && startLocal < startLocalOf(gym)).flatMap(({ sets }) => sets.filter((row) => row.exercise_id === exerciseId));

export const bestSeconds = (gym: Gym, index: number, data: PhoneSport) => bestTime(earlierRows(gym, gym.exercises[index].id, data), "dur");

// The set with a record, -1 when none. The first time ever is not one.
export function recordAt(gym: Gym, index: number, data: PhoneSport): number {
  const exercise = gym.exercises[index];
  const { id, kind } = exercise;
  if (!id || gym.mode === "edit") return -1;
  const rows = exercise.sets.map((set, j) => rowOf(gym, exercise, set, index, j));
  if (isTimed(kind)) {
    const before = bestTime(earlierRows(gym, id, data), kind);
    const best = bestTime(rows, kind);
    return before > 0 && best > before ? rows.findIndex((row) => scoreOf(row, kind) === best) : -1;
  }
  const records = recordSetIds([...data.setsHistory.filter(({ sessionId }) => sessionId !== gym.id), { sessionId: gym.id, startLocal: startLocalOf(gym), completed: true, sets: rows }], id, isBodyweightKind(kind), data.profile.weightKg);
  return rows.findIndex((row) => records.has(row.id));
}

// ——— The end ———
export const minutesOf = (gym: Gym, now: number) => (gym.mode === "live" ? Math.min(MOST_MINUTES, Math.max(1, Math.round((now - gym.startedAt) / 60_000))) : gym.minutes);

export function workoutOf(gym: Gym, now: number, { effort, note, isTemplate }: { effort: number | null; note: string; isTemplate: boolean }): PhoneWorkout {
  return {
    id: gym.id,
    isEdit: gym.mode === "edit",
    plan: gym.plan,
    templateId: gym.templateId,
    title: gym.title,
    log: { date: gym.day, start: hhmm(gym.startMin), durationMin: minutesOf(gym, now), difficulty: effort, note, updateTemplate: isTemplate && gym.templateId !== null },
    newTemplate: isTemplate && gym.templateId === null ? newTemplateName(gym) : null,
    exercises: gym.exercises.flatMap(({ id, name, restS, note: exerciseNote, savedNote, sets }, i) => {
      const done = sets.map((set, j) => rowOf(gym, gym.exercises[i], set, i, j)).filter((row) => row.done);
      if (done.length === 0) return [];
      return [{ id, name, restS, ...(exerciseNote !== savedNote && { note: exerciseNote }), sets: done.map((row) => ({ type: row.set_type as SetType, kg: row.weight_kg, reps: row.reps, seconds: row.duration_s, km: row.distance_km })) }];
    }),
  };
}
export const newTemplateName = ({ title }: Pick<Gym, "title">) => (title === EMPTY_TITLE ? "Nowy trening" : title);

// A finished workout that the loaded copy does not have yet
export function withWorkouts(data: PhoneSport, workouts: PhoneWorkout[]): PhoneSport {
  return workouts.reduce((all, workout) => {
    const { id, plan, templateId, title, log } = workout;
    const isPlan = (item: SportItem) => (plan ? ("sessionId" in plan ? item.sessionId === plan.sessionId : item.key === `t:${plan.templateId}:${plan.date}`) : templateId !== null && item.planned && item.templateId === templateId && (item.templateDate ?? item.key.slice(-10)) === log.date);
    const old = all.items.find((item) => item.sessionId === id) ?? all.items.find((item) => item.planned && isPlan(item));
    const startMin = Number(log.start.slice(0, 2)) * 60 + Number(log.start.slice(3, 5));
    const end = startMin + log.durationMin;
    const startLocal = `${log.date}T${log.start}:00`;
    const item: SportItem = {
      showInCalendar: true, distanceKm: null, durationS: null, runKind: null, feeling: null,
      ...old,
      key: `s:${id}`, sessionId: id, kind: "gym", templateId, title: old?.title ?? title, planned: false, date: log.date, startMin, durationMin: log.durationMin, startLocal, endLocal: `${addDays(log.date, Math.floor(end / 1440))}T${hhmm(end % 1440)}:00`,
      kcal: null, difficulty: log.difficulty, note: log.note, skipReason: null, skippedAt: null,
    };
    const known = new Set(all.exercises.map((exercise) => exercise.name.toLowerCase()));
    const added = workout.exercises.filter((exercise) => !exercise.id && !known.has(exercise.name.toLowerCase())).map(({ name, restS }): ExerciseRow => {
      const from = exerciseCatalog([]).find((one) => one.name === name);
      return { id: `new:${name}`, user_id: "", name, kind: from?.kind ?? null, bodyweight: isBodyweightKind(from?.kind ?? "wr"), muscle_group: from?.group ?? null, equipment: from?.equipment ?? null, hidden: false, note: null, rest_s: restS } as ExerciseRow;
    });
    const exercises = [...all.exercises, ...added];
    const sets = workout.exercises.flatMap((exercise, i) => exercise.sets.map((set, j): GymSetRow => ({
      id: `${id}:${i}:${j}`, user_id: "", session_id: id, exercise_id: exercise.id ?? exercises.find((one) => one.name.toLowerCase() === exercise.name.toLowerCase())!.id, exercise_position: i + 1, set_no: j + 1, set_type: set.type, done: true, weight_kg: set.kg, reps: set.reps, duration_s: set.seconds, distance_km: set.km,
    })));
    return {
      ...all,
      exercises,
      items: [...all.items.filter((one) => one !== old), item].sort((a, b) => (a.date === b.date ? a.startMin - b.startMin : a.date < b.date ? -1 : 1)),
      setsHistory: [...all.setsHistory.filter(({ sessionId }) => sessionId !== id && sessionId !== old?.sessionId), { sessionId: id, startLocal, title: item.title, templateId, completed: true, note: log.note, sets }].sort(historyOrder),
    };
  }, data);
}
