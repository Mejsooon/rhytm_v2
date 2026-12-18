import { describe, expect, it } from "vitest";
import { kategoria, wystapienie } from "@/features/calendar/fixtures";
import type { BlockRow } from "@/features/calendar/occurrences";
import { activeSeries, habitItemsByOccurrence } from "./block-items";
import type { Checks, Habit, ScheduleVersion } from "./model";

// 2026-11-18 is a Wednesday, the week is Mon 16 – Sun 22 November
const TODAY = "2026-11-18";

const DAILY: ScheduleVersion = { validFrom: "2026-10-01", type: "daily", weekdays: [], timesPerWeek: null };

function makeHabit(o: Partial<Habit> = {}): Habit {
  return {
    id: "h1",
    name: "Czytanie",
    remindAt: null,
    showOnToday: true,
    createdAt: "",
    countsReading: false,
    schedules: [DAILY],
    icon: "book",
    color: "szalwia",
    links: [{ blockId: "b1", from: "2026-10-01", to: null }],
    ...o,
  };
}

// An occurrence of block b1: the original date from its key and the day it lies on
const occurrenceOf = (original: string, date = original, startMin = 480) =>
  wystapienie(`b1:${original}`, date, startMin, 60, "Rutyna", null);

function itemsFor(
  occurrences: ReturnType<typeof occurrenceOf>[],
  habit: Habit,
  dates: string[] = [],
) {
  const checks: Checks = new Map([[habit.id, new Set(dates)]]);
  return habitItemsByOccurrence({ occurrences, habits: [habit], checks, today: TODAY, weekStart: "mon" });
}

describe("habitItemsByOccurrence", () => {
  it("an item carries the habit, the day of the occurrence and its state from checks", () => {
    const h = makeHabit();
    const items = itemsFor([occurrenceOf("2026-11-17"), occurrenceOf(TODAY)], h, ["2026-11-17"]);
    expect(items.get("b1:2026-11-17")).toEqual([{ habit: h, date: "2026-11-17", done: true, canToggle: true }]);
    expect(items.get(`b1:${TODAY}`)).toEqual([{ habit: h, date: TODAY, done: false, canToggle: true }]);
  });

  it("a habit of another block or without a link does not reach the occurrence", () => {
    expect(itemsFor([occurrenceOf(TODAY)], makeHabit({ links: [] })).size).toBe(0);
    expect(itemsFor([occurrenceOf(TODAY)], makeHabit({ links: [{ blockId: "b2", from: "2026-10-01", to: null }] })).size).toBe(0);
  });

  it("an occurrence moved to a day outside the plan has no habit", () => {
    // A habit only on Wednesdays; the Wednesday occurrence lies on Thursday, and the Tuesday one on Wednesday
    const h = makeHabit({ schedules: [{ ...DAILY, type: "weekdays", weekdays: [3] }] });
    expect(itemsFor([occurrenceOf(TODAY, "2026-11-19")], h).size).toBe(0);
    expect(itemsFor([occurrenceOf("2026-11-17", TODAY)], h).get("b1:2026-11-17")?.[0].date).toBe(TODAY);
  });

  it("two occurrences in one day: the habit only in the native one", () => {
    // The one moved from Tuesday is earlier, but Wednesday has its own
    const items = itemsFor([occurrenceOf("2026-11-17", TODAY, 400), occurrenceOf(TODAY)], makeHabit());
    expect([...items.keys()]).toEqual([`b1:${TODAY}`]);
  });

  it("two moved to one day without a native one: the habit in the earlier one", () => {
    const items = itemsFor([occurrenceOf("2026-11-17", TODAY, 900), occurrenceOf("2026-11-16", TODAY, 400)], makeHabit());
    expect([...items.keys()]).toEqual(["b1:2026-11-16"]);
  });

  it("X per week disappears today once the goal is met, and stays on Monday", () => {
    const h = makeHabit({ schedules: [{ ...DAILY, type: "times_per_week", timesPerWeek: 2 }] });
    const week = ["2026-11-16", "2026-11-17", TODAY, "2026-11-19", "2026-11-23"].map((d) => occurrenceOf(d));
    // Goal not met: it is everywhere
    expect(itemsFor(week, h, ["2026-11-17"]).size).toBe(5);
    // Met on Monday and Tuesday: gone today and tomorrow, stays on past days and in the next week
    expect([...itemsFor(week, h, ["2026-11-16", "2026-11-17"]).keys()]).toEqual([
      "b1:2026-11-16",
      "b1:2026-11-17",
      "b1:2026-11-23",
    ]);
    // Met by today's check: it stays today so that it can be undone
    expect(itemsFor(week, h, ["2026-11-17", TODAY]).get(`b1:${TODAY}`)?.[0].done).toBe(true);
  });

  it("X per week: Sunday belongs to the week according to the profile week start", () => {
    const h = makeHabit({ schedules: [{ ...DAILY, type: "times_per_week", timesPerWeek: 1 }] });
    const checks: Checks = new Map([["h1", new Set(["2026-11-15"])]]);
    const input = { occurrences: [occurrenceOf(TODAY)], habits: [h], checks, today: TODAY };
    expect(habitItemsByOccurrence({ ...input, weekStart: "mon" }).size).toBe(1);
    expect(habitItemsByOccurrence({ ...input, weekStart: "sun" }).size).toBe(0);
  });

  it("a link closed yesterday does not work today", () => {
    const h = makeHabit({
      links: [
        { blockId: "b1", from: "2026-10-01", to: "2026-11-17" },
        { blockId: "b2", from: TODAY, to: null },
      ],
    });
    expect([...itemsFor([occurrenceOf("2026-11-17"), occurrenceOf(TODAY)], h).keys()]).toEqual(["b1:2026-11-17"]);
  });

  it("the archive hides the habit", () => {
    const h = makeHabit({ schedules: [DAILY, { ...DAILY, validFrom: TODAY, type: "paused" }] });
    expect([...itemsFor([occurrenceOf("2026-11-17"), occurrenceOf(TODAY)], h).keys()]).toEqual(["b1:2026-11-17"]);
  });

  it("a future day is locked", () => {
    const items = itemsFor([occurrenceOf("2026-11-19")], makeHabit(), ["2026-11-19"]);
    expect(items.get("b1:2026-11-19")?.[0].canToggle).toBe(false);
  });
});

