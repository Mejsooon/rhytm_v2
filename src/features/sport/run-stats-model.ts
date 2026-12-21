// Pure functions. The month and 8 weeks count from today, records from the whole history.
import type { Kpi } from "@/components/kpi-row";
import { addDays } from "@/features/calendar/view-range";
import type { SportProfile } from "./load-sport";
import { formatDuration, formatKm, formatPace, sportStatus, type RunKind, type SportClock, type SportItem, type SportStatus } from "./model";
import { shiftPeriod, weekStartOf } from "./overview-model";
import { growth, inMonthOf, locative, monthNameOf } from "./stats-model";
import { formatNumber, weekModel, type WeekGap } from "./week-model";

const KIND_LABEL: Record<RunKind | "other", string> = {
  easy: "Spokojne",
  long: "Długie",
  intervals: "Interwały",
  tempo: "Tempo",
  race: "Zawody",
  other: "Inne",
};
// Easy runs leave out intervals, threshold runs and races
const HARD_KINDS: (RunKind | null)[] = ["intervals", "tempo", "race"];

const r1 = (n: number) => Math.round(n * 10) / 10;
const isPlanned = (s: SportStatus) => s === "planned" || s === "live" || s === "toConfirm";
const hasPace = (i: SportItem) => !!i.distanceKm && !!i.durationS;
const pace = (i: SportItem) => i.durationS! / i.distanceKm!;
// The best pace (record, badge, highlighted point) counts runs from 1 km: a fraction of a kilometer would give
// a senseless pace
const countsForBestPace = (i: SportItem) => hasPace(i) && i.distanceKm! >= 1;
const shortDate = (d: string, year: string) => `${Number(d.slice(8, 10))}.${d.slice(5, 7)}${d.slice(0, 4) === year ? "" : `.${d.slice(0, 4)}`}`;
const capitalize = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

