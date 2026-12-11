import type { IsoDate } from "@/components/controls/calendar-math";
import type { OccStatus } from "@/features/today/status-model";

// Podsumowanie dnia w miesiącu („3/4”): tylko dla dni przeszłych, tylko bloki. Licznik to done + partial,
// mianownik to bloki o rozstrzygniętym stanie (bez planned i running). Brak takich bloków → null.
export function monthSummary(
  day: IsoDate,
  today: IsoDate,
  statuses: OccStatus[],
): { done: number; total: number } | null {
  if (day >= today) return null;
  const rozstrzygniete = statuses.filter((s) => s !== "planned" && s !== "running");
  if (rozstrzygniete.length === 0) return null;
  return {
    done: rozstrzygniete.filter((s) => s === "done" || s === "partial").length,
    total: rozstrzygniete.length,
  };
}
