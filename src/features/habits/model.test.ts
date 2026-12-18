import { describe, expect, it } from "vitest";
import { addDays } from "@/features/calendar/view-range";
import {
  canCheck,
  currentStreak,
  dayStats,
  heatmapWeeks,
  isMinutes,
  isPlanned,
  longestStreak,
  scheduleOn,
  recordStreak,
  successRate,
  successRate30,
  totalChecks,
  weekProgress,
  type Checks,
  type Habit,
  type ScheduleVersion,
} from "./model";

// 2026-11-17 is a Tuesday, 2026-11-01 is a Sunday
const TODAY = "2026-11-17";

function makeHabit(id: string, schedules: ScheduleVersion[]): Habit {
  return {
    id,
    name: id,
    remindAt: null,
    showOnToday: true,
    createdAt: "2026-01-01T00:00:00Z",
    countsReading: false,
    icon: "act",
    color: "szalwia",
    links: [],
    schedules,
  };
}

const daily = (validFrom: string): ScheduleVersion => ({
  validFrom,
  type: "daily",
  weekdays: [],
  timesPerWeek: null,
});

const onWeekdays = (validFrom: string, weekdays: number[]): ScheduleVersion => ({
  validFrom,
  type: "weekdays",
  weekdays,
  timesPerWeek: null,
});

const weekly = (validFrom: string, n: number): ScheduleVersion => ({
  validFrom,
  type: "times_per_week",
  weekdays: [],
  timesPerWeek: n,
});

function daysFrom(from: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addDays(from, i));
}

describe("scheduleOn / isPlanned / canCheck", () => {
  const h = makeHabit("a", [
    daily("2026-11-01"),
    onWeekdays("2026-11-10", [1, 3, 5]),
  ]);

  it("a schedule change: the version with the greatest validFrom ≤ the day", () => {
    expect(isPlanned(h, "2026-11-04")).toBe(true); // Wed, daily version
    expect(isPlanned(h, "2026-11-05")).toBe(true); // Thu, daily version
    expect(isPlanned(h, "2026-11-11")).toBe(true); // Wed, Mon/Wed/Fri version
    expect(isPlanned(h, "2026-11-12")).toBe(false); // Thu, Mon/Wed/Fri version
    expect(scheduleOn(h, "2026-11-09")?.type).toBe("daily");
    expect(scheduleOn(h, "2026-11-10")?.type).toBe("weekdays");
  });

  it("the day before the first validFrom means no habit", () => {
    expect(scheduleOn(h, "2026-10-31")).toBeNull();
    expect(isPlanned(h, "2026-10-31")).toBe(false);
    expect(canCheck(h, "2026-10-31", TODAY)).toBe(false);
  });

  it("canCheck: not in the future, not on an unscheduled day, X per week on any day", () => {
    expect(canCheck(h, "2026-11-16", TODAY)).toBe(true); // Mon
    expect(canCheck(h, "2026-11-12", TODAY)).toBe(false); // Thu, unscheduled
    expect(canCheck(h, "2026-11-18", TODAY)).toBe(false); // tomorrow
    const t = makeHabit("t", [weekly("2026-11-01", 3)]);
    expect(canCheck(t, "2026-11-12", TODAY)).toBe(true);
    expect(canCheck(t, TODAY, TODAY)).toBe(true);
    expect(isPlanned(t, "2026-11-12")).toBe(false);
  });
});

describe("dayStats", () => {
  const a = makeHabit("a", [daily("2026-11-01")]);
  const b = makeHabit("b", [weekly("2026-11-01", 3)]);

  it("X per week counts only once checked", () => {
    const checks: Checks = new Map([["a", new Set([TODAY])]]);
    const before = dayStats([a, b], checks, TODAY, TODAY);
    expect(before.planned).toBe(1);
    expect(before.done).toBe(1);
    expect(before.percent).toBe(100);

    checks.set("b", new Set([TODAY]));
    const after = dayStats([a, b], checks, TODAY, TODAY);
    expect(after.planned).toBe(2);
    expect(after.done).toBe(2);
    expect(after.percent).toBe(100);
  });

  it("a day without a plan and a future day have percent null", () => {
    const checks: Checks = new Map();
    expect(dayStats([a, b], checks, "2026-10-20", TODAY).percent).toBeNull();
    expect(dayStats([a], checks, "2026-11-18", TODAY).percent).toBeNull();
    expect(dayStats([a], checks, "2026-11-16", TODAY).percent).toBe(0);
  });
});

