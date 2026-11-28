// Wspólne dla przeglądu i kalendarza Sportu na telefonie: kolor, kafelek ikony i wynik aktywności.
import { Activity, CircleDot, Dumbbell } from "lucide-react";

import type { SessionSets, SportProfile } from "../load-sport";
import { formatDuration, formatKm, formatVolume, sessionVolume, type ExerciseRow, type SportItem } from "../model";
import { BIEG, SILA } from "../month-calendar";

export const INNE = "#7c3aed";
export const DNI = ["", "pon", "wt", "śr", "czw", "pt", "sob", "nd"];
export const godzina = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const kolor = (i: SportItem) => (i.kind === "run" ? BIEG : i.kind === "gym" ? SILA : (i.color ?? INNE));

export function Ikona({ item }: { item: SportItem }) {
  const Znak = item.kind === "run" ? Activity : item.kind === "gym" ? Dumbbell : CircleDot;
  const k = kolor(item);
  return (
    <span aria-hidden="true" className="grid size-10 flex-none place-items-center rounded-[10px]" style={{ background: `${k}1f`, color: k }}>
      <Znak size={18} />
    </span>
  );
}

// Liczba po prawej stronie wiersza: dystans, objętość siłowni albo czas
export function wynik(i: SportItem, dane: { exercises: ExerciseRow[]; setsHistory: SessionSets[]; profile: SportProfile }): string {
  if (i.distanceKm !== null) return `${formatKm(i.distanceKm)} km`;
  if (i.kind === "gym") {
    const serie = dane.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets ?? [];
    if (i.planned || serie.length === 0) return "—";
    const zMasaCiala = new Set(dane.exercises.filter((e) => e.bodyweight).map((e) => e.id));
    return `${formatVolume(sessionVolume(serie, zMasaCiala, dane.profile.weightKg))} kg`;
  }
  return i.durationS !== null ? formatDuration(i.durationS) : "—";
}
