// A warm-up (W) does not count anywhere (it is only visible in the history). A drop set (D) counts for volume and
// totals (reps, time, distance), but not for 1RM, the heaviest set, best reps or working sets.
import type { Kpi } from "@/components/kpi-row";
import {
  effectiveKg,
  epley1rm,
  firstReps,
  formatDuration,
  formatKg,
  formatRest,
  formatSet,
  formatVolume,
  isBodyweightKind,
  recordSetIds,
  type ExerciseKind,
  type GymSetRow,
  type HistorySession,
} from "./model";

export type ExerciseSession = {
  id: string;
  day: string; // YYYY-MM-DD
  title: string;
  sets: GymSetRow[]; // completed sets without warm-ups
  working: GymSetRow[]; // without drop sets
  rm: number | null; // best estimated 1RM
  best: GymSetRow | null; // the set with that 1RM
  heaviest: { set: GymSetRow; kg: number } | null;
  mostReps: GymSetRow | null;
  mostRepsKg: number; // (effective) weight of this set; on a tie of reps the heavier one wins
  reps: number | null; // most reps in a working set
  totalReps: number; // reps of sets without warm-ups
  volume: number; // kg × reps
  longestS: number | null;
  totalS: number;
  longestKm: number | null;
  totalKm: number;
  record: boolean; // set with a weight record (as in the log); without a weight: a reps record
  note: string | null;
  shown: GymSetRow[]; // for the history: completed sets with warm-ups (R) and drop sets
};

type Sessions = (HistorySession & { title: string; note?: string | null })[];

// A bodyweight exercise without a weight in the profile has no kilograms: it counts by reps like "bw"
export const calcKind = (kind: ExerciseKind, weightKg: number | null): ExerciseKind =>
  kind === "wbw" && weightKg === null ? "bw" : kind;

const maxOf = (numbers: (number | null)[]) => {
  const l = numbers.filter((x): x is number => x !== null);
  return l.length ? Math.max(...l) : null;
};

export function exerciseSessions(
  history: Sessions,
  exerciseId: string,
  kind: ExerciseKind,
  profileWeight: number | null,
): ExerciseSession[] {
  const bw = isBodyweightKind(kind);
  const completed = history.filter((h) => h.completed);
  const recordIds = recordSetIds(completed, exerciseId, bw, profileWeight);
  const result: ExerciseSession[] = [];
  for (const h of completed) {
    const sets = h.sets
      .filter(
        (s) =>
          s.exercise_id === exerciseId &&
          s.done &&
          s.set_type !== "W" &&
          ((s.reps ?? 0) >= 1 || s.duration_s !== null || s.distance_km !== null),
      )
      .sort((a, b) => a.set_no - b.set_no);
    if (sets.length === 0) continue;
    const shown = h.sets
      .filter((s) => s.exercise_id === exerciseId && s.done && ((s.reps ?? 0) >= 1 || s.duration_s !== null || s.distance_km !== null))
      .sort((a, b) => a.set_no - b.set_no);
    const working = sets.filter((s) => s.set_type !== "D");
    let rm: number | null = null;
    let best: GymSetRow | null = null;
    let heaviest: ExerciseSession["heaviest"] = null;
    let mostReps: GymSetRow | null = null;
    let mostRepsKg = -1;
    let volume = 0;
    for (const s of sets) {
      const kg = effectiveKg(s.weight_kg, bw, profileWeight);
      if (kg !== null && s.reps !== null) volume += kg * s.reps;
      if (s.set_type === "D" || (s.reps ?? 0) < 1) continue;
      const reps = s.reps as number;
      if (mostReps === null || reps > (mostReps.reps as number) || (reps === mostReps.reps && (kg ?? -1) > mostRepsKg)) {
        mostReps = s;
        mostRepsKg = kg ?? -1;
      }
      if (kg === null) continue;
      if (heaviest === null || kg > heaviest.kg || (kg === heaviest.kg && reps > (heaviest.set.reps as number)))
        heaviest = { set: s, kg };
      const e = epley1rm(kg, reps);
      if (rm === null || e > rm) {
        rm = e;
        best = s;
      }
    }
    result.push({
      id: h.sessionId,
      day: h.startLocal.slice(0, 10),
      title: h.title,
      sets,
      working,
      rm,
      best,
      heaviest,
      mostReps,
      mostRepsKg,
      reps: mostReps?.reps ?? null,
      totalReps: sets.reduce((a, s) => a + (s.reps ?? 0), 0),
      volume,
      longestS: maxOf(working.map((s) => s.duration_s)),
      totalS: sets.reduce((a, s) => a + (s.duration_s ?? 0), 0),
      longestKm: maxOf(working.map((s) => s.distance_km)),
      totalKm: sets.reduce((a, s) => a + (s.distance_km ?? 0), 0),
      record: h.sets.some((s) => recordIds.has(s.id)),
      note: h.note?.trim() || null,
      shown,
    });
  }
  result.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  // Without kilograms a record is more reps than in all earlier workouts
  if (kind === "bw") {
    let max = 0;
    result.forEach((s, i) => {
      s.record = i > 0 && (s.reps ?? 0) > max;
      max = Math.max(max, s.reps ?? 0);
    });
  }
  return result;
}