describe("streaks", () => {
  it("daily streak: an unchecked today does not break it", () => {
    const h = makeHabit("a", [daily("2026-11-01")]);
    const checks: Checks = new Map([
      ["a", new Set(["2026-11-14", "2026-11-15", "2026-11-16"])],
    ]);
    expect(currentStreak(h, checks, TODAY, "mon")).toEqual({
      value: 3,
      unit: "days",
    });

    checks.get("a")!.add(TODAY);
    expect(currentStreak(h, checks, TODAY, "mon")).toEqual({
      value: 4,
      unit: "days",
    });
  });

  it("daily streak: a missing 15 November breaks it", () => {
    const h = makeHabit("a", [daily("2026-11-01")]);
    const checks: Checks = new Map([
      ["a", new Set(["2026-11-14", "2026-11-16"])],
    ]);
    expect(currentStreak(h, checks, TODAY, "mon")).toEqual({
      value: 1,
      unit: "days",
    });
  });

  it("a streak with weekdays: unscheduled days do not break it", () => {
    const h = makeHabit("a", [onWeekdays("2026-11-01", [1, 3, 5])]);
    const checks: Checks = new Map([
      ["a", new Set(["2026-11-09", "2026-11-11", "2026-11-13", "2026-11-16"])],
    ]);
    expect(currentStreak(h, checks, TODAY, "mon")).toEqual({
      value: 4,
      unit: "days",
    });
  });

  it("weekly streak: an unmet current week does not break it", () => {
    const h = makeHabit("t", [weekly("2026-11-01", 3)]);
    const checks: Checks = new Map([
      [
        "t",
        new Set([
          "2026-11-03",
          "2026-11-04",
          "2026-11-05",
          "2026-11-10",
          "2026-11-12",
          "2026-11-14",
          "2026-11-16",
        ]),
      ],
    ]);
    expect(currentStreak(h, checks, TODAY, "mon")).toEqual({
      value: 2,
      unit: "weeks",
    });
  });

  it("weekly streak: a week with another schedule type breaks it", () => {
    const h = makeHabit("t", [daily("2026-10-01"), weekly("2026-11-09", 2)]);
    const checks: Checks = new Map([
      [
        "t",
        new Set([
          "2026-11-03",
          "2026-11-04",
          "2026-11-10",
          "2026-11-12",
          "2026-11-16",
        ]),
      ],
    ]);
    expect(currentStreak(h, checks, TODAY, "mon")).toEqual({
      value: 1,
      unit: "weeks",
    });
  });

  it("the longest daily and weekly streak", () => {
    const h = makeHabit("a", [daily("2026-11-01")]);
    const checks: Checks = new Map([
      [
        "a",
        new Set([
          ...daysFrom("2026-11-01", 5),
          "2026-11-14",
          "2026-11-15",
          "2026-11-16",
        ]),
      ],
    ]);
    expect(longestStreak(h, checks, TODAY, "mon")).toEqual({
      value: 5,
      unit: "days",
    });

    const t = makeHabit("t", [weekly("2026-10-01", 1)]);
    // weeks (Mon): 5, 12 and 19 October met, 26 October not, 2 and 9 November met
    const tChecks: Checks = new Map([
      [
        "t",
        new Set([
          "2026-10-06",
          "2026-10-13",
          "2026-10-20",
          "2026-11-03",
          "2026-11-10",
        ]),
      ],
    ]);
    expect(longestStreak(t, tChecks, TODAY, "mon")).toEqual({
      value: 3,
      unit: "weeks",
    });
    expect(currentStreak(t, tChecks, TODAY, "mon")).toEqual({
      value: 2,
      unit: "weeks",
    });
  });

  it("a streak across a version change from daily to Mon/Wed/Fri", () => {
    const h = makeHabit("a", [
      daily("2026-11-01"),
      onWeekdays("2026-11-10", [1, 3, 5]),
    ]);
    // 5 November missing; 6–9 done daily; from 10 November Mon/Wed/Fri: 11, 13, 16 done; today (Tue 17) and 10 November
    // (Tue) unscheduled
    const checks: Checks = new Map([
      [
        "a",
        new Set([
          ...daysFrom("2026-11-06", 4),
          "2026-11-11",
          "2026-11-13",
          "2026-11-16",
        ]),
      ],
    ]);
    expect(currentStreak(h, checks, TODAY, "mon")).toEqual({
      value: 7,
      unit: "days",
    });
    expect(longestStreak(h, checks, TODAY, "mon")).toEqual({
      value: 7,
      unit: "days",
    });
  });

  it("a daily streak across clock changes (29 March and 25 October)", () => {
    const h = makeHabit("a", [daily("2026-03-20")]);
    const checks: Checks = new Map([
      ["a", new Set([...daysFrom("2026-03-27", 5), ...daysFrom("2026-10-23", 5)])],
    ]);
    expect(currentStreak(h, checks, "2026-03-31", "mon")).toEqual({
      value: 5,
      unit: "days",
    });
    expect(currentStreak(h, checks, "2026-10-27", "mon")).toEqual({
      value: 5,
      unit: "days",
    });
  });

  it("X per week started in the middle of the current week", () => {
    // starts on Wed 18 November, today is Thu 19 November; the previous week has no version
    const h = makeHabit("t", [weekly("2026-11-18", 2)]);
    const one: Checks = new Map([["t", new Set(["2026-11-18"])]]);
    expect(currentStreak(h, one, "2026-11-19", "mon")).toEqual({
      value: 0,
      unit: "weeks",
    });
    expect(weekProgress(h, one, "2026-11-19", "mon")).toEqual({
      done: 1,
      target: 2,
    });
    const two: Checks = new Map([["t", new Set(["2026-11-18", "2026-11-19"])]]);
    expect(currentStreak(h, two, "2026-11-19", "mon")).toEqual({
      value: 1,
      unit: "weeks",
    });
    expect(longestStreak(h, two, "2026-11-19", "mon")).toEqual({
      value: 1,
      unit: "weeks",
    });
  });

  it("X per week changed in the middle of a week: the week is judged by the version at its end", () => {
    // 3 per week from 1 November, 2 per week from Wed 18 November; checked on 16 and 18 November. The week of 16–22
    // November ends with the 2 per week version, so 2 checks meet it (as weekProgress shows during that week).
    const h = makeHabit("t", [
      weekly("2026-11-01", 3),
      weekly("2026-11-18", 2),
    ]);
    const checks: Checks = new Map([
      ["t", new Set(["2026-11-16", "2026-11-18"])],
    ]);
    expect(weekProgress(h, checks, "2026-11-18", "mon")).toEqual({
      done: 2,
      target: 2,
    });
    expect(currentStreak(h, checks, "2026-11-18", "mon")).toEqual({
      value: 1,
      unit: "weeks",
    });
    // Mon 23 November: the current week is still empty, the previous one is met
    expect(currentStreak(h, checks, "2026-11-23", "mon")).toEqual({
      value: 1,
      unit: "weeks",
    });
    expect(longestStreak(h, checks, "2026-11-23", "mon")).toEqual({
      value: 1,
      unit: "weeks",
    });
  });

  it("X per week raised in the middle of a week: the new, higher goal counts", () => {
    // 2 per week from 1 November, 3 per week from Wed 11 November; the week of 9–15 November has only 2 checks
    const h = makeHabit("t", [
      weekly("2026-11-01", 2),
      weekly("2026-11-11", 3),
    ]);
    const checks: Checks = new Map([
      ["t", new Set(["2026-11-03", "2026-11-05", "2026-11-09", "2026-11-10"])],
    ]);
    expect(currentStreak(h, checks, TODAY, "mon")).toEqual({
      value: 0,
      unit: "weeks",
    });
    expect(longestStreak(h, checks, TODAY, "mon")).toEqual({
      value: 1,
      unit: "weeks",
    });
  });

  it("a habit that does not apply yet: streak 0", () => {
    const h = makeHabit("a", [daily("2026-12-01")]);
    expect(currentStreak(h, new Map(), TODAY, "mon")).toEqual({
      value: 0,
      unit: "days",
    });
    expect(longestStreak(h, new Map(), TODAY, "mon")).toEqual({
      value: 0,
      unit: "days",
    });
  });
});

