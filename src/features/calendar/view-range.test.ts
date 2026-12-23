import { describe, expect, it } from "vitest";
import {
  isoWeekNumber,
  parseCalendarParams,
  shiftDate,
  viewRange,
  weekdayOf,
} from "./view-range";

describe("viewRange", () => {
  it("a week from Monday", () => {
    const range = viewRange("tydzien", "2026-11-18", "mon");
    expect(range.from).toBe("2026-11-16");
    expect(range.to).toBe("2026-11-22");
    expect(range.days).toHaveLength(7);
  });

  it("a week from Sunday", () => {
    const range = viewRange("tydzien", "2026-11-18", "sun");
    expect([range.from, range.to]).toEqual(["2026-11-15", "2026-11-21"]);
  });

  it("a day is a single day", () => {
    expect(viewRange("dzien", "2026-11-18", "mon")).toEqual({
      from: "2026-11-18",
      to: "2026-11-18",
      days: ["2026-11-18"],
    });
  });

  it("a month is 6 full weeks of the grid", () => {
    const range = viewRange("miesiac", "2026-11-18", "mon");
    expect([range.from, range.to]).toEqual(["2026-10-26", "2026-12-06"]);
    expect(range.days).toHaveLength(42);
  });
});

describe("parseCalendarParams", () => {
  it("a bad view and date give the defaults", () => {
    expect(
      parseCalendarParams({ widok: "x", data: "2026-13-40" }, "2026-11-17"),
    ).toEqual({
      view: "tydzien",
      date: "2026-11-17",
    });
  });

  it("valid parameters pass", () => {
    expect(
      parseCalendarParams(
        { widok: "miesiac", data: "2026-02-28" },
        "2026-11-17",
      ),
    ).toEqual({
      view: "miesiac",
      date: "2026-02-28",
    });
  });

  it("a date that does not exist (30 February) and missing parameters", () => {
    expect(parseCalendarParams({ data: "2026-02-30" }, "2026-11-17").date).toBe(
      "2026-11-17",
    );
    expect(parseCalendarParams({}, "2026-11-17")).toEqual({
      view: "tydzien",
      date: "2026-11-17",
    });
  });
});

describe("shiftDate", () => {
  it("a month limits the day to the length of the month", () => {
    expect(shiftDate("miesiac", "2026-01-31", 1)).toBe("2026-02-28");
    expect(shiftDate("miesiac", "2026-01-15", -1)).toBe("2025-12-15");
  });
  it("day and week", () => {
    expect(shiftDate("dzien", "2026-11-30", 1)).toBe("2026-12-01");
    expect(shiftDate("tydzien", "2026-11-18", -1)).toBe("2026-11-11");
  });
});

describe("isoWeekNumber", () => {
  it("ISO week numbers", () => {
    expect(isoWeekNumber("2026-11-17")).toBe(47);
    expect(isoWeekNumber("2026-01-01")).toBe(1);
    expect(isoWeekNumber("2027-01-01")).toBe(53);
    expect(isoWeekNumber("2024-12-30")).toBe(1);
  });
});

describe("weekdayOf and the month view from Sunday", () => {
  it("weekdayOf: 1 = Mon … 7 = Sun", () => {
    expect(weekdayOf("2026-11-16")).toBe(1);
    expect(weekdayOf("2026-11-22")).toBe(7);
  });

  it("a month from Sunday starts on 1 Nov (a Sunday)", () => {
    const range = viewRange("miesiac", "2026-11-18", "sun");
    expect([range.from, range.to]).toEqual(["2026-11-01", "2026-12-12"]);
    expect(range.days).toHaveLength(42);
  });
});

it("a date in the address outside the years of the app becomes today", () => {
  expect(parseCalendarParams({ widok: "dzien", data: "9999-12-15" }, "2026-11-17").date).toBe("2026-11-17");
  expect(parseCalendarParams({ widok: "dzien", data: "2099-12-15" }, "2026-11-17").date).toBe("2099-12-15");
});
