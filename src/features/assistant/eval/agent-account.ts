// The invented person of fixtures.ts with one consistent plan: the running plan, the food goal and the workouts agree
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { entry, foodData } from "@/features/food/test-data";
import type { FoodData, Training } from "@/features/food/model";
import type { SportItem } from "@/features/sport/model";
import { run, sportData } from "@/features/sport/sport-test-data";
import type { ContextData } from "../context/load-context";
import { TODAY } from "../context/test-data";
import { calendarData, contextData, NOW_MIN } from "./fixtures";

// [day, name, km, seconds]; without seconds the run is planned
const RUNS: [IsoDate, string, number, number?][] = [
  ["2026-10-13", "Spokojny", 6, 2190], ["2026-10-18", "Długi bieg", 8, 2960], ["2026-10-20", "Spokojny", 6, 2160], ["2026-10-25", "Długi bieg", 9, 3290],
  ["2026-10-27", "Spokojny", 6, 2145], ["2026-11-01", "Długi bieg", 10, 3600], ["2026-11-03", "Spokojny", 7, 2500], ["2026-11-08", "Długi bieg", 11, 3920],
  ["2026-11-24", "Spokojny", 8], ["2026-11-28", "Długi bieg", 13], ["2026-12-01", "Interwały", 6],
];
const KCAL_PER_KM = 72;

function sport() {
  const base = sportData();
  const push = base.items.find((i) => i.planned && i.kind === "gym")!;
  const runs = RUNS.map(([date, title, km, seconds]): SportItem =>
    run(`plan-${date}`, date, { title, startMin: 540, distanceKm: km, durationMin: Math.round(seconds ? seconds / 60 : km * 6), durationS: seconds ?? null, kcal: seconds ? Math.round(km * KCAL_PER_KM) : null, planned: !seconds, runKind: title === "Spokojny" ? "easy" : title === "Interwały" ? "intervals" : "long" }),
  );
  const items = [
    ...base.items.filter((i) => i.date <= "2026-11-19").map((i) => (i.date === TODAY ? { ...i, startMin: 1170 } : i)),
    ...runs,
    run("plan-2026-11-21", "2026-11-21", { title: "Długi bieg", startMin: 540, distanceKm: 12, durationMin: 72, planned: true, runKind: "long" }),
    { ...push, key: push.key.replace("2026-11-19", "2026-11-26"), date: "2026-11-26" },
  ].sort((a, b) => a.date.localeCompare(b.date));
  return { ...base, nowMin: NOW_MIN, items };
}

// Four weeks with three or four meals on every day, about 2400 kcal
function fourWeeks(): FoodData["entries"] {
  return Array.from({ length: 28 }, (_, i) => addDays(TODAY, -1 - i)).flatMap((date, i) => [
    entry(date, "br", i % 2 ? "jaj" : "ow", 1, "eaten"), entry(date, "lu", i % 2 ? "kur" : "mak", 1.5, "eaten"), entry(date, "sn", "skyr", 1, "eaten"), entry(date, "di", i % 3 ? "sal" : "bow", 1, "eaten"),
  ]);
}

function food(items: SportItem[], isFullDiary: boolean) {
  const base = foodData();
  const days: IsoDate[] = ["2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
  const meals = days.flatMap((date, i) => [
    entry(date, "br", i % 2 ? "jaj" : "ow", 1, "eaten"),
    entry(date, "lu", i % 2 ? "kur" : "mak", 1.5, "eaten"),
    entry(date, "sn", i % 2 ? "shk" : "skyr", 1, "eaten"),
    ...(i === 2 ? [] : [entry(date, "di", i % 2 ? "bow" : "sal", 1, "eaten")]),
  ]);
  const trainings: Record<IsoDate, Training[]> = {};
  for (const i of items) {
    const kcal = i.kcal ?? (i.kind === "run" ? Math.round(i.distanceKm! * KCAL_PER_KM) : 250);
    trainings[i.date] = [{ key: i.key, title: i.title, kind: i.kind, kcal, missing: null, status: i.planned ? "planned" : "done", startMin: i.startMin, durationMin: i.durationMin, href: "/sport" } as Training];
  }
  return { ...foodData({ entries: isFullDiary ? [...fourWeeks(), ...base.entries.filter((e) => e.date >= TODAY)] : [...meals, ...base.entries], trainings }), nowMin: NOW_MIN };
}

export function agentAccount({ isFullDiary = false } = {}): ContextData {
  const sportPage = sport();
  return { ...contextData({ plan: true }), calendar: { ...calendarData({ plan: true }), sport: sportPage.items, statusSince: "2026-10-01" }, sport: sportPage, food: food(sportPage.items, isFullDiary) };
}
