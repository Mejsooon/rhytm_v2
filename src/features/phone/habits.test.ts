import { expect, it, vi } from "vitest";

const loaders = vi.hoisted(() => ({ page: vi.fn(), plan: vi.fn() }));
vi.mock("@/features/habits/load-habits", () => ({ loadHabitsPage: loaders.page, loadHabitNotes: async () => [{ id: "n1", habitId: "h1", date: "2026-12-20", text: "Krótko" }] }));
vi.mock("@/features/plan/load-plan", () => ({ loadPlan: loaders.plan }));

import { loadPhoneHabits } from "./habits";

const client = (health_consent: boolean) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { health_consent }, error: null }) }) }) }) }) as never;

it("answers with the whole history", async () => {
  loaders.page.mockResolvedValue({
    timezone: "Europe/Warsaw",
    weekStart: "mon",
    clock: "24",
    today: "2026-12-24",
    habits: [],
    checks: [{ habitId: "h1", date: "2025-01-02" }, { habitId: "h2", date: "2025-01-02" }, { habitId: "h1", date: "2026-12-24" }],
    progress: [],
    series: [],
    sleepLogs: [{ date: "2026-12-24" }],
    sleepGoalMin: 480,
    sleepBedtime: "23:30",
    habitPushOn: false,
  });
  loaders.plan.mockResolvedValue(undefined);
  const answer = await loadPhoneHabits(client(true), "u1");
  expect(loaders.page).toHaveBeenCalledWith(expect.anything(), "u1", "2000-01-01");
  expect(JSON.parse(JSON.stringify(answer))).toEqual({
    profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24" },
    today: "2026-12-24",
    habits: [],
    checks: [["h1", ["2025-01-02", "2026-12-24"]], ["h2", ["2025-01-02"]]],
    progress: [],
    notes: [{ id: "n1", habitId: "h1", date: "2026-12-20", text: "Krótko" }],
    series: [],
    plan: null,
    sleep: { hasHealth: true, logs: [{ date: "2026-12-24" }], goalMin: 480, bedtime: "23:30", isPushOn: false },
  });
  expect((await loadPhoneHabits(client(false), "u1")).sleep).toMatchObject({ hasHealth: false, logs: [] });
});
