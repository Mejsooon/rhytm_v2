import { beforeEach, expect, it, vi } from "vitest";

const loadToday = vi.hoisted(() => vi.fn());
vi.mock("@/features/today/load-today", () => ({ loadToday }));
vi.mock("@/features/today/load-return-card", () => ({ loadReturnCard: async () => ({ today: "2026-12-24", card: null, mayPrepare: true }) }));
vi.mock("@/features/projects/load-calendar-projects", () => ({
  loadCalendarProjects: async () => ({ projectTasks: new Map([["pt1", { milestone: null, project: { id: "p1", title: "rhytm v3" } }]]) }),
}));

import { loadPhoneToday } from "./today";

const client = (consent: { data: unknown; error: unknown }) =>
  ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => consent }) }) }) }) as never;

beforeEach(() => {
  loadToday.mockResolvedValue({
    today: "2026-12-24",
    nowMin: 600,
    profile: { timezone: "Europe/Warsaw", weightKg: 80, avatarPath: "u1/a.png" },
    checks: new Map([["h1", new Set(["2026-12-23", "2026-12-24"])]]),
    sportItems: [
      { date: "2026-12-23", startMin: 600, durationMin: 60, kind: "session" },
      { date: "2026-12-25", startMin: 1020, durationMin: 60, kind: "session" },
    ],
    renewals: { due: [{ id: "s1" }], hasAny: true },
    meals: [{ id: "m1" }, { id: "m2" }],
  });
});

it("answers with data that survives JSON and without what the phone does not show", async () => {
  const day = await loadPhoneToday(client({ data: { health_consent: true }, error: null }), "u1", new Date("2026-12-24T09:00:00Z"));
  expect(JSON.parse(JSON.stringify(day))).toMatchObject({
    checks: [["h1", ["2026-12-23", "2026-12-24"]]],
    taskProjects: { pt1: "rhytm v3" },
    busy: [{ day: "2026-12-25", startMin: 1020, endMin: 1080 }],
    renewals: [{ id: "s1" }],
    meals: 2,
    mealList: [{ id: "m1" }, { id: "m2" }],
    hasHealth: true,
    returnCard: { today: "2026-12-24", card: null, mayPrepare: true },
  });
  expect(day.profile).not.toHaveProperty("weightKg");
});

it("does not guess the health consent when its query fails", async () => {
  await expect(loadPhoneToday(client({ data: null, error: { message: "timeout" } }), "u1")).rejects.toThrow("timeout");
  await expect(loadPhoneToday(client({ data: { health_consent: false }, error: null }), "u1")).resolves.toMatchObject({ hasHealth: false });
});
