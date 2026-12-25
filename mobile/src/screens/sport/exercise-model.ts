import type { IsoDate } from "@/components/controls/calendar-math";
import type { PhoneSport } from "@/features/phone/contract";
import { type ExerciseSession, exerciseSessions, inRange, nextGoal, type Range } from "@/features/sport/exercise-stats";
import { type CatalogItem, exerciseCatalog, MUSCLE_GROUPS } from "@/features/sport/library";
import { DEFAULT_REST_S, type ExerciseKind, formatPace, formatVolume, type GymSetRow, isBodyweightKind, sportStatus } from "@/features/sport/model";
import { dm } from "@/features/travel/model";

import { joined } from "~/screens/today/words";

import { loadText, timer } from "./gym-model";
import { dayWord, type Sport } from "./model";

// Without Polish letters, because a phone keyboard makes them slow to type
export const plain = (text: string) => text.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ł", "l");

// ——— The list ———
export type ExerciseFilter = "all" | "own" | "hidden" | (typeof MUSCLE_GROUPS)[number];
export const EXERCISE_FILTERS: [ExerciseFilter, string][] = [["all", "Wszystkie"], ["own", "Własne"], ...MUSCLE_GROUPS.filter((group) => group !== "Inne").map((group): [ExerciseFilter, string] => [group, group])];
// A new exercise goes to the part that is being looked at
export const groupFor = (filter: ExerciseFilter) => (filter === "all" || filter === "own" || filter === "hidden" ? "Klatka" : filter);

// `text`: what to say when nothing was found and it cannot be added
export function findExercises(all: CatalogItem[], text: string, filter: ExerciseFilter): { found: CatalogItem[]; canAdd: boolean; none: string } {
  const query = plain(text);
  const found = all.filter(
    (one) => one.hidden === (filter === "hidden") && (filter === "all" || filter === "hidden" || (filter === "own" ? one.own : one.group === filter)) && plain([one.name, one.group, one.equipment].join(" ")).includes(query),
  );
  const canAdd = filter !== "hidden" && query !== "" && !all.some(({ name }) => plain(name) === query);
  const isHidden = query !== "" && all.some(({ name, hidden }) => hidden && plain(name).includes(query));
  const none = filter === "hidden" ? "Nie ma ukrytych ćwiczeń." : query === "" ? "Nie ma jeszcze ćwiczeń w tej grupie." : isHidden ? "To ćwiczenie jest ukryte albo w innej partii." : "To ćwiczenie jest w innej partii.";
  return { found, canAdd, none };
}
export const isNameTaken = (exercises: CatalogItem[], name: string) => exercises.some((one) => plain(one.name) === plain(name));

export const exerciseMeta = ({ group, equipment, own }: CatalogItem, isLong = false) => joined(group, equipment ? equipment.toLowerCase() : isLong && "bez sprzętu", own && "własne");
// A built-in one has no id until it is used
export const exerciseKey = ({ id, name }: Pick<CatalogItem, "id" | "name">) => id ?? name;
// `from`: the name of the screen it leads back to
export const exerciseRoute = (exercise: Pick<CatalogItem, "id" | "name">, from: string) => ({ pathname: "/moduly/sport/cwiczenia/[id]", params: { id: exerciseKey(exercise), from } }) as const;
export const findExercise = (data: PhoneSport, key: string): CatalogItem | undefined => {
  const all = exerciseCatalog(data.exercises);
  return all.find(({ id }) => id === key) ?? all.find(({ name }) => name.toLowerCase() === key.toLowerCase());
};
export const restOf = ({ restS }: Pick<CatalogItem, "restS">) => restS ?? DEFAULT_REST_S;

// The sets of an exercise also in workouts that were not finished: they lock the way it is measured
export const hasSets = (data: PhoneSport, id: string | null) => id !== null && data.setsHistory.some(({ sets }) => sets.some((set) => set.exercise_id === id && set.done));
export const isUsed = (data: PhoneSport, id: string | null) => id !== null && (data.setsHistory.some(({ sets }) => sets.some((set) => set.exercise_id === id)) || data.templates.some(({ items }) => items.some((item) => item.exercise_id === id)));

// ——— One set in words ———
export function setText(set: GymSetRow, kind: ExerciseKind): string {
  if (kind === "dur") return timer(set.duration_s ?? 0);
  if (kind === "dist") return joined(`${loadText(set.distance_km ?? 0)} km`, set.duration_s !== null && timer(set.duration_s));
  return kind !== "bw" && set.weight_kg ? `${kind === "wbw" ? "+" : ""}${loadText(set.weight_kg)} kg × ${set.reps}` : `${set.reps} powt.`;
}
// Better first: the longest one, or the heaviest and then the one with more repetitions
const rank = (set: GymSetRow, kind: ExerciseKind): [number, number] =>
  kind === "dur" ? [set.duration_s ?? 0, 0] : kind === "dist" ? [set.distance_km ?? 0, -(set.duration_s ?? Infinity)] : [kind === "bw" ? 0 : (set.weight_kg ?? 0), set.reps ?? 0];
