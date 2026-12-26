import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { TrackedSports } from "@/features/today/model";
import type { SportProfile } from "./load-sport";
import { plPlural, sportStatus, type IsoDate, type SportClock, type SportItem, type SportStatus } from "./model";
import { weekStartOf } from "./overview-model";
import type { SportTarget } from "./session-actions";

export type WeekGoal = { key: "km" | "workouts" | "own"; label: string; done: number; planned: number; goal: number; missing: number };
// A planned run with a saved distance (only such a run can be extended)
export type ExtendableRun = SportItem & { sessionId: string };
export type WeekGap = {
  text: string;
  action: { kind: "extend"; item: ExtendableRun; toKm: number } | { kind: "plan"; what: "run" | "gym" | "other"; label: string };
};

export const DAYS = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
// The farthest month of the history and calendar, counted from the current one
export const MONTHS_AHEAD = 24;
// 1 -> "1", 14.5 -> "14,5" (as in the mockup, without trailing zeros)
export const formatNumber = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
// 2026-11-17 -> "wt. 17.11"
export const shortDay = (d: IsoDate) => `${DAYS[weekdayOf(d)]} ${Number(d.slice(8, 10))}.${d.slice(5, 7)}`;
const isPlanned = (s: SportStatus) => s === "planned" || s === "live" || s === "toConfirm";

const capitalize = (k: string) => k.charAt(0).toUpperCase() + k.slice(1);

// When running and gym are off: the first other sport that is on (capitalized name) with its goal
export function ownSport(tracked: TrackedSports | undefined): { name: string; goal: number | null } | null {
  if (!tracked || tracked.run?.on || tracked.gym?.on) return null;
  const key = Object.keys(tracked).find((k) => k !== "run" && k !== "gym" && tracked[k].on);
  if (key === undefined) return null;
  return { name: capitalize(key), goal: tracked[key].goal };
}

// All other sports that are on (when running and gym are off), in the order of the settings; the first is ownSport
export function ownSports(tracked: TrackedSports | undefined): string[] {
  if (!tracked || tracked.run?.on || tracked.gym?.on) return [];
  return Object.keys(tracked).filter((k) => k !== "run" && k !== "gym" && tracked[k].on).map(capitalize);
}

export const isOwn = (i: SportItem, names: string | string[] | null | undefined) =>
  i.kind === "other" && [names ?? []].flat().some((n) => n.toLowerCase() === i.title.toLowerCase());

