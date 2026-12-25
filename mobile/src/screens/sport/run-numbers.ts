import { formatKm, formatPace, plPlural, sportStatus } from "@/features/sport/model";
import { shiftPeriod } from "@/features/sport/overview-model";
import { inMonthOf, monthNameOf } from "@/features/sport/stats-model";

import { capital } from "~/screens/today/words";

import { dayWord, paceOf, type Sport } from "./model";

const NONE = "–";

// This month's runs in four numbers; `average` is weighted by distance
export function runNumbers({ clock, visible }: Sport, average: number | null) {
  const { today } = clock;
  const before = shiftPeriod("month", today, -1);
  const done = visible.filter((item) => item.kind === "run" && sportStatus(item, clock) === "done");
  const inMonth = done.filter(({ date }) => date.slice(0, 7) === today.slice(0, 7));
  const kmOf = (runs: typeof done) => `${formatKm(runs.reduce((sum, { distanceKm }) => sum + (distanceKm ?? 0), 0))} km`;
  const timed = inMonth.filter((item) => paceOf(item) !== null);
  const longest = inMonth.filter(({ distanceKm }) => distanceKm).sort((a, b) => b.distanceKm! - a.distanceKm!)[0];
  // A fraction of a kilometer would give a senseless pace
  const fastest = timed.filter(({ distanceKm }) => distanceKm! >= 1).sort((a, b) => paceOf(a)! - paceOf(b)!)[0];
  return [
    { label: capital(inMonthOf(today)), value: kmOf(inMonth), note: `${monthNameOf(before)}: ${kmOf(done.filter(({ date }) => date.slice(0, 7) === before.slice(0, 7)))}` },
    { label: "Średnie tempo", value: average === null ? NONE : `${formatPace(average)} /km`, note: plPlural(timed.length, "bieg", "biegi", "biegów") },
    { label: "Najdłuższy", value: longest ? `${formatKm(longest.distanceKm!)} km` : NONE, note: longest ? dayWord(longest.date, today) : "brak biegów" },
    { label: "Najszybsze tempo", value: fastest ? `${formatPace(paceOf(fastest)!)} /km` : NONE, note: fastest ? dayWord(fastest.date, today) : "brak biegów" },
  ];
}
