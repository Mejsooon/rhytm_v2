import { describe, expect, it } from "vitest";
import {
  goalsPatchSchema,
  onboardingStepSchemas,
  parseDecimal,
  profileSchema,
} from "./schemas";

const validProfile = {
  display_name: " Mejson ",
  timezone: "Europe/Warsaw",
  weight_kg: "72,5",
  height_cm: "",
};

function messages(result: {
  success: boolean;
  error?: { issues: { message: string }[] };
}) {
  return result.success ? [] : result.error!.issues.map((i) => i.message);
}

describe("parseDecimal", () => {
  it("trims and turns a comma into a dot", () => {
    expect(parseDecimal(" 72,5 ")).toBe(72.5);
  });
  it("empty text gives null", () => {
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("   ")).toBeNull();
  });
  it("text that is not a number gives NaN", () => {
    expect(Number.isNaN(parseDecimal("abc"))).toBe(true);
  });
});

describe("profileSchema", () => {
  it("accepts a valid profile and normalizes the values", () => {
    const result = profileSchema.parse(validProfile);
    expect(result).toEqual({
      display_name: "Mejson",
      timezone: "Europe/Warsaw",
      weight_kg: 72.5,
      height_cm: null,
    });
  });
  it("rejects an empty name", () => {
    const result = profileSchema.safeParse({
      ...validProfile,
      display_name: "   ",
    });
    expect(messages(result)).toContain("Nazwa nie może być pusta.");
  });
  it("rejects a name longer than 40 characters", () => {
    expect(
      profileSchema.safeParse({
        ...validProfile,
        display_name: "a".repeat(41),
      }).success,
    ).toBe(false);
  });
  it("rejects a weight out of range and text that is not a number", () => {
    expect(
      messages(
        profileSchema.safeParse({ ...validProfile, weight_kg: "29" }),
      ),
    ).toContain("Podaj liczbę 30–250.");
    expect(
      messages(
        profileSchema.safeParse({ ...validProfile, weight_kg: "251" }),
      ),
    ).toContain("Podaj liczbę 30–250.");
    expect(
      messages(
        profileSchema.safeParse({ ...validProfile, weight_kg: "abc" }),
      ),
    ).toContain("Podaj liczbę 30–250.");
  });
  it("rejects a height out of range", () => {
    expect(
      messages(
        profileSchema.safeParse({ ...validProfile, height_cm: "231" }),
      ),
    ).toContain("Podaj liczbę 120–230.");
    expect(
      messages(
        profileSchema.safeParse({ ...validProfile, height_cm: "119" }),
      ),
    ).toContain("Podaj liczbę 120–230.");
  });
  it("rejects an unknown time zone", () => {
    expect(
      profileSchema.safeParse({ ...validProfile, timezone: "Mars/Base" })
        .success,
    ).toBe(false);
  });
  it("accepts another valid time zone", () => {
    expect(
      profileSchema.safeParse({ ...validProfile, timezone: "Asia/Tokyo" })
        .success,
    ).toBe(true);
  });
});

describe("goalsPatchSchema", () => {
  it("accepts only the changed fields and checks the ranges", () => {
    expect(goalsPatchSchema.parse({ weekly_km_goal: "40" })).toEqual({ weekly_km_goal: 40 });
    expect(goalsPatchSchema.parse({ learn_goal_hours: 40 })).toEqual({ learn_goal_hours: 40 });
    for (const invalid of [
      { learn_goal_hours: 0 }, { learn_goal_hours: 41 }, { learn_goal_hours: 2.5 }, { weekly_km_goal: "0" }, { weekly_km_goal: "301" },
      { weekly_workouts_goal: "15" }, { weekly_workouts_goal: "2,5" }, { sleep_goal_min: 290 }, { sleep_goal_min: 481 }, { sleep_bedtime: "24:00" },
      { currency: "CHF" }, { plan: "pro" },
    ])
      expect(goalsPatchSchema.safeParse(invalid).success, JSON.stringify(invalid)).toBe(false);
  });
});

describe("onboardingStepSchemas", () => {
  const step1 = { display_name: " Ala ", goals: ["sleep"], sports: [], timezone: "Europe/Berlin", week_start: "sun", clock: "12" };
  it("step 1: trims the name, requires a goal and a real time zone", () => {
    expect(onboardingStepSchemas[1].parse(step1)).toMatchObject({ display_name: "Ala", clock: "12" });
    for (const invalid of [{ timezone: "Mars/Base" }, { display_name: " " }, { goals: [] }, { goals: ["sleep", "sleep"] }, { sports: ["Szachy"] }])
      expect(onboardingStepSchemas[1].safeParse({ ...step1, ...invalid }).success).toBe(false);
  });
  it("step 2: blocks on the axis every quarter of an hour, 12 at most", () => {
    const block = { title: "A", category: "Dom", start: 600, end: 660 };
    const ok = (blocks: object[]) => onboardingStepSchemas[2].safeParse({ date: "2026-12-16", blocks }).success;
    expect(ok([block])).toBe(true);
    expect(ok([])).toBe(true);
    for (const invalid of [{ end: 600 }, { start: 605 }, { start: 360 }, { end: 1395 }, { category: "Studia" }]) expect(ok([{ ...block, ...invalid }])).toBe(false);
    expect(ok(Array(13).fill(block))).toBe(false);
  });
  it("step 3: a habit or skipping", () => {
    const habit = { name: "Woda", time: 480, frequency: "daily" };
    expect(onboardingStepSchemas[3].safeParse({ habit: null }).success).toBe(true);
    expect(onboardingStepSchemas[3].safeParse({ habit }).success).toBe(true);
    expect(onboardingStepSchemas[3].safeParse({ habit: { ...habit, frequency: "nigdy" } }).success).toBe(false);
    expect(onboardingStepSchemas[3].safeParse({}).success).toBe(false);
  });
});
