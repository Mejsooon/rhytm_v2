import { describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";
import { loadBlockHabits, loadHabitDetail, loadHabitsPage, mapHabits } from "./load-habits";
import { currentStreak } from "./model";

const HABIT = "a1000000-0000-4000-8000-000000000001";

function clientOf(tables: Record<string, ReturnType<typeof fakeTable>>) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- client mock
  return { from: (name: string) => tables[name] } as any;
}

function makeTables() {
  return {
    profiles: fakeTable({
      single: {
        timezone: "Europe/Warsaw",
        week_start: "sun",
        clock: "12",
        sleep_goal_min: 450,
      },
    }),
    habits: fakeTable({
      data: [
        {
          id: HABIT,
          name: "Czytanie",
          remind_at: "07:30:00",
          show_on_today: true,
          icon: "book",
          color: "lupek",
          created_at: "2026-10-01T10:00:00Z",
        },
      ],
      single: {
        id: HABIT,
        name: "Czytanie",
        remind_at: "07:30:00",
        show_on_today: true,
        created_at: "2026-10-01T10:00:00Z",
      },
    }),
    // the wrong order on purpose
    habit_schedules: fakeTable({
      data: [
        {
          habit_id: HABIT,
          valid_from: "2026-11-10",
          schedule_type: "weekdays",
          weekdays: [1, 3],
          times_per_week: null,
        },
        {
          habit_id: HABIT,
          valid_from: "2026-10-01",
          schedule_type: "daily",
          weekdays: [],
          times_per_week: null,
        },
      ],
    }),
    habit_checks: fakeTable({
      data: [{ habit_id: HABIT, date: "2026-11-17" }],
    }),
    habit_progress: fakeTable({ data: [] }),
    // the wrong order on purpose
    habit_blocks: fakeTable({
      data: [
        { habit_id: HABIT, block_id: "b2", valid_from: "2026-11-10", valid_to: null },
        { habit_id: HABIT, block_id: "b1", valid_from: "2026-10-01", valid_to: "2026-11-09" },
        { habit_id: "other", block_id: "b1", valid_from: "2026-10-01", valid_to: null },
      ],
    }),
    blocks: fakeTable({
      data: [
        { id: "b2", title: "Wieczór", start_local: "2026-11-02T21:00:00", duration_min: 60, category_id: "c1", recurrence: { freq: "daily" } },
      ],
    }),
    categories: fakeTable({ data: [{ id: "c1", name: "Dom", color: "#123456" }] }),
    notification_settings: fakeTable({ single: { habits_enabled: true } }),
    habit_notes: fakeTable({
      data: [{ id: "n1", date: "2026-11-17", text: "Dobrze poszło" }],
    }),
    sleep_logs: fakeTable({
      data: [
        {
          date: "2026-11-18",
          slept_at: "23:30:00",
          woke_at: "07:00:00",
          feeling: 4,
          tags: ["Stres"],
          note: null,
          wakeups: 2,
        },
      ],
    }),
  };
}

