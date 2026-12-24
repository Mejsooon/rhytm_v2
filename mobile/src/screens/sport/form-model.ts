import { addDays } from "@/features/calendar/view-range";
import type { IsoDate } from "@/components/controls/calendar-math";
import type { PhoneFunctions, PhoneSport } from "@/features/phone/contract";
import { ACTIVITY_COLORS, type ActivityKind, activityKinds } from "@/features/sport/activities";
import { metKcal, runKcal } from "@/features/sport/kcal";
import { estimateMinutes, type Feeling, formatDuration, formatPace, hhmm, isRunKm, parseDuration, parseKm, type RunKind, type SportItem } from "@/features/sport/model";
import { runContext } from "@/features/sport/overview-model";
import { plainText } from "@/features/sport/sport-table-model";
import { formatNumber } from "@/features/sport/week-model";

import type { Kind, Sport } from "./model";
import { lengthText, paceOf, plannedPace, secondsOf } from "./model";

export type RunInput = Parameters<PhoneFunctions["saveRun"]>[0];
export type ActivityInput = Parameters<PhoneFunctions["saveActivity"]>[0];
type Before = NonNullable<Parameters<PhoneFunctions["undoSession"]>[1]>;

const numberText = (value: number | null) => (value === null ? "" : String(value).replace(".", ","));
export const RUN_KINDS: [RunKind, string][] = [["easy", "Spokojny"], ["long", "Długi"], ["intervals", "Interwały"], ["tempo", "Tempo"], ["race", "Zawody"]];
export const PLAN_RUN_KINDS = (["easy", "tempo", "intervals", "long"] as const).map((kind) => RUN_KINDS.find(([other]) => other === kind)!);
export const EFFORTS = ["bez oceny", "bardzo lekko", "lekko", "lekko", "umiarkowanie", "umiarkowanie", "umiarkowanie", "ciężko", "ciężko", "bardzo ciężko", "maksymalnie"];
export const KM_ERROR = "Dystans może mieć od 0,1 do 100 km.";
export const TIME_ERROR = "Wpisz czas jak na zegarku, np. 45:52 albo 1:10:12.";
export const PACE_ERROR = "Tempo wpisz jako m:ss, np. 5:45.";

// `item`: the saved workout or the plan that gets its result; null for a new one
type When = { item: SportItem | null; day: IsoDate; startMin: number };
type Rating = { effort: number | null; note: string };

// An hour ago, in steps of five minutes
const recentStart = (nowMin: number) => Math.max(0, Math.floor((nowMin - 60) / 5) * 5);
// A result cannot be from the future
const resultDay = (item: SportItem, today: IsoDate) => (item.date > today ? today : item.date);

// ——— Run ———
export type RunDraft = When & Rating & { kind: RunKind; km: string; time: string; feeling: Feeling | null };

export function runDraft({ clock }: Sport, item: SportItem | null): RunDraft {
  if (!item) return { item, day: clock.today, startMin: recentStart(clock.nowMin), effort: null, note: "", kind: "easy", km: "", time: "", feeling: null };
  const seconds = item.planned ? (item.endLocal === null ? null : item.durationMin * 60) : item.durationS;
  return { item, day: resultDay(item, clock.today), startMin: item.startMin, effort: item.difficulty, note: item.note ?? "", kind: item.runKind ?? "easy", km: numberText(item.distanceKm), time: seconds === null ? "" : formatDuration(seconds), feeling: item.feeling };
}

export function readRun(draft: RunDraft, sport: Sport) {
  const { item } = draft;
  const isEdit = item !== null && !item.planned;
  const km = parseKm(draft.km);
  const seconds = parseDuration(draft.time);
  // An old run from outside the range can still be edited
  const isKmBad = draft.km.trim() !== "" && !isRunKm(km) && (km === null || km !== item?.distanceKm);
  const isTimeBad = draft.time.trim() !== "" && !seconds;
  const isDone = km !== null && !isKmBad && !!seconds;
  const { week, avgPaceS } = runContext(sport.visible, sport.details.profile, sport.clock.today, item?.key);
  const planPace = item?.planned ? plannedPace(item) : null;
  const usual = planPace ?? avgPaceS;
  const pace = isDone ? seconds / km : null;
  const faster = pace === null || usual === null ? 0 : Math.round(usual - pace);
  const isThisWeek = draft.day >= week.from && draft.day <= addDays(week.from, 6);
  const weekKm = week.km + (km !== null && !isKmBad ? km : 0);
  return {
    km,
    seconds,
    isKmBad,
    isTimeBad,
    canSave: isDone,
    canPlan: !seconds && !isTimeBad && km !== null && !isKmBad,
    pace,
    faster,
    paceNote: faster === 0 ? (planPace ? "jak w planie" : "jak zwykle") : `${Math.abs(faster)} s ${faster > 0 ? "szybciej" : "wolniej"} niż ${planPace ? "w planie" : "średnio"}`,
    weekNote: isEdit || !isThisWeek ? null : `Po zapisie w tym tygodniu: ${formatNumber(weekKm)}${week.goal ? ` z ${formatNumber(week.goal)}` : ""} km.`,
    kcal: km === null || isKmBad ? null : runKcal(km, item?.weightKg ?? sport.details.profile.weightKg),
    minutes: seconds ? Math.round(seconds / 60) : 0,
  };
}

