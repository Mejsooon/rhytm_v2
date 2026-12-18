import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath, awayClock } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  awayClock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from, rpc }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/features/today/away-clock", () => ({ awayClock }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));

import {
  addHabitNote,
  createHabit,
  deleteHabit,
  discardHabit,
  deleteHabitNote,
  deleteSleepLog,
  saveSleepLog,
  setHabitArchived,
  setHabitCheck,
  setHabitPinned,
  setHabitProgress,
  setHabitReminder,
  undoHabitArchive,
  undoHabitEdit,
  updateHabit,
} from "./actions";
import { mapHabits } from "./load-habits";
import { currentStreak } from "./model";

const ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const NOT_FOUND = "Nie znaleziono nawyku.";
const HABIT = "a1000000-0000-4000-8000-000000000001";

const input = {
  name: "Czytanie",
  schedule: { type: "daily" as const, weekdays: [], timesPerWeek: null },
  remindAt: null,
  showOnToday: true,
};

const sleep = {
  date: "2026-11-18",
  sleptAt: "23:30",
  wokeAt: "07:00",
  feeling: 4 as const,
  tags: ["Stres"],
  note: null,
};

const dailyVersion = {
  habit_id: HABIT,
  valid_from: "2026-10-01",
  schedule_type: "daily",
  weekdays: [],
  times_per_week: null,
};

let tables: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: true, error: null });
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    habits: fakeTable({
      data: [{ id: HABIT }],
      single: {
        id: HABIT,
        name: "Czytanie",
        remind_at: null,
        show_on_today: true,
        created_at: null,
      },
    }),
    habit_schedules: fakeTable({ data: [dailyVersion] }),
    habit_checks: fakeTable(),
    habit_notes: fakeTable(),
    habit_blocks: fakeTable(),
    sleep_logs: fakeTable(),
  };
  from.mockImplementation((name: string) => tables[name]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createHabit", () => {
  it("without a session it redirects to /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(createHabit(input)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it.each([
    ["min", true],
    ["stron", false],
  ])("\"Licz jako czytanie\" with unit \"%s\" → %s", async (unit, result) => {
    await createHabit({ ...input, goal: { qty: 20, unit }, countsReading: true });
    expect(tables.habits.insert).toHaveBeenCalledWith(expect.objectContaining({ counts_reading: result }));
    await updateHabit(HABIT, { ...input, goal: { qty: 20, unit }, countsReading: true });
    expect(tables.habits.update).toHaveBeenCalledWith(expect.objectContaining({ counts_reading: result }));
  });

  it("an empty name → ok: false, no insert", async () => {
    const result = await createHabit({ ...input, name: " " });
    expect(result.ok).toBe(false);
    expect(tables.habits.insert).not.toHaveBeenCalled();
  });

  it("inserts the habit and its first version with valid_from = today", async () => {
    tables.habits = fakeTable({ single: { id: HABIT } });
    const result = await createHabit(input);
    expect(result).toEqual({ ok: true, id: HABIT });
    expect(tables.habit_schedules.insert).toHaveBeenCalledWith({
      habit_id: HABIT,
      user_id: "u1",
      valid_from: "2026-11-18",
      schedule_type: "daily",
      weekdays: [],
      times_per_week: null,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it("chosen weekdays with all 7 days are saved as daily", async () => {
    tables.habits = fakeTable({ single: { id: HABIT } });
    await createHabit({
      ...input,
      schedule: {
        type: "weekdays",
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        timesPerWeek: null,
      },
    });
    expect(tables.habit_schedules.insert).toHaveBeenCalledWith(
      expect.objectContaining({ schedule_type: "daily", weekdays: [] }),
    );
  });

  it("a version save error undoes the habit", async () => {
    tables.habits = fakeTable({ single: { id: HABIT } });
    tables.habit_schedules = fakeTable({ error: { message: "x" } });
    const result = await createHabit(input);
    expect(result).toEqual({ ok: false, message: ERROR });
    expect(tables.habits.delete).toHaveBeenCalled();
  });
});

describe("createHabit, undoing", () => {
  it("an error of the undo itself gives a separate message", async () => {
    tables.habits = fakeTable({ single: { id: HABIT } });
    tables.habits.delete = vi.fn(() => ({
      eq: () => ({
        eq: () => Promise.resolve({ data: null, error: { message: "y" } }),
      }),
    }));
    tables.habit_schedules = fakeTable({ error: { message: "x" } });
    const result = await createHabit(input);
    expect(result.ok).toBe(false);
    expect(result).not.toEqual({ ok: false, message: ERROR });
  });
});

describe("time zone", () => {
  beforeEach(() => {
    // 23:30 UTC on Wednesday = 00:30 on Thursday in Warsaw
    vi.setSystemTime(new Date("2026-11-18T23:30:00Z"));
  });

  it("createHabit computes valid_from in the profile time zone", async () => {
    tables.habits = fakeTable({ single: { id: HABIT } });
    await createHabit(input);
    expect(tables.habit_schedules.insert).toHaveBeenCalledWith(
      expect.objectContaining({ valid_from: "2026-11-19" }),
    );
  });

  it("setHabitCheck accepts a day that is still tomorrow in UTC", async () => {
    tables.habit_schedules = fakeTable({
      data: [{ ...dailyVersion, valid_from: "2026-10-01" }],
    });
    expect(await setHabitCheck(HABIT, "2026-11-19", true)).toEqual({
      ok: true,
    });
  });
});

describe("updateHabit", () => {
  it("changing only the name does not insert a version", async () => {
    const result = await updateHabit(HABIT, {
      ...input,
      name: "Czytanie książek",
    });
    expect(result).toMatchObject({ ok: true });
    expect(tables.habits.update).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Czytanie książek" }),
    );
    expect(tables.habit_schedules.upsert).not.toHaveBeenCalled();
    expect(tables.habit_schedules.insert).not.toHaveBeenCalled();
    expect(tables.habits.eq).toHaveBeenCalledWith("id", HABIT);
    expect(tables.habits.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki/[id]", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it("changing the days inserts a version with valid_from = today and onConflict", async () => {
    const result = await updateHabit(HABIT, {
      ...input,
      schedule: { type: "weekdays", weekdays: [1, 3], timesPerWeek: null },
    });
    expect(result).toMatchObject({ ok: true });
    expect(tables.habit_schedules.upsert).toHaveBeenCalledWith(
      {
        habit_id: HABIT,
        user_id: "u1",
        valid_from: "2026-11-18",
        schedule_type: "weekdays",
        weekdays: [1, 3],
        times_per_week: null,
      },
      { onConflict: "habit_id,valid_from" },
    );
  });

  it("chosen weekdays with all 7 days create no version when daily applies", async () => {
    await updateHabit(HABIT, {
      ...input,
      schedule: {
        type: "weekdays",
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        timesPerWeek: null,
      },
    });
    expect(tables.habit_schedules.upsert).not.toHaveBeenCalled();
  });

  it("changing only X creates a version", async () => {
    tables.habit_schedules = fakeTable({
      data: [
        { ...dailyVersion, schedule_type: "times_per_week", times_per_week: 3 },
      ],
    });
    await updateHabit(HABIT, {
      ...input,
      schedule: { type: "times_per_week", weekdays: [], timesPerWeek: 4 },
    });
    expect(tables.habit_schedules.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        schedule_type: "times_per_week",
        times_per_week: 4,
        valid_from: "2026-11-18",
      }),
      { onConflict: "habit_id,valid_from" },
    );
  });

  it("an unchanged X creates no version", async () => {
    tables.habit_schedules = fakeTable({
      data: [
        { ...dailyVersion, schedule_type: "times_per_week", times_per_week: 3 },
      ],
    });
    await updateHabit(HABIT, {
      ...input,
      schedule: { type: "times_per_week", weekdays: [], timesPerWeek: 3 },
    });
    expect(tables.habit_schedules.upsert).not.toHaveBeenCalled();
  });

  it("changing only the type (daily → times_per_week) creates a version", async () => {
    await updateHabit(HABIT, {
      ...input,
      schedule: { type: "times_per_week", weekdays: [], timesPerWeek: 3 },
    });
    expect(tables.habit_schedules.upsert).toHaveBeenCalledTimes(1);
  });

  it("going back to the version from before today deletes today's version instead of duplicating", async () => {
    // daily from 1 October, already changed today (18 November) to Monday and Wednesday; the user goes back to daily
    tables.habit_schedules = fakeTable({
      data: [
        dailyVersion,
        {
          ...dailyVersion,
          valid_from: "2026-11-18",
          schedule_type: "weekdays",
          weekdays: [1, 3],
        },
      ],
    });
    const result = await updateHabit(HABIT, input);
    expect(result).toMatchObject({ ok: true });
    expect(tables.habit_schedules.upsert).not.toHaveBeenCalled();
    expect(tables.habit_schedules.delete).toHaveBeenCalledTimes(1);
    expect(tables.habit_schedules.eq).toHaveBeenCalledWith("habit_id", HABIT);
    expect(tables.habit_schedules.eq).toHaveBeenCalledWith(
      "valid_from",
      "2026-11-18",
    );
  });

  it("a habit created today: a change overwrites today's version (there is nothing to go back to)", async () => {
    tables.habit_schedules = fakeTable({
      data: [
        {
          ...dailyVersion,
          valid_from: "2026-11-18",
          schedule_type: "weekdays",
          weekdays: [1, 3],
        },
      ],
    });
    await updateHabit(HABIT, input);
    expect(tables.habit_schedules.delete).not.toHaveBeenCalled();
    expect(tables.habit_schedules.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        valid_from: "2026-11-18",
        schedule_type: "daily",
      }),
      { onConflict: "habit_id,valid_from" },
    );
  });

  it("an error while deleting today's version → ok: false", async () => {
    tables.habit_schedules = fakeTable({
      data: [
        dailyVersion,
        {
          ...dailyVersion,
          valid_from: "2026-11-18",
          schedule_type: "weekdays",
          weekdays: [1, 3],
        },
      ],
    });
    // the first query (list of versions) succeeds, the delete returns an error
    tables.habit_schedules.delete = vi.fn(() => ({
      eq: () => ({
        eq: () => ({ eq: () => Promise.resolve({ error: { message: "x" } }) }),
      }),
    }));
    expect(await updateHabit(HABIT, input)).toEqual({
      ok: false,
      message: ERROR,
    });
  });

  it("a missing habit (0 changed rows) → ok: false", async () => {
    tables.habits = fakeTable({ data: [] });
    const result = await updateHabit(HABIT, input);
    expect(result).toEqual({ ok: false, message: NOT_FOUND });
    expect(tables.habit_schedules.upsert).not.toHaveBeenCalled();
  });
});

