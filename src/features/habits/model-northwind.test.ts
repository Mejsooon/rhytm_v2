import { describe, expect, it } from "vitest";
import { addDays } from "@/features/calendar/view-range";
import {
  habitInitials,
  lastSevenDays,
  weeklyRates,
  weeksBefore,
  type Checks,
  type Habit,
  type ScheduleVersion,
} from "./model";
import { sleepSummary, sleepTimeBars, type SleepLog } from "./sleep";

// 2026-11-17 is a Tuesday
const TODAY = "2026-11-17";

function makeHabit(id: string, schedules: ScheduleVersion[], name = id): Habit {
  return { id, name, remindAt: null, showOnToday: true, createdAt: "2026-01-01T00:00:00Z", countsReading: false, icon: "act", color: "szalwia", links: [], schedules };
}
const daily = (validFrom: string): ScheduleVersion => ({ validFrom, type: "daily", weekdays: [], timesPerWeek: null });
const onWeekdays = (validFrom: string, weekdays: number[]): ScheduleVersion => ({ validFrom, type: "weekdays", weekdays, timesPerWeek: null });
const weekly = (validFrom: string, n: number): ScheduleVersion => ({ validFrom, type: "times_per_week", weekdays: [], timesPerWeek: n });
const checksOf = (id: string, ...dates: string[]): Checks => new Map([[id, new Set(dates)]]);

describe("habitInitials", () => {
  it("initials", () => {
    expect(habitInitials("Czytanie 20 min")).toBe("CZ");
    expect(habitInitials("Bez telefonu po 23:00")).toBe("BT");
    expect(habitInitials("Woda 2 l")).toBe("WO");
    expect(habitInitials("Woda")).toBe("WO");
    expect(habitInitials("  ")).toBe("?");
  });
});

describe("lastSevenDays", () => {
  it("Mon, Wed, Fri: days outside the schedule are off, planned and not done are missed, today unchecked is future", () => {
    const h = makeHabit("r", [onWeekdays("2026-10-01", [1, 3, 5])]); // Mon, Wed, Fri
    // the window: Wed 11 … Tue 17
    const states = lastSevenDays(h, checksOf("r", "2026-11-11", "2026-11-13"), TODAY);
    expect(states).toEqual(["done", "off", "done", "off", "off", "missed", "off"]);
  });
  it("a planned today without a check = future; a habit started inside the window has earlier days off", () => {
    const h = makeHabit("w", [daily("2026-11-15")]);
    expect(lastSevenDays(h, new Map(), TODAY)).toEqual(["off", "off", "off", "off", "missed", "missed", "future"]);
  });
});

