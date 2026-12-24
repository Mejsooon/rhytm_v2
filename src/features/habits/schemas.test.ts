import { describe, expect, it } from "vitest";
import {
  habitInputSchema,
  sleepInputSchema,
} from "./schemas";
import { SLEEP_TAGS, TAG_LABELS } from "./sleep";

const habit = {
  name: "Czytanie",
  schedule: { type: "daily" as const, weekdays: [], timesPerWeek: null },
  remindAt: null,
  showOnToday: true,
};

const sleep = {
  date: "2026-11-18",
  sleptAt: "23:30",
  wokeAt: "07:00",
  feeling: 4 as const,
  tags: ["Kawa po 16"],
  note: null,
};

describe("habitInputSchema", () => {
  it("icon and color only from the list", () => {
    const ok = (fields: object) =>
      habitInputSchema.safeParse({ ...habit, ...fields }).success;
    expect(ok({ icon: "water", color: "lupek" })).toBe(true);
    expect(ok({ icon: "rakieta" })).toBe(false);
    expect(ok({ color: "#fff" })).toBe(false);
  });

  it("rejects an empty name", () => {
    expect(habitInputSchema.safeParse({ ...habit, name: "   " }).success).toBe(
      false,
    );
  });

  it("rejects times_per_week 0 and 8, accepts 1 and 7", () => {
    const version = (n: number) => ({
      ...habit,
      schedule: {
        type: "times_per_week" as const,
        weekdays: [],
        timesPerWeek: n,
      },
    });
    expect(habitInputSchema.safeParse(version(0)).success).toBe(false);
    expect(habitInputSchema.safeParse(version(8)).success).toBe(false);
    expect(habitInputSchema.safeParse(version(1)).success).toBe(true);
    expect(habitInputSchema.safeParse(version(7)).success).toBe(true);
  });

  it("rejects weekdays without days and with a day outside 1..7", () => {
    const version = (weekdays: number[]) => ({
      ...habit,
      schedule: {
        type: "weekdays" as const,
        weekdays,
        timesPerWeek: null,
      },
    });
    expect(habitInputSchema.safeParse(version([])).success).toBe(false);
    expect(habitInputSchema.safeParse(version([0, 1])).success).toBe(false);
    expect(habitInputSchema.safeParse(version([8])).success).toBe(false);
  });

  it("weekdays with 7 days are saved as daily, and the days are sorted without duplicates", () => {
    const seven = habitInputSchema.parse({
      ...habit,
      schedule: {
        type: "weekdays",
        weekdays: [7, 6, 5, 4, 3, 2, 1],
        timesPerWeek: null,
      },
    });
    expect(seven.schedule).toEqual({
      type: "daily",
      weekdays: [],
      timesPerWeek: null,
    });

    const several = habitInputSchema.parse({
      ...habit,
      schedule: { type: "weekdays", weekdays: [5, 1, 5], timesPerWeek: null },
    });
    expect(several.schedule.weekdays).toEqual([1, 5]);
  });

  it("clears the days and X for types that do not use them", () => {
    const result = habitInputSchema.parse({
      ...habit,
      schedule: { type: "daily", weekdays: [1, 2], timesPerWeek: 3 },
    });
    expect(result.schedule).toEqual({
      type: "daily",
      weekdays: [],
      timesPerWeek: null,
    });
  });

  it("checks the format of the reminder time", () => {
    expect(
      habitInputSchema.safeParse({ ...habit, remindAt: "07:30" }).success,
    ).toBe(true);
    expect(
      habitInputSchema.safeParse({ ...habit, remindAt: "25:00" }).success,
    ).toBe(false);
  });
});

describe("sleepInputSchema", () => {
  it("wakeups: 0–9, null or omitted", () => {
    const ok = (wakeups: unknown) =>
      sleepInputSchema.safeParse({ ...sleep, wakeups }).success;
    expect([0, 9, null, undefined].map(ok)).toEqual([true, true, true, true]);
    expect([-1, 10, 1.5, "2"].map(ok)).toEqual([false, false, false, false]);
  });

  it("accepts a valid entry", () => {
    expect(sleepInputSchema.safeParse(sleep).success).toBe(true);
  });

  it("rejects an unknown tag, accepts all the fixed ones, and each has a label", () => {
    expect(
      sleepInputSchema.safeParse({ ...sleep, tags: ["Pizza"] }).success,
    ).toBe(false);
    expect(
      sleepInputSchema.safeParse({ ...sleep, tags: [...SLEEP_TAGS] }).success,
    ).toBe(true);
    // The values in the database stay, only the label changes
    expect(SLEEP_TAGS.map((t) => TAG_LABELS[t])).toEqual([
      "Kawa po 16:00",
      "Ekran w łóżku",
      "Trening wieczorem",
      "Alkohol",
      "Stres",
      "Późny posiłek",
    ]);
    expect(SLEEP_TAGS.slice(0, 3)).toEqual([
      "Kawa po 16",
      "Ekran w łóżku",
      "Trening",
    ]);
  });

  it("rejects equal times with the right message", () => {
    const result = sleepInputSchema.safeParse({
      ...sleep,
      sleptAt: "07:00",
      wokeAt: "07:00",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Godziny zaśnięcia i pobudki muszą się różnić.",
    );
  });

  it("rejects a rating outside 1..5 and a too long note", () => {
    expect(sleepInputSchema.safeParse({ ...sleep, feeling: 6 }).success).toBe(
      false,
    );
    expect(
      sleepInputSchema.safeParse({ ...sleep, note: "x".repeat(1001) }).success,
    ).toBe(false);
  });

  it("turns an empty note into null", () => {
    expect(sleepInputSchema.parse({ ...sleep, note: "  " }).note).toBeNull();
  });
});
