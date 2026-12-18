import { describe, expect, it } from "vitest";

import type { SportItem } from "./model";
import { NO_FILTER, calendarWeek, historyRows, sportSubline, type HistoryFilter } from "./sport-table-model";

const TODAY = "2026-12-02"; // Wednesday
const NOW = { today: TODAY, nowMin: 430 }; // 7:10, during the workout from 7:00

function item(p: Partial<SportItem>): SportItem {
  return {
    key: `s:${p.title ?? "x"}-${p.date ?? TODAY}`,
    kind: "run",
    sessionId: "id",
    templateId: null,
    date: TODAY,
    startMin: 420,
    durationMin: 60,
    title: "Bieg",
    planned: false,
    showInCalendar: true,
    distanceKm: null,
    durationS: null,
    kcal: null,
    difficulty: null,
    runKind: null,
    note: null,
    startLocal: null,
    endLocal: null,
    skipReason: null,
    feeling: null,
    ...p,
  };
}

describe("historyRows", () => {
  const list = [
    item({ key: "bieg", date: "2026-12-01", title: "Bieg łatwy", distanceKm: 5, durationS: 1500, difficulty: 4 }),
    item({ key: "push", date: "2026-12-01", startMin: 1020, kind: "gym", title: "Push", difficulty: 8, note: "Ciężka ława" }),
    item({ key: "joga", date: "2026-12-02", startMin: 360, kind: "other", title: "Joga", difficulty: 5, note: "  " }),
    item({ key: "trwa", date: TODAY, planned: true, title: "Bieg 10 km", distanceKm: 10 }),
    item({ key: "po", date: TODAY, startMin: 300, durationMin: 30, planned: true, title: "Rozruch" }),
    item({ key: "brak", date: "2026-12-01", startMin: 300, planned: true, title: "Pull", kind: "gym" }),
    item({ key: "plan", date: "2026-12-05", planned: true, title: "Długi bieg", distanceKm: 14 }),
    item({ key: "stary", date: "2026-03-10", title: "Żółty szlak", distanceKm: 21, durationS: 7200, note: "Błoto" }),
  ];
  const keys = (f: Partial<HistoryFilter> = {}, records: string[] = [], l = list) =>
    historyRows(l, { ...NO_FILTER, ...f }, "2026-12", new Set(records), NOW).map((i) => i.key);

  it("shows a month without plans, newest first; live ones and those to confirm stay", () => {
    expect(keys()).toEqual(["trwa", "joga", "po", "push", "bieg", "brak"]);
  });

  it("a tab keeps its kind", () => {
    expect(keys({ tab: "gym" })).toEqual(["push", "brak"]);
    expect(keys({ tab: "other" })).toEqual(["joga"]);
  });

  it("statuses: done covers live ones, missed only missed ones", () => {
    expect(keys({ statuses: ["done"] })).toEqual(["trwa", "joga", "push", "bieg"]);
    expect(keys({ statuses: ["missed"] })).toEqual(["brak"]);
    expect(keys({ statuses: ["live", "missed"] })).toEqual(["trwa", "brak"]);
  });

  it("effort, record and note", () => {
    expect(keys({ minEffort: 5 })).toEqual(["joga", "push"]);
    expect(keys({ onlyRecords: true }, ["bieg", "stary"])).toEqual(["bieg"]);
    expect(keys({ onlyNotes: true })).toEqual(["push"]);
  });

  it("sorting: the newer date settles a tie, a missing value is always last", () => {
    const l = [
      item({ key: "a", date: "2026-12-01", distanceKm: 5, durationS: 1 }),
      item({ key: "b", date: "2026-12-02", startMin: 100, distanceKm: 5, durationS: 1 }),
      item({ key: "c", date: "2026-12-01", startMin: 100, distanceKm: 8, durationS: 1 }),
      item({ key: "d", date: "2026-12-02", kind: "gym" }),
    ];
    expect(keys({ sort: { by: "distance", dir: -1 } }, [], l)).toEqual(["c", "b", "a", "d"]);
    expect(keys({ sort: { by: "distance", dir: 1 } }, [], l)).toEqual(["b", "a", "c", "d"]);
    expect(keys({ sort: { by: "date", dir: 1 } }, [], l)).toEqual(["c", "a", "b", "d"]);
    expect(keys({ tab: "gym", sort: { by: "title", dir: 1 } })).toEqual(["brak", "push"]);
  });

  it("search without diacritics in the name and note covers the whole history", () => {
    expect(keys({ query: " ZOLTY " })).toEqual(["stary"]);
    expect(keys({ query: "bloto" })).toEqual(["stary"]);
    expect(keys({ query: "ława" })).toEqual(["push"]);
    // No plans while searching either
    expect(keys({ query: "dlugi" })).toEqual([]);
  });
});

