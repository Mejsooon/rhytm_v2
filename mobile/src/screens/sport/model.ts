import { MONTHS, type IsoDate } from "@/components/controls/calendar-math";
import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { PhoneSport } from "@/features/phone/contract";
import { activityKinds, durationLabel } from "@/features/sport/activities";
import { formatKm, formatPace, formatVolume, hhmm, plPlural, sessionVolume, sportStatus, type SportClock, type SportItem, type SportStatus } from "@/features/sport/model";
import { itemsInRange, type SportDetails, sportRecords, type SportRecord, shiftPeriod, weekStartOf } from "@/features/sport/overview-model";
import type { SportTarget } from "@/features/sport/session-actions";
import { gymResult } from "@/features/sport/sport-table-model";
import { inMonthOf, MUTED, timeBySport } from "@/features/sport/stats-model";
import { formatNumber, isOwn, ownSport, ownSports, weekModel, type WeekGoal } from "@/features/sport/week-model";
import { dm, localClock } from "@/features/travel/model";

import { capital, type Clock, clockText, joined, weekdayShort } from "~/screens/today/words";

export type Kind = SportItem["kind"];
export type Entry = { item: SportItem; status: SportStatus };

// Everything the screens show, counted once from the last copy
export function readSport(data: PhoneSport, now: Date) {
  const { today, nowMin } = localClock(data.profile.timezone, now);
  const clock: SportClock = { today, nowMin };
  const details: SportDetails = data;
  const own = ownSport(data.profile.tracked);
  const ownList = ownSports(data.profile.tracked);
  // With one sport of one's own the others stay only in the history
  const visible = own ? data.items.filter((item) => isOwn(item, ownList)) : data.items;
  const records = sportRecords(visible, own ? { ...details, setsHistory: [] } : details);
  return { clock, details, own, visible, records, recordKeys: new Set(records.flatMap(({ itemKey }) => itemKey ?? [])), week: weekModel(visible, data.profile, clock) };
}
export type Sport = ReturnType<typeof readSport>;

// "dziś", "wczoraj", "jutro", "wt. 10.11"
export function dayWord(day: IsoDate, today: IsoDate): string {
  if (day === today) return "dziś";
  if (day === addDays(today, -1)) return "wczoraj";
  return day === addDays(today, 1) ? "jutro" : `${weekdayShort(day)}. ${dm(day)}`;
}

export const isAhead = (status: SportStatus) => status === "planned" || status === "live" || status === "toConfirm";
export const secondsOf = (item: SportItem) => item.durationS ?? item.durationMin * 60;
// 4500 -> "1 h 15 min"; under a minute still says something
export const lengthText = (seconds: number) => durationLabel(Math.max(1, Math.round(seconds / 60)));
export const hoursOf = (minutes: number) => `${formatKm(minutes / 60)} h`;
export const kmText = (km: number) => `${formatNumber(km)} km`;
export const paceOf = (item: Pick<SportItem, "distanceKm" | "durationS">) => (item.distanceKm && item.durationS ? item.durationS / item.distanceKm : null);
// The pace of a plan comes from its distance and length. Without an end the length is only a placeholder.
export const plannedPace = (item: SportItem) => (item.kind === "run" && item.distanceKm && item.endLocal !== null ? (item.durationMin * 60) / item.distanceKm : null);

export function rowText({ item, status }: Entry, today: IsoDate, clock: Clock): string {
  const day = dayWord(item.date, today);
  if (status === "live") return `trwa do ${clockText(item.startMin + item.durationMin, clock)}`;
  if (status === "missed") return `${day}, niezrobiony`;
  if (status === "toConfirm") return `${day}, do potwierdzenia`;
  if (status === "planned") return joined(day, clockText(item.startMin, clock), item.distanceKm !== null && kmText(item.distanceKm));
  const pace = item.kind === "run" ? paceOf(item) : null;
  return `${day}, ${pace ? `${formatPace(pace)} /km` : lengthText(secondsOf(item))}`;
}