export type Range = "3m" | "6m" | "all";

// The day n months ago (31.05 − 3 months = 28.02)
function monthsAgo(day: string, n: number): string {
  const [r, m, d] = day.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(r, m - 1 - n + 1, 0));
  const dayOfMonth = Math.min(d, monthEnd.getUTCDate());
  return `${monthEnd.getUTCFullYear()}-${String(monthEnd.getUTCMonth() + 1).padStart(2, "0")}-${String(dayOfMonth).padStart(2, "0")}`;
}

export function inRange(sessions: ExerciseSession[], today: string, range: Range): ExerciseSession[] {
  if (range === "all") return sessions;
  const from = monthsAgo(today, range === "3m" ? 3 : 6);
  return sessions.filter((s) => s.day > from);
}

export type Metric = {
  key: string;
  label: string;
  unit: string; // header above the large chart number
  u: string; // unit at the large number ("kg", "km", "powt."; none for time)
  value: (s: ExerciseSession) => number | null;
  bare: (v: number) => string; // the number alone, without a unit
  format: (v: number) => string; // with the unit
};

const oneDecimal = (v: number) => v.toFixed(1).replace(".", ",");
const wholeNumber = (v: number) => (Number.isInteger(v) ? String(v) : oneDecimal(v));
const hundredths = (v: number) => formatKg(Math.round(v * 100) / 100);
const km = (v: number) => `${hundredths(v)} km`;
const kgText = (v: number) => `${hundredths(v)} kg`;
const metric = (key: string, label: string, unit: string, u: string, value: Metric["value"], bare: Metric["bare"]): Metric => ({
  key,
  label,
  unit,
  u,
  value,
  bare,
  format: (v) => (u ? `${bare(v)} ${u}` : bare(v)),
});

export function metrics(kind: ExerciseKind): Metric[] {
  if (kind === "dur")
    return [
      metric("longestS", "Najdłuższa seria", "najdłuższa seria", "", (s) => s.longestS, formatDuration),
      metric("totalS", "Łączny czas", "łączny czas ostatniego treningu", "", (s) => s.totalS || null, formatDuration),
    ];
  if (kind === "dist")
    return [
      metric("longestKm", "Najdłuższy dystans", "najdłuższy dystans", "km", (s) => s.longestKm, hundredths),
      metric("totalKm", "Dystans", "dystans ostatniego treningu", "km", (s) => s.totalKm || null, hundredths),
    ];
  if (kind === "bw")
    return [
      metric("reps", "Najwięcej powtórzeń", "najwięcej powtórzeń", "powt.", (s) => s.reps, wholeNumber),
      metric("totalReps", "Powtórzenia", "powtórzenia ostatniego treningu", "powt.", (s) => s.totalReps || null, wholeNumber),
    ];
  return [
    metric("rm", "Szac. 1RM", "szacowany 1RM", "kg", (s) => s.rm, oneDecimal),
    metric("heaviest", "Najcięższa seria", "najcięższa seria", "kg", (s) => s.heaviest?.kg ?? null, hundredths),
    metric("volume", "Objętość", "objętość ostatniego treningu", "kg", (s) => s.volume || null, formatVolume),
  ];
}