describe("successRate30", () => {
  it("X per week: 15 checks in 30 days at 3 per week = 100 (capped)", () => {
    const h = makeHabit("t", [weekly("2026-09-01", 3)]);
    const dates = daysFrom("2026-10-19", 30).filter((_, i) => i % 2 === 0); // 15 dates
    const checks: Checks = new Map([["t", new Set(dates)]]);
    expect(dates).toHaveLength(15);
    expect(successRate30(h, checks, TODAY)).toBe(100);
  });

  it("daily: done / planned in the last 30 days", () => {
    const h = makeHabit("a", [daily("2026-11-01")]); // 17 planned days
    const checks: Checks = new Map([["a", new Set(daysFrom("2026-11-01", 10))]]);
    expect(successRate30(h, checks, TODAY)).toBe(59);
  });

  it("no data gives null", () => {
    const h = makeHabit("a", [daily("2026-12-01")]);
    expect(successRate30(h, new Map(), TODAY)).toBeNull();
  });

  it("X per week younger than 30 days: the denominator is proportional to the days since the start", () => {
    // starts on 11 November → 7 days including 17 November; expected 3 × 7 / 7 = 3
    const h = makeHabit("t", [weekly("2026-11-11", 3)]);
    const checks: Checks = new Map([
      ["t", new Set(["2026-11-12", "2026-11-14", "2026-11-16"])],
    ]);
    expect(successRate30(h, checks, TODAY)).toBe(100);
    // starts 14 days ago (4 November): expected 6, 3 checks → 50
    const h2 = makeHabit("t", [weekly("2026-11-04", 3)]);
    expect(successRate30(h2, checks, TODAY)).toBe(50);
  });

  it("X per week after a daily version: the window from the start of the continuous run of X per week versions", () => {
    // daily from 26 October (20 days), 3 per week from 15 November → the window 15–17 November = 3 days, expected 3 × 3
    // / 7 ≈ 1.29; one check → 78
    const h = makeHabit("t", [daily("2026-10-26"), weekly("2026-11-15", 3)]);
    const checks: Checks = new Map([
      ["t", new Set([...daysFrom("2026-10-26", 20), "2026-11-16"])],
    ]);
    expect(successRate30(h, checks, TODAY)).toBe(78);
    // two consecutive X per week versions are one run: the window from 11 November (7 days), expected 4 × 7 / 7 = 4
    const h2 = makeHabit("t", [
      daily("2026-10-26"),
      weekly("2026-11-11", 2),
      weekly("2026-11-15", 4),
    ]);
    const checks2: Checks = new Map([
      ["t", new Set(["2026-11-12", "2026-11-16"])],
    ]);
    expect(successRate30(h2, checks2, TODAY)).toBe(50);
  });
});