const isBetter = (one: GymSetRow, other: GymSetRow, kind: ExerciseKind) => {
  const [a, b] = [rank(one, kind), rank(other, kind)];
  return a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
};
const bestOf = (sets: GymSetRow[], kind: ExerciseKind) => sets.reduce<GymSetRow | null>((best, set) => (!best || isBetter(set, best, kind) ? set : best), null);

// The best set of every exercise, for the list
export function bestSets(data: PhoneSport): Map<string, string> {
  const kinds = new Map(exerciseCatalog(data.exercises).flatMap(({ id, kind }) => (id ? [[id, kind] as const] : [])));
  const best = new Map<string, GymSetRow>();
  for (const { completed, sets } of data.setsHistory) {
    if (!completed) continue;
    for (const set of sets) {
      const kind = kinds.get(set.exercise_id);
      if (!kind || !counts(set) || set.set_type === "W" || set.set_type === "D") continue;
      const known = best.get(set.exercise_id);
      if (!known || isBetter(set, known, kind)) best.set(set.exercise_id, set);
    }
  }
  return new Map([...best].map(([id, set]) => [id, setText(set, kinds.get(id)!)]));
}
const counts = (set: GymSetRow) => set.done && ((set.reps ?? 0) >= 1 || set.duration_s !== null || set.distance_km !== null);

// ——— Progress ———
export type MeasureKey = "rm" | "kg" | "volume" | "longest" | "total" | "km" | "pace" | "reps";
type Measure = { key: MeasureKey; label: string; caption: string; record: string; isLessBetter?: boolean; value: (session: ExerciseSession) => number | null; format: (value: number) => string };
const kg = (value: number) => `${loadText(Math.round(value * 10) / 10)} kg`;
const paceOf = ({ working }: ExerciseSession) => {
  const paces = working.flatMap(({ distance_km, duration_s }) => (distance_km && duration_s ? [duration_s / distance_km] : []));
  return paces.length > 0 ? Math.min(...paces) : null;
};
const REPS: Measure = { key: "reps", label: "Powtórzenia", caption: "najwięcej powtórzeń w serii", record: "Najwięcej powtórzeń", value: ({ reps }) => reps, format: (value) => `${value} powt.` };
const WEIGHTS: Measure[] = [
  { key: "rm", label: "1RM", caption: "szacowany ciężar na jedno powtórzenie", record: "Szacowany 1RM", value: ({ rm }) => rm, format: kg },
  { key: "kg", label: "Ciężar", caption: "najcięższa seria", record: "Najcięższa seria", value: ({ heaviest }) => heaviest?.kg ?? null, format: (value) => `${loadText(value)} kg` },
  { key: "volume", label: "Objętość", caption: "objętość w treningu", record: "Objętość treningu", value: ({ volume }) => volume || null, format: (value) => `${formatVolume(value)} kg` },
];
const TIMES: Measure[] = [
  { key: "longest", label: "Najdłużej", caption: "najdłuższa seria", record: "Najdłuższa seria", value: ({ longestS }) => longestS, format: timer },
  { key: "total", label: "Łącznie", caption: "łącznie w treningu", record: "Łącznie w treningu", value: ({ totalS }) => totalS || null, format: timer },
];
const DISTANCES: Measure[] = [
  { key: "km", label: "Dystans", caption: "najdłuższy dystans", record: "Najdłuższy dystans", value: ({ longestKm }) => longestKm, format: (value) => `${loadText(value)} km` },
  { key: "pace", label: "Tempo", caption: "tempo ostatniego treningu", record: "Najszybsze tempo", isLessBetter: true, value: paceOf, format: (value) => `${formatPace(value)} /km` },
];