describe("loadHabitsPage", () => {
  it("builds versions in ascending order and maps columns", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
    const tables = makeTables();
    const result = await loadHabitsPage(clientOf(tables), "u1");
    vi.useRealTimers();

    expect(result.today).toBe("2026-11-18");
    expect(result.weekStart).toBe("sun");
    expect(result.clock).toBe("12");
    expect(result.sleepGoalMin).toBe(450);
    expect(result.habits).toHaveLength(1);
    expect(result.habits[0]).toMatchObject({
      id: HABIT,
      name: "Czytanie",
      remindAt: "07:30",
      showOnToday: true,
      icon: "book",
      color: "lupek",
      links: [
        { blockId: "b1", from: "2026-10-01", to: "2026-11-09" },
        { blockId: "b2", from: "2026-11-10", to: null },
      ],
    });
    expect(result.series).toEqual([
      { id: "b2", title: "Wieczór", startMin: 1260, durationMin: 60, color: "#123456", weekdays: [1, 2, 3, 4, 5, 6, 7], until: null },
    ]);
    expect(result.habitPushOn).toBe(true);
    expect(result.todayCount).toBe(1);
    expect(result.habits[0].schedules).toEqual([
      {
        validFrom: "2026-10-01",
        type: "daily",
        weekdays: [],
        timesPerWeek: null,
      },
      {
        validFrom: "2026-11-10",
        type: "weekdays",
        weekdays: [1, 3],
        timesPerWeek: null,
      },
    ]);
    expect(result.checks).toEqual([{ habitId: HABIT, date: "2026-11-17" }]);
    expect(result.sleepLogs).toEqual([
      {
        date: "2026-11-18",
        sleptAt: "23:30",
        wokeAt: "07:00",
        feeling: 4,
        tags: ["Stres"],
        note: null,
        wakeups: 2,
      },
    ]);
  });

  it("date windows: checks from the whole history (streaks as on the detail page), sleep from 60 days", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
    const tables = makeTables();
    await loadHabitsPage(clientOf(tables), "u1");
    vi.useRealTimers();
    expect(tables.habit_checks.gte).not.toHaveBeenCalled();
    expect(tables.habit_checks.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tables.sleep_logs.gte).toHaveBeenCalledWith("date", "2026-09-19");
  });

  it("joins checks from two pages (1000 rows each)", async () => {
    const tables = makeTables();
    const page1 = Array.from({ length: 1000 }, (_, i) => ({
      habit_id: HABIT,
      date: `d${i}`,
    }));
    tables.habit_checks = fakeTable({
      pages: [page1, [{ habit_id: HABIT, date: "d1000" }]],
    });
    const result = await loadHabitsPage(clientOf(tables), "u1");
    expect(result.checks).toHaveLength(1001);
    expect(tables.habit_checks.range).toHaveBeenNthCalledWith(1, 0, 999);
    expect(tables.habit_checks.range).toHaveBeenNthCalledWith(2, 1000, 1999);
    expect(tables.habit_checks.range).toHaveBeenCalledTimes(2);
  });

  it("minutes of a checked day come back as an amount, but only with a goal in minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
    const checkRows = [{ habit_id: HABIT, date: "2026-11-17", minutes: 45 }, { habit_id: HABIT, date: "2026-11-16", minutes: null }];
    for (const [unit, progress] of [["min", [{ habitId: HABIT, date: "2026-11-17", qty: 45 }]], ["strony", []]] as const) {
      const tables = makeTables();
      const { data } = (await tables.habits) as unknown as { data: object[] };
      tables.habits = fakeTable({ data: [{ ...data[0], goal_qty: 20, goal_unit: unit }] });
      tables.habit_checks = fakeTable({ data: checkRows });
      expect((await loadHabitsPage(clientOf(tables), "u1")).progress).toEqual(progress);
    }
    vi.useRealTimers();
  });

  it("joins amounts from two pages", async () => {
    const tables = makeTables();
    const page1 = Array.from({ length: 1000 }, (_, i) => ({ habit_id: HABIT, date: `d${i}`, qty: 1 }));
    tables.habit_progress = fakeTable({ pages: [page1, [{ habit_id: HABIT, date: "d1000", qty: 2 }]] });
    const result = await loadHabitsPage(clientOf(tables), "u1");
    expect(result.progress).toHaveLength(1001);
    expect(tables.habit_progress.range.mock.calls).toEqual([[0, 999], [1000, 1999]]);
  });

  it("amounts from 7 days have dates", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
    const tables = makeTables();
    tables.habit_progress = fakeTable({ data: [{ habit_id: HABIT, date: "2026-11-16", qty: "1.5" }] });
    const result = await loadHabitsPage(clientOf(tables), "u1");
    vi.useRealTimers();
    expect(result.progress).toEqual([{ habitId: HABIT, date: "2026-11-16", qty: 1.5 }]);
    expect(tables.habit_progress.gte).toHaveBeenCalledWith("date", "2026-11-12");
    expect(tables.habit_progress.lte).toHaveBeenCalledWith("date", "2026-11-18");
  });

  it("todayCount counts active habits of the today screen; no settings = notifications off", async () => {
    const tables = makeTables();
    const row = (id: string, show_on_today: boolean) => ({ id, name: id, remind_at: null, show_on_today, created_at: "" });
    tables.habits = fakeTable({ data: [row("a", true), row("b", false), row("c", true)] });
    tables.habit_schedules = fakeTable({
      data: [
        { habit_id: "a", valid_from: "2026-10-01", schedule_type: "daily", weekdays: [], times_per_week: null },
        { habit_id: "b", valid_from: "2026-10-01", schedule_type: "daily", weekdays: [], times_per_week: null },
        { habit_id: "c", valid_from: "2026-10-01", schedule_type: "paused", weekdays: [], times_per_week: null },
      ],
    });
    tables.notification_settings = fakeTable({ single: null });
    const result = await loadHabitsPage(clientOf(tables), "u1");
    expect(result.todayCount).toBe(1);
    expect(result.habitPushOn).toBe(false);
  });

  it("time zone: 23:30 UTC is already the next day in Warsaw", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-18T23:30:00Z"));
    const result = await loadHabitsPage(clientOf(makeTables()), "u1");
    vi.useRealTimers();
    expect(result.today).toBe("2026-11-19");
  });

  it("default values of the profile and a sleep goal of 480", async () => {
    const tables = makeTables();
    tables.profiles = fakeTable({ single: null });
    const result = await loadHabitsPage(clientOf(tables), "u1");
    expect(result.weekStart).toBe("mon");
    expect(result.clock).toBe("24");
    expect(result.sleepGoalMin).toBe(480);
  });

  it("a query error throws", async () => {
    const tables = makeTables();
    tables.habits = fakeTable({ error: { message: "boom" } });
    await expect(loadHabitsPage(clientOf(tables), "u1")).rejects.toThrow("boom");
  });
});