describe("activeSeries", () => {
  const block = (id: string, start: string, recurrence: BlockRow["recurrence"], category_id: string | null = null): BlockRow => ({
    id,
    user_id: "u1",
    title: id,
    start_local: start,
    duration_min: 45,
    category_id,
    note: null,
    recurrence,
    remind: false,
    timezone: "Europe/Warsaw",
    created_at: null,
    updated_at: null,
  });

  it("skips one-off and ended ones, sorts by time", () => {
    const series = activeSeries(
      [
        block("evening", "2026-11-01T21:30:00", { freq: "daily" }, "c1"),
        block("once", "2026-11-20T06:00:00", null),
        block("ended", "2026-11-01T06:00:00", { freq: "daily", until: "2026-11-17" }),
        block("until-today", "2026-11-04T07:00:00", { freq: "weekly", until: TODAY }),
        block("workdays", "2026-11-02T08:00:00", { freq: "weekdays" }),
        block("custom-days", "2026-12-01T12:00:00", { freq: "custom", byWeekday: [2, 4] }),
      ],
      [kategoria("c1", "Dom", "#123456")],
      TODAY,
    );
    expect(series).toEqual([
      { id: "until-today", title: "until-today", startMin: 420, durationMin: 45, color: null, weekdays: [3], until: "2026-11-18" },
      { id: "workdays", title: "workdays", startMin: 480, durationMin: 45, color: null, weekdays: [1, 2, 3, 4, 5], until: null },
      { id: "custom-days", title: "custom-days", startMin: 720, durationMin: 45, color: null, weekdays: [2, 4], until: null },
      { id: "evening", title: "evening", startMin: 1290, durationMin: 45, color: "#123456", weekdays: [1, 2, 3, 4, 5, 6, 7], until: null },
    ]);
  });
});
