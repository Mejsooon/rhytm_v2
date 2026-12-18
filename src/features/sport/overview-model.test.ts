import { describe, expect, it } from "vitest";

import type { SportItem } from "./model";
import { periodRange, runRecords, shiftPeriod, sportRecords, stats } from "./overview-model";
import { sportData, SESSION_PUSH, BENCH_PRESS } from "./sport-test-data";

function item(over: Partial<SportItem>): SportItem {
  return {
    key: "k", kind: "run", sessionId: "s", templateId: null, date: "2026-11-10", startMin: 600, durationMin: 60,
    title: "Spokojny", planned: false, showInCalendar: true, distanceKm: 10, durationS: 3600, kcal: null,
    difficulty: null, runKind: null, note: null, startLocal: null, endLocal: null, skipReason: null, feeling: null, ...over,
  };
}

describe("periodRange", () => {
  it("month: weeks cut to the month", () => {
    const range = periodRange("month", "2026-11-17", "mon");
    expect(range.title).toBe("Listopad 2026");
    expect(range.bins[0]).toEqual({ from: "2026-11-01", to: "2026-11-01", label: "tydz. 44" });
    expect(range.bins.at(-1)).toMatchObject({ from: "2026-11-30", to: "2026-11-30" });
  });
  it("a year has 12 months, and shifting a month does not jump over February", () => {
    expect(periodRange("year", "2026-11-17", "mon").bins).toHaveLength(12);
    expect(shiftPeriod("month", "2027-01-31", 1)).toBe("2027-02-01");
  });
});

describe("stats", () => {
  const items = [
    item({}),
    item({ distanceKm: 14, planned: true, durationS: null }),
    item({ kind: "gym", distanceKm: null, durationS: null }),
    item({ kind: "other", title: "Rower", distanceKm: 20 }),
  ];
  it("counts completed ones", () => {
    expect(stats(items)).toMatchObject({ km: 10, runs: 1, gym: 1, other: 1, paceS: 360, totalS: 10800 });
  });
});

describe("runRecords", () => {
  it("best time over 10 km, the longest run and an activity route", () => {
    const r = runRecords(
      [item({ durationS: 3700 }), item({ durationS: 3500 }), item({ distanceKm: 16 }), item({ kind: "other", title: "Rower", distanceKm: 42 })],
      (s) => `${s}`,
    );
    expect(r.map((x) => [x.label, x.value])).toEqual([
      ["10 km", "3500"],
      ["Najdłuższy bieg", "16,0 km"],
      ["Rower · najdłuższa trasa", "42,0 km"],
    ]);
  });
});

describe("sportRecords", () => {
  const data = sportData();

  it("gym records: without warm-ups and drop sets, two at most", () => {
    const [push] = data.setsHistory.filter((x) => x.sessionId === SESSION_PUSH);
    const heavySet = { ...push.sets[0], weight_kg: 200, reps: 5 };
    const setsHistory = [{ ...push, sets: [...push.sets, { ...heavySet, set_type: "W" }, { ...heavySet, set_type: "D" }] }];
    const exercises = [...data.exercises, { ...data.exercises[0], id: "e3", name: "Przysiad" }, { ...data.exercises[0], id: "e4", name: "Martwy ciąg" }];
    const more = [{ ...setsHistory[0], sets: [...setsHistory[0].sets, { ...heavySet, exercise_id: "e3", weight_kg: 100 }, { ...heavySet, exercise_id: "e4", weight_kg: 120 }] }];
    const gymRecords = sportRecords([], { ...data, exercises, setsHistory: more }).filter((r) => r.kind === "gym");
    expect(gymRecords.map((r) => r.label)).toEqual(["Martwy ciąg · 1RM", "Przysiad · 1RM"]);
    const single = sportRecords([], { ...data, setsHistory }).find((r) => r.key === BENCH_PRESS)!;
    expect(single.value).toBe("84,5 kg");
  });
});