describe("deleteHabit", () => {
  it("moves to the trash without deleting the row; an unknown habit → ok: false", async () => {
    expect(await deleteHabit(HABIT)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("trash_habit", { p_id: HABIT });
    expect(tables.habits.delete).not.toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/kosz");
    rpc.mockResolvedValue({ data: null, error: { code: "P0002", message: "habit_not_found" } });
    expect(await deleteHabit(HABIT)).toEqual({ ok: false, message: NOT_FOUND });
    expect((await deleteHabit("x")).ok).toBe(false);
  });
});

describe("discardHabit", () => {
  it("deletes and refreshes the views", async () => {
    expect(await discardHabit(HABIT)).toEqual({ ok: true });
    expect(tables.habits.delete).toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
    expect(revalidatePath).not.toHaveBeenCalledWith("/nawyki/[id]", "page");
  });

  it("0 deleted rows → ok: false", async () => {
    tables.habits = fakeTable({ data: [] });
    expect(await discardHabit(HABIT)).toEqual({ ok: false, message: NOT_FOUND });
  });

  it("narrows the delete to id and user_id", async () => {
    await discardHabit(HABIT);
    expect(tables.habits.eq).toHaveBeenCalledWith("id", HABIT);
    expect(tables.habits.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("an invalid id → ok: false", async () => {
    expect((await discardHabit("x")).ok).toBe(false);
    expect(tables.habits.delete).not.toHaveBeenCalled();
  });
});

describe("setHabitPinned", () => {
  it("saves pinned on the user's own habit and refreshes the shell (sidebar)", async () => {
    expect(await setHabitPinned(HABIT, true)).toEqual({ ok: true });
    expect(tables.habits.update).toHaveBeenCalledWith({ pinned: true });
    expect(tables.habits.eq).toHaveBeenCalledWith("id", HABIT);
    expect(tables.habits.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("no habit → ok: false; bad data → nothing saved", async () => {
    tables.habits = fakeTable({ data: [] });
    expect(await setHabitPinned(HABIT, false)).toEqual({ ok: false, message: NOT_FOUND });
    expect((await setHabitPinned("x", true)).ok).toBe(false);
    expect((await setHabitPinned(HABIT, "yes" as never)).ok).toBe(false);
    expect(tables.habits.update).toHaveBeenCalledTimes(1);
  });
});

describe("setHabitCheck", () => {
  beforeEach(() => {
    tables.habit_schedules = fakeTable({ data: [dailyVersion] });
  });

  it("tomorrow → ok: false, nothing saved", async () => {
    const result = await setHabitCheck(HABIT, "2026-11-19", true);
    expect(result.ok).toBe(false);
    expect(tables.habit_checks.upsert).not.toHaveBeenCalled();
    expect(tables.habit_checks.insert).not.toHaveBeenCalled();
  });

  it("tomorrow in the profile time zone, but today at the trip destination → saved", async () => {
    awayClock.mockResolvedValue({ today: "2026-11-19", nowMin: 60 });
    expect(await setHabitCheck(HABIT, "2026-11-19", true)).toEqual({ ok: true });
    expect(tables.habit_checks.upsert).toHaveBeenCalled();
    expect((await setHabitCheck(HABIT, "2026-11-20", true)).ok).toBe(false);
    awayClock.mockResolvedValue(undefined);
  });

  it("a date before the first version → ok: false", async () => {
    expect((await setHabitCheck(HABIT, "2026-09-30", true)).ok).toBe(false);
  });

  it("an unscheduled day with weekdays → ok: false", async () => {
    tables.habit_schedules = fakeTable({
      data: [{ ...dailyVersion, schedule_type: "weekdays", weekdays: [1] }],
    });
    // 2026-11-17 is a Tuesday
    expect((await setHabitCheck(HABIT, "2026-11-17", true)).ok).toBe(false);
  });

  it("checking ignores a duplicate", async () => {
    const result = await setHabitCheck(HABIT, "2026-11-17", true);
    expect(result).toEqual({ ok: true });
    expect(tables.habit_checks.upsert).toHaveBeenCalledWith(
      { habit_id: HABIT, user_id: "u1", date: "2026-11-17" },
      { onConflict: "habit_id,date", ignoreDuplicates: true },
    );
  });

  it("unchecking deletes the row", async () => {
    const result = await setHabitCheck(HABIT, "2026-11-17", false);
    expect(result).toEqual({ ok: true });
    expect(tables.habit_checks.delete).toHaveBeenCalled();
    expect(tables.habit_checks.upsert).not.toHaveBeenCalled();
  });

  it.each([true, false])("a habit with an amount (done = %s): returns the deleted partial amount", async (done) => {
    tables.habits = fakeTable({
      single: { id: HABIT, name: "Woda", remind_at: null, show_on_today: true, created_at: null, goal_qty: 2, goal_unit: "l" },
    });
    tables.habit_progress = fakeTable({ data: [{ qty: 1.5 }] });
    expect(await setHabitCheck(HABIT, "2026-11-17", done)).toEqual({ ok: true, removedQty: 1.5 });
    expect(tables.habit_progress.delete).toHaveBeenCalledOnce();
    tables.habit_progress = fakeTable({ data: [] });
    expect(await setHabitCheck(HABIT, "2026-11-17", done)).toEqual({ ok: true });
  });

  describe("goal in minutes", () => {
    const D = "2026-11-17";
    const key = { habit_id: HABIT, user_id: "u1", date: D };
    const setGoal = (goal_qty: number, goal_unit: string, check: { minutes: number | null } | null = null) => {
      tables.habits = fakeTable({
        single: { id: HABIT, name: "Czytanie", remind_at: null, show_on_today: true, created_at: null, goal_qty, goal_unit },
      });
      tables.habit_checks = fakeTable({ data: check ? [check] : [], single: check });
      tables.habit_progress = fakeTable({ data: [] });
    };

    it("checking saves the goal, and checking again leaves the saved minutes alone", async () => {
      setGoal(20, "min");
      expect(await setHabitCheck(HABIT, D, true)).toEqual({ ok: true });
      expect(tables.habit_checks.upsert).toHaveBeenCalledWith({ ...key, minutes: 20 }, { onConflict: "habit_id,date", ignoreDuplicates: true });
    });

    it("goal raised from 20 to 30 between unchecking and the undo: the day is checked again with 20 min", async () => {
      setGoal(20, "min", { minutes: 20 });
      const result = await setHabitCheck(HABIT, D, false);
      expect(result).toEqual({ ok: true, removedMinutes: 20 });
      setGoal(30, "min");
      expect(await setHabitCheck(HABIT, D, true, result.removedMinutes)).toEqual({ ok: true });
      expect(tables.habit_checks.upsert).toHaveBeenCalledWith({ ...key, minutes: 20 }, { onConflict: "habit_id,date", ignoreDuplicates: false });
      expect(tables.habit_progress.upsert).not.toHaveBeenCalled();
    });

    it("45 of 20 min on a checked day updates the entry and returns the previous minutes", async () => {
      setGoal(20, "min", { minutes: 25 });
      expect(await setHabitProgress(HABIT, D, 45)).toEqual({ ok: true, removedMinutes: 25 });
      expect(tables.habit_checks.upsert).toHaveBeenCalledWith({ ...key, minutes: 45 }, { onConflict: "habit_id,date", ignoreDuplicates: false });
      expect(tables.habit_progress.delete).toHaveBeenCalled();
      expect(tables.habit_progress.upsert).not.toHaveBeenCalled();
    });

    it("dropping to a partial amount returns the minutes of the deleted check; without saved minutes the goal counts", async () => {
      setGoal(20, "min", { minutes: 45 });
      expect(await setHabitProgress(HABIT, D, 10)).toEqual({ ok: true, removedMinutes: 45 });
      expect(tables.habit_progress.upsert).toHaveBeenCalledWith({ ...key, qty: 10 }, { onConflict: "habit_id,date" });
      setGoal(20, "min", { minutes: null });
      expect(await setHabitProgress(HABIT, D, 0)).toEqual({ ok: true, removedMinutes: 20 });
      setGoal(20, "min", { minutes: null });
      expect(await setHabitCheck(HABIT, D, false)).toEqual({ ok: true, removedMinutes: 20 });
    });

    it("a goal of 2 l neither saves nor returns minutes", async () => {
      setGoal(2, "l", { minutes: 5 });
      await setHabitCheck(HABIT, D, true, 5);
      await setHabitProgress(HABIT, D, 3);
      for (const [row] of tables.habit_checks.upsert.mock.calls) expect(row).toEqual(key);
      expect(tables.habit_checks.upsert).toHaveBeenCalledTimes(2);
      expect(await setHabitCheck(HABIT, D, false)).toEqual({ ok: true });
    });

    it("bad minutes are rejected", async () => {
      setGoal(20, "min");
      for (const m of [0, -5, NaN, 100001]) expect((await setHabitCheck(HABIT, D, true, m)).ok).toBe(false);
      expect(tables.habit_checks.upsert).not.toHaveBeenCalled();
    });
  });

  it("someone else's or a missing habit → ok: false", async () => {
    tables.habits = fakeTable({ single: null });
    expect(await setHabitCheck(HABIT, "2026-11-17", true)).toEqual({
      ok: false,
      message: NOT_FOUND,
    });
  });

  it("a database error while loading the habit is a general save error", async () => {
    tables.habits = fakeTable({ error: { message: "x" } });
    expect(await setHabitCheck(HABIT, "2026-11-17", true)).toEqual({
      ok: false,
      message: ERROR,
    });
  });

  it("unchecking an unscheduled day (an orphaned check) is allowed", async () => {
    tables.habit_schedules = fakeTable({
      data: [{ ...dailyVersion, schedule_type: "weekdays", weekdays: [1] }],
    });
    expect(await setHabitCheck(HABIT, "2026-11-17", false)).toEqual({
      ok: true,
    });
    expect(tables.habit_checks.delete).toHaveBeenCalled();
  });

  it("unchecking tomorrow → ok: false", async () => {
    expect((await setHabitCheck(HABIT, "2026-11-19", false)).ok).toBe(false);
    expect(tables.habit_checks.delete).not.toHaveBeenCalled();
  });
});

describe("streak notification (setHabitCheck, setHabitProgress)", () => {
  // The action does not await the work in after(), so wait until it finishes
  const flush = () => new Promise((r) => setTimeout(r, 0));
  // Checked `count` days in a row, the last one on `end` (today is 2026-11-18)
  const daysInARow = (end: string, count: number) =>
    Array.from({ length: count }, (_, i) => {
      const d = new Date(`${end}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - i);
      return { date: d.toISOString().slice(0, 10) };
    });
  const setChecks = (rows: { date: string }[], validFrom = "2026-01-01") => {
    tables.habit_schedules = fakeTable({ data: [{ ...dailyVersion, valid_from: validFrom }] });
    tables.habit_checks = fakeTable({ data: rows });
  };
  const check = async (date = "2026-11-18", done = true) => {
    const result = await setHabitCheck(HABIT, date, done);
    await flush();
    return result;
  };
  beforeEach(() => {
    tables.habits = fakeTable({
      data: [{ id: HABIT }],
      single: { id: HABIT, name: "Woda 2 l", remind_at: null, show_on_today: true, created_at: null },
    });
  });

  it("7 days in a row → an event with the longest streak from longestStreak", async () => {
    // An earlier streak of 20 days (1–20 October), a break, then 7 days (12–18 November)
    setChecks([...daysInARow("2026-10-20", 20), ...daysInARow("2026-11-18", 7)]);
    expect(await check()).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("add_event_notification", {
      p_kind: "streak",
      p_ref: `${HABIT}:7`,
      p_title: "Woda 2 l: 7 dni z rzędu",
      p_body: "Nawyki · najdłuższa seria to 20 dni",
      p_url: `/nawyki/${HABIT}`,
    });
    expect(tables.habit_checks.gte).toHaveBeenCalledWith("date", "2025-10-14");
  });

  it.each([7, 10, 14, 21, 30, 60, 90])("milestone %i → an event", async (count) => {
    setChecks(daysInARow("2026-11-18", count));
    await check();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][1]).toMatchObject({
      p_ref: `${HABIT}:${count}`,
      p_title: `Woda 2 l: ${count} dni z rzędu`,
    });
  });

  it.each([1, 8, 31, 45])("%i days → no event", async (count) => {
    setChecks(daysInARow("2026-11-18", count));
    await check();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("checking a past day → no event, even when the streak hits a milestone", async () => {
    // Today is still unchecked; 12–17 November plus 11 November being checked → a streak of 7 counted from yesterday
    setChecks(daysInARow("2026-11-17", 7));
    expect(await check("2026-11-11")).toEqual({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("a weekly streak (X per week) → no event", async () => {
    tables.habit_schedules = fakeTable({
      data: [{ ...dailyVersion, schedule_type: "times_per_week", times_per_week: 1 }],
    });
    tables.habit_checks = fakeTable({ data: daysInARow("2026-11-18", 60) });
    await check();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("unchecking → no event", async () => {
    setChecks(daysInARow("2026-11-18", 7));
    await check("2026-11-18", false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("an RPC error (old database) → the save is still ok", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
    setChecks(daysInARow("2026-11-18", 7));
    expect(await check()).toEqual({ ok: true });
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("the RPC throws → the save is still ok, the error is logged", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockRejectedValue(new Error("sieć"));
    setChecks(daysInARow("2026-11-18", 7));
    expect(await check()).toEqual({ ok: true });
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("the RPC returns false (already sent or turned off) → ok", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    setChecks(daysInARow("2026-11-18", 7));
    expect(await check()).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("an error while reading checks → no event, the save is ok", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    // The upsert succeeds, the error comes only while reading checks
    const ok = fakeTable();
    const failing = fakeTable({ error: { message: "x" } });
    from.mockImplementation((name: string) =>
      name === "habit_checks" ? (ok.upsert.mock.calls.length ? failing : ok) : tables[name],
    );
    expect(await check()).toEqual({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  describe("a habit with an amount (setHabitProgress)", () => {
    beforeEach(() => {
      tables.habits = fakeTable({
        single: { id: HABIT, name: "Woda 2 l", remind_at: null, show_on_today: true, created_at: null, goal_qty: 2, goal_unit: "l" },
      });
      tables.habit_progress = fakeTable();
    });
    const progress = async (qty: number, date = "2026-11-18") => {
      const result = await setHabitProgress(HABIT, date, qty);
      await flush();
      return result;
    };

    it("goal reached today → a streak event", async () => {
      setChecks(daysInARow("2026-11-18", 7));
      expect(await progress(2)).toEqual({ ok: true });
      expect(rpc).toHaveBeenCalledWith("add_event_notification", {
        p_kind: "streak",
        p_ref: `${HABIT}:7`,
        p_title: "Woda 2 l: 7 dni z rzędu",
        p_body: "Nawyki · najdłuższa seria to 7 dni",
        p_url: `/nawyki/${HABIT}`,
      });
    });

    it("goal not reached → no event", async () => {
      setChecks(daysInARow("2026-11-18", 7));
      expect(await progress(1.5)).toEqual({ ok: true });
      expect(rpc).not.toHaveBeenCalled();
    });

    it("goal reached for a past day → no event", async () => {
      setChecks(daysInARow("2026-11-17", 7));
      expect(await progress(2, "2026-11-11")).toEqual({ ok: true });
      expect(rpc).not.toHaveBeenCalled();
    });

    it("an RPC error → the save is still ok", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
      setChecks(daysInARow("2026-11-18", 7));
      expect(await progress(2)).toEqual({ ok: true });
      expect(consoleError).toHaveBeenCalled();
      consoleError.mockRestore();
    });
  });
});

describe("addHabitNote", () => {
  it("inserts a note on the chosen day and returns its id", async () => {
    tables.habit_notes = fakeTable({ single: { id: "n1" } });
    const result = await addHabitNote(HABIT, "2026-11-10", "  Dobrze poszło ");
    expect(result).toEqual({ ok: true, id: "n1" });
    expect(tables.habit_notes.insert).toHaveBeenCalledWith({
      habit_id: HABIT,
      user_id: "u1",
      date: "2026-11-10",
      text: "Dobrze poszło",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki/[id]", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it.each([
    ["from the future", "2026-11-19"],
    ["from before the habit started", "2026-09-30"],
    ["with a date that does not exist", "2026-02-30"],
  ])("a note %s is rejected", async (_, data) => {
    expect((await addHabitNote(HABIT, data, "x")).ok).toBe(false);
    expect(tables.habit_notes.insert).not.toHaveBeenCalled();
  });

  it("someone else's habit → \"Nie znaleziono nawyku.\"", async () => {
    tables.habits = fakeTable({ single: null });
    expect(await addHabitNote(HABIT, "2026-11-18", "x")).toEqual({
      ok: false,
      message: NOT_FOUND,
    });
  });

  it("an empty note → ok: false", async () => {
    expect((await addHabitNote(HABIT, "2026-11-18", "  ")).ok).toBe(false);
    expect(tables.habit_notes.insert).not.toHaveBeenCalled();
  });
});

describe("deleting a note and a sleep entry", () => {
  it("note: only the user's own, 0 rows is an error", async () => {
    tables.habit_notes = fakeTable({ data: [{ id: HABIT }] });
    expect(await deleteHabitNote(HABIT)).toEqual({ ok: true });
    expect(tables.habit_notes.eq).toHaveBeenCalledWith("id", HABIT);
    expect(tables.habit_notes.eq).toHaveBeenCalledWith("user_id", "u1");
    tables.habit_notes = fakeTable({ data: [] });
    expect((await deleteHabitNote(HABIT)).ok).toBe(false);
    expect((await deleteHabitNote("x")).ok).toBe(false);
  });

  it("sleep: deletes the user's own entry of the day, reports a database error", async () => {
    expect(await deleteSleepLog("2026-11-18")).toEqual({ ok: true });
    expect(tables.sleep_logs.delete).toHaveBeenCalledTimes(1);
    expect(tables.sleep_logs.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tables.sleep_logs.eq).toHaveBeenCalledWith("date", "2026-11-18");
    expect((await deleteSleepLog("2026-02-30")).ok).toBe(false);
    tables.sleep_logs = fakeTable({ error: { message: "x" } });
    expect(await deleteSleepLog("2026-11-18")).toEqual({
      ok: false,
      message: ERROR,
    });
  });
});

describe("setHabitReminder", () => {
  it("saves a time or null on the user's own habit; a bad time and someone else's habit are rejected", async () => {
    expect(await setHabitReminder(HABIT, "22:30")).toEqual({ ok: true });
    expect(tables.habits.update).toHaveBeenCalledWith({ remind_at: "22:30" });
    expect(tables.habits.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(await setHabitReminder(HABIT, null)).toEqual({ ok: true });
    expect((await setHabitReminder(HABIT, "25:00")).ok).toBe(false);
    expect(tables.habits.update).toHaveBeenCalledTimes(2);
    tables.habits = fakeTable({ data: [] });
    expect(await setHabitReminder(HABIT, null)).toEqual({
      ok: false,
      message: NOT_FOUND,
    });
  });
});

describe("saveSleepLog", () => {
  it("the same date twice upserts on user_id,date instead of inserting", async () => {
    expect(await saveSleepLog(sleep)).toEqual({ ok: true });
    expect(await saveSleepLog({ ...sleep, wokeAt: "07:30" })).toEqual({
      ok: true,
    });
    expect(tables.sleep_logs.insert).not.toHaveBeenCalled();
    expect(tables.sleep_logs.upsert).toHaveBeenCalledTimes(2);
    const [row, options] = tables.sleep_logs.upsert.mock.calls[0];
    expect(options).toEqual({ onConflict: "user_id,date" });
    expect(row).toMatchObject({
      user_id: "u1",
      date: "2026-11-18",
      slept_at: "23:30",
      woke_at: "07:00",
      feeling: 4,
      tags: ["Stres"],
      note: null,
    });
    expect(typeof row.updated_at).toBe("string");
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
  });

  it("omitted wakeups are not sent", async () => {
    // What really reaches the database: JSON drops undefined
    const sent = (i: number) =>
      JSON.parse(JSON.stringify(tables.sleep_logs.upsert.mock.calls[i][0]));
    await saveSleepLog(sleep);
    expect(sent(0)).not.toHaveProperty("wakeups");
    await saveSleepLog({ ...sleep, wakeups: 2 });
    expect(sent(1).wakeups).toBe(2);
    await saveSleepLog({ ...sleep, wakeups: null });
    expect(sent(2).wakeups).toBeNull();
    expect((await saveSleepLog({ ...sleep, wakeups: 10 })).ok).toBe(false);
  });

  it("a future date → a message, no upsert", async () => {
    const result = await saveSleepLog({ ...sleep, date: "2026-11-19" });
    expect(result).toEqual({
      ok: false,
      message: "Nie można zapisać snu z przyszłości.",
    });
    expect(tables.sleep_logs.upsert).not.toHaveBeenCalled();
  });

  it("also refreshes the habit detail page", async () => {
    await saveSleepLog(sleep);
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki/[id]", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it("a profile error → a general error, no upsert", async () => {
    tables.profiles = fakeTable({ error: { message: "x" } });
    expect(await saveSleepLog(sleep)).toEqual({ ok: false, message: ERROR });
    expect(tables.sleep_logs.upsert).not.toHaveBeenCalled();
  });

  it("equal times → a message, no upsert", async () => {
    const result = await saveSleepLog({ ...sleep, wokeAt: "23:30" });
    expect(result).toEqual({
      ok: false,
      message: "Godziny zaśnięcia i pobudki muszą się różnić.",
    });
    expect(tables.sleep_logs.upsert).not.toHaveBeenCalled();
  });

  it("an unknown tag → ok: false", async () => {
    expect((await saveSleepLog({ ...sleep, tags: ["Pizza"] })).ok).toBe(false);
  });

  it("a database error → ok: false", async () => {
    tables.sleep_logs = fakeTable({ error: { message: "x" } });
    expect(await saveSleepLog(sleep)).toEqual({ ok: false, message: ERROR });
  });
});

// A small in-memory database: these actions make several writes in a row, and what counts is the final state
type Row = Record<string, unknown>;
function makeDb(data: Record<string, Row[]>) {
  // "table.operation" → the write ends with an error and changes nothing
  const errors = new Set<string>();
  const KEYS: Record<string, string[]> = {
    habit_schedules: ["habit_id", "valid_from"],
    habit_blocks: ["habit_id", "valid_from"],
  };
  from.mockImplementation((table: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    let operation = "select";
    let values: Row[] = [];
    let single = false;
    const isLess = (a: unknown, b: unknown) =>
      a != null && String(a) < String(b);
    const q = {
      select: () => q,
      order: () => q,
      insert: (row: Row | Row[]) => write("insert", row),
      upsert: (row: Row | Row[]) => write("upsert", row),
      update: (row: Row) => write("update", row),
      delete: () => write("delete", []),
      eq: (k: string, v: unknown) => filter((row) => row[k] === v),
      neq: (k: string, v: unknown) => filter((row) => row[k] !== v),
      in: (k: string, v: unknown[]) => filter((row) => v.includes(row[k])),
      lt: (k: string, v: unknown) => filter((row) => isLess(row[k], v)),
      gte: (k: string, v: unknown) =>
        filter((row) => row[k] != null && !isLess(row[k], v)),
      not: (k: string) => filter((row) => row[k] != null),
      or: (text: string) => {
        const date = /^valid_to\.is\.null,valid_to\.gte\.(.+)$/.exec(text)![1];
        return filter((row) => row.valid_to == null || !isLess(row.valid_to, date));
      },
      single: () => ((single = true), q),
      maybeSingle: () => ((single = true), q),
      then: (ok: (v: unknown) => unknown) =>
        Promise.resolve(run()).then(ok),
    };
    function filter(f: (row: Row) => boolean) {
      filters.push(f);
      return q;
    }
    function write(kind: string, row: Row | Row[]) {
      operation = kind;
      // As in a request: undefined does not reach the database
      values = JSON.parse(JSON.stringify([row].flat()));
      return q;
    }
    function run() {
      // The Free limit trigger
      if (errors.has(`limit:${table}.${operation}`))
        return { data: null, error: { message: "limit_free:habits" } };
      if (errors.has(`${table}.${operation}`))
        return { data: null, error: { message: "x" } };
      const rows = (data[table] ??= []);
      let result = rows.filter((row) => filters.every((f) => f(row)));
      if (operation === "update")
        for (const row of result) Object.assign(row, values[0]);
      if (operation === "delete") {
        data[table] = rows.filter((row) => !result.includes(row));
        // The cascade after deleting a habit
        if (table === "habits")
          for (const table of Object.keys(KEYS))
            data[table] = (data[table] ?? []).filter(
              (row) => !result.some((h) => h.id === row.habit_id),
            );
      }
      if (operation === "insert" || operation === "upsert") {
        const key = KEYS[table] ?? ["id"];
        result = values.map((row) => {
          const existing = rows.find((x) => key.every((k) => x[k] === row[k]));
          if (existing && operation === "insert" && row[key[0]] !== undefined)
            throw new Error(`Duplikat klucza w ${table}`);
          if (existing) return Object.assign(existing, row);
          const created = {
            ...(table === "habits"
              ? { id: "a1000000-0000-4000-8000-0000000000ff" }
              : {}),
            ...(table === "habit_blocks" ? { valid_to: null } : {}),
            ...row,
          };
          rows.push(created);
          return created;
        });
      }
      const copy = structuredClone(result);
      return { data: single ? (copy[0] ?? null) : copy, error: null };
    }
    return q;
  });
  return { data, errors };
}

const A = "b1000000-0000-4000-8000-00000000000a";
const B = "b1000000-0000-4000-8000-00000000000b";
const C = "b1000000-0000-4000-8000-00000000000c";
const FOREIGN = "b1000000-0000-4000-8000-00000000000d";
const ONE_OFF = "b1000000-0000-4000-8000-00000000000e";
const FULL =
  "Na Dziś jest już 5 z 5 nawyków. Wyłącz któryś, żeby dodać ten.";

const habitRow = (id: string, showOnToday = true): Row => ({
  id,
  user_id: "u1",
  name: "Czytanie",
  remind_at: "20:00:00",
  show_on_today: showOnToday,
  created_at: "2026-10-01T00:00:00Z",
  goal_qty: null,
  goal_unit: null,
  counts_reading: false,
  pinned: false,
  icon: "book",
  color: "piasek",
});
const version = (id: string, validFrom: string, type = "daily"): Row => ({
  habit_id: id,
  user_id: "u1",
  valid_from: validFrom,
  schedule_type: type,
  weekdays: [],
  times_per_week: null,
});
const link = (
  blockId: string,
  validFrom: string,
  validTo: string | null = null,
): Row => ({
  habit_id: HABIT,
  user_id: "u1",
  block_id: blockId,
  valid_from: validFrom,
  valid_to: validTo,
});
const others = (count: number) =>
  Array.from(
    { length: count },
    (_, i) => `a2000000-0000-4000-8000-00000000000${i}`,
  );

// The edited habit plus `count` others shown on today
function dbWithHabits(
  count: number,
  o: { showOnToday?: boolean; versions?: Row[]; links?: Row[] } = {},
) {
  const daily = { freq: "daily" };
  return makeDb({
    profiles: [{ user_id: "u1", timezone: "Europe/Warsaw" }],
    habits: [
      habitRow(HABIT, o.showOnToday),
      ...others(count).map((id) => habitRow(id)),
    ],
    habit_schedules: [
      ...(o.versions ?? [version(HABIT, "2026-10-01")]),
      ...others(count).map((id) => version(id, "2026-10-01")),
    ],
    habit_blocks: o.links ?? [],
    blocks: [
      { id: A, user_id: "u1", recurrence: daily },
      { id: B, user_id: "u1", recurrence: daily },
      { id: C, user_id: "u1", recurrence: daily },
      { id: FOREIGN, user_id: "u2", recurrence: daily },
      { id: ONE_OFF, user_id: "u1", recurrence: null },
    ],
  });
}
const linksOf = (db: ReturnType<typeof makeDb>) =>
  db.data.habit_blocks
    .map((l) => [l.block_id, l.valid_from, l.valid_to ?? null])
    .sort((x, y) => String(x[1]).localeCompare(String(y[1])));
const habitOf = (db: ReturnType<typeof makeDb>, id = HABIT) =>
  db.data.habits.find((h) => h.id === id)!;

describe("limit of 5 on the today screen", () => {
  it("adding with a full list: a message, and with fitToday it saves without showing on today", async () => {
    const db = dbWithHabits(4);
    expect(await createHabit(input)).toEqual({ ok: false, message: FULL });
    expect(db.data.habits).toHaveLength(5);
    const result = await createHabit(input, { fitToday: true });
    expect(result).toMatchObject({ ok: true, hiddenFromToday: true });
    expect(habitOf(db, result.id).show_on_today).toBe(false);
  });

  it("a habit not shown on today can always be added, and with a free place fitToday changes nothing", async () => {
    dbWithHabits(6);
    expect((await createHabit({ ...input, showOnToday: false })).ok).toBe(
      true,
    );
    const db = dbWithHabits(3);
    const result = await createHabit(input, { fitToday: true });
    expect(result.hiddenFromToday).toBeUndefined();
    expect(habitOf(db, result.id).show_on_today).toBe(true);
  });

  it("archived habits and those of other users take no place", async () => {
    const db = dbWithHabits(4);
    db.data.habit_schedules.push(version(others(1)[0], "2026-11-01", "paused"));
    db.data.habits.push({ ...habitRow(FOREIGN), user_id: "u2" });
    expect((await createHabit(input)).ok).toBe(true);
  });

  it("an edit from false to true with a full list is rejected before saving", async () => {
    const db = dbWithHabits(5, { showOnToday: false });
    expect(await updateHabit(HABIT, { ...input, name: "Inna" })).toEqual({
      ok: false,
      message: FULL,
    });
    expect(habitOf(db).name).toBe("Czytanie");
    dbWithHabits(4, { showOnToday: false });
    expect((await updateHabit(HABIT, input)).ok).toBe(true);
  });

  it("restoring an active habit again counts only the others and keeps it on today", async () => {
    const db = dbWithHabits(4);
    const result = await setHabitArchived(HABIT, false, { fitToday: true });
    expect(result).toMatchObject({ ok: true });
    expect(result).not.toHaveProperty("hiddenFromToday");
    expect(habitOf(db).show_on_today).toBe(true);
  });

  it("an edit with 7 already shown goes through, and its undo gives the place on today back", async () => {
    const db = dbWithHabits(6);
    expect((await updateHabit(HABIT, input)).ok).toBe(true);
    const result = await updateHabit(HABIT, { ...input, showOnToday: false });
    expect(habitOf(db).show_on_today).toBe(false);
    expect(await undoHabitEdit(HABIT, result.undo!)).toEqual({ ok: true });
    expect(habitOf(db).show_on_today).toBe(true);
  });

  it("an error while reading the list → a save error, nothing added", async () => {
    const db = dbWithHabits(5);
    db.errors.add("habit_schedules.select");
    expect(await createHabit(input)).toEqual({ ok: false, message: ERROR });
    expect(db.data.habits).toHaveLength(6);
  });
});

describe("a habit in a block", () => {
  it("a new habit: link from today, icon and color", async () => {
    const db = dbWithHabits(0);
    const result = await createHabit({
      ...input,
      icon: "water",
      color: "lupek",
      blockId: A,
    });
    expect(habitOf(db, result.id)).toMatchObject({ icon: "water", color: "lupek" });
    expect(db.data.habit_blocks).toEqual([
      {
        habit_id: result.id,
        user_id: "u1",
        block_id: A,
        valid_from: "2026-11-18",
        valid_to: null,
      },
    ]);
  });

  it("a link error while adding leaves no habit behind", async () => {
    const db = dbWithHabits(0);
    db.errors.add("habit_blocks.insert");
    expect(await createHabit({ ...input, blockId: A })).toEqual({
      ok: false,
      message: ERROR,
    });
    expect(db.data.habits).toHaveLength(1);
  });

  it("someone else's or a one-off block is rejected", async () => {
    const db = dbWithHabits(0, { links: [link(A, "2026-10-01")] });
    for (const blockId of [FOREIGN, ONE_OFF, HABIT, "x"]) {
      expect((await createHabit({ ...input, blockId })).ok).toBe(false);
      expect(
        (await updateHabit(HABIT, { ...input, name: "Inna", blockId })).ok,
      ).toBe(false);
    }
    expect(db.data.habits).toHaveLength(1);
    expect(habitOf(db).name).toBe("Czytanie");
    expect(linksOf(db)).toEqual([[A, "2026-10-01", null]]);
  });

  it("two block changes in one day do not overlap links", async () => {
    const db = dbWithHabits(0, { links: [link(A, "2026-10-01")] });
    await updateHabit(HABIT, { ...input, blockId: B });
    const afterFirst = [
      [A, "2026-10-01", "2026-11-17"],
      [B, "2026-11-18", null],
    ];
    expect(linksOf(db)).toEqual(afterFirst);
    const result = await updateHabit(HABIT, { ...input, blockId: C });
    expect(linksOf(db)).toEqual([
      [A, "2026-10-01", "2026-11-17"],
      [C, "2026-11-18", null],
    ]);
    // The undo brings back the previous one, not the first one
    expect(await undoHabitEdit(HABIT, result.undo!)).toEqual({ ok: true });
    expect(linksOf(db)).toEqual(afterFirst);
  });

  it("null unlinks from today together with a future link, the past stays", async () => {
    const db = dbWithHabits(0, {
      links: [
        link(C, "2026-09-01", "2026-09-30"),
        link(A, "2026-10-01", "2026-12-31"),
        link(B, "2027-01-01"),
      ],
    });
    await updateHabit(HABIT, { ...input, blockId: null });
    expect(linksOf(db)).toEqual([
      [C, "2026-09-01", "2026-09-30"],
      [A, "2026-10-01", "2026-11-17"],
    ]);
  });

  it("the same block and omitted fields change nothing", async () => {
    const db = dbWithHabits(0, {
      links: [link(A, "2026-10-01", "2026-12-31"), link(B, "2027-01-01")],
    });
    const before = linksOf(db);
    await updateHabit(HABIT, { ...input, blockId: A });
    await updateHabit(HABIT, input);
    expect(linksOf(db)).toEqual(before);
    expect(habitOf(db)).toMatchObject({ icon: "book", color: "piasek" });
  });

  it.each(["delete", "update", "insert"])(
    "an error halfway through a block change (%s): history stays, and saving again repairs it",
    async (operation) => {
      const db = dbWithHabits(0, {
        links: [link(A, "2026-10-01", "2026-12-31"), link(B, "2027-01-01")],
      });
      db.errors.add(`habit_blocks.${operation}`);
      expect(await updateHabit(HABIT, { ...input, blockId: C })).toEqual({
        ok: false,
        message: ERROR,
      });
      expect(linksOf(db)[0].slice(0, 2)).toEqual([A, "2026-10-01"]);
      db.errors.clear();
      expect((await updateHabit(HABIT, { ...input, blockId: C })).ok).toBe(
        true,
      );
      expect(linksOf(db)).toEqual([
        [A, "2026-10-01", "2026-11-17"],
        [C, "2026-11-18", null],
      ]);
    },
  );

  it("an archived habit: the block change is saved, the schedule stays \"paused\"", async () => {
    const db = dbWithHabits(0, {
      versions: [
        version(HABIT, "2026-10-01"),
        version(HABIT, "2026-11-01", "paused"),
      ],
      links: [link(A, "2026-10-01")],
    });
    const result = await updateHabit(HABIT, { ...input, blockId: B });
    expect(linksOf(db)).toEqual([
      [A, "2026-10-01", "2026-11-17"],
      [B, "2026-11-18", null],
    ]);
    expect(db.data.habit_schedules).toHaveLength(2);
    expect(await undoHabitEdit(HABIT, result.undo!)).toEqual({ ok: true });
    expect(linksOf(db)).toEqual([[A, "2026-10-01", null]]);
    expect(db.data.habit_schedules).toHaveLength(2);
  });
});

describe("undoHabitEdit", () => {
  it("an edit without a block change: the undo leaves alone links changed in the meantime", async () => {
    const db = dbWithHabits(0, { links: [link(A, "2026-10-01")] });
    const result = await updateHabit(HABIT, { ...input, name: "Inna", blockId: A });
    expect(result.undo).not.toHaveProperty("links");
    // A series split ("this and following")
    db.data.habit_blocks = [
      link(A, "2026-10-01", "2026-11-17"),
      link(B, "2026-11-18"),
    ];
    expect(await undoHabitEdit(HABIT, result.undo!)).toEqual({ ok: true });
    expect(habitOf(db).name).toBe("Czytanie");
    expect(linksOf(db)).toEqual([
      [A, "2026-10-01", "2026-11-17"],
      [B, "2026-11-18", null],
    ]);
  });

  it.each(["habit_schedules.upsert", "habit_blocks.insert"])(
    "an error after the first write (%s) still refreshes the views",
    async (failure) => {
      const db = dbWithHabits(0);
      db.errors.add(failure);
      const result = await updateHabit(HABIT, {
        ...input,
        schedule: { type: "weekdays", weekdays: [1], timesPerWeek: null },
        blockId: A,
      });
      expect(result.ok).toBe(false);
      expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    },
  );

  it("undoing an edit restores the link date and \"Licz jako czytanie\"", async () => {
    const db = dbWithHabits(0, {
      links: [link(A, "2026-10-01", "2026-12-31"), link(B, "2027-01-01")],
    });
    Object.assign(habitOf(db), { goal_qty: 20, goal_unit: "min", counts_reading: true });
    const before = structuredClone(db.data);
    const result = await updateHabit(HABIT, {
      name: "Inna",
      schedule: { type: "weekdays", weekdays: [1], timesPerWeek: null },
      remindAt: null,
      showOnToday: false,
      goal: { qty: 2, unit: "l" },
      icon: "water",
      color: "grafit",
      blockId: C,
    });
    expect(habitOf(db)).toMatchObject({
      name: "Inna",
      goal_qty: 2,
      counts_reading: false,
      icon: "water",
    });
    expect(await undoHabitEdit(HABIT, result.undo!)).toEqual({ ok: true });
    // The time goes to the database as "20:00" (the column is of type time anyway)
    expect(habitOf(db)).toEqual({ ...before.habits[0], remind_at: "20:00" });
    expect(db.data.habit_schedules).toEqual(before.habit_schedules);
    expect(linksOf(db)).toEqual([
      [A, "2026-10-01", "2026-12-31"],
      [B, "2027-01-01", null],
    ]);
  });

  it("the block is gone in the meantime: the rest comes back, the habit has no block", async () => {
    const db = dbWithHabits(0, { links: [link(A, "2026-10-01")] });
    const result = await updateHabit(HABIT, {
      ...input,
      name: "Inna",
      blockId: B,
    });
    db.data.blocks = db.data.blocks.filter((x) => x.id !== A);
    db.data.habit_blocks = db.data.habit_blocks.filter((x) => x.block_id !== A);
    expect(await undoHabitEdit(HABIT, result.undo!)).toEqual({ ok: true });
    expect(habitOf(db).name).toBe("Czytanie");
    expect(linksOf(db)).toEqual([]);
  });

  it("someone else's and a one-off block sent by the client are not saved", async () => {
    const db = dbWithHabits(0);
    await undoHabitEdit(HABIT, {
      input,
      links: [
        { blockId: FOREIGN, from: "2026-09-01", to: "2026-09-30" },
        { blockId: ONE_OFF, from: "2026-10-01", to: "2026-10-31" },
        { blockId: A, from: "2026-11-01", to: null },
      ],
    });
    expect(linksOf(db)).toEqual([[A, "2026-11-01", null]]);
  });

  it.each([
    [
      "that overlap",
      [
        { blockId: A, from: "2026-10-01", to: null },
        { blockId: B, from: "2026-11-01", to: null },
      ],
    ],
    [
      "sharing a day, out of order",
      [
        { blockId: B, from: "2026-11-01", to: null },
        { blockId: A, from: "2026-10-01", to: "2026-11-01" },
      ],
    ],
    [
      "ending before they start",
      [{ blockId: A, from: "2026-10-01", to: "2026-09-01" }],
    ],
    ["with a bad date", [{ blockId: A, from: "2026-02-30", to: null }]],
    ["with a bad block", [{ blockId: "x", from: "2026-10-01", to: null }]],
  ])("links %s → rejected, nothing saved", async (_, links) => {
    const db = dbWithHabits(0, { links: [link(C, "2026-10-01")] });
    const result = await undoHabitEdit(HABIT, {
      input: { ...input, name: "Inna" },
      links,
    });
    expect(result.ok).toBe(false);
    expect(habitOf(db).name).toBe("Czytanie");
    expect(linksOf(db)).toEqual([[C, "2026-10-01", null]]);
  });

  it("someone else's habit and a junk payload → ok: false", async () => {
    const db = dbWithHabits(0);
    habitOf(db).user_id = "u2";
    expect(
      await undoHabitEdit(HABIT, { input, links: [] }),
    ).toEqual({ ok: false, message: NOT_FOUND });
    expect((await undoHabitEdit(HABIT, null as never)).ok).toBe(false);
  });

  it.each(["delete", "upsert"])(
    "an error halfway through the undo (%s): history stays, the same undo repairs it",
    async (operation) => {
      const db = dbWithHabits(0, {
        links: [link(C, "2026-09-01", "2026-09-30"), link(A, "2026-10-01")],
      });
      const result = await updateHabit(HABIT, { ...input, blockId: B });
      db.errors.add(`habit_blocks.${operation}`);
      expect(await undoHabitEdit(HABIT, result.undo!)).toEqual({
        ok: false,
        message: ERROR,
      });
      expect(linksOf(db).slice(0, 2)).toEqual([
        [C, "2026-09-01", "2026-09-30"],
        [A, "2026-10-01", "2026-11-17"],
      ]);
      db.errors.clear();
      expect(await undoHabitEdit(HABIT, result.undo!)).toEqual({ ok: true });
      expect(linksOf(db)).toEqual([
        [C, "2026-09-01", "2026-09-30"],
        [A, "2026-10-01", null],
      ]);
    },
  );
});

describe("setHabitArchived and undoHabitArchive", () => {
  type Db = ReturnType<typeof makeDb>;
  const versionRows = (db: Db) =>
    db.data.habit_schedules
      .filter((row) => row.habit_id === HABIT)
      .sort((x, y) =>
        String(x.valid_from).localeCompare(String(y.valid_from)),
      );
  const versionsOf = (db: Db) =>
    versionRows(db).map((row) => [row.valid_from, row.schedule_type]);
  const pausedVersions = () => [
    version(HABIT, "2026-09-01"),
    version(HABIT, "2026-10-10", "paused"),
  ];
  const ORIGINAL = [
    ["2026-09-01", "daily"],
    ["2026-10-10", "paused"],
  ];
  const monWedFri = (validFrom: string): Row => ({
    ...version(HABIT, validFrom, "weekdays"),
    weekdays: [1, 3, 5],
  });
  async function setArchived(archived: boolean, o?: { fitToday?: boolean }) {
    const result = await setHabitArchived(HABIT, archived, o);
    if (!result.ok) throw new Error(result.message);
    return { ...result, undo: result.undo! };
  }

  it("restoring and undoing on the same day keeps the original pause", async () => {
    const db = dbWithHabits(0, { versions: pausedVersions() });
    const result = await setArchived(false);
    expect(versionsOf(db)).toEqual([...ORIGINAL, ["2026-11-18", "daily"]]);
    expect(await undoHabitArchive(HABIT, result.undo)).toEqual({ ok: true });
    expect(versionsOf(db)).toEqual(ORIGINAL);
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki/archiwum");
    // The same without the undo: ordinary archiving on the day of restoring
    await setArchived(false);
    await setArchived(true);
    expect(versionsOf(db)).toEqual(ORIGINAL);
  });

  it("a habit added today: archiving and its undo keep today's start", async () => {
    const db = dbWithHabits(0, { versions: [version(HABIT, "2026-11-18")] });
    const result = await setArchived(true);
    expect(versionsOf(db)).toEqual([
      ["2026-11-17", "daily"],
      ["2026-11-18", "paused"],
    ]);
    expect(await undoHabitArchive(HABIT, result.undo)).toEqual({ ok: true });
    expect(versionsOf(db)).toEqual([["2026-11-18", "daily"]]);
  });

  it("a schedule changed today: the undo does not plan yesterday and does not break the streak", async () => {
    const db = dbWithHabits(0, {
      versions: [monWedFri("2026-10-01"), version(HABIT, "2026-11-18")],
    });
    // Mon 16, Fri 13 and Wed 11 November; Tue 17 November is not planned
    const checks = new Map([
      [HABIT, new Set(["2026-11-16", "2026-11-13", "2026-11-11"])],
    ]);
    const streak = () =>
      currentStreak(
        mapHabits([habitOf(db)] as never, versionRows(db) as never)[0],
        checks,
        "2026-11-18",
        "mon",
      ).value;
    const before = structuredClone(versionRows(db));
    expect(streak()).toBe(3);
    const result = await setArchived(true);
    expect(await undoHabitArchive(HABIT, result.undo)).toEqual({ ok: true });
    expect(versionRows(db)).toEqual(before);
    expect(streak()).toBe(3);
  });

  it("yesterday's version overwritten by archiving comes back", async () => {
    const db = dbWithHabits(0, {
      versions: [
        version(HABIT, "2026-10-01"),
        monWedFri("2026-11-17"),
        version(HABIT, "2026-11-18"),
      ],
    });
    const before = structuredClone(versionRows(db));
    const result = await setArchived(true);
    expect(await undoHabitArchive(HABIT, result.undo)).toEqual({ ok: true });
    expect(versionRows(db)).toEqual(before);
  });

  it("restoring, a schedule change, archiving and the undo bring back today's change", async () => {
    const db = dbWithHabits(0, { versions: pausedVersions() });
    await setArchived(false);
    await updateHabit(HABIT, {
      ...input,
      schedule: { type: "weekdays", weekdays: [1, 3, 5], timesPerWeek: null },
    });
    const before = structuredClone(versionRows(db));
    const result = await setArchived(true);
    expect(versionsOf(db)).toEqual(ORIGINAL);
    expect(await undoHabitArchive(HABIT, result.undo)).toEqual({ ok: true });
    expect(versionRows(db)).toEqual(before);
  });

  it("restoring with fitToday and a full list hides it from today, and the undo brings back the previous state", async () => {
    const db = dbWithHabits(5, { versions: pausedVersions() });
    const result = await setArchived(false, { fitToday: true });
    expect(result.hiddenFromToday).toBe(true);
    expect(habitOf(db).show_on_today).toBe(false);
    expect(await undoHabitArchive(HABIT, result.undo)).toEqual({ ok: true });
    expect(habitOf(db).show_on_today).toBe(true);
    expect(versionsOf(db)).toEqual(ORIGINAL);
  });

  it("the undo after archiving puts the habit back on today despite a full list", async () => {
    const db = dbWithHabits(6);
    const result = await setArchived(true);
    expect(await undoHabitArchive(HABIT, result.undo)).toEqual({ ok: true });
    expect(habitOf(db).show_on_today).toBe(true);
    expect(versionsOf(db)).toEqual([["2026-10-01", "daily"]]);
  });

  it("the undo after midnight: reverts yesterday's archiving, does not delete a newer version", async () => {
    const db = dbWithHabits(0, { versions: [version(HABIT, "2026-11-18")] });
    const result = await setArchived(true);
    vi.setSystemTime(new Date("2026-11-19T00:10:00Z"));
    expect(await undoHabitArchive(HABIT, result.undo)).toEqual({ ok: true });
    expect(versionsOf(db)).toEqual([["2026-11-18", "daily"]]);

    db.data.habit_schedules = [
      version(HABIT, "2026-11-17"),
      version(HABIT, "2026-11-18", "paused"),
      monWedFri("2026-11-19"),
    ];
    expect(await undoHabitArchive(HABIT, result.undo)).toEqual({ ok: true });
    expect(versionsOf(db)).toEqual([
      ["2026-11-18", "daily"],
      ["2026-11-19", "weekdays"],
    ]);
    // Two days later the undo is out of date
    vi.setSystemTime(new Date("2026-11-20T10:00:00Z"));
    expect((await undoHabitArchive(HABIT, result.undo)).ok).toBe(false);
  });

  it.each(["habit_schedules.upsert", "habit_schedules.delete", "habits.update"])(
    "an error halfway through the undo (%s): a schedule stays, a retry finishes it, the views refresh",
    async (failure) => {
      const db = dbWithHabits(5, { versions: [version(HABIT, "2026-11-18")] });
      const result = await setArchived(true);
      habitOf(db).show_on_today = false;
      revalidatePath.mockClear();
      db.errors.add(failure);
      expect((await undoHabitArchive(HABIT, result.undo)).ok).toBe(false);
      expect(versionRows(db).some((x) => x.schedule_type === "daily")).toBe(true);
      expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
      db.errors.clear();
      expect(await undoHabitArchive(HABIT, result.undo)).toEqual({ ok: true });
      expect(versionsOf(db)).toEqual([["2026-11-18", "daily"]]);
      expect(habitOf(db).show_on_today).toBe(true);
    },
  );

  it("the Free limit during the undo comes back as a limit, the habit stays archived", async () => {
    const db = dbWithHabits(0);
    const result = await setArchived(true);
    db.errors.add("limit:habit_schedules.delete");
    expect(await undoHabitArchive(HABIT, result.undo)).toMatchObject({
      ok: false,
      limit: "habits",
    });
    expect(versionsOf(db)).toEqual([
      ["2026-10-01", "daily"],
      ["2026-11-18", "paused"],
    ]);
  });

  it("a bad undo payload and someone else's habit → rejected, nothing saved", async () => {
    const db = dbWithHabits(0, { versions: [version(HABIT, "2026-11-18")] });
    const before = structuredClone(db.data);
    const v = {
      validFrom: "2026-11-18",
      type: "daily" as const,
      weekdays: [] as number[],
      timesPerWeek: null as number | null,
    };
    const valid = { day: "2026-11-18", schedules: [v], showOnToday: false };
    for (const bad of [
      null,
      { ...valid, day: "2026-11-19" },
      { ...valid, day: "2026-11-16" },
      { ...valid, schedules: [{ ...v, validFrom: "2026-11-16" }] },
      { ...valid, schedules: [v, v] },
      { ...valid, schedules: [{ ...v, weekdays: [1] }] },
      { ...valid, schedules: [{ ...v, type: "weekdays" }] },
      { ...valid, schedules: [{ ...v, type: "paused", timesPerWeek: 2 }] },
      { ...valid, schedules: [{ ...v, type: "times_per_week", timesPerWeek: 8 }] },
      // The habit would be left without a schedule to restore
      { ...valid, schedules: [] },
      { ...valid, schedules: [{ ...v, type: "paused" }] },
    ])
      expect((await undoHabitArchive(HABIT, bad as never)).ok).toBe(false);
    expect(db.data).toEqual(before);
    habitOf(db).user_id = "u2";
    expect(await undoHabitArchive(HABIT, valid)).toEqual({
      ok: false,
      message: NOT_FOUND,
    });
  });

  it("an error while hiding from today after restoring: the habit is restored, and the undo brings the archive back", async () => {
    const db = dbWithHabits(5, { versions: pausedVersions() });
    db.errors.add("habits.update");
    const result = await setArchived(false, { fitToday: true });
    expect(result.hiddenFromToday).toBe(false);
    expect(versionsOf(db)).toEqual([...ORIGINAL, ["2026-11-18", "daily"]]);
    expect(habitOf(db).show_on_today).toBe(true);
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    db.errors.clear();
    expect(await undoHabitArchive(HABIT, result.undo)).toEqual({ ok: true });
    expect(versionsOf(db)).toEqual(ORIGINAL);
  });

  it("restoring a second time with a full list hides it from today, but does not promise an undo", async () => {
    const db = dbWithHabits(5);
    expect(await setArchived(false, { fitToday: true })).toEqual({ ok: true, hiddenFromToday: true });
    expect(habitOf(db).show_on_today).toBe(false);
  });
});