// What a finished workout is about: kilometers, the volume or the time
export function rowValue({ item, status }: Entry, details: SportDetails): string {
  if (status !== "done") return "";
  if (item.kind === "run") return item.distanceKm === null ? "" : `${formatKm(item.distanceKm)} km`;
  if (item.kind === "gym") {
    const { volume, sets } = gymResult(item, details);
    return volume && volume !== "0 kg" ? volume : (sets ?? "");
  }
  const minutes = Math.round(secondsOf(item) / 60);
  return `${hhmm(minutes).replace(/^0/, "")} h`;
}

// The plan ahead, nearest first
export const upcoming = (sport: Sport): Entry[] =>
  sport.visible.map((item) => ({ item, status: sportStatus(item, sport.clock) })).filter(({ item, status }) => status === "planned" && item.date >= sport.clock.today);

export const current = (sport: Sport): Entry | null =>
  sport.visible.map((item) => ({ item, status: sportStatus(item, sport.clock) })).find(({ status }) => status === "live" || status === "toConfirm") ?? null;

// Finished and missed ones, newest first
export const latest = (sport: Sport, count: number): Entry[] =>
  sport.visible
    .map((item) => ({ item, status: sportStatus(item, sport.clock) }))
    .filter(({ status }) => status === "done" || status === "missed")
    .slice(-count)
    .reverse();

export function goalText({ key, label, done, planned, goal }: WeekGoal) {
  const unit = key === "km" ? " km" : "";
  const plan = key === "own" ? plPlural(planned, "sesja", "sesje", "sesji") : `${formatNumber(planned)}${unit}`;
  const donePart = Math.min(100, (done / goal) * 100);
  return {
    label,
    value: `${formatNumber(done)} z ${formatNumber(goal)}${key === "own" ? " sesji" : unit}`,
    note: done >= goal ? "cel zrobiony" : `w planie ${plan}`,
    done: donePart,
    planned: Math.min(100 - donePart, (planned / goal) * 100),
  };
}

// "Do 25 km brakuje 1 km." with the one step that closes the gap
export function gapText(sport: Sport) {
  const { gap, goals } = sport.week;
  if (!gap) return null;
  const { action } = gap;
  if (action.kind === "plan") return { text: gap.text, label: action.label };
  const km = goals.find(({ key }) => key === "km");
  const title = action.item.title;
  return { text: `Do ${formatNumber(km?.goal ?? 0)} km brakuje ${formatNumber(km?.missing ?? 0)} km.`, label: `Wydłuż ${title.charAt(0).toLowerCase()}${title.slice(1)} do ${formatNumber(action.toKm)} km` };
}

export const monthRecords = (sport: Sport): SportRecord[] => sport.records.filter(({ date }) => date.slice(0, 7) === sport.clock.today.slice(0, 7));
export const monthTitle = (day: IsoDate) => capital(MONTHS[Number(day.slice(5, 7)) - 1]);
export const monthGenitive = (day: IsoDate) => MONTHS_GENITIVE[Number(day.slice(5, 7)) - 1];