// `withBody`: the weight of the body added to every set
export function exerciseStats(exercise: CatalogItem, data: PhoneSport, withBody: boolean) {
  const { kind, id } = exercise;
  const weightKg = withBody && isBodyweightKind(kind) ? data.profile.weightKg : null;
  const sessionsOf = (as: ExerciseKind) => (id ? exerciseSessions(data.setsHistory, id, as, weightKg) : []);
  // Without the body only the added weight counts, and without that one the repetitions
  const alone = kind === "wbw" ? (sessionsOf("wr").some(({ heaviest }) => heaviest?.kg) ? "wr" : "bw") : kind;
  const as: ExerciseKind = weightKg !== null ? "wbw" : alone;
  const sessions = sessionsOf(as);
  const measures = as === "dur" ? TIMES : as === "dist" ? DISTANCES : as === "bw" ? [REPS] : WEIGHTS;
  const forRecords = measures === WEIGHTS ? [WEIGHTS[0], WEIGHTS[1], REPS, WEIGHTS[2]] : measures;
  const records = forRecords.flatMap(({ record, value, format, isLessBetter }) => {
    let best: { value: number; day: IsoDate } | null = null;
    for (const session of sessions) {
      const now = value(session);
      if (now !== null && (!best || (isLessBetter ? now < best.value : now > best.value))) best = { value: now, day: session.day };
    }
    return best ? [{ label: record, value: format(best.value), day: best.day }] : [];
  });
  const sets = sessions.map((session) => ({ session, best: bestOf(session.working.length > 0 ? session.working : session.sets, kind)! }));
  const top = sets.reduce<(typeof sets)[number] | null>((best, one) => (!best || isBetter(one.best, best.best, kind) ? one : best), null);
  const history = sets
    .map(({ session, best }) => ({
      id: session.id,
      day: session.day,
      text: setText(best, kind),
      detail:
        as === "dur" ? `łącznie ${timer(session.totalS)}` : as === "dist" ? (paceOf(session) === null ? "" : `${formatPace(paceOf(session)!)} /km`) : as === "bw" ? "najlepsza seria" : joined(session.rm !== null && `1RM ${kg(session.rm)}`, `objętość ${formatVolume(session.volume)} kg`),
      isRecord: sessions.length > 1 && session.id === top?.session.id,
    }))
    .reverse();
  return { sessions, measures, records, history, hasWeights: measures === WEIGHTS };
}
export type ExerciseStats = ReturnType<typeof exerciseStats>;

// An older workout is better than an empty chart
export function chartOf({ sessions, measures }: ExerciseStats, chosen: MeasureKey | null, range: Range, today: IsoDate) {
  const measure = measures.find(({ key }) => key === chosen) ?? measures[0];
  const ranged = inRange(sessions, today, range);
  const shown = ranged.length > 0 ? ranged : sessions.slice(-1);
  const points = shown.flatMap((session) => {
    const value = measure.value(session);
    return value === null ? [] : [{ id: session.id, day: session.day, value }];
  });
  const [first, last] = [points[0], points.at(-1)];
  let change = "";
  if (points.length > 1) {
    const difference = last!.value - first.value;
    const size = Math.abs(difference);
    const amount = measure.key === "longest" || measure.key === "total" ? (size >= 60 ? timer(size) : `${Math.round(size)} s`) : measure.format(size);
    change = (measure.isLessBetter ? Math.round(size) === 0 : measure.format(size) === measure.format(0)) ? "bez zmian" : measure.isLessBetter ? `o ${Math.round(size)} s ${difference > 0 ? "wolniej" : "szybciej"}` : `${difference < 0 ? "−" : "+"}${amount} od ${shortDay(first.day, today)}`;
  }
  return { measure, points, change, shown: new Set(shown.map(({ id }) => id)) };
}

// "20.08", and with the year when it is another one
export const shortDay = (day: IsoDate, today: IsoDate) => (day.slice(0, 4) === today.slice(0, 4) ? dm(day) : `${dm(day)}.${day.slice(2, 4)}`);

// The planned workout with this exercise and what to reach in it
export function nextWith({ id, kind }: CatalogItem, data: PhoneSport, sport: Sport, sessions: ExerciseSession[]) {
  const templates = new Map(data.templates.flatMap(({ id: template, items }) => {
    const item = items.find(({ exercise_id }) => exercise_id === id);
    return item ? [[template, item.reps_text] as const] : [];
  }));
  const item = sport.visible.find((one) => one.templateId !== null && templates.has(one.templateId) && one.date >= sport.clock.today && sportStatus(one, sport.clock) === "planned");
  const last = sessions.at(-1);
  if (!item || !last) return null;
  const lastSet = last.working.at(-1);
  const goal = lastSet && nextGoal(last, templates.get(item.templateId!) ?? null, isBodyweightKind(kind) ? (kind === "wbw" && lastSet.weight_kg ? "wr" : "bw") : kind)?.goal;
  const goalText = goal && `Cel w ostatniej serii: ${kind === "wbw" && goal.includes("×") ? "+" : ""}${goal.replace(" ×", " kg ×")}`;
  return { item, title: `${item.title}, ${dayWord(item.date, sport.clock.today)}`, detail: goalText || (lastSet ? `Ostatnio ${setText(lastSet, kind)}` : "") };
}
