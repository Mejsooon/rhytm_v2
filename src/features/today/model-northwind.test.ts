import { describe, expect, it } from "vitest";
import type { IsoDate } from "@/components/controls/calendar-math";
import type { SleepLog } from "@/features/habits/sleep";
import type { Occurrence } from "@/features/calendar/occurrences";
import type { SportItem } from "@/features/sport/model";
import type { TaskRow } from "@/features/tasks/model";
import {
  blockStats,
  blockStatus,
  dayBlocksFrom,
  planItemStatus,
  type PlanItem,
  rangeSummary,
  trackedWithDefaults,
  type DayBlock,
} from "./model";

const d = (s: string) => s as IsoDate;
const blok = (day: string, startMin: number, durationMin: number, done = 0, total = 0): DayBlock => ({
  day: d(day),
  startMin,
  durationMin,
  tasksDone: done,
  tasksTotal: total,
  title: "Blok",
});
const sport = (p: Partial<SportItem>): SportItem => ({
  key: "s:1",
  kind: "gym",
  sessionId: "1",
  templateId: null,
  date: d("2026-11-17"),
  startMin: 600,
  durationMin: 60,
  title: "Siłownia",
  planned: false,
  showInCalendar: true,
  distanceKm: null,
  durationS: null,
  kcal: null,
  difficulty: null,
  runKind: null,
  note: null,
  ...p,
});

describe("blockStatus", () => {
  const base = { day: d("2026-11-17"), today: d("2026-11-17"), startMin: 600, durationMin: 60, tasksDone: 0, tasksTotal: 0 };
  it("blok w przyszłości jest zaplanowany", () => {
    expect(blockStatus({ ...base, nowMin: 500 })).toBe("planned");
    expect(blockStatus({ ...base, day: d("2026-11-18"), nowMin: 900 })).toBe("planned");
  });
  it("blok trwający teraz jest w toku", () => {
    expect(blockStatus({ ...base, nowMin: 630 })).toBe("running");
  });
  it("blok z zadaniami, żadne zrobione, po czasie, jest pominięty", () => {
    expect(blockStatus({ ...base, nowMin: 700, tasksTotal: 3 })).toBe("skipped");
    expect(blockStatus({ ...base, day: d("2026-11-16"), nowMin: 0, tasksTotal: 2 })).toBe("skipped");
  });
  it("blok bez zadań po czasie jest zrobiony", () => {
    expect(blockStatus({ ...base, nowMin: 700 })).toBe("done");
  });
  it("blok z częścią zadań zrobionych po czasie jest zrobiony", () => {
    expect(blockStatus({ ...base, nowMin: 700, tasksDone: 1, tasksTotal: 3 })).toBe("done");
  });
  it("blok kończący się o północy jest w toku o 23:59", () => {
    expect(blockStatus({ ...base, startMin: 1380, durationMin: 60, nowMin: 1439 })).toBe("running");
  });
});

describe("blockStats", () => {
  it("11 z 13 bloków daje 85%", () => {
    const items = [
      ...Array.from({ length: 11 }, () => blok("2026-11-16", 480, 60)),
      blok("2026-11-17", 420, 30, 0, 2),
      blok("2026-11-17", 960, 60),
    ];
    const s = blockStats(items, d("2026-11-17"), 990);
    expect(s).toMatchObject({ done: 11, skipped: 1, running: 1, total: 13, percent: 85 });
  });
  it("konto bez bloków daje percent null, nie NaN", () => {
    expect(blockStats([], d("2026-11-17"), 600).percent).toBeNull();
  });
  it("bloki zaplanowane nie wchodzą do mianownika", () => {
    const s = blockStats([blok("2026-11-18", 600, 60)], d("2026-11-17"), 600);
    expect(s).toMatchObject({ total: 0, percent: null });
  });
});