describe("successRate", () => {
  it("three ranges: 7 days, 30 days and from the start", () => {
    // Daily from 1 October (48 days); checked on 1–10 October and 14–17 November
    const h = makeHabit("a", [daily("2026-10-01")]);
    const checks: Checks = new Map([["a", new Set([...daysFrom("2026-10-01", 10), ...daysFrom("2026-11-14", 4)])]]);
    expect(successRate(h, checks, TODAY, 7)).toBe(57);
    expect(successRate(h, checks, TODAY, 30)).toBe(13);
    expect(successRate(h, checks, TODAY, "all")).toBe(29);
  });

  it("from the start: every day by the version that applied then, without checks outside the plan", () => {
    // 3 per week for 14 days (expected 6), then Mon/Wed/Fri on 15–17 November (only Mon 16 November)
    const h = makeHabit("t", [weekly("2026-11-01", 3), onWeekdays("2026-11-15", [1, 3, 5])]);
    const checks: Checks = new Map([["t", new Set(["2026-11-02", "2026-11-04", "2026-11-06", "2026-11-15", "2026-11-16"])]]);
    expect(successRate(h, checks, TODAY, "all")).toBe(57);
    expect(successRate(makeHabit("t", [daily("2026-12-01")]), checks, TODAY, "all")).toBeNull();
  });
});

describe("recordStreak", () => {
  it("record dates in days and in weeks", () => {
    const h = makeHabit("a", [daily("2026-11-01")]);
    const checks: Checks = new Map([["a", new Set([...daysFrom("2026-11-03", 4), ...daysFrom("2026-11-10", 2)])]]);
    expect(recordStreak(h, checks, TODAY, "mon")).toEqual({ value: 4, unit: "days", from: "2026-11-03", to: "2026-11-06" });
    // Starts on Wednesday 4 November: the first week of the record must not begin before the habit
    const t = makeHabit("a", [weekly("2026-11-04", 1)]);
    const tChecks: Checks = new Map([["a", new Set(["2026-11-05", "2026-11-10"])]]);
    expect(recordStreak(t, tChecks, TODAY, "mon")).toEqual({ value: 2, unit: "weeks", from: "2026-11-04", to: "2026-11-15" });
  });
});

