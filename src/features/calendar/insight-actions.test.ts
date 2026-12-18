import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, loadCalendar } = vi.hoisted(() => ({
  getUser: vi.fn(),
  loadCalendar: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser } }),
}));
vi.mock("./load-calendar", () => ({
  loadCalendar,
  loadCalendarProfile: async () => ({ timezone: "Europe/Warsaw", weekStart: "mon", clock: "24" }),
  minutesNow: () => 780,
}));

import { loadBlockInsight } from "./insight-actions";

// A daily 08:00–09:00 block from 1 November, without tasks
const block = {
  id: "b1",
  user_id: "u1",
  title: "Nauka",
  category_id: null,
  note: null,
  start_local: "2026-11-01T08:00:00",
  duration_min: 60,
  timezone: "Europe/Warsaw",
  recurrence: { freq: "daily" },
  remind: true,
  created_at: null,
  updated_at: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  loadCalendar.mockResolvedValue({
    blocks: [block],
    exceptions: [],
    tasks: [],
    statuses: [],
    // The history limit is today: earlier occurrences without tasks count as done
    statusSince: "2026-12-11",
  });
});
afterEach(() => vi.useRealTimers());

describe("loadBlockInsight", () => {
  it("returns ok:false without a user", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect(await loadBlockInsight()).toEqual({ ok: false });
    expect(loadCalendar).not.toHaveBeenCalled();
  });

  it("computes the insight from 28 days of the user's occurrences with statuses", async () => {
    const result = await loadBlockInsight();
    expect(loadCalendar).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      { from: "2026-11-14", to: "2026-12-11" },
      expect.anything(),
      "2026-12-11",
      { withStatuses: true },
    );
    // 27 days before today are done; today's one after 9:00 waits for confirmation
    expect(result).toEqual({
      ok: true,
      insight: expect.objectContaining({
        n: 27,
        doneCount: 27,
        ready: true,
        best: { from: 8, to: 11, done: 27, n: 27, rate: 100 },
        evening: null,
      }),
    });
  });

  it("a loading error gives ok:false", async () => {
    loadCalendar.mockRejectedValue(new Error("x"));
    expect(await loadBlockInsight()).toEqual({ ok: false });
  });
});