// The four numbers of this month beside the previous one
export function monthNumbers(sport: Sport): { label: string; value: string; note: string }[] {
  const { clock, details, own } = sport;
  const before = shiftPeriod("month", clock.today, -1);
  const bodyweight = new Set(details.exercises.filter((exercise) => exercise.bodyweight).map(({ id }) => id));
  const read = (month: IsoDate) => {
    const items = itemsInRange(own ? sport.visible.filter((item) => isOwn(item, own.name)) : sport.visible, `${month.slice(0, 7)}-01`, `${month.slice(0, 7)}-31`);
    const done = items.filter((item) => !item.planned);
    const gym = done.filter(({ kind }) => kind === "gym");
    const gymIds = new Set(gym.map(({ sessionId }) => sessionId));
    const rated = done.filter(({ difficulty }) => difficulty !== null);
    return {
      done: done.length,
      gym: gym.length,
      missed: items.filter((item) => sportStatus(item, clock) === "missed").length,
      km: done.filter(({ kind }) => kind === "run").reduce((sum, { distanceKm }) => sum + (distanceKm ?? 0), 0),
      kg: details.setsHistory.filter(({ sessionId }) => gymIds.has(sessionId)).reduce((sum, { sets }) => sum + sessionVolume(sets, bodyweight, details.profile.weightKg), 0),
      minutes: done.reduce((sum, item) => sum + secondsOf(item) / 60, 0),
      effort: rated.length ? rated.reduce((sum, { difficulty }) => sum + difficulty!, 0) / rated.length : null,
    };
  };
  const now = read(clock.today);
  const last = read(before);
  const lastMonth = MONTHS[Number(before.slice(5, 7)) - 1];
  const inMonth = inMonthOf(clock.today);
  if (own)
    return [
      { label: "Sesje", value: String(now.done), note: `${lastMonth}: ${last.done}` },
      { label: "Czas", value: hoursOf(now.minutes), note: `${lastMonth}: ${hoursOf(last.minutes)}` },
      { label: "Średni wysiłek", value: now.effort === null ? "–" : formatNumber(now.effort), note: "z 10" },
      { label: "Niezrobione", value: String(now.missed), note: inMonth },
    ];
  return [
    { label: "Bieg", value: `${formatKm(now.km)} km`, note: `${lastMonth}: ${formatKm(last.km)} km` },
    { label: "Siłownia", value: `${formatVolume(now.kg)} kg`, note: plPlural(now.gym, "trening", "treningi", "treningów") },
    { label: "Zrobione", value: plPlural(now.done, "trening", "treningi", "treningów"), note: plPlural(now.missed, "niezrobiony", "niezrobione", "niezrobionych") },
    { label: "Czas", value: hoursOf(now.minutes), note: `razem ${inMonth}` },
  ];
}

// Hours of the last 8 weeks by sport, in muted colors
export function eightWeeks(sport: Sport) {
  const { weeks, avgMin } = timeBySport(sport.visible, sport.details.profile.weekStart, sport.clock);
  const first = weekStartOf(sport.clock.today, sport.details.profile.weekStart);
  const legend = new Map<string, string>();
  const bars = weeks.map(({ segments, minutes }, i) => {
    for (const { name, color } of segments) legend.set(name, MUTED[color] ?? color);
    return { from: addDays(first, 7 * (i - 7)), minutes, segments: segments.map((segment) => ({ ...segment, color: MUTED[segment.color] ?? segment.color })) };
  });
  return { bars, average: avgMin ?? 0, legend: [...legend].map(([name, color]) => ({ name, color })) };
}

const planDay = (item: SportItem): IsoDate => item.key.slice(-10);
export const targetOf = (item: SportItem): SportTarget => (item.sessionId ? { sessionId: item.sessionId } : { templateId: item.templateId ?? "", date: planDay(item) });
export const deletionOf = (items: SportItem[]) => ({
  sessionIds: items.flatMap(({ sessionId }) => sessionId ?? []),
  occurrences: items.flatMap((item) => (item.sessionId ? [] : { templateId: item.templateId ?? "", date: planDay(item) })),
});

const KIND_COLORS = { run: { background: "#fbe9df", text: "#8a3f16", bar: "#dd9468" }, gym: { background: "#e6eaf0", text: "#334155", bar: "#8a99ad" }, other: { background: "#e2e8f7", text: "#2b437f", bar: "#8ea3dd" } } as const;
export function colorsOf(item: Pick<SportItem, "kind" | "color">): { background: string; text: string; bar: string } {
  return item.kind === "other" && item.color ? { background: `${item.color}1f`, text: item.color, bar: `${item.color}99` } : KIND_COLORS[item.kind];
}
export const colorOfKind = (data: PhoneSport, name: string) => activityKinds(data.activityKinds).find((kind) => kind.name.toLowerCase() === name.toLowerCase())?.color;

// The days of one week as letters, from the first one of the profile
export const WEEK_LETTERS = ["", "P", "W", "Ś", "C", "P", "S", "N"];
export const letterOf = (day: IsoDate) => WEEK_LETTERS[weekdayOf(day)];
