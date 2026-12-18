import { describe, expect, it } from "vitest";
import { addDays } from "@/features/calendar/view-range";
import { insightBars, sleepInsight } from "./insight";
import type { Checks, Habit } from "./model";
import type { SleepLog } from "./sleep";

const TODAY = "2026-11-17";

const makeHabit = (id: string): Habit => ({
  id,
  name: id,
  remindAt: null,
  showOnToday: true,
  createdAt: "2026-01-01T00:00:00Z",
  countsReading: false,
  icon: "act",
  color: "szalwia",
  links: [],
  schedules: [{ validFrom: "2026-01-01", type: "daily", weekdays: [], timesPerWeek: null }],
});

// a sleep entry with the wake-up date; the length in minutes from 23:00
const makeNight = (date: string, min: number): SleepLog => {
  const end = (23 * 60 + min) % 1440;
  const hh = String(Math.floor(end / 60)).padStart(2, "0");
  const mm = String(end % 60).padStart(2, "0");
  return { date, sleptAt: "23:00", wokeAt: `${hh}:${mm}`, feeling: null, tags: [], note: null, wakeups: null };
};

// checked[i] says whether the habit was checked on the day before night i
function sample(checked: boolean[], withHabit: number, withoutHabit: number) {
  const habit = makeHabit("a");
  const checks: Checks = new Map([["a", new Set<string>()]]);
  const logs: SleepLog[] = [];
  checked.forEach((done, i) => {
    const wakeDate = addDays(TODAY, -i);
    if (done) checks.get("a")!.add(addDays(wakeDate, -1));
    logs.push(makeNight(wakeDate, done ? withHabit : withoutHabit));
  });
  return { habit, checks, logs };
}

describe("sleepInsight", () => {
  it("under 10 nights it collects data", () => {
    const { habit, checks, logs } = sample(Array(9).fill(true), 480, 400);
    expect(sleepInsight([habit], checks, logs, TODAY)).toEqual({ state: "collecting", nights: 9 });
  });

  it("10 nights, groups of 3 and 7, a 60 min difference: the insight is ready", () => {
    const { habit, checks, logs } = sample([true, true, true, false, false, false, false, false, false, false], 480, 420);
    const insight = sleepInsight([habit], checks, logs, TODAY);
    expect(insight).toMatchObject({ state: "ready", withMin: 480, withoutMin: 420, withN: 3, withoutN: 7, diffMin: 60, nights: 10 });
  });

  it("2 nights in a group are not enough", () => {
    const { habit, checks, logs } = sample([true, true, ...Array(8).fill(false)], 480, 420);
    expect(sleepInsight([habit], checks, logs, TODAY)).toEqual({ state: "none" });
  });

  it("a 9 min difference is not enough, 10 min is", () => {
    const checked = [true, true, true, ...Array(7).fill(false)];
    expect(sleepInsight([sample(checked, 429, 420).habit], sample(checked, 429, 420).checks, sample(checked, 429, 420).logs, TODAY)).toEqual({ state: "none" });
    const d = sample(checked, 430, 420);
    expect(sleepInsight([d.habit], d.checks, d.logs, TODAY)).toMatchObject({ state: "ready", diffMin: 10 });
  });

  it("a tie goes to the first habit, and a bigger difference wins over the order", () => {
    const checked = [true, true, true, ...Array(7).fill(false)];
    const d = sample(checked, 480, 420);
    const b = makeHabit("b");
    d.checks.set("b", new Set(d.checks.get("a")));
    const tie = sleepInsight([d.habit, b], d.checks, d.logs, TODAY);
    expect(tie).toMatchObject({ state: "ready", habit: { id: "a" } });
    expect(sleepInsight([b, d.habit], d.checks, d.logs, TODAY)).toMatchObject({ state: "ready", habit: { id: "b" } });
    // habit c is checked on the days of long sleep and on two of short sleep: a bigger difference than a
    const c = makeHabit("c");
    d.checks.set("c", new Set([addDays(TODAY, -1), addDays(TODAY, -2), addDays(TODAY, -3), addDays(TODAY, -4)]));
    d.logs[3] = makeNight(addDays(TODAY, -3), 480); // the night after day −4 is long too
    const insight = sleepInsight([d.habit, b, c], d.checks, d.logs, TODAY);
    expect(insight).toMatchObject({ state: "ready", habit: { id: "c" }, withN: 4, diffMin: 60 });
  });

  it("an archived habit gives no insight", () => {
    const { checks, logs } = sample([true, true, true, ...Array(7).fill(false)], 480, 420);
    // Archived today, after all the nights: without the filter the insight would be ready
    const archivedHabit = { ...makeHabit("a"), schedules: [...makeHabit("a").schedules, { validFrom: TODAY, type: "paused" as const, weekdays: [], timesPerWeek: null }] };
    expect(sleepInsight([archivedHabit], checks, logs, TODAY)).toEqual({ state: "none" });
  });

  it("days outside the plan do not count in the group without the habit", () => {
    const { checks, logs } = sample([true, true, true, ...Array(7).fill(false)], 480, 420);
    // the habit started only 3 days ago: earlier nights have no plan
    const fresh = { ...makeHabit("a"), schedules: [{ validFrom: addDays(TODAY, -3), type: "daily" as const, weekdays: [], timesPerWeek: null }] };
    expect(sleepInsight([fresh], checks, logs, TODAY)).toEqual({ state: "none" });
  });
});

it("insight bars: numbers from the design and a visible difference with short sleep", () => {
  expect(insightBars(480, 472, 438)).toEqual({ with: 93, without: 65 });
  expect(insightBars(480, 340, 310)).toEqual({ with: 30, without: 15 });
  expect(insightBars(480, 540, 500)).toEqual({ with: 100, without: 67 });
});