describe("weekProgress / totalChecks", () => {
  it("week progress only for X per week", () => {
    const t = makeHabit("t", [weekly("2026-11-01", 4)]);
    const checks: Checks = new Map([
      ["t", new Set(["2026-11-15", "2026-11-16", TODAY])],
    ]);
    expect(weekProgress(t, checks, TODAY, "mon")).toEqual({
      done: 2,
      target: 4,
    });
    expect(weekProgress(t, checks, TODAY, "sun")).toEqual({
      done: 3,
      target: 4,
    });
    expect(
      weekProgress(makeHabit("a", [daily("2026-11-01")]), checks, TODAY, "mon"),
    ).toBeNull();
    expect(totalChecks("t", checks)).toBe(3);
    expect(totalChecks("x", checks)).toBe(0);
  });
});

describe("heatmaps", () => {
  const h = makeHabit("a", [daily("2026-11-01")]);
  const checks: Checks = new Map([["a", new Set(["2026-11-01"])]]);

  it("weeks: continuous dates across the clock change of 25 October", () => {
    const columns = heatmapWeeks([h], checks, 4, "2026-10-27", "mon");
    const dates = columns.flat().map((cell) => cell.date);
    expect(dates).toEqual(daysFrom("2026-10-05", 28));
    expect(columns[2][6].date).toBe("2026-10-25");
    expect(columns[3][0].date).toBe("2026-10-26");
  });

  it("weeks: the last N columns including the current week", () => {
    const columns = heatmapWeeks([h], checks, 4, TODAY, "mon");
    expect(columns).toHaveLength(4);
    expect(columns.every((column) => column.length === 7)).toBe(true);
    expect(columns[0][0].date).toBe("2026-10-26");
    expect(columns[3][0].date).toBe("2026-11-16");
    expect(columns[3][6].date).toBe("2026-11-22");
    expect(columns[3][1].percent).toBe(0); // today, unchecked
    expect(columns[3][2].percent).toBeNull(); // tomorrow

    const nd = heatmapWeeks([h], checks, 13, TODAY, "sun");
    expect(nd).toHaveLength(13);
    expect(nd[12][0].date).toBe("2026-11-15");
  });
});

describe("a pause in the schedule (archive)", () => {
  const version = (validFrom: string, type: "daily" | "paused" | "times_per_week", timesPerWeek: number | null = null) => ({
    validFrom,
    type,
    weekdays: [],
    timesPerWeek,
  });
  const withSchedules = (schedules: ReturnType<typeof version>[]) => ({
    id: "h",
    name: "N",
    remindAt: null,
    showOnToday: true,
    createdAt: "",
    countsReading: false,
    icon: "act" as const,
    color: "szalwia" as const,
    links: [],
    schedules,
  });
  const checkedOn = (...dates: string[]) => new Map([["h", new Set(dates)]]);

  it("a daily streak goes on after restoring, and an archived habit has the streak from before the pause", () => {
    const h = withSchedules([version("2026-11-01", "daily"), version("2026-11-04", "paused"), version("2026-11-10", "daily")]);
    const checks = checkedOn("2026-11-02", "2026-11-03", "2026-11-10");
    expect(currentStreak(h, checks, "2026-11-10", "mon")).toEqual({ value: 3, unit: "days" });
    const archivedHabit = withSchedules(h.schedules.slice(0, 2));
    expect(longestStreak(archivedHabit, checks, "2026-11-08", "mon").value).toBe(2);
    expect(currentStreak(archivedHabit, checks, "2026-11-08", "mon").value).toBe(2);
  });

  it("a weekly streak: weeks with a pause do not break it", () => {
    // The week of 2–8 November met, 9–22 November a pause (with the rest of the week), active again from 18 November,
    // 23–29 November met
    const h = withSchedules([
      version("2026-11-02", "times_per_week", 1),
      version("2026-11-10", "paused"),
      version("2026-11-18", "times_per_week", 1),
    ]);
    const checks = checkedOn("2026-11-03", "2026-11-24");
    expect(currentStreak(h, checks, "2026-11-24", "mon")).toEqual({ value: 2, unit: "weeks" });
    expect(longestStreak(h, checks, "2026-11-24", "mon").value).toBe(2);
  });
});

it("isMinutes: minutes in any spelling, nothing else", () => {
  for (const unit of ["min", "min.", "Minut", "minuta", "minuty"]) expect(isMinutes(unit)).toBe(true);
  for (const unit of [null, "", "minu", "mini", "l", "stron", "h"]) expect(isMinutes(unit)).toBe(false);
});