export function runInput(draft: RunDraft, { km, seconds }: Pick<ReturnType<typeof readRun>, "km" | "seconds">): RunInput {
  const { item } = draft;
  return { ...(item?.sessionId && { id: item.sessionId }), kind: draft.kind, date: draft.day, start: hhmm(draft.startMin), distanceKm: km, durationS: seconds, difficulty: draft.effort, note: draft.note, showInCalendar: item?.showInCalendar ?? true, plannedMin: null, feeling: draft.feeling };
}

// ——— Another sport ———
// `name`: "" while a sport of one's own is being named
export type SportChoice = { name: string; ownName: string; ownColor: string; ownHasDistance: boolean };
export type ActivityDraft = When & Rating & SportChoice & { minutes: number; km: string };
export const DURATIONS = [45, 60, 75, 90, 120];

const BASE = activityKinds([]).length;
// `first`: before "Więcej"; one's own sports are always there
export function sportsFor(data: PhoneSport, item: SportItem | null): { first: ActivityKind[]; all: ActivityKind[] } {
  const known = activityKinds(data.activityKinds);
  const all = item?.kind !== "other" || known.some(({ name }) => plainText(name) === plainText(item.title)) ? known : [...known, { name: item.title, color: item.color ?? ACTIVITY_COLORS[0], hasDistance: item.distanceKm !== null, met: 5 }];
  return { first: [...all.slice(0, 7), ...all.slice(BASE)], all };
}

const sportChoice = (sport: Sport, item: SportItem | null): SportChoice => ({ name: item?.kind === "other" ? item.title : (sport.own?.name ?? "Tenis"), ownName: "", ownColor: ACTIVITY_COLORS[0], ownHasDistance: false });
// One's own sport with a known name is that sport
export function chosenSport(choice: SportChoice, kinds: ActivityKind[]): ActivityKind | null {
  const name = choice.name || choice.ownName.trim();
  if (!name) return null;
  return kinds.find((kind) => plainText(kind.name) === plainText(name)) ?? { name, color: choice.ownColor, hasDistance: choice.ownHasDistance, met: 5 };
}

export function activityDraft(sport: Sport, item: SportItem | null): ActivityDraft {
  const { clock } = sport;
  const choice = sportChoice(sport, item);
  if (!item) return { ...choice, item, day: clock.today, startMin: recentStart(clock.nowMin), minutes: 60, km: "", effort: null, note: "" };
  return { ...choice, item, day: resultDay(item, clock.today), startMin: item.startMin, minutes: Math.max(1, Math.round((item.planned ? item.durationMin * 60 : secondsOf(item)) / 60)), km: numberText(item.distanceKm), effort: item.difficulty, note: item.note ?? "" };
}

export function readActivity(draft: ActivityDraft, kinds: ActivityKind[], weightKg: number | null) {
  const sport = chosenSport(draft, kinds);
  const km = sport?.hasDistance ? parseKm(draft.km) : null;
  const isKmBad = !!sport?.hasDistance && draft.km.trim() !== "" && (km === null || km <= 0 || km > 1000);
  return { sport, km, isKmBad, canSave: sport !== null && !isKmBad, kcal: sport && metKcal(sport.met, draft.minutes * 60, weightKg) };
}

export function activityInput(draft: ActivityDraft, sport: ActivityKind, km: number | null): ActivityInput {
  const { item, minutes } = draft;
  // The seconds of an untouched time stay
  const saved = item && !item.planned && item.durationS !== null && Math.round(item.durationS / 60) === minutes ? item.durationS : null;
  return { ...(item?.sessionId && { id: item.sessionId }), kind: sport.name, color: sport.color, hasDistance: sport.hasDistance, done: true, date: draft.day, start: hhmm(draft.startMin), durationS: saved ?? minutes * 60, distanceKm: km, difficulty: draft.effort, note: draft.note, showInCalendar: item?.showInCalendar ?? true };
}

// ——— Back to what was saved before ———
export const runInputOf = (item: SportItem): RunInput => ({
  id: item.sessionId ?? undefined, kind: item.runKind ?? "easy", date: item.date, start: hhmm(item.startMin), distanceKm: item.distanceKm, durationS: item.planned ? null : item.durationS,
  difficulty: item.difficulty, note: item.note ?? "", showInCalendar: item.showInCalendar, plannedMin: item.endLocal === null ? null : item.durationMin, feeling: item.feeling,
});
export function activityInputOf(item: SportItem, data: PhoneSport): ActivityInput {
  const kind = chosenSport({ name: item.title, ownName: "", ownColor: item.color ?? ACTIVITY_COLORS[0], ownHasDistance: item.distanceKm !== null }, activityKinds(data.activityKinds))!;
  return { id: item.sessionId ?? undefined, kind: item.title, color: item.color ?? kind.color, hasDistance: kind.hasDistance, done: !item.planned, date: item.date, start: hhmm(item.startMin), durationS: item.durationS, distanceKm: item.distanceKm, difficulty: item.difficulty, note: item.note ?? "", showInCalendar: item.showInCalendar };
}
export const beforeOf = (item: SportItem): Before => ({
  startLocal: item.startLocal ?? `${item.date}T${hhmm(item.startMin)}:00`, endLocal: item.endLocal, showInCalendar: item.showInCalendar, skippedAt: item.skippedAt ?? null, skipReason: item.skipReason,
});

