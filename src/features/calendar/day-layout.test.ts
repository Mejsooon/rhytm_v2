import { describe, expect, it } from "vitest";
import { dayNumbers, layoutDay, nowLine } from "./day-layout";
import type { Occurrence } from "./occurrences";

function occ(key: string, startMin: number, durationMin: number): Occurrence {
  return {
    key,
    blockId: key,
    date: "2026-11-17",
    startMin,
    durationMin,
    title: key,
    categoryId: null,
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
  };
}

describe("layoutDay", () => {
  it("3 overlapping blocks split the width into 3 columns", () => {
    const result = layoutDay([
      occ("a", 600, 60),
      occ("b", 600, 60),
      occ("c", 600, 60),
    ]);
    expect(result.map((p) => p.cols)).toEqual([3, 3, 3]);
    expect(result.map((p) => p.col).sort()).toEqual([0, 1, 2]);
  });

  it("blocks one after another do not split the width", () => {
    const result = layoutDay([occ("a", 600, 60), occ("b", 660, 60)]);
    expect(result).toEqual([
      { key: "a", col: 0, cols: 1 },
      { key: "b", col: 0, cols: 1 },
    ]);
  });

  it("a chain of overlaps makes one group but frees columns", () => {
    // a 10-12, b 11-13 (overlaps a), c 12-13 (overlaps b, not a) -> c returns to column 0
    const result = layoutDay([
      occ("a", 600, 120),
      occ("b", 660, 120),
      occ("c", 720, 60),
    ]);
    expect(result.find((p) => p.key === "c")).toEqual({
      key: "c",
      col: 0,
      cols: 2,
    });
    expect(result.every((p) => p.cols === 2)).toBe(true);
  });
});

describe("dayNumbers", () => {
  it("planned is the sum of durations, free is counted from merged intervals in the 8–20 window", () => {
    const numbers = dayNumbers([occ("a", 540, 120), occ("b", 600, 120)], []);
    expect(numbers.plannedMin).toBe(240);
    expect(numbers.freeMin).toBe(540);
  });

  it("a 07–09 block takes only 08–09 from the free time", () => {
    const numbers = dayNumbers([occ("a", 420, 120)], []);
    expect(numbers.freeMin).toBe(660);
  });

  it("tasks", () => {
    const numbers = dayNumbers([], [{ done: true }, { done: false }, { done: true }]);
    expect(numbers).toEqual({
      plannedMin: 0,
      freeMin: 720,
      tasksDone: 2,
      tasksTotal: 3,
    });
  });
});

describe("nowLine", () => {
  it("returns the minutes for today and null for another day", () => {
    expect(nowLine({ date: "2026-11-17", minutes: 615 }, "2026-11-17")).toBe(
      615,
    );
    expect(
      nowLine({ date: "2026-11-17", minutes: 615 }, "2026-11-18"),
    ).toBeNull();
  });
});
