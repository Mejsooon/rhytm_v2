import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, createHabit } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn(), createHabit: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("@/features/habits/actions", () => ({ createHabit }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { saveOnboardingStep } from "./actions";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const CATEGORIES = ["Praca", "Dom", "Zdrowie", "Sport"].map((name, position) => ({ id: `k-${name}`, name, position }));
let tables: Record<string, ReturnType<typeof fakeTable>>;
const profile = (o: object = {}) =>
  fakeTable({ single: { onboarded_at: null, goals: ["train"], timezone: "Europe/Warsaw", pending_pages: null, first_steps: {}, ...o } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-28T10:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  createHabit.mockResolvedValue({ ok: true, id: "h1" });
  rpc.mockResolvedValue({ error: null });
  tables = {
    profiles: profile(),
    activity_kinds: fakeTable({ data: [] }),
    categories: fakeTable({ data: CATEGORIES }),
    blocks: fakeTable({ data: [{ id: "stary" }], count: 2 }),
    habits: fakeTable({ data: [] }),
    notification_settings: fakeTable(),
  };
  from.mockImplementation((name: string) => tables[name]);
});
afterEach(() => vi.useRealTimers());

const step1 = { display_name: " Mejson ", goals: ["train", "learn", "pass"], sports: ["Siłownia", "Joga"], timezone: "Europe/Berlin", week_start: "mon", clock: "24" };
const block = { title: "Siłownia", category: "Sport", start: 1080, end: 1140 };

describe("saveOnboardingStep", () => {
  it("a wrong step number or wrong data saves nothing", async () => {
    expect(await saveOnboardingStep(4 as 1, {})).toEqual({ ok: false, message: SAVE_ERROR });
    expect((await saveOnboardingStep(1, { ...step1, goals: [] })).ok).toBe(false);
    expect((await saveOnboardingStep(1, { ...step1, goals: ["admin"] })).ok).toBe(false);
    expect((await saveOnboardingStep(2, { date: "2026-11-28", blocks: [{ ...block, end: 1080 }] })).ok).toBe(false);
    expect((await saveOnboardingStep(2, { date: "2026-11-28", blocks: [{ ...block, start: 1085 }] })).ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("after onboarding is finished saves nothing and leaves the blocks alone", async () => {
    tables.profiles = profile({ onboarded_at: "2026-11-27T10:00:00Z" });
    await expect(saveOnboardingStep(2, { date: "2026-11-28", blocks: [] })).rejects.toThrow("REDIRECT:/dzis");
    expect(tables.blocks.delete).not.toHaveBeenCalled();
  });

  it("step 1: goals turn on modules, and sports set \"Twój sport\"", async () => {
    expect(await saveOnboardingStep(1, step1)).toEqual({ ok: true });
    expect(tables.activity_kinds.insert).toHaveBeenCalledWith([expect.objectContaining({ name: "Joga", has_distance: false })]);
    expect(tables.profiles.update).toHaveBeenNthCalledWith(1, {
      display_name: "Mejson",
      goals: ["train", "learn", "pass"],
      modules: ["nauka"],
      timezone: "Europe/Berlin",
      week_start: "mon",
      clock: "24",
      tracked_sports: { run: { on: false, goal: null }, gym: { on: true, goal: null }, joga: { on: true, goal: null } },
      km_goal_on: false,
      workouts_goal_on: true,
    });
    expect(tables.profiles.update).toHaveBeenNthCalledWith(2, { onboarding_step: 2 });
  });

  it("step 1: a fourth module on the Free plan ends with a clear message", async () => {
    tables.profiles = fakeTable({ single: { onboarded_at: null, goals: [] } });
    const read = tables.profiles;
    const write = fakeTable({ error: { message: "limit_free:modules" } });
    from.mockImplementation((n: string) => (n === "profiles" ? { select: () => read.select(), update: () => write.update() } : tables[n]));
    expect(await saveOnboardingStep(1, step1)).toMatchObject({ ok: false, message: expect.stringContaining("3 moduły") });
  });

  it("step 2: in the evening saves tomorrow and replaces the earlier blocks of the step", async () => {
    expect(await saveOnboardingStep(2, { date: "2026-11-29", blocks: [block] })).toEqual({ ok: true });
    expect(tables.blocks.insert).toHaveBeenCalledWith([
      expect.objectContaining({ title: "Siłownia", category_id: "k-Sport", start_local: "2026-11-29T18:00:00", duration_min: 60, recurrence: null }),
    ]);
    expect(tables.blocks.in).toHaveBeenCalledWith("id", ["stary"]);
  });

  it("step 2: a day outside yesterday to tomorrow is refused and removes nothing", async () => {
    expect(await saveOnboardingStep(2, { date: "2026-11-30", blocks: [block] })).toEqual({ ok: false, message: SAVE_ERROR });
    expect(tables.blocks.delete).not.toHaveBeenCalled();
  });

  it("step 2: a failed save does not remove the earlier blocks", async () => {
    const write = fakeTable({ error: { message: "x" } });
    from.mockImplementation((n: string) =>
      n === "blocks" ? { select: () => tables.blocks.select(), insert: () => write.insert(), delete: tables.blocks.delete } : tables[n],
    );
    expect(await saveOnboardingStep(2, { date: "2026-11-28", blocks: [block] })).toEqual({ ok: false, message: SAVE_ERROR });
    expect(tables.blocks.delete).not.toHaveBeenCalled();
  });

  it("step 3: a habit with a time, skipped \"Pierwsze kroki\" and the end on \"Dziś\"", async () => {
    tables.profiles = profile({ goals: ["learn"] });
    await expect(saveOnboardingStep(3, { habit: { name: "Czytanie 20 min", time: 1140, frequency: "workdays" } })).rejects.toThrow("REDIRECT:/dzis");
    expect(createHabit).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Czytanie 20 min", remindAt: "19:00", icon: "book", schedule: { type: "weekdays", weekdays: [1, 2, 3, 4, 5], timesPerWeek: null } }),
      { fitToday: true },
    );
    expect(tables.profiles.update).toHaveBeenCalledWith({ first_steps: { pomin: ["blok", "nawyk", "trening"] }, pending_pages: ["Subscriptions"] });
    expect(rpc).toHaveBeenCalledWith("complete_onboarding", { p_categories: [] });
  });

  it("step 3 skipped: no habit, but the account is ready", async () => {
    await expect(saveOnboardingStep(3, { habit: null })).rejects.toThrow("REDIRECT:/dzis");
    expect(createHabit).not.toHaveBeenCalled();
    expect(tables.profiles.update).toHaveBeenCalledWith(expect.objectContaining({ first_steps: { pomin: ["blok"] } }));
  });

  it("step 3: a retry does not create the same habit again, and a habit error stays on the screen", async () => {
    tables.habits = fakeTable({ data: [{ id: "h0" }] });
    const habit = { name: "Woda 2 l", time: 480, frequency: "daily" };
    await expect(saveOnboardingStep(3, { habit })).rejects.toThrow("REDIRECT:/dzis");
    expect(createHabit).not.toHaveBeenCalled();
    tables.habits = fakeTable({ data: [] });
    createHabit.mockResolvedValue({ ok: false, message: "Nie ten" });
    rpc.mockClear();
    expect(await saveOnboardingStep(3, { habit })).toEqual({ ok: false, message: "Nie ten" });
    expect(rpc).not.toHaveBeenCalled();
  });
});