describe("loadHabitDetail", () => {
  it("returns the habit with notes", async () => {
    const result = await loadHabitDetail(clientOf(makeTables()), "u1", HABIT);
    expect(result?.habits).toHaveLength(1);
    expect(result?.notes).toEqual([
      { id: "n1", date: "2026-11-17", text: "Dobrze poszło" },
    ]);
  });

  it("checks of the details are read in pages too", async () => {
    const tables = makeTables();
    const page1 = Array.from({ length: 1000 }, (_, i) => ({
      habit_id: HABIT,
      date: `d${i}`,
    }));
    tables.habit_checks = fakeTable({ pages: [page1, []] });
    const result = await loadHabitDetail(clientOf(tables), "u1", HABIT);
    expect(result?.checks).toHaveLength(1000);
    expect(tables.habit_checks.range).toHaveBeenCalledTimes(2);
  });

  it("has links, series to choose from and todayCount of all habits, not only the open one", async () => {
    const tables = makeTables();
    tables.habits = fakeTable({
      single: { id: HABIT, name: "Czytanie", remind_at: null, show_on_today: false, created_at: "" },
      data: [
        { id: "x", name: "X", remind_at: null, show_on_today: true, created_at: "" },
        { id: "y", name: "Y", remind_at: null, show_on_today: true, created_at: "" },
      ],
    });
    const result = await loadHabitDetail(clientOf(tables), "u1", HABIT);
    expect(result?.habits.map((h) => h.id)).toEqual([HABIT]);
    expect(result?.habits[0].schedules).toHaveLength(2);
    expect(result?.habits[0].links.map((l) => l.blockId)).toEqual(["b1", "b2"]);
    expect(result?.series.map((s) => s.id)).toEqual(["b2"]);
    expect(result?.todayCount).toBe(2);
    // Versions of the open habit in a separate query, so that rows of others do not use up the limit of 1000
    expect(tables.habit_schedules.eq).toHaveBeenCalledWith("habit_id", HABIT);
  });

  it("todayCount skips a habit whose version today is a pause", async () => {
    const tables = makeTables();
    tables.habits = fakeTable({ single: { id: HABIT, name: "Czytanie", created_at: "" }, data: [{ id: "x" }, { id: "y" }] });
    // Newest first, as in the query
    tables.habit_schedules = fakeTable({
      data: [
        { habit_id: "x", valid_from: "2026-11-01", schedule_type: "paused" },
        { habit_id: "y", valid_from: "2026-10-20", schedule_type: "daily" },
        { habit_id: "y", valid_from: "2026-10-10", schedule_type: "paused" },
        { habit_id: "x", valid_from: "2026-10-01", schedule_type: "daily" },
      ],
    });
    expect((await loadHabitDetail(clientOf(tables), "u1", HABIT))?.todayCount).toBe(1);
  });

  it("a habit with an amount: amounts from the whole history", async () => {
    const tables = makeTables();
    tables.habits = fakeTable({
      single: { id: HABIT, name: "Woda", remind_at: null, show_on_today: true, created_at: "2026-10-01T10:00:00Z", goal_qty: 3 },
    });
    tables.habit_progress = fakeTable({
      data: [
        { habit_id: HABIT, date: "2026-11-13", qty: 1.5 },
      ],
    });
    const result = await loadHabitDetail(clientOf(tables), "u1", HABIT);
    expect(result?.progress).toEqual([{ habitId: HABIT, date: "2026-11-13", qty: 1.5 }]);
    expect(tables.habit_progress.eq).toHaveBeenCalledWith("habit_id", HABIT);
    expect(tables.habit_progress.gte).not.toHaveBeenCalled();
  });

  it("a habit without an amount goal does not ask for progress", async () => {
    const tables = makeTables();
    const result = await loadHabitDetail(clientOf(tables), "u1", HABIT);
    expect(result?.progress).toEqual([]);
    expect(tables.habit_progress.select).not.toHaveBeenCalled();
  });

  it("null when the habit is missing or the id is invalid", async () => {
    const tables = makeTables();
    tables.habits = fakeTable({ single: null });
    expect(await loadHabitDetail(clientOf(tables), "u1", HABIT)).toBeNull();
    expect(
      await loadHabitDetail(clientOf(makeTables()), "u1", "not-a-uuid"),
    ).toBeNull();
  });
});

