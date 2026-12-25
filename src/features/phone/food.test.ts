import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";

import { loadFood, loadFoodProfile } from "@/features/food/load-food";
import { entry, foodData } from "@/features/food/test-data";
import type { Database } from "@/types/database";
import { loadFoodWeek, loadPhoneFood } from "./food";

vi.mock("server-only", () => ({}));
vi.mock("@/features/food/load-food", () => ({ loadFood: vi.fn(), loadFoodProfile: vi.fn() }));

const answering = (answer: object) => {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => answer };
  return { from: () => query } as unknown as SupabaseClient<Database>;
};
const agreed = answering({ data: { health_consent: true }, error: null });
const refused = answering({ data: { health_consent: false }, error: null });

beforeEach(() => {
  vi.clearAllMocks();
  const { today, nowMin, weekStart, clock, weightKg } = foodData();
  vi.mocked(loadFoodProfile).mockResolvedValue({ today, nowMin, weekStart, clock, weightKg });
  vi.mocked(loadFood).mockResolvedValue(foodData({ entries: [...foodData().entries, entry("2026-10-14", "br", "ow", 1, "eaten")] }));
});

it("reads no meals without the consent", async () => {
  expect(await loadPhoneFood(refused, "u")).toMatchObject({ hasHealth: false, today: "2026-11-17", entries: [], trainings: {} });
  expect(await loadFoodWeek(refused, "u", -5)).toEqual({ from: "", entries: [], trainings: {} });
  expect(loadFood).not.toHaveBeenCalled();
});

it("fails when the consent cannot be read", async () => {
  await expect(loadPhoneFood(answering({ data: null, error: { message: "off" } }), "u")).rejects.toThrow("off");
});

it("reads the plan for four weeks ahead at once", async () => {
  expect(await loadPhoneFood(agreed, "u")).toMatchObject({ hasHealth: true, week: 0 });
  expect(vi.mocked(loadFood).mock.calls[0][2]).toEqual({ weeksAhead: 4 });
});

it("gives only the asked week", async () => {
  const { from, entries, trainings } = await loadFoodWeek(agreed, "u", -5);
  expect(entries.map(({ date }) => date)).toEqual(["2026-10-14"]);
  expect(trainings).toEqual({});
  expect(from).toBe("2026-10-12");
});