describe("rangeSummary", () => {
  const wspolne = {
    nowMin: 990,
    habits: [],
    checks: new Map(),
    sleepLogs: [] as SleepLog[],
    sleepGoalMin: 480,
    kmGoalOn: true,
    weeklyKmGoal: 25,
    workoutsGoalOn: true,
    weeklyWorkoutsGoal: 4,
    tracked: trackedWithDefaults({}),
  };
  it("tydzień od niedzieli porównuje niedzielę–wtorek z poprzednim tygodniem", () => {
    const s = rangeSummary({
      ...wspolne,
      range: "week",
      today: d("2026-11-17"),
      weekStartDate: d("2026-11-15"),
      items: [blok("2026-11-15", 480, 60), blok("2026-11-16", 480, 60), blok("2026-11-08", 480, 60, 0, 1), blok("2026-11-09", 480, 60)],
      sportItems: [],
    });
    expect(s.percent).toBe(100);
    // poprzedni tydzień: 1 pominięty + 1 zrobiony = 50%
    expect(s.deltaPoints).toBe(50);
  });
  it("miesiąc listopada ma 30 dni i cel treningów skalowany", () => {
    const s = rangeSummary({
      ...wspolne,
      range: "month",
      today: d("2026-11-17"),
      weekStartDate: d("2026-11-16"),
      items: [],
      sportItems: [sport({ date: d("2026-11-03") })],
    });
    expect(s.range).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    const tren = s.kpis.find((k) => k.key === "workouts");
    expect(tren).toMatchObject({ value: "1", unit: "/ 17" });
  });
  it("konto bez danych: brak NaN w kafelkach", () => {
    const s = rangeSummary({
      ...wspolne,
      range: "week",
      today: d("2026-11-17"),
      weekStartDate: d("2026-11-16"),
      items: [],
      sportItems: [],
    });
    expect(s.percent).toBeNull();
    for (const k of s.kpis) expect(`${k.value}${k.unit}${k.delta}`).not.toMatch(/NaN|undefined/);
  });
  it("tylko Pole dance śledzone: kafelek sportu zamiast Treningów i Biegu", () => {
    const s = rangeSummary({
      ...wspolne,
      tracked: trackedWithDefaults({ run: { on: false, goal: null }, gym: { on: false, goal: null }, "pole dance": { on: true, goal: 2 } }),
      range: "week",
      today: d("2026-11-17"),
      weekStartDate: d("2026-11-16"),
      items: [],
      sportItems: [sport({ kind: "other", title: "Pole dance", date: d("2026-11-16") })],
    });
    expect(s.kpis.map((k) => k.key)).toEqual(["sport:pole dance", "habits", "sleep"]);
    expect(s.kpis[0]).toMatchObject({ label: "Pole dance", value: "1", unit: "/ 2 sesje" });
  });
});

describe("trackedWithDefaults", () => {
  it("brak klucza: bieg i siłownia włączone, reszta wyłączona", () => {
    const t = trackedWithDefaults({});
    expect(t.run.on).toBe(true);
    expect(t.gym.on).toBe(true);
    expect(t["tenis"]).toBeUndefined();
  });
  it("śmieci w danych są ignorowane", () => {
    expect(trackedWithDefaults(null).run.on).toBe(true);
    expect(trackedWithDefaults([1]).gym.on).toBe(true);
    expect(trackedWithDefaults({ tenis: { on: "tak" } })["tenis"]).toBeUndefined();
  });
});

describe("dayBlocksFrom", () => {
  const wyst = (date: string, key: string): Occurrence => ({
    key,
    blockId: "b1",
    date: d(date),
    startMin: 540,
    durationMin: 90,
    title: "Nauka",
    categoryId: null,
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
  });
  const zad = (done: boolean, occ: string) =>
    ({ id: Math.random().toString(), block_id: "b1", occurrence_date: occ, done }) as unknown as TaskRow;
  it("postęp zadań liczy się po oryginalnej dacie wystąpienia, także po przesunięciu", () => {
    const wynik = dayBlocksFrom(
      [wyst("2026-11-04", "b1:2026-11-03")],
      [zad(true, "2026-11-03"), zad(false, "2026-11-03"), zad(true, "2026-11-04")],
    );
    expect(wynik).toEqual([
      { day: "2026-11-04", startMin: 540, durationMin: 90, tasksDone: 1, tasksTotal: 2, title: "Nauka" },
    ]);
  });
});

describe("planItemStatus", () => {
  const trening = (planned: boolean): PlanItem => ({
    key: "s:1",
    kind: "run",
    title: "Bieg",
    startMin: 960,
    endMin: 1020,
    color: "#000",
    categoryName: "Sport",
    planned,
    tasksDone: 0,
    tasksTotal: 0,
    occurrence: null,
    sportKey: "s:1",
  });
  const dzis = d("2026-11-17");
  it("wykonany trening jest zrobiony", () => {
    expect(planItemStatus(trening(false), dzis, 600)).toBe("done");
  });
  it("zaplanowany trening: przed startem zaplanowany, w trakcie w toku, po czasie pominięty", () => {
    expect(planItemStatus(trening(true), dzis, 900)).toBe("planned");
    expect(planItemStatus(trening(true), dzis, 990)).toBe("running");
    expect(planItemStatus(trening(true), dzis, 1100)).toBe("skipped");
  });
  it("blok idzie przez blockStatus", () => {
    const blokPlan: PlanItem = { ...trening(false), kind: "block", tasksTotal: 2, tasksDone: 0 };
    expect(planItemStatus(blokPlan, dzis, 1100)).toBe("skipped");
  });
});