describe("loadBlockHabits", () => {
  const RANGE = { from: "2026-11-16", to: "2026-11-22" };

  it("habits with a link, amounts from the range and checks from whole weeks", async () => {
    const tables = makeTables();
    tables.habit_progress = fakeTable({ data: [{ habit_id: HABIT, date: "2026-11-18", qty: 1 }] });
    const result = await loadBlockHabits(clientOf(tables), "u1", { from: "2026-11-18", to: "2026-11-18" });
    expect(result.habits.map((h) => h.id)).toEqual([HABIT]);
    expect(result.habits[0].links).toHaveLength(2);
    expect([...(result.checks.get(HABIT) ?? [])]).toEqual(["2026-11-17"]);
    expect(result.progress).toEqual([{ habitId: HABIT, date: "2026-11-18", qty: 1 }]);
    // The week from Monday (16–22 November) and from Sunday (15–21 November)
    expect(tables.habit_checks.gte).toHaveBeenCalledWith("date", "2026-11-12");
    expect(tables.habit_checks.lte).toHaveBeenCalledWith("date", "2026-11-24");
    expect(tables.habits.in).toHaveBeenCalledWith("id", [HABIT, "other"]);
  });

  it("loadBlockHabits without links does not ask for checks", async () => {
    const tables = makeTables();
    tables.habit_blocks = fakeTable({ data: [] });
    expect(await loadBlockHabits(clientOf(tables), "u1", RANGE)).toEqual({ habits: [], checks: new Map(), progress: [] });
    expect(tables.habit_checks.select).not.toHaveBeenCalled();
    expect(tables.habits.select).not.toHaveBeenCalled();
  });

  it("a query error throws", async () => {
    const tables = makeTables();
    tables.habit_blocks = fakeTable({ error: { message: "boom" } });
    await expect(loadBlockHabits(clientOf(tables), "u1", RANGE)).rejects.toThrow("boom");
  });
});

it("a paused version from the year 1 does not hang the streak", () => {
  const version = (valid_from: string, schedule_type: string) => ({ habit_id: "h1", valid_from, schedule_type, weekdays: null, times_per_week: null });
  const [habit] = mapHabits(
    [{ id: "h1", name: "Woda" }] as never,
    [version("0001-01-01", "paused"), version("2026-11-17", "daily"), version("2026-11-18", "paused")] as never,
  );
  expect(currentStreak(habit, new Map([["h1", new Set(["2026-11-17"])]]), "2026-11-17", "mon")).toEqual({ value: 1, unit: "days" });
});
