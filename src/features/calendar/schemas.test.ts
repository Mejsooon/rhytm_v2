import { describe, expect, it } from "vitest";
import {
  blockPatchSchema,
  createBlockSchema,
  isoDateSchema,
  recurrenceSchema,
} from "./schemas";

const valid = {
  title: "Nauka",
  categoryId: null,
  date: "2026-11-17",
  startMin: 480,
  durationMin: 60,
  recurrence: null,
  note: "",
  remind: true,
};

describe("recurrenceSchema", () => {
  it("custom without weekdays is rejected", () => {
    expect(
      recurrenceSchema.safeParse({ freq: "custom", byWeekday: [] }).success,
    ).toBe(false);
    expect(recurrenceSchema.safeParse({ freq: "custom" }).success).toBe(false);
  });
  it("custom with days and weekly pass", () => {
    expect(
      recurrenceSchema.safeParse({ freq: "custom", byWeekday: [1, 3] }).success,
    ).toBe(true);
    expect(recurrenceSchema.safeParse({ freq: "weekly" }).success).toBe(true);
  });
  it("a weekday outside 1–7 is rejected", () => {
    expect(
      recurrenceSchema.safeParse({ freq: "custom", byWeekday: [0] }).success,
    ).toBe(false);
  });
});

describe("createBlockSchema", () => {
  it("trims the title, turns an empty note into null", () => {
    const parsed = createBlockSchema.parse({ ...valid, title: "  Nauka  " });
    expect(parsed.title).toBe("Nauka");
    expect(parsed.note).toBeNull();
  });
  it("rejects an empty title, too short a duration and crossing midnight", () => {
    expect(
      createBlockSchema.safeParse({ ...valid, title: "  " }).success,
    ).toBe(false);
    expect(
      createBlockSchema.safeParse({ ...valid, durationMin: 10 }).success,
    ).toBe(false);
    expect(
      createBlockSchema.safeParse({
        ...valid,
        startMin: 1400,
        durationMin: 60,
      }).success,
    ).toBe(false);
  });
});

describe("blockPatchSchema", () => {
  it("allows a partial patch, rejects a bad duration", () => {
    expect(blockPatchSchema.safeParse({ title: "Nowy" }).success).toBe(true);
    expect(blockPatchSchema.safeParse({ durationMin: 5 }).success).toBe(false);
  });
});

describe("isoDateSchema", () => {
  it("rejects impossible dates, accepts real ones", () => {
    expect(isoDateSchema.safeParse("2026-13-45").success).toBe(false);
    expect(isoDateSchema.safeParse("2026-02-30").success).toBe(false);
    expect(isoDateSchema.safeParse("2026-02-28").success).toBe(true);
    expect(isoDateSchema.safeParse("2028-02-29").success).toBe(true);
  });
});

it("a date has to be in the years of the app", () => {
  for (const day of ["2000-01-01", "2099-12-31"]) expect(isoDateSchema.safeParse(day).success).toBe(true);
  for (const day of ["1999-12-31", "2100-01-01", "9999-12-31"]) expect(isoDateSchema.safeParse(day).success).toBe(false);
});
