import { describe, expect, it } from "vitest";
import type { Habit } from "./model";
import { archivedChoices, describeSchedule, formatDuration, longRange, streakLabel, streakUnit } from "./text";

describe("describeSchedule", () => {
  it("the texts from the designs", () => {
    expect(
      describeSchedule({
        validFrom: "2026-11-01",
        type: "daily",
        weekdays: [],
        timesPerWeek: null,
      }),
    ).toBe("codziennie");
    expect(
      describeSchedule({
        validFrom: "2026-11-01",
        type: "weekdays",
        weekdays: [7, 1, 5, 3],
        timesPerWeek: null,
      }),
    ).toBe("pn, śr, pt, nd");
    expect(
      describeSchedule({
        validFrom: "2026-11-01",
        type: "times_per_week",
        weekdays: [],
        timesPerWeek: 4,
      }),
    ).toBe("4× w tygodniu");
  });
});

describe("formatDuration", () => {
  it("h:mm", () => {
    expect(formatDuration(432)).toBe("7:12");
    expect(formatDuration(441)).toBe("7:21");
    expect(formatDuration(480)).toBe("8:00");
    expect(formatDuration(45)).toBe("0:45");
  });
});

describe("streakLabel", () => {
  it("inflected days, and weeks", () => {
    expect(streakLabel({ value: 1, unit: "days" })).toBe("1 dzień");
    expect(streakLabel({ value: 2, unit: "days" })).toBe("2 dni");
    expect(streakLabel({ value: 12, unit: "days" })).toBe("12 dni");
    expect(streakLabel({ value: 0, unit: "days" })).toBe("0 dni");
    expect(streakLabel({ value: 3, unit: "weeks" })).toBe("3 tyg.");
    expect(streakLabel({ value: 1, unit: "weeks" })).toBe("1 tyg.");
  });
});

describe("archivedChoices", () => {
  it("only archived habits, with the number of checks and the longest streak", () => {
    const habit = (id: string, paused: boolean): Habit => ({
      id,
      name: id,
      remindAt: null,
      showOnToday: true,
      createdAt: "",
      countsReading: false,
      icon: "act",
      color: "szalwia",
      links: [],
      schedules: [
        { validFrom: "2026-11-01", type: "daily", weekdays: [], timesPerWeek: null },
        ...(paused ? [{ validFrom: "2026-11-10", type: "paused" as const, weekdays: [], timesPerWeek: null }] : []),
      ],
    });
    const checks = new Map([
      ["a", new Set(["2026-11-01", "2026-11-02", "2026-11-05"])],
      ["b", new Set(["2026-11-01"])],
    ]);
    expect(archivedChoices([habit("a", true), habit("b", true), habit("c", false)], checks, "2026-11-17", "mon")).toEqual([
      { id: "a", name: "a", note: "3 odhaczenia, najdłuższa seria 2 dni" },
      { id: "b", name: "b", note: "1 odhaczenie, najdłuższa seria 1 dzień" },
    ]);
  });
});

it("streakUnit: days, times and weeks by schedule", () => {
  expect([0, 1, 2].map((n) => streakUnit("daily", n))).toEqual(["dni", "dzień", "dni"]);
  expect([1, 5].map((n) => streakUnit("weekdays", n))).toEqual(["raz", "razy"]);
  expect(streakUnit("times_per_week", 1)).toBe("tyg.");
});

describe("longRange", () => {
  it("the same month, two months, another year and a single day", () => {
    const range = (from: string, to: string) => longRange(from, to, "2026-11-17");
    expect(range("2026-10-20", "2026-10-31")).toBe("20–31 października");
    expect(range("2026-09-28", "2026-10-03")).toBe("28 września – 3 października");
    expect(range("2025-12-28", "2026-01-03")).toBe("28 grudnia 2025 – 3 stycznia");
    expect(range("2026-11-16", "2026-11-16")).toBe("16 listopada");
  });
});