export type ExerciseRecord = { label: string; value: string; day: string; fresh: boolean };

// Best results with the date they were first reached; "nowy" = from the last workout
export function exerciseRecords(sessions: ExerciseSession[], kind: ExerciseKind): ExerciseRecord[] {
  const lastId = sessions.at(-1)?.id;
  // `tieBreak`: at an equal value the larger number wins, and when that is equal too, the later workout
  const record = (label: string, value: (s: ExerciseSession) => number | null, describe: (s: ExerciseSession, v: number) => string, tieBreak?: (s: ExerciseSession) => number): ExerciseRecord[] => {
    let s: ExerciseSession | null = null;
    let max = 0;
    for (const x of sessions) {
      const v = value(x);
      if (v !== null && (v > max || (tieBreak && v === max && s && tieBreak(x) >= tieBreak(s)))) {
        s = x;
        max = v;
      }
    }
    return s ? [{ label, value: describe(s, max), day: s.day, fresh: s.id === lastId && sessions.length > 1 }] : [];
  };
  const bw = isBodyweightKind(kind);
  const setText = (s: GymSetRow) => `${formatKg(s.weight_kg, bw)} × ${s.reps}`;
  if (kind === "bw")
    return [
      ...record("Najwięcej powtórzeń", (s) => s.reps, (_, v) => `${v} powt.`, () => 0),
      ...record("Powtórzenia w treningu", (s) => s.totalReps, (_, v) => `${v} powt.`),
    ];
  if (kind === "dur")
    return [
      ...record("Najdłuższa seria", (s) => s.longestS, (_, v) => formatDuration(v)),
      ...record("Łączny czas treningu", (s) => s.totalS, (_, v) => formatDuration(v)),
    ];
  if (kind === "dist")
    return [
      ...record("Najdłuższy dystans", (s) => s.longestKm, (_, v) => km(v)),
      ...record("Najdłuższy czas", (s) => s.longestS, (_, v) => formatDuration(v)),
      ...record("Dystans w treningu", (s) => s.totalKm, (_, v) => km(v)),
    ];
  return [
    ...record("Szacowany 1RM", (s) => s.rm, (_, v) => kgText(v)),
    ...record("Najcięższa seria", (s) => s.heaviest?.kg ?? null, (s) => setText((s.heaviest as NonNullable<ExerciseSession["heaviest"]>).set)),
    ...record("Najwięcej powtórzeń", (s) => s.mostReps?.reps ?? null, (s) => setText(s.mostReps as GymSetRow), (s) => s.mostRepsKg),
    ...record("Objętość treningu", (s) => s.volume, (_, v) => `${formatVolume(v)} kg`),
  ];
}

export function bestSet(sessions: ExerciseSession[], kind: ExerciseKind): string | null {
  const timeText = (s: number) => (s < 3600 ? formatRest(s) : formatDuration(s));
  if (kind === "dur") {
    const s = maxOf(sessions.map((x) => x.longestS));
    return s === null ? null : timeText(s);
  }
  if (kind === "dist") {
    const sets = sessions.flatMap((x) => x.working).filter((s) => s.distance_km !== null);
    const s = sets.sort((a, b) => b.distance_km! - a.distance_km! || (a.duration_s ?? Infinity) - (b.duration_s ?? Infinity))[0];
    return s ? `${km(s.distance_km!)}${s.duration_s === null ? "" : ` · ${timeText(s.duration_s)}`}` : null;
  }
  const heaviest = sessions.flatMap((x) => x.heaviest ?? []).sort((a, b) => b.kg - a.kg || b.set.reps! - a.set.reps!)[0];
  if (kind !== "bw" && heaviest?.set.weight_kg) return `${kind === "wbw" ? "+" : ""}${kgText(heaviest.set.weight_kg)} × ${heaviest.set.reps}`;
  const bestReps = maxOf(sessions.map((x) => x.reps));
  return bestReps === null ? null : `${bestReps} powt.`;
}

