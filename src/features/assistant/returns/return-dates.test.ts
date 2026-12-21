import { describe, expect, it } from "vitest";

import { returnChoices, returnDayOf } from "./return-dates";

describe("the days to choose from", () => {
  it("the next Monday, a week and two weeks", () => {
    expect(returnChoices("2026-11-17")).toEqual([
      { date: "2026-11-23", label: "pon. 23.11", note: "po weekendzie" },
      { date: "2026-11-24", label: "wt. 24.11", note: "za tydzień" },
      { date: "2026-12-01", label: "wt. 1.12", note: "za dwa tygodnie" },
    ]);
  });

  it("a Monday gives the same day only once, a Sunday the day after", () => {
    expect(returnChoices("2026-11-16").map((c) => c.date)).toEqual(["2026-11-23", "2026-11-30"]);
    expect(returnChoices("2026-11-22").map((c) => c.date)).toEqual(["2026-11-23", "2026-11-29", "2026-12-06"]);
  });
});

it("only an open return has a day, and a prepared review has none", () => {
  const agreement = { kind: "agreement", dueOn: "2026-11-23" } as const;
  expect(returnDayOf([{ ...agreement, state: "dropped" }, { ...agreement, state: "done" }])).toBeUndefined();
  expect(returnDayOf([{ ...agreement, state: "dropped" }, { ...agreement, state: "ready" }])).toBe("2026-11-23");
  expect(returnDayOf([{ kind: "data", dueOn: null, state: "waiting" }])).toBe("data");
  expect(returnDayOf([{ kind: "review", dueOn: null, state: "ready" }])).toBeUndefined();
  expect(returnDayOf([{ kind: "resume", dueOn: "2026-11-17", state: "ready" }])).toBeUndefined();
});
