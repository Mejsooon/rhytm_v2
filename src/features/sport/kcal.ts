// One formula for Sport and Food. Only what is above rest, rounded to 10.
import { activityKinds, type ActivityKind, type ActivityKindRow } from "./activities";
import { sportStatus, type SportClock, type SportItem } from "./model";

const toTen = (kcal: number) => Math.round(kcal / 10) * 10;

// Run: 1 kcal per kilogram and kilometer, so the time is not needed
export function runKcal(km: number | null, kg: number | null): number | null {
  return km === null || kg === null ? null : toTen(km * kg);
}

// Rest (1 MET) is already part of the basic requirement
export function metKcal(met: number, durationS: number | null, kg: number | null): number | null {
  return durationS === null || kg === null ? null : toTen(((met - 1) * kg * durationS) / 3600);
}

// Intensity from the difficulty 1–10, average without a rating
export function gymMet(difficulty: number | null): number {
  if (difficulty === null) return 5;
  return difficulty <= 4 ? 3.5 : difficulty <= 7 ? 5 : 6;
}

export type Burn = { kcal: number; missing: "time" | "weight" | null };

// How much a workout adds to the day. A plan counts from the planned duration and an average difficulty, a completed
// one from its result (a saved number wins), a missed one adds nothing. `missing`: what is needed to count it.
export function sessionBurn(i: SportItem, c: SportClock, kg: number | null, custom: ActivityKindRow[]): Burn {
  const status = sportStatus(i, c);
  if (status === "missed") return { kcal: 0, missing: null };
  const done = status === "done";
  if (done && i.kcal !== null) return { kcal: i.kcal, missing: null };
  if (kg === null) return { kcal: 0, missing: "weight" };
  if (i.kind === "run") return i.distanceKm === null ? { kcal: 0, missing: "time" } : { kcal: runKcal(i.distanceKm, kg)!, missing: null };

  // Gym keeps its time in the end of the session, other sports in their own field
  const seconds = !done ? i.durationMin * 60 : i.kind === "gym" ? (i.endLocal ? i.durationMin * 60 : null) : i.durationS;
  if (seconds === null) return { kcal: 0, missing: "time" };
  const met = i.kind === "gym" ? gymMet(done ? i.difficulty : null) : kindMet(activityKinds(custom), i.title);
  return { kcal: metKcal(met, seconds, kg)!, missing: null };
}

// The kind of another sport is the title of the entry; an unknown one has an average intensity
export function kindMet(kinds: ActivityKind[], title: string): number {
  return kinds.find((k) => k.name.toLowerCase() === title.trim().toLowerCase())?.met ?? 5;
}