describe("weeklyRates", () => {
  it("a schedule changed on Sunday: the week counts with the goal of most days", () => {
    const h = makeHabit("a", [weekly("2026-10-01", 3), onWeekdays("2026-11-01", [1, 3, 5])]);
    const rates = weeklyRates(h, checksOf("a", "2026-10-27", "2026-10-29"), TODAY, "mon", 4);
    expect(rates.map((x) => x.target)).toEqual([3, 3, 3, 3]);
    expect(rates[0]).toEqual({ from: "2026-10-26", done: 2, target: 3 });
  });

  it("a change on Sunday from daily to 2 times keeps the goal from the days", () => {
    const h = makeHabit("a", [daily("2026-10-01"), weekly("2026-11-15", 2)]);
    const daysBefore = ["09", "10", "11", "12", "13", "14"].map((d) => `2026-11-${d}`);
    expect(weeklyRates(h, checksOf("a", ...daysBefore), TODAY, "mon", 2)).toEqual([
      { from: "2026-11-09", done: 6, target: 6 },
      { from: "2026-11-16", done: 0, target: 2 },
    ]);
  });

  it("archiving: X per week late in the week keeps the goal, early does not; planned days count until the pause", () => {
    const targetOf = (v: ScheduleVersion, from: string) => weeklyRates(makeHabit("a", [v, { ...daily(from), type: "paused" }]), new Map(), TODAY, "mon", 2)[0].target;
    expect(targetOf(weekly("2026-10-01", 3), "2026-11-13")).toBe(3);
    expect(targetOf(weekly("2026-10-01", 3), "2026-11-10")).toBe(0);
    expect(targetOf(onWeekdays("2026-10-01", [1, 3, 5]), "2026-11-12")).toBe(2);
  });

  it("restoring in the middle of a week does not reset the goal", () => {
    const h = makeHabit("a", [weekly("2026-10-01", 3), { ...daily("2026-11-01"), type: "paused" }, weekly("2026-11-14", 3)]);
    expect(weeklyRates(h, new Map(), TODAY, "mon", 2)[0].target).toBe(3);
  });

  it("3 times a week with 2 checks → done 2, target 3; weeks before the start have target 0", () => {
    const h = makeHabit("x", [weekly("2026-11-02", 3)]);
    const rates = weeklyRates(h, checksOf("x", "2026-11-16", "2026-11-17"), TODAY, "mon", 3);
    expect(rates).toEqual([
      { from: "2026-11-02", done: 0, target: 3 },
      { from: "2026-11-09", done: 0, target: 3 },
      { from: "2026-11-16", done: 2, target: 3 },
    ]);
    expect(weeklyRates(h, new Map(), TODAY, "mon", 4)[0]).toEqual({ from: "2026-10-26", done: 0, target: 0 });
  });
  it("Mon, Wed, Fri has a goal of 3 in a full week", () => {
    const h = makeHabit("r", [onWeekdays("2026-10-01", [1, 3, 5])]);
    expect(weeklyRates(h, new Map(), TODAY, "mon", 1)[0].target).toBe(3);
  });
});

it("weeksBefore counts 84 days up to the day before archiving, from the oldest week", () => {
  const all = Array.from({ length: 100 }, (_, i) => addDays(TODAY, i - 90));
  const weeks = weeksBefore(checksOf("a", ...all), "a", TODAY);
  expect(weeks).toEqual(Array(12).fill(7));
  // The first and last day of the window; the archiving day and the 85th day back are already outside
  const edges = checksOf("a", addDays(TODAY, -85), addDays(TODAY, -84), addDays(TODAY, -1), TODAY);
  expect(weeksBefore(edges, "a", TODAY)).toEqual([1, ...Array(10).fill(0), 1]);
  expect(weeksBefore(new Map(), "a", TODAY)).toEqual(Array(12).fill(0));
});

describe("sleep: times and summary", () => {
  const log = (date: string, sleptAt: string, wokeAt: string): SleepLog => ({ date, sleptAt, wokeAt, wakeups: null, feeling: null, tags: [], note: null });
  it("time bars: 23:40→07:20, and after midnight it lies later; no entry = null", () => {
    const bars = sleepTimeBars([log("2026-11-17", "23:40", "07:20"), log("2026-11-16", "00:30", "08:00")], TODAY, 14);
    expect(bars).toHaveLength(14);
    expect(bars[13]).toEqual({ date: TODAY, startMin: 700, minutes: 460 });
    expect(bars[12].startMin).toBe(750);
    expect(bars[0]).toEqual({ date: "2026-11-04", startMin: null, minutes: null });
  });
  it("sleepSummary without entries: only null", () => {
    expect(sleepSummary([], TODAY, 14, 480)).toEqual({ avg: null, metGoal: 0, nights: 0, regularity: null, avgSleptAt: null, avgWokeAt: null });
  });
  it("sleepSummary: average times", () => {
    const summary = sleepSummary([log("2026-11-17", "23:00", "07:00"), log("2026-11-16", "23:00", "07:00")], TODAY, 14, 480);
    expect(summary).toMatchObject({ avg: 480, metGoal: 2, nights: 2, regularity: 0, avgSleptAt: 1380, avgWokeAt: 420 });
  });
});
