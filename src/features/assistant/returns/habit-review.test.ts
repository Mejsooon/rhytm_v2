import { describe, expect, it } from "vitest";

import { addDays } from "@/features/calendar/view-range";
import type { Checks, Habit, ScheduleVersion } from "@/features/habits/model";
import { pickHabits, type HabitReview } from "./habit-review";

const TODAY = "2026-11-17";
type Plan = Omit<ScheduleVersion, "validFrom">;
const DAILY: Plan = { type: "daily", weekdays: [], timesPerWeek: null };
const weekly = (timesPerWeek: number): Plan => ({ type: "times_per_week", weekdays: [], timesPerWeek });
const habit = (id: string, ...schedules: ScheduleVersion[]): Habit => ({
  id, name: id, remindAt: null, showOnToday: true, createdAt: "", countsReading: false, icon: "act", color: "szalwia", links: [],
  schedules: schedules.length > 0 ? schedules : [{ ...DAILY, validFrom: "2026-01-01" }],
});
// Done on each of the last days
const done = (days: Record<string, number>): Checks => new Map(Object.entries(days).map(([id, n]) => [id, new Set(Array.from({ length: n }, (_, i) => addDays(TODAY, -i)))]));
const reviewed = (habitId: string, reviewedOn: string, skip = false): HabitReview => ({ habitId, reviewedOn, skip });
const pick = (habits: Habit[], days: Record<string, number>, reviews: HabitReview[] = []) => pickHabits(habits, done(days), reviews, TODAY);

describe("pickHabits", () => {
  it("names the weakest one under 60% of its plan and the best one", () => {
    expect(pick([habit("a"), habit("b"), habit("c")], { a: 29, b: 17, c: 12 })).toMatchObject({ best: { habit: { id: "a" }, done: 29, expected: 30 }, weakest: { habit: { id: "c" }, done: 12, expected: 30 }, perWeek: 3 });
    expect(pick([habit("a"), habit("b")], { a: 29, b: 18 })).toBeNull();
    expect(pick([habit("a"), habit("b")], { a: 12, b: 17 })).toMatchObject({ best: null, weakest: { habit: { id: "a" } } });
    expect(pick([], {})).toBeNull();
  });

  it("leaves out the archived, the skipped and the ones without 28 days of the present kind of plan", () => {
    const paused: Plan = { type: "paused", weekdays: [], timesPerWeek: null };
    const from = (validFrom: string) => ({ ...DAILY, validFrom });
    expect(pick([habit("a", from("2026-01-01"), { ...paused, validFrom: "2026-11-01" })], {})).toBeNull();
    expect(pick([habit("a")], {}, [reviewed("a", "2026-10-01", true)])).toBeNull();
    expect(pick([habit("a", from("2026-10-21"))], {})).toBeNull();
    expect(pick([habit("a", from("2026-10-20"))], {})).not.toBeNull();
    // Back from the archive, or given another kind of plan, a week ago
    expect(pick([habit("a", from("2026-01-01"), { ...paused, validFrom: "2026-09-01" }, from("2026-11-10"))], {})).toBeNull();
    expect(pick([habit("a", from("2026-01-01"), { ...weekly(4), validFrom: "2026-11-10" })], {})).toBeNull();
  });

  it("comes once in a calendar month, whichever habit it was about", () => {
    expect(pick([habit("a"), habit("b")], {}, [reviewed("b", "2026-11-01")])).toBeNull();
    expect(pick([habit("a"), habit("b")], {}, [reviewed("b", "2026-10-31")])).not.toBeNull();
  });

  it("offers a number of times only between 1 and 6, and lower than the plan", () => {
    const perWeek = (h: Habit, n: number) => pick([h], { a: n })?.perWeek;
    expect(perWeek(habit("a"), 17)).toBe(4);
    expect(perWeek(habit("a"), 0)).toBeNull();
    expect(perWeek(habit("a"), 2)).toBeNull();
    expect(perWeek(habit("a", { ...weekly(3), validFrom: "2026-01-01" }), 7)).toBe(2);
    expect(perWeek(habit("a", { ...weekly(1), validFrom: "2026-01-01" }), 2)).toBeNull();
    expect(perWeek(habit("a", { type: "weekdays", weekdays: [1, 3], timesPerWeek: null, validFrom: "2026-01-01" }), 0)).toBeNull();
  });
});
