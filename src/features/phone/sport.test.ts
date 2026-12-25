import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";

import { loadSport, loadSportProfile } from "@/features/sport/load-sport";
import type { Database } from "@/types/database";
import { loadPhoneSport } from "./sport";

vi.mock("server-only", () => ({}));
vi.mock("@/features/sport/load-sport", () => ({ loadSport: vi.fn(), loadSportProfile: vi.fn() }));

const answering = (answer: object) => {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => answer };
  return { from: () => query } as unknown as SupabaseClient<Database>;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadSportProfile).mockResolvedValue({ timezone: "Europe/Warsaw" } as never);
  vi.mocked(loadSport).mockResolvedValue({ items: [{ key: "s:1" }], exercises: [], setsHistory: [], templates: [], activityKinds: [], draft: null } as never);
});

it("reads nothing about workouts without the consent", async () => {
  const sport = await loadPhoneSport(answering({ data: { health_consent: false }, error: null }), "u");
  expect(sport).toMatchObject({ hasHealth: false, items: [], setsHistory: [] });
  expect(loadSport).not.toHaveBeenCalled();
});

it("reads the history with the plan of the next months", async () => {
  const sport = await loadPhoneSport(answering({ data: { health_consent: true }, error: null }), "u");
  expect(sport).toMatchObject({ hasHealth: true, items: [{ key: "s:1" }] });
  expect(vi.mocked(loadSport).mock.calls[0][2]).toBe(sport.lastMonth);
});

it("fails when the consent cannot be read", async () => {
  await expect(loadPhoneSport(answering({ data: null, error: { message: "off" } }), "u")).rejects.toThrow("off");
  expect(loadSport).not.toHaveBeenCalled();
});