// Target for the last set: +1 rep, and at the top of the range +2.5 kg with its bottom. Without a range or weight
// (bodyweight alone) always +1. Time and distance: no target.
export function nextGoal(
  last: ExerciseSession | undefined,
  repsText: string | null,
  kind: ExerciseKind,
): { goal: string; last: string; change: string } | null {
  if (kind === "dur" || kind === "dist" || !last) return null;
  const s = last.working.filter((x) => (x.reps ?? 0) >= 1).at(-1);
  if (!s) return null;
  const reps = s.reps as number;
  const bw = isBodyweightKind(kind);
  const describe = (kg: number | null, r: number) =>
    kind === "bw" ? `${r} powt.` : kg === null ? (bw ? `mc × ${r}` : `${r} powt.`) : `${formatKg(kg, bw)} × ${r}`;
  const low = firstReps(repsText ?? "");
  const high = Number((repsText ?? "").match(/\d+/g)?.at(-1) ?? NaN);
  const withWeight = kind !== "bw" && s.weight_kg !== null && s.weight_kg > 0;
  const addWeight = withWeight && low !== null && reps >= high;
  return {
    goal: addWeight ? describe((s.weight_kg as number) + 2.5, low) : describe(s.weight_kg, reps + 1),
    last: describe(s.weight_kg, reps),
    change: addWeight ? "+2,5 kg" : "+1 powtórzenie",
  };
}


const dm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
// Genitive, as in "od sierpnia"
const monthSince = (d: string) =>
  new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", timeZone: "UTC" })
    .formatToParts(new Date(`${d}T00:00:00Z`))
    .find((p) => p.type === "month")?.value ?? "";

const longDay = (d: string) => new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