export function runStats(items: SportItem[], p: SportProfile, c: SportClock, easyOnly: boolean) {
  const runs = items.filter((i) => i.kind === "run");
  const status = new Map(runs.map((i) => [i.key, sportStatus(i, c)]));
  const doneRuns = runs.filter((i) => status.get(i.key) === "done");
  const year = c.today.slice(0, 4);
  const month = c.today.slice(0, 7);
  const previousMonth = shiftPeriod("month", c.today, -1).slice(0, 7);
  const kmOf = (list: SportItem[]) => r1(list.reduce((a, i) => a + (i.distanceKm ?? 0), 0));

  // 8 weeks (the last = current): done and planned apart
  const weekFrom = weekStartOf(c.today, p.weekStart);
  const weeks = Array.from({ length: 8 }, (_, w) => {
    const start = addDays(weekFrom, 7 * (w - 7));
    const inWeek = runs.filter((i) => i.date >= start && i.date <= addDays(start, 6));
    return {
      label: w === 7 ? "ten tydz." : `${Number(start.slice(8, 10))}.${start.slice(5, 7)}`,
      km: kmOf(inWeek.filter((i) => status.get(i.key) === "done")),
      plannedKm: kmOf(inWeek.filter((i) => isPlanned(status.get(i.key)!))),
      current: w === 7,
    };
  });
  const week = weeks[7];

  const inMonth = runs.filter((i) => i.date.slice(0, 7) === month);
  const doneInMonth = inMonth.filter((i) => status.get(i.key) === "done");
  const withPace = doneInMonth.filter(hasPace);
  const monthKm = kmOf(doneInMonth);
  const previousKm = kmOf(doneRuns.filter((i) => i.date.slice(0, 7) === previousMonth));

  // Points ascend by date, "Spokojne" narrows the points and the average; the average is weighted by distance
  const points = withPace
    .filter((i) => !easyOnly || !HARD_KINDS.includes(i.runKind))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startMin - b.startMin))
    .map((item) => ({ item, paceS: pace(item), best: false }));
  const fastestIndex = points.reduce<number>((best, x, k) => (countsForBestPace(x.item) && (best < 0 || x.paceS < points[best].paceS) ? k : best), -1);
  if (fastestIndex >= 0) points[fastestIndex].best = true;
  const totalKm = points.reduce((a, x) => a + x.item.distanceKm!, 0);
  const avgS = points.length > 0 ? points.reduce((a, x) => a + x.item.durationS!, 0) / totalKm : null;

  const longestInMonth = [...doneInMonth].filter((i) => i.distanceKm).sort((a, b) => b.distanceKm! - a.distanceKm!)[0];
  const goalKm = p.kmGoalOn && p.weeklyKmGoal > 0 ? p.weeklyKmGoal : null;
  const where = inMonthOf(c.today);
  const whereBefore = inMonthOf(`${previousMonth}-01`);
  const kpis: Kpi[] = [
    {
      name: "Bieg w tym tygodniu", value: `${formatNumber(week.km)}${goalKm ? ` z ${formatNumber(goalKm)}` : ""} km`,
      text: `razem z planem ${formatNumber(week.km + week.plannedKm)} km`,
    },
    {
      name: `Bieg ${where}`, value: `${formatKm(monthKm)} km`, text: `${whereBefore} ${formatKm(previousKm)} km`,
      ...growth(
        previousKm,
        r1(monthKm - previousKm),
        locative(`${previousMonth}-01`),
        `+${formatKm(r1(monthKm - previousKm))} km więcej niż ${whereBefore}`,
        `${capitalize(monthNameOf(`${previousMonth}-01`))}: ${formatKm(previousKm)} km, ${monthNameOf(c.today)}: ${formatKm(monthKm)} km.`,
      ),
    },
    {
      name: "Średnie tempo", value: avgS === null ? "—" : `${formatPace(avgS)} /km`,
      text: avgS === null ? "brak biegów z czasem" : `z ${points.length} ${easyOnly ? (points.length === 1 ? "spokojnego " : "spokojnych ") : ""}${points.length === 1 ? "biegu" : "biegów"}`,
    },
    {
      name: `Najdłuższy bieg ${where}`, value: longestInMonth ? `${formatKm(longestInMonth.distanceKm!)} km` : "—",
      text: longestInMonth ? `${longestInMonth.title}, ${shortDate(longestInMonth.date, year)}` : `${where} jeszcze bez biegów`,
    },
  ];

  const withDistance = doneRuns.filter((i) => i.distanceKm);
  const records: { label: string; value: string; when: string }[] = [];
  const longest = [...withDistance].sort((a, b) => b.distanceKm! - a.distanceKm!)[0];
  if (longest) records.push({ label: "Najdłuższy bieg", value: `${formatKm(longest.distanceKm!)} km`, when: shortDate(longest.date, year) });
  const fastest = [...doneRuns.filter(countsForBestPace)].sort((a, b) => pace(a) - pace(b))[0];
  if (fastest) records.push({ label: "Najszybsze tempo", value: `${formatPace(pace(fastest))} /km`, when: shortDate(fastest.date, year) });
  const weekTotals = new Map<string, number>();
  for (const i of withDistance) {
    const weekOf = weekStartOf(i.date, p.weekStart);
    weekTotals.set(weekOf, (weekTotals.get(weekOf) ?? 0) + i.distanceKm!);
  }
  const [bestFrom, bestKm] = [...weekTotals].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (bestFrom !== undefined) {
    const bestTo = addDays(bestFrom, 6);
    const [a, b] = [shortDate(bestFrom, year), shortDate(bestTo, year)];
    // The same month and year: "9–15.11"
    const rangeText = bestFrom.slice(0, 7) === bestTo.slice(0, 7) ? `${Number(bestFrom.slice(8, 10))}–${b}` : `${a}–${b}`;
    records.push({ label: "Najwięcej w tygodniu", value: `${formatKm(r1(bestKm))} km`, when: rangeText });
  }
  const tenKm = [...doneRuns.filter((i) => i.distanceKm && i.durationS && i.distanceKm >= 9.8 && i.distanceKm <= 10.4)].sort((a, b) => a.durationS! - b.durationS!)[0];
  if (tenKm) records.push({ label: "Najszybsze 10 km", value: formatDuration(tenKm.durationS!), when: shortDate(tenKm.date, year) });

  // Rows with the record badge: the run with the longest distance and the one with the best pace (a single run beat
  // nothing)
  const recordKeys = doneRuns.length > 1 ? [longest?.key, fastest?.key].filter((k): k is string => !!k) : [];

  const kmByKind = new Map<string, number>();
  for (const i of doneInMonth.filter((x) => x.distanceKm)) {
    const label = KIND_LABEL[i.runKind ?? "other"];
    kmByKind.set(label, (kmByKind.get(label) ?? 0) + i.distanceKm!);
  }
  const kinds = [...kmByKind].map(([label, km]) => ({ label, km: r1(km) })).sort((a, b) => b.km - a.km);

  // Without a future plan
  const rows = inMonth
    .filter((i) => status.get(i.key) !== "planned")
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.startMin - a.startMin));

  // The gap only when it concerns a run
  const next = runs.filter((i) => status.get(i.key) === "planned").sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startMin - b.startMin))[0] ?? null;
  const weekGap = weekModel(items, p, c).gap;
  const gap: WeekGap | null = weekGap && (weekGap.action.kind === "extend" || weekGap.action.what === "run") ? weekGap : null;

  return { kpis, weeks, pace: { points, avgS }, rows, records, kinds, next, gap, recordKeys };
}
