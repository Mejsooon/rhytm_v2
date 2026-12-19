import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { SportData } from "@/features/sport/load-sport";
import { formatDuration, formatKm, formatPace, plPlural, sportStatus, SPORT_STATUS_LABEL, type SportItem } from "@/features/sport/model";
import { itemsInRange, periodRange, shiftPeriod, stats } from "@/features/sport/overview-model";
import { formatNumber, shortDay, weekModel } from "@/features/sport/week-model";
import { clean, day, listed, sourceContext, time, type Budget, type SourceContext } from "./facts";

type Range = { from: IsoDate; to: IsoDate };
const label = (r: Range) => `${day(r.from)}–${day(r.to)}`;
const runsText = (n: number) => plPlural(n, "bieg", "biegi", "biegów");
const pace = (s: number) => `tempo ${formatPace(s)} min/km`;
const round = (km: number) => Math.round(km * 10) / 10;
const summary = (s: ReturnType<typeof stats>) =>
  [runsText(s.runs), `${formatKm(s.km)} km`, ...(s.paceS === null ? [] : [pace(s.paceS)]), plPlural(s.gym, "trening siłowy", "treningi siłowe", "treningów siłowych")].join(", ");

export function sportContext(d: SportData, { deep }: Budget): SourceContext {
  const { today, profile } = d;
  const current: Range = { from: deep ? addDays(today, -29) : `${today.slice(0, 7)}-01`, to: today };
  const previous: Range = deep ? { from: addDays(today, -59), to: addDays(today, -30) } : periodRange("month", shiftPeriod("month", today, -1), profile.weekStart);
  // The same number of days; 31.03 is compared with the whole of February
  const sameDay = addDays(previous.from, Number(today.slice(8)) - 1);
  const compared: Range = deep || sameDay > previous.to ? previous : { from: previous.from, to: sameDay };

  const doneIn = (r: Range) => itemsInRange(d.items, r.from, r.to).filter((i) => !i.planned);
  const done = doneIn(current);
  const now = stats(done);
  const before = stats(doneIn(compared));
  const difference = round(round(now.km) - round(before.km));

  const longest = done.filter((i) => i.kind === "run" && i.distanceKm !== null).reduce<SportItem | null>((a, i) => (a === null || i.distanceKm! > a.distanceKm! ? i : a), null);
  const setCount = (i: SportItem) => d.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets.filter((s) => s.done).length ?? 0;
  const sets = done.filter((i) => i.kind === "gym").reduce((a, i) => a + setCount(i), 0);
  const others = done.filter((i) => i.kind === "other");
  const missed = itemsInRange(d.items, current.from, current.to).filter((i) => sportStatus(i, d) === "missed");
  const missedKinds = (
    [
      ["run", "biegi"],
      ["gym", "siłownia"],
      ["other", "inne aktywności"],
    ] as const
  ).flatMap(([kind, name]) => {
    const n = missed.filter((i) => i.kind === kind).length;
    return n > 0 ? [`${name} ${n}`] : [];
  });
  const runs = [
    runsText(now.runs),
    `${formatKm(now.km)} km`,
    ...(now.paceS === null ? [] : [`średnie ${pace(now.paceS)}`]),
    ...(longest ? [`najdłuższy ${formatKm(longest.distanceKm!)} km (${shortDay(longest.date)})`] : []),
  ].join(", ");

  const week = weekModel(d.items, profile, d);
  const plan = week.days
    .flatMap((x) => x.items)
    .map(({ item, status }) => `${shortDay(item.date)} ${time(item.startMin)} ${clean(item.title)}${item.distanceKm === null ? "" : `, ${formatKm(item.distanceKm)} km`} (${SPORT_STATUS_LABEL[status]})`);

  const trainingDays = [...new Set([...done].reverse().map((i) => shortDay(i.date)))];
  const row = (i: SportItem) => {
    const kind = i.kind === "run" ? "bieg" : i.kind === "gym" ? "siłownia" : "aktywność";
    const details = [
      `${kind} „${clean(i.title)}”`,
      ...(i.distanceKm === null ? [] : [`${formatKm(i.distanceKm)} km`]),
      ...(i.kind === "gym" ? [plPlural(setCount(i), "seria", "serie", "serii")] : []),
      // Without a saved end the length of an entry is only a default for the calendar
      ...(i.durationS !== null ? [`czas ${formatDuration(i.durationS)}`] : i.endLocal ? [`czas ${time(i.durationMin)} h`] : []),
      ...(i.kind === "run" && i.distanceKm && i.durationS ? [pace(i.durationS / i.distanceKm)] : []),
    ];
    return `${shortDay(i.date)} ${time(i.startMin)}: ${details.join(", ")}.`;
  };

  return sourceContext("sport", { today, deep }, plPlural(done.length, "trening", "treningi", "treningów"), [
    `Biegi ${label(current)}: ${now.runs === 0 ? "brak" : runs}.`,
    `Siłownia ${label(current)}: ${plPlural(now.gym, "trening", "treningi", "treningów")}, ${plPlural(sets, "zrobiona seria", "zrobione serie", "zrobionych serii")}.`,
    ...(others.length > 0 ? [`Inne aktywności ${label(current)}: ${others.length} (${listed([...new Set(others.map((i) => clean(i.title)))], 5)}).`] : []),
    `Niezrobione treningi z planu ${label(current)}: ${missedKinds.join(", ") || "brak"}.`,
    // The whole month first: its first days alone were retold as the month
    ...(deep ? [] : [`Cały poprzedni miesiąc (${label(previous)}): ${summary(stats(doneIn(previous)))}.`]),
    `${deep ? `Poprzednie 30 dni (${label(compared)})` : `Początek poprzedniego miesiąca, tylko ${label(compared)}, a nie cały miesiąc`}: ${summary(before)}. ${difference === 0 ? "Teraz w tylu samych dniach tyle samo km." : `Teraz w tylu samych dniach o ${formatKm(Math.abs(difference))} km ${difference > 0 ? "więcej" : "mniej"}.`}`,
    ...week.goals.map((g) => {
      const value = (n: number) => `${formatNumber(n)}${g.key === "km" ? " km" : ""}`;
      return `Cel tygodnia ${label(week)}, ${clean(g.label)}: ${value(g.goal)}, zrobione ${value(g.done)}, w planie ${value(g.planned)}, ${g.missing > 0 ? `po wykonaniu planu zabraknie ${value(g.missing)} do celu` : "plan wystarcza na cel"}.`;
    }),
    `Plan tygodnia: ${listed(plan, 10, "; ") || "brak treningów"}.`,
    ...(trainingDays.length > 0 ? [`Dni z wykonanym treningiem, od najnowszego: ${listed(trainingDays, 14)}.`] : []),
    ...[...done].reverse().map(row),
  ]);
}