// Always four tiles. `kind` decides about the numbers (without weight only reps), `setKind` about the text of a set
export function exerciseKpis(sessions: ExerciseSession[], kind: ExerciseKind, setKind: ExerciseKind): Kpi[] {
  const last = sessions.at(-1);
  if (!last) return [];
  const prev = sessions.length > 1 ? sessions[sessions.length - 2] : undefined;
  const first = sessions[0];

  const change = (cur: number | null, was: number | null | undefined, toText: (v: number) => string, as: "abs" | "pct"): Kpi["tri"] => {
    if (!prev || cur === null || was === null || was === undefined || (as === "pct" && was <= 0)) return undefined;
    const amount = as === "pct" ? `${Math.round((Math.abs(cur - was) / was) * 100)}%` : toText(Math.abs(cur - was));
    // Direction from the difference rounded as on the screen: no "+0,0" and "+0%"
    const zero = toText(cur) === toText(was) || amount === (as === "pct" ? "0%" : toText(0));
    const dir = zero ? "eq" : cur > was ? "up" : "dn";
    return {
      dir,
      h: dir === "eq" ? `Tyle samo co ${dm(prev.day)}` : `${dir === "up" ? "+" : ""}${amount} ${dir === "up" ? "więcej" : "mniej"} niż ${dm(prev.day)}`,
      d: `${dm(prev.day)}: ${toText(was)}, ${dm(last.day)}: ${toText(cur)}.`,
    };
  };
  const previously = (v: number | null | undefined, toText: (x: number) => string) => (prev && v != null ? `poprzednio ${toText(v)}` : "pierwszy trening");
  type Value = (s: ExerciseSession) => number | null | undefined;
  // From the first to the last workout that has the value
  const progress = (valueOf: Value, bare: (v: number) => string, unit = ""): Kpi => {
    const withValue = sessions.flatMap((s) => {
      const value = valueOf(s);
      return value == null ? [] : [{ day: s.day, value }];
    });
    if (withValue.length < 2) return { name: "Postęp", value: "—", text: sessions.length < 2 ? "po drugim treningu" : "za mało danych do porównania" };
    const from = withValue[0];
    const to = withValue[withValue.length - 1].value;
    const difference = Math.round((to - from.value) * 100) / 100;
    const zero = bare(Math.abs(difference)) === bare(0);
    const u = unit && ` ${unit}`;
    return {
      name: `Postęp od ${monthSince(from.day)}`,
      value: `${zero ? bare(0) : `${difference > 0 ? "+" : "−"}${bare(Math.abs(difference))}`}${u}`,
      text: zero ? `nadal ${bare(to)}${u} w serii` : `z ${bare(from.value)} na ${bare(to)}${u} w serii`,
    };
  };
  // The best of all workouts (the latest one on a tie); the badge only when it comes from the last workout
  const best = (valueOf: Value) =>
    sessions.reduce<ExerciseSession | null>((a, s) => (valueOf(s) != null && (a === null || valueOf(s)! >= valueOf(a)!) ? s : a), null);
  const bestKpi = (name: string, valueOf: Value, toText: (v: number) => string, text?: string): Kpi => {
    const session = best(valueOf);
    if (!session) return { name, value: "—", text: text ?? "brak wyniku" };
    return {
      name,
      value: toText(valueOf(session)!),
      text: text ?? longDay(session.day),
      tri: session === last ? change(valueOf(last)!, prev && valueOf(prev), toText, "abs") : undefined,
    };
  };
  const count: Kpi = { name: "Treningi z tym ćwiczeniem", value: String(sessions.length), text: `od ${monthSince(first.day)}` };

  if (kind === "bw") {
    const reps = (v: number) => `${v} powt.`;
    return [
      bestKpi("Najwięcej powtórzeń", (s) => s.reps, reps),
      { name: "Powtórzenia ostatnio", value: reps(last.totalReps), text: previously(prev?.totalReps, reps), tri: change(last.totalReps, prev?.totalReps, reps, "abs") },
      progress((s) => s.reps, String, "powt."),
      count,
    ];
  }
  if (kind === "dur")
    return [
      bestKpi("Najdłuższa seria", (s) => s.longestS, formatDuration),
      { name: "Łączny czas ostatnio", value: formatDuration(last.totalS), text: previously(prev?.totalS, formatDuration), tri: change(last.totalS, prev?.totalS, formatDuration, "abs") },
      progress((s) => s.longestS, formatDuration),
      count,
    ];
  if (kind === "dist")
    return [
      bestKpi("Najdłuższy dystans", (s) => s.longestKm, km),
      { name: "Dystans ostatnio", value: `${hundredths(last.totalKm)} km`, text: previously(prev?.totalKm, km), tri: change(last.totalKm, prev?.totalKm, km, "abs") },
      progress((s) => s.longestKm, hundredths, "km"),
      count,
    ];
  const heaviest = best((s) => s.heaviest?.kg);
  const heaviestSet = heaviest?.heaviest?.set;
  const volume = (v: number) => `${formatVolume(v)} kg`;
  return [
    bestKpi("Szacowany rekord", (s) => s.rm, (v) => `${oneDecimal(v)} kg`, "na jedno powtórzenie"),
    {
      name: "Najlepsza seria",
      value: !heaviestSet
        ? "—"
        : heaviestSet.weight_kg
          ? `${setKind === "wbw" ? "+" : ""}${kgText(heaviestSet.weight_kg)} × ${heaviestSet.reps}`
          : (formatSet(heaviestSet, setKind) ?? "—"),
      text: heaviest ? longDay(heaviest.day) : "brak wyniku",
    },
    { name: "Łączny ciężar ostatnio", value: volume(last.volume), text: previously(prev?.volume, volume), tri: change(last.volume, prev?.volume, volume, "pct") },
    progress((s) => s.heaviest?.kg, hundredths, "kg"),
  ];
}
