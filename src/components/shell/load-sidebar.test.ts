import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { loadCalendar, expandOccurrences, loadSubscriptions, loadLearnCount, loadProjectCount, loadRecipeCount, loadTripCount } = vi.hoisted(() => ({
  loadRecipeCount: vi.fn(),
  loadTripCount: vi.fn(),
  loadProjectCount: vi.fn(),
  loadLearnCount: vi.fn(),
  loadSubscriptions: vi.fn(),
  loadCalendar: vi.fn(),
  expandOccurrences: vi.fn(),
}));
vi.mock("@/features/calendar/load-calendar", async (original) => ({ ...(await original<object>()), loadCalendar }));
vi.mock("@/features/calendar/occurrences", () => ({ expandOccurrences }));
vi.mock("@/features/money/subscriptions", async (original) => ({ ...(await original<object>()), loadSubscriptions }));

vi.mock("@/features/learn/load-learn", () => ({ loadLearnCount }));
vi.mock("@/features/projects/load-projects", () => ({ loadProjectCount }));
vi.mock("@/features/food/load-food", () => ({ loadRecipeCount }));
vi.mock("@/features/travel/load-travel", () => ({ loadTripCount }));

import { loadSidebar } from "./load-sidebar";

// Thursday
const NOW = new Date("2026-12-03T12:00:00Z");

function habit(id: string, name: string, rest: Record<string, unknown> = {}) {
  return {
    id,
    name,
    remind_at: null,
    show_on_today: true,
    created_at: "2026-11-01T00:00:00Z",
    goal_qty: null,
    goal_unit: null,
    pinned: false,
    ...rest,
  };
}

function version(habitId: string, type: string, validFrom = "2026-11-01") {
  return { habit_id: habitId, valid_from: validFrom, schedule_type: type, weekdays: [], times_per_week: type === "times_per_week" ? 3 : null };
}

function fakeDb(tables: Record<string, ReturnType<typeof fakeTable>>) {
  const empty = fakeTable({ data: [], single: null });
  return { from: vi.fn((t: string) => tables[t] ?? empty) };
}