describe("calendarWeek", () => {
  const weekItems = [
    item({ key: "1", date: "2026-11-30", distanceKm: 9, durationS: 1 }),
    item({ key: "2", date: "2026-12-01", distanceKm: 10, durationS: 1 }),
    item({ key: "3", date: TODAY, planned: true, distanceKm: 5 }),
    item({ key: "4", date: "2026-12-05", planned: true, distanceKm: 14 }),
    item({ key: "5", date: "2026-12-01", startMin: 300, planned: true, distanceKm: 6 }),
  ];

  it("counts km done and planned only from days of the month, without missed ones", () => {
    const week = calendarWeek(weekItems, "2026-11-30", "2026-12", 25, NOW);
    expect(week).toMatchObject({ label: "tydz. 49", state: "current", value: "10,0 km", caption: "1 zrob. · 2 w planie" });
    expect(week.bar).toEqual({ done: 40, planned: 60 });
  });

  it("no bar without a goal and in a future week", () => {
    expect(calendarWeek(weekItems, "2026-11-30", "2026-12", null, NOW).bar).toBeNull();
    expect(calendarWeek(weekItems, "2026-12-07", "2026-12", 25, NOW)).toMatchObject({ state: "future", value: "—", caption: "nic w planie", bar: null });
    expect(calendarWeek([], "2026-11-30", "2026-11", 25, NOW)).toMatchObject({ value: "0,0 km", caption: "bez treningów", bar: { done: 0, planned: 0 } });
  });
});

describe("calendarWeek: the user's own sport", () => {
  it("counts sessions of tracked sports against the session goal and leaves out a run", () => {
    const entry = (key: string, date: string, changes: Partial<SportItem> = {}) => item({ key, kind: "other", title: "Pole dance", date, durationS: 3600, ...changes });
    const yoga = item({ key: "j", kind: "other", title: "Joga", date: "2026-12-03", durationS: 3600 });
    const weekItems = [entry("1", "2026-12-01"), entry("2", "2026-12-04", { planned: true, durationS: null }), yoga, item({ key: "3", date: "2026-12-02", distanceKm: 9, durationS: 1 })];
    const week = calendarWeek(weekItems, "2026-11-30", "2026-12", null, NOW, { names: ["Pole dance", "Joga"], goal: 4 });
    expect(week).toMatchObject({ value: "2 ses.", caption: "2 zrob. · 1 w planie" });
    expect(week.bar).toEqual({ done: 25, planned: 25 });
    expect(calendarWeek(weekItems, "2026-12-07", "2026-12", null, NOW, { names: ["Pole dance", "Joga"], goal: 4 })).toMatchObject({ value: "—", bar: null });
  });

  it("the bar counts only the first sport: a yoga session does not fill the goal of another sport", () => {
    const yoga = item({ key: "j", kind: "other", title: "Joga", date: "2026-12-03", durationS: 3600 });
    const week = calendarWeek([yoga], "2026-11-30", "2026-12", null, NOW, { names: ["Pole dance", "Joga"], goal: 2 });
    expect(week).toMatchObject({ value: "1 ses." });
    expect(week.bar).toEqual({ done: 0, planned: 0 });
  });
});

describe("sportSubline", () => {
  it("builds the subtitle from the month", () => {
    const l = [item({ key: "1", date: "2026-12-01", distanceKm: 10, durationS: 3000 }), item({ key: "2", kind: "gym", date: "2026-12-01" })];
    expect(sportSubline(l, TODAY, 3)).toBe("Grudzień: 10,0 km biegu · 1 trening na siłowni · 3 rekordy");
  });
  it("leaves out records and other sports when there are none", () => {
    expect(sportSubline([], TODAY, 0)).toBe("Grudzień: 0,0 km biegu · 0 treningów na siłowni");
  });
});
