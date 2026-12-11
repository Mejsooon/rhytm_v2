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

// Codzienny blok 08:00–09:00 od 1 listopada, bez zadań
const blok = {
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
    blocks: [blok],
    exceptions: [],
    tasks: [],
    statuses: [],
    // Granica historii dziś: wcześniejsze wystąpienia bez zadań liczą się jako zrobione
    statusSince: "2026-12-11",
  });
});
afterEach(() => vi.useRealTimers());

describe("loadBlockInsight", () => {
  it("bez użytkownika zwraca ok:false", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect(await loadBlockInsight()).toEqual({ ok: false });
    expect(loadCalendar).not.toHaveBeenCalled();
  });

  it("liczy wniosek z 28 dni wystąpień użytkownika ze statusami", async () => {
    const wynik = await loadBlockInsight();
    expect(loadCalendar).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      { from: "2026-11-14", to: "2026-12-11" },
      expect.anything(),
      "2026-12-11",
      { zeStatusami: true },
    );
    // 27 dni przed dziś zrobionych; dzisiejszy po 9:00 czeka na potwierdzenie
    expect(wynik).toEqual({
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

  it("błąd wczytywania daje ok:false", async () => {
    loadCalendar.mockRejectedValue(new Error("x"));
    expect(await loadBlockInsight()).toEqual({ ok: false });
  });
});