export function weekModel(items: SportItem[], p: SportProfile, c: SportClock) {
  const from = weekStartOf(c.today, p.weekStart);
  const to = addDays(from, 6);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(from, i);
    const day = items
      .filter((x) => x.date === date)
      .sort((a, b) => a.startMin - b.startMin)
      .map((item) => ({ item, status: sportStatus(item, c) }));
    return { date, items: day };
  });
  const all = days.flatMap((d) => d.items);

  // Planned includes live and to confirm; missed ones do not count anywhere
  const tally = (list: typeof all, value: (x: SportItem) => number) => {
    const sum = (st: (s: SportStatus) => boolean) => list.filter((x) => st(x.status)).reduce((a, x) => a + value(x.item), 0);
    return { done: Math.round(sum((s) => s === "done") * 10) / 10, planned: Math.round(sum(isPlanned) * 10) / 10 };
  };
  const goalFor = (key: WeekGoal["key"], label: string, goal: number, list: typeof all, value: (x: SportItem) => number): WeekGoal => {
    const { done, planned } = tally(list, value);
    return { key, label, done, planned, goal, missing: Math.max(0, Math.round((goal - done - planned) * 10) / 10) };
  };

  const own = ownSport(p.tracked);
  const goals: WeekGoal[] = [];
  if (own) {
    if (own.goal !== null && own.goal > 0) {
      const ownItems = all.filter((x) => isOwn(x.item, own.name));
      goals.push(goalFor("own", own.name, own.goal, ownItems, () => 1));
    }
  } else {
    if (p.kmGoalOn && p.weeklyKmGoal > 0) goals.push(goalFor("km", "Bieg", p.weeklyKmGoal, all.filter((x) => x.item.kind === "run"), (i) => i.distanceKm ?? 0));
    if (p.workoutsGoalOn && p.weeklyWorkoutsGoal > 0) goals.push(goalFor("workouts", "Treningi", p.weeklyWorkoutsGoal, all, () => 1));
  }

  // How much is left to the goal (without the plan, only what is done counts)
  let title = "";
  if (goals.length > 0) {
    const left: string[] = [];
    let sessions = 0;
    for (const g of goals) {
      const missing = Math.max(0, Math.round((g.goal - g.done) * 10) / 10);
      if (missing <= 0) continue;
      if (g.key === "km") left.push(`${formatNumber(missing)} km`);
      else if (g.key === "workouts") left.push(plPlural(missing, "trening", "treningi", "treningów"));
      else sessions = missing;
    }
    if (sessions > 0) title = `${sessions === 1 ? "Została" : sessions < 5 ? "Zostały" : "Zostało"} ${plPlural(sessions, "sesja", "sesje", "sesji")} do celu`;
    else if (left.length > 0) title = `Zostało ${left.join(" i ")}`;
    else title = "Cel tygodnia osiągnięty";
  }

  // The first goal the plan does not cover
  let gap: WeekGap | null = null;
  const openGoal = goals.find((g) => g.missing > 0);
  if (openGoal?.key === "km") {
    // Extend the last planned run of the week with a saved distance; without it plan a run
    const lastRun = all.flatMap((x) =>
      x.status === "planned" && x.item.kind === "run" && x.item.sessionId !== null && x.item.distanceKm !== null ? [{ ...x, item: { ...x.item, sessionId: x.item.sessionId } }] : [],
    ).pop();
    if (lastRun) {
      const toKm = Math.round((lastRun.item.distanceKm! + openGoal.missing) * 10) / 10;
      gap = {
        text: `Do celu brakuje ${formatNumber(openGoal.missing)} km. Wydłuż „${lastRun.item.title}” w ${DAYS[weekdayOf(lastRun.item.date)].replace(".", "")} do ${formatNumber(toKm)} km.`,
        action: { kind: "extend", item: lastRun.item, toKm },
      };
    } else {
      gap = { text: `Do celu brakuje ${formatNumber(openGoal.missing)} km.`, action: { kind: "plan", what: "run", label: "Zaplanuj bieg" } };
    }
  } else if (openGoal?.key === "workouts") {
    const what = p.tracked?.gym?.on === false && p.tracked?.run?.on !== false ? "run" : "gym";
    gap = {
      text: `Do celu brakuje ${plPlural(openGoal.missing, "treningu", "treningów", "treningów")}.`,
      action: { kind: "plan", what, label: what === "run" ? "Zaplanuj bieg" : "Zaplanuj trening" },
    };
  } else if (openGoal) {
    gap = { text: openGoal.goal === 2 && openGoal.missing === 1 ? "Do celu brakuje 1 sesji — na drugą nie ma jeszcze terminu." : `Do celu brakuje ${openGoal.missing} sesji — ${openGoal.missing === 1 ? "nie ma" : "nie mają"} jeszcze terminu.`, action: { kind: "plan", what: "other", label: "Zaplanuj sesję" } };
  }

  const nextItem = all.find((x) => x.status === "planned" && x.item.date >= c.today);
  let next = "Do końca tygodnia nic więcej w planie.";
  if (nextItem) {
    const daysLeft = Math.round((Date.parse(nextItem.item.date) - Date.parse(c.today)) / 86400000);
    const whenText = daysLeft === 0 ? "dziś" : daysLeft === 1 ? "jutro" : `za ${daysLeft} dni`;
    next = `Następny: ${nextItem.item.title} · ${shortDay(nextItem.item.date)} · ${whenText}`;
  }

  return { from, to, goals, days, title, next, gap, covered: goals.length > 0 && gap === null };
}

// "16–22.11", and across months "30.11–6.12"
export function weekRange(from: IsoDate, to: IsoDate): string {
  const dayText = (d: IsoDate) => `${Number(d.slice(8))}.${d.slice(5, 7)}`;
  return `${from.slice(5, 7) === to.slice(5, 7) ? Number(from.slice(8)) : dayText(from)}–${dayText(to)}`;
}

// Plan day of a template occurrence from the key t:{template}:{day}: `date` may already be after an optimistic move
export const planDay = (i: SportItem): IsoDate => i.key.slice(-10);
export const targetOf = (i: SportItem): SportTarget => (i.sessionId ? { sessionId: i.sessionId } : { templateId: i.templateId ?? "", date: planDay(i) });
