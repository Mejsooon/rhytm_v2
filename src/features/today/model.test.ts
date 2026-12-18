import { describe, expect, it } from "vitest";
import type { Habit } from "@/features/habits/model";
import {
  blocksCountLabel,
  todayHabits,
  isoWeekNumber,
  parseQuickRun,
  weekStart,
} from "./model";

// 2026-11-18 is a Wednesday; the week from Monday: 16–22.11, from Sunday: 15–21.11
const TODAY = "2026-11-18";
const MONDAY = "2026-11-16";

function habit(id: string, validFrom: string): Habit {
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
    schedules: [{ validFrom, type: "daily", weekdays: [], timesPerWeek: null }],
  };
}

describe("weekStart and isoWeekNumber", () => {
  it("week start from Monday and from Sunday, the ISO number", () => {
    expect(weekStart("2026-11-18", "mon")).toBe("2026-11-16");
    expect(weekStart("2026-11-18", "sun")).toBe("2026-11-15");
    // with weeks from Monday, a Sunday belongs to the week that is ending
    expect(weekStart("2026-11-22", "mon")).toBe("2026-11-16");
    expect(weekStart("2026-11-22", "sun")).toBe("2026-11-22");
    expect(isoWeekNumber("2026-11-17")).toBe(47);
  });
});

describe("parseQuickRun", () => {
  it("the distance before km and the kind from words", () => {
    expect(parseQuickRun("8 km spokojnie")).toEqual({
      distanceKm: 8,
      kind: "easy",
    });
    expect(parseQuickRun("10,5km tempo")).toEqual({
      distanceKm: 10.5,
      kind: "tempo",
    });
    expect(parseQuickRun("długi bieg")).toEqual({
      distanceKm: null,
      kind: "long",
    });
    expect(parseQuickRun("Interwały 6 KM")).toEqual({
      distanceKm: 6,
      kind: "intervals",
    });
    expect(parseQuickRun("zawody 21.1 km")).toEqual({
      distanceKm: 21.1,
      kind: "race",
    });
    // several kind words: the first one in the text wins
    expect(parseQuickRun("tempo potem spokojnie").kind).toBe("tempo");
    expect(parseQuickRun("spokojnie, potem tempo").kind).toBe("easy");
    expect(parseQuickRun("12 km długi z interwałami").kind).toBe("long");
    // a number without "km" is not a distance
    expect(parseQuickRun("bieg o 7")).toEqual({
      distanceKm: null,
      kind: "easy",
    });
  });
});

describe("todayHabits", () => {
  const twiceWeekly: Habit = {
    ...habit("x", "2026-01-01"),
    schedules: [
      {
        validFrom: "2026-01-01",
        type: "times_per_week",
        weekdays: [],
        timesPerWeek: 2,
      },
    ],
  };
  // Wednesday 18.11 is number 3; a Monday-only habit
  const mondaysOnly: Habit = {
    ...habit("pn", "2026-01-01"),
    schedules: [
      {
        validFrom: "2026-01-01",
        type: "weekdays",
        weekdays: [1],
        timesPerWeek: null,
      },
    ],
  };
  const future = habit("p", "2026-12-01");

  it("scheduled today + X times a week, in input order, with the streak and label", () => {
    const daily = habit("d", "2026-01-01");
    const result = todayHabits({
      today: TODAY,
      weekStart: "mon",
      habits: [daily, mondaysOnly, twiceWeekly, future],
      checks: new Map([
        ["d", new Set(["2026-11-15", "2026-11-16", "2026-11-17", TODAY])],
        ["x", new Set(["2026-11-17"])],
      ]),
    });
    expect(result.map((h) => h.id)).toEqual(["d", "x"]);
    // 18, 17, 16, 15 checked; 14 not → streak 4 (checked today)
    expect(result[0]).toEqual({
      id: "d",
      name: "d",
      done: true,
      streak: { value: 4, unit: "days" },
      streakLabel: "4 dni z rzędu",
      hot: true,
    });
    // X times a week: 1 check of 2 in the current week (not met, but it does not break the streak), none before
    expect(result[1]).toMatchObject({
      done: false,
      streak: { value: 0, unit: "weeks" },
      streakLabel: "zacznij passę",
      hot: false,
    });
  });

  it("labels: 1 day, weeks, the \"hot\" threshold at 3", () => {
    const d = habit("d", "2026-01-01");
    const one = todayHabits({
      today: TODAY,
      weekStart: "mon",
      habits: [d],
      checks: new Map([["d", new Set(["2026-11-17"])]]),
    })[0];
    expect(one.streakLabel).toBe("1 dzień z rzędu");
    expect(one.hot).toBe(false);
    const three = todayHabits({
      today: TODAY,
      weekStart: "mon",
      habits: [d],
      checks: new Map([
        ["d", new Set(["2026-11-15", "2026-11-16", "2026-11-17"])],
      ]),
    })[0];
    expect(three.streakLabel).toBe("3 dni z rzędu");
    expect(three.hot).toBe(true);
    // X times a week met in the current week (Monday and today) → 1 week
    const weeks = todayHabits({
      today: TODAY,
      weekStart: "mon",
      habits: [twiceWeekly],
      checks: new Map([["x", new Set(["2026-11-16", TODAY])]]),
    })[0];
    expect(weeks.streak).toEqual({ value: 1, unit: "weeks" });
    expect(weeks.streakLabel).toBe("1 tyg. z rzędu");
  });

  it("X times a week with the goal met this week disappears, unless checked today", () => {
    const doneOn = (...days: string[]) =>
      todayHabits({ today: TODAY, weekStart: "mon", habits: [twiceWeekly], checks: new Map([["x", new Set(days)]]) }).map((h) => h.done);
    expect(doneOn("2026-11-16", "2026-11-17")).toEqual([]);
    expect(doneOn("2026-11-16", "2026-11-17", TODAY)).toEqual([true]);
    // Sunday 15.11 belongs to the previous week
    expect(doneOn("2026-11-15", "2026-11-17")).toEqual([false]);
  });

  it("skips habits with \"pokaż na Dziś\" off", () => {
    const result = todayHabits({
      today: TODAY,
      weekStart: "mon",
      habits: [
        habit("a", "2026-01-01"),
        { ...habit("b", "2026-01-01"), showOnToday: false },
        { ...twiceWeekly, showOnToday: false },
      ],
      checks: new Map(),
    });
    expect(result.map((h) => h.id)).toEqual(["a"]);
  });

  it("a habit scheduled only on Monday shows on Monday", () => {
    const result = todayHabits({
      today: MONDAY,
      weekStart: "mon",
      habits: [mondaysOnly],
      checks: new Map(),
    });
    expect(result.map((h) => h.id)).toEqual(["pn"]);
  });
});

describe("blocksCountLabel", () => {
  it("plural forms", () => {
    expect(
      [0, 1, 2, 4, 5, 11, 12, 14, 15, 21, 22, 24, 25, 112].map(
        blocksCountLabel,
      ),
    ).toEqual([
      "0 bloków",
      "1 blok",
      "2 bloki",
      "4 bloki",
      "5 bloków",
      "11 bloków",
      "12 bloków",
      "14 bloków",
      "15 bloków",
      "21 bloków",
      "22 bloki",
      "24 bloki",
      "25 bloków",
      "112 bloków",
    ]);
  });
});
