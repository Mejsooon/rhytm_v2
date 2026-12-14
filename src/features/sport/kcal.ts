// Kcal treningu: jeden wzór dla Sportu i Odżywiania. Tylko to, co ponad spoczynek, zaokrąglone do 10.
import { activityKinds, type ActivityKind, type ActivityKindRow } from "./activities";
import { sportStatus, type SportClock, type SportItem } from "./model";

const do10 = (kcal: number) => Math.round(kcal / 10) * 10;

// Bieg: 1 kcal na kilogram i kilometr, więc czas nie jest potrzebny
export function runKcal(km: number | null, kg: number | null): number | null {
  return km === null || kg === null ? null : do10(km * kg);
}

// Sport z intensywnością MET: spoczynek (1 MET) jest już w podstawowym zapotrzebowaniu
export function metKcal(met: number, durationS: number | null, kg: number | null): number | null {
  return durationS === null || kg === null ? null : do10(((met - 1) * kg * durationS) / 3600);
}

// Siłownia: intensywność z trudności 1–10, bez oceny średnia
export function gymMet(difficulty: number | null): number {
  if (difficulty === null) return 5;
  return difficulty <= 4 ? 3.5 : difficulty <= 7 ? 5 : 6;
}

export type Burn = { kcal: number; missing: "time" | "weight" | null };

// Ile trening dokłada do dnia. Plan liczy się z planowanej długości i średniej trudności, zrobiony z wyniku
// (zapisana liczba wygrywa), niezrobiony wcale. `missing`: czego brakuje, żeby policzyć.
export function sessionBurn(i: SportItem, c: SportClock, kg: number | null, custom: ActivityKindRow[]): Burn {
  const status = sportStatus(i, c);
  if (status === "missed") return { kcal: 0, missing: null };
  const zrobiony = status === "done";
  if (zrobiony && i.kcal !== null) return { kcal: i.kcal, missing: null };
  if (kg === null) return { kcal: 0, missing: "weight" };
  if (i.kind === "run") return i.distanceKm === null ? { kcal: 0, missing: "time" } : { kcal: runKcal(i.distanceKm, kg)!, missing: null };

  // Siłownia trzyma czas w końcu sesji, inne sporty we własnym polu
  const czas = !zrobiony ? i.durationMin * 60 : i.kind === "gym" ? (i.endLocal ? i.durationMin * 60 : null) : i.durationS;
  if (czas === null) return { kcal: 0, missing: "time" };
  const met = i.kind === "gym" ? gymMet(zrobiony ? i.difficulty : null) : kindMet(activityKinds(custom), i.title);
  return { kcal: metKcal(met, czas, kg)!, missing: null };
}

// Rodzaj innego sportu jest tytułem wpisu; nieznany ma średnią intensywność
export function kindMet(kinds: ActivityKind[], title: string): number {
  return kinds.find((k) => k.name.toLowerCase() === title.trim().toLowerCase())?.met ?? 5;
}