// ——— Plan ———
// `item`: the plan being changed; `copyOf`: a finished workout to do again. `startMin` null: the best free time.
export type PlanDraft = SportChoice & { item: SportItem | null; copyOf: SportItem | null; step: 1 | 2; kind: Kind; templateId: string | null; runKind: RunKind; km: string; pace: string; minutes: number | null; day: IsoDate; startMin: number | null; isOwnTime: boolean };
const PACE = 345;
// A finished workout took odd minutes, a new plan is in fives
const minutesOf = (source: SportItem) => (source.planned ? source.durationMin : Math.max(5, Math.round(secondsOf(source) / 300) * 5));
const runTexts = (source: SportItem | null) => ({
  km: numberText(source?.kind === "run" ? source.distanceKm : 8),
  pace: formatPace((source && (source.planned ? plannedPace(source) : paceOf(source))) ?? PACE),
});
export const DEFAULT_START = 18 * 60;

export function planDraft(sport: Sport, from: { item?: SportItem; copyOf?: SportItem; day?: IsoDate } = {}): PlanDraft {
  const { clock, own, details } = sport;
  const source = from.item ?? from.copyOf ?? null;
  const base = {
    ...sportChoice(sport, source), item: from.item ?? null, copyOf: from.copyOf ?? null, kind: source?.kind ?? (own ? "other" : "gym"), templateId: source ? source.templateId : (details.templates.find(({ items }) => items.length > 0)?.id ?? null),
    runKind: source?.runKind ?? "easy", ...runTexts(source),
  } as const;
  const isRun = source?.kind === "run";
  const minutes = !source || isRun ? null : minutesOf(source);
  return { ...base, step: from.copyOf || (own && !from.item) ? 2 : 1, minutes, day: from.item?.date ?? from.day ?? addDays(clock.today, 1), startMin: from.item?.startMin ?? null, isOwnTime: from.item !== undefined };
}

export function readPlan(draft: PlanDraft, data: PhoneSport) {
  const { all } = sportsFor(data, draft.item ?? draft.copyOf);
  const template = data.templates.find(({ id }) => id === draft.templateId) ?? null;
  const km = parseKm(draft.km);
  const pace = parseDuration(draft.pace);
  const source = draft.item ?? draft.copyOf;
  const saved = source?.kind === "run" ? source : null;
  // A run saved without a distance may stay without one
  const hasNoKm = saved?.distanceKm === null && draft.km.trim() === "";
  const isKmBad = !hasNoKm && !isRunKm(km);
  const isPaceBad = pace === null || pace < 120 || pace > 1200;
  const sport = chosenSport(draft, all);
  const isRun = draft.kind === "run";
  // The shown pace is rounded: counting an untouched plan again would change its length
  const initial = runTexts(saved);
  const isSame = saved?.planned && draft.km === initial.km && draft.pace === initial.pace;
  const runMinutes = saved && (hasNoKm || isSame) ? minutesOf(saved) : km === null || isKmBad || isPaceBad ? 60 : Math.min(1440, Math.max(5, Math.ceil((km * pace) / 300) * 5));
  const minutes = isRun ? runMinutes : (draft.minutes ?? (draft.kind === "gym" && template?.items.length ? estimateMinutes(template.items) : 60));
  const runLabel = RUN_KINDS.find(([kind]) => kind === draft.runKind)![1];
  const name = draft.kind === "gym" ? (draft.copyOf?.title ?? template?.name ?? (draft.item?.templateId === null ? draft.item.title : "Siłownia")) : isRun ? (draft.runKind === "long" ? "Długi bieg" : runLabel) : (sport?.name ?? "");
  return {
    km,
    isKmBad,
    isPaceBad,
    sport,
    minutes,
    name,
    subtitle: `${name}${isRun && km !== null ? `, ${formatNumber(km)} km` : ""}, ${lengthText(minutes * 60)}`,
    runNote: isKmBad ? KM_ERROR : isPaceBad ? PACE_ERROR : `Wyjdzie około ${lengthText(minutes * 60)}.`,
    canGoOn: isRun ? !isKmBad && !isPaceBad : draft.kind === "gym" || sport !== null,
  };
}

// The end as the server wants it, also past midnight
export const endOf = (day: IsoDate, startMin: number, minutes: number) => ({ end: hhmm((startMin + minutes) % 1440), endDate: addDays(day, Math.floor((startMin + minutes) / 1440)) });
export const stepKm = (text: string, by: number) => numberText(Math.min(100, Math.max(1, Math.round(((parseKm(text) ?? 0) + by) * 10) / 10)));
export const stepPace = (text: string, by: number) => formatPace(Math.min(1200, Math.max(120, (parseDuration(text) || PACE) + by)));