describe("loadSidebar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadCalendar.mockResolvedValue({ blocks: [], exceptions: [], sport: [] });
    expandOccurrences.mockReturnValue([]);
    loadSubscriptions.mockResolvedValue(null);
    loadLearnCount.mockResolvedValue(0);
    loadProjectCount.mockResolvedValue(0);
    loadRecipeCount.mockResolvedValue(0);
    loadTripCount.mockResolvedValue(0);
  });

  it("new account: no counts and no pinned habits (zeros are hidden)", async () => {
    const result = await loadSidebar(fakeDb({}) as never, "u1", NOW);
    expect(result).toEqual({ counts: {}, pinned: [], habits: [], today: "2026-12-03", assistant: false });
  });

  it("the assistant: only with the column set; an old database without it means no", async () => {
    const load = (profile: Parameters<typeof fakeTable>[0]) => loadSidebar(fakeDb({ profiles: fakeTable(profile) }) as never, "u1", NOW);
    expect((await load({ single: { assistant_enabled: true } })).assistant).toBe(true);
    expect((await load({ single: { assistant_enabled: false } })).assistant).toBe(false);
    expect((await load({ single: null, error: { code: "42703" } })).assistant).toBe(false);
  });

  it("today and the week use the profile time zone", async () => {
    // Kiritimati is UTC+14: Dec 3, 12:00 UTC is already Dec 4; the week ends on Sunday, Dec 6
    const profile = fakeTable({ single: { timezone: "Pacific/Kiritimati", week_start: "mon", clock: "24" } });
    const checks = fakeTable({ data: [] });
    await loadSidebar(fakeDb({ profiles: profile, habit_checks: checks }) as never, "u1", NOW);
    expect(loadCalendar).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      { from: "2026-12-04", to: "2026-12-06" },
      { timezone: "Pacific/Kiritimati", weekStart: "mon", clock: "24", currency: "zł" },
      "2026-12-04",
      { allWorkouts: true },
    );
    // Dec 4, 2026 is a Friday: checks are read from Monday, because weekly goals count the whole week
    expect(checks.gte).toHaveBeenCalledWith("date", "2026-11-30");
    expect(checks.lte).toHaveBeenCalledWith("date", "2026-12-04");
  });

  it("calendar = occurrences today, sport = unfinished workouts until the end of the week", async () => {
    expandOccurrences.mockReturnValue([{}, {}, {}]);
    loadCalendar.mockResolvedValue({
      blocks: [],
      exceptions: [],
      sport: [
        { date: "2026-12-03", planned: true },
        { date: "2026-12-05", planned: true },
        { date: "2026-12-04", planned: false },
      ],
    });
    const { counts } = await loadSidebar(fakeDb({}) as never, "u1", NOW);
    expect(expandOccurrences).toHaveBeenCalledWith([], [], "2026-12-03", "2026-12-03");
    expect(counts.kalendarz).toBe(3);
    expect(counts.sport).toBe(2);
  });

  it("the sport count skips missed workouts", async () => {
    const workout = (date: string, startMin: number, rest: Record<string, unknown> = {}) => ({
      date,
      startMin,
      durationMin: 60,
      planned: true,
      ...rest,
    });
    loadCalendar.mockResolvedValue({
      blocks: [],
      exceptions: [],
      sport: [
        workout("2026-12-03", 18 * 60), // planned
        workout("2026-12-03", 6 * 60, { skippedAt: "2026-12-03T10:00:00Z" }), // skipped today
        workout("2026-12-02", 18 * 60), // yesterday, not done
        workout("2026-12-05", 18 * 60, { skippedAt: "2026-12-03T10:00:00Z" }),
      ],
    });
    const { counts } = await loadSidebar(fakeDb({}) as never, "u1", NOW);
    expect(counts.sport).toBe(1);
  });

  it("habits = done/due today; an archived habit does not count", async () => {
    const { counts } = await loadSidebar(
      fakeDb({
        habits: fakeTable({ data: [habit("a", "Woda"), habit("b", "Czytanie"), habit("c", "Stary")] }),
        habit_schedules: fakeTable({
          data: [version("a", "daily"), version("b", "daily"), version("c", "daily"), version("c", "paused", "2026-11-20")],
        }),
        habit_checks: fakeTable({ data: [{ habit_id: "a", date: "2026-12-03" }] }),
      }) as never,
      "u1",
      NOW,
    );
    expect(counts.nawyki).toBe("1/2");
  });

  it("habits: a weekly goal counts as due today until it is met", async () => {
    const weeklyVersion = (id: string) => ({ ...version(id, "times_per_week"), times_per_week: 1 });
    const load = (checks: { habit_id: string; date: string }[]) =>
      loadSidebar(
        fakeDb({
          habits: fakeTable({ data: [habit("a", "Woda"), habit("x", "Siłownia")] }),
          habit_schedules: fakeTable({ data: [version("a", "daily"), weeklyVersion("x")] }),
          habit_checks: fakeTable({ data: checks }),
        }) as never,
        "u1",
        NOW,
      );
    expect((await load([{ habit_id: "a", date: "2026-12-03" }])).counts.nawyki).toBe("1/2");
    expect((await load([{ habit_id: "x", date: "2026-12-01" }])).counts.nawyki).toBe("0/1");
  });

  it("pinned habit: the streak uses checks from before this month", async () => {
    // checks from 40 days back until yesterday (Dec 2), none today (Dec 3) yet
    const checks = Array.from({ length: 40 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 11, 2 - i));
      return { habit_id: "a", date: d.toISOString().slice(0, 10) };
    });
    const habit_checks = fakeTable({ data: checks });
    const { pinned } = await loadSidebar(
      fakeDb({
        habits: fakeTable({ data: [habit("a", "Woda 2 l", { pinned: true }), habit("c", "Nieprzypięty")] }),
        habit_schedules: fakeTable({ data: [version("a", "daily", "2026-01-01"), version("c", "daily", "2026-01-01")] }),
        habit_checks,
      }) as never,
      "u1",
      NOW,
    );
    expect(pinned).toEqual([{ id: "a", name: "Woda 2 l", streak: 40, doneToday: false, scheduledToday: true }]);
    expect(habit_checks.in).toHaveBeenCalledWith("habit_id", ["a"]);
    expect(habit_checks.gte).toHaveBeenCalledWith("date", "2025-12-02");
  });

  it("the history of pinned habits is read in pages: all of more than 1000 rows count", async () => {
    // 3 habits × 366 days = 1098 rows: a full first page (1000) and the rest on the second
    const rows = ["a", "b", "c"].flatMap((id) =>
      Array.from({ length: 366 }, (_, i) => ({
        habit_id: id,
        date: new Date(Date.UTC(2026, 11, 3 - i)).toISOString().slice(0, 10),
      })),
    );
    const habit_checks = fakeTable({ data: [], pages: [rows.slice(0, 1000), rows.slice(1000)] });
    const { pinned } = await loadSidebar(
      fakeDb({
        habits: fakeTable({
          data: [habit("a", "A", { pinned: true }), habit("b", "B", { pinned: true }), habit("c", "C", { pinned: true })],
        }),
        habit_schedules: fakeTable({
          data: ["a", "b", "c"].map((id) => version(id, "daily", "2025-01-01")),
        }),
        habit_checks,
      }) as never,
      "u1",
      NOW,
    );
    // habit "c" is entirely on the second page (rows 732–1097)
    expect(pinned.map((p) => p.streak)).toEqual([366, 366, 366]);
    expect(habit_checks.range).toHaveBeenCalledWith(1000, 1999);
  });

  it("a habit not scheduled today has scheduledToday: false", async () => {
    // Dec 3, 2026 is a Thursday; the habit is only for weekends (6, 7)
    const { pinned } = await loadSidebar(
      fakeDb({
        habits: fakeTable({ data: [habit("a", "Długi spacer", { pinned: true })] }),
        habit_schedules: fakeTable({
          data: [{ habit_id: "a", valid_from: "2026-11-01", schedule_type: "weekdays", weekdays: [6, 7], times_per_week: null }],
        }),
      }) as never,
      "u1",
      NOW,
    );
    expect(pinned).toHaveLength(1);
    expect(pinned[0].scheduledToday).toBe(false);
  });

  it("nothing pinned, with active habits: pinned is [] and the list has the habits", async () => {
    const { pinned, habits } = await loadSidebar(
      fakeDb({
        habits: fakeTable({ data: [habit("a", "Woda")] }),
        habit_schedules: fakeTable({ data: [version("a", "daily")] }),
      }) as never,
      "u1",
      NOW,
    );
    expect(pinned).toEqual([]);
    expect(habits).toEqual([{ id: "a", name: "Woda", pinned: false, doneToday: false, scheduledToday: true }]);
  });

  it("money = active subscriptions (also without a price), passwords = number of entries on the system page", async () => {
    loadSubscriptions.mockResolvedValue({
      subs: [
        { active: true, price: 4300, cycle: "month", next: null },
        { active: false, price: 100, cycle: "month", next: null },
        { active: true, price: null, cycle: "month", next: null },
      ],
    });
    const hasla = fakeTable({ data: [{ page_blocks: [{ page_rows: [{ count: 3 }] }] }] });
    const { counts } = await loadSidebar(fakeDb({ pages: hasla }) as never, "u1", NOW);
    expect(loadSubscriptions).toHaveBeenCalledWith(expect.anything(), "u1", "2026-12-03", "Europe/Warsaw");
    expect(hasla.eq).toHaveBeenCalledWith("template_key", "passwords");
    expect(hasla.eq).toHaveBeenCalledWith("is_system", true);
    expect(hasla.is).toHaveBeenCalledWith("page_blocks.page_rows.deleted_at", null);
    expect(counts).toEqual({ pieniadze: 2, hasla: 3 });
  });

  it("learning = books and courses in progress", async () => {
    loadLearnCount.mockResolvedValue(5);
    expect((await loadSidebar(fakeDb({}) as never, "u1", NOW)).counts).toEqual({ nauka: 5 });
  });

  it("projects = all live projects", async () => {
    loadProjectCount.mockResolvedValue(8);
    expect((await loadSidebar(fakeDb({}) as never, "u1", NOW)).counts).toEqual({ projekty: 8 });
  });

  it("food = all live recipes", async () => {
    loadRecipeCount.mockResolvedValue(6);
    expect((await loadSidebar(fakeDb({}) as never, "u1", NOW)).counts).toEqual({ odzywianie: 6 });
  });

  it("travel = trips that end today (in the profile time zone) or later", async () => {
    loadTripCount.mockResolvedValue(2);
    const profile = fakeTable({ single: { timezone: "Pacific/Kiritimati", week_start: "mon", clock: "24" } });
    expect((await loadSidebar(fakeDb({ profiles: profile }) as never, "u1", NOW)).counts).toEqual({ podroze: 2 });
    expect(loadTripCount).toHaveBeenCalledWith(expect.anything(), "u1", "2026-12-04");
  });

  it("a read error hides only its own count", async () => {
    loadCalendar.mockRejectedValue(new Error("x"));
    loadSubscriptions.mockRejectedValue(new Error("x"));
    loadLearnCount.mockRejectedValue(new Error("x"));
    loadProjectCount.mockRejectedValue(new Error("x"));
    loadRecipeCount.mockRejectedValue(new Error("x"));
    loadTripCount.mockRejectedValue(new Error("x"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { counts, pinned, habits } = await loadSidebar(
      fakeDb({
        habits: fakeTable({ error: { message: "x" } }),
        pages: fakeTable({ data: [{ page_blocks: [{ page_rows: [{ count: 1 }] }] }] }),
      }) as never,
      "u1",
      NOW,
    );
    expect(counts).toEqual({ hasla: 1 });
    expect(pinned).toEqual([]);
    // a read error is not the same as no habits
    expect(habits).toBeNull();
    expect(log).toHaveBeenCalledTimes(3);
    log.mockRestore();
  });
});
