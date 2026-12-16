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

const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
const KATEGORIE = ["Praca", "Dom", "Zdrowie", "Sport"].map((name, position) => ({ id: `k-${name}`, name, position }));
let tables: Record<string, ReturnType<typeof fakeTable>>;
const profil = (o: object = {}) =>
  fakeTable({ single: { onboarded_at: null, goals: ["train"], timezone: "Europe/Warsaw", pending_pages: null, first_steps: {}, ...o } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-28T10:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  createHabit.mockResolvedValue({ ok: true, id: "h1" });
  rpc.mockResolvedValue({ error: null });
  tables = {
    profiles: profil(),
    activity_kinds: fakeTable({ data: [] }),
    categories: fakeTable({ data: KATEGORIE }),
    blocks: fakeTable({ data: [{ id: "stary" }], count: 2 }),
    habits: fakeTable({ data: [] }),
    notification_settings: fakeTable(),
  };
  from.mockImplementation((nazwa: string) => tables[nazwa]);
});
afterEach(() => vi.useRealTimers());

const krok1 = { display_name: " Mejson ", goals: ["train", "learn", "pass"], sports: ["Siłownia", "Joga"], timezone: "Europe/Berlin", week_start: "mon", clock: "24" };
const blok = { title: "Siłownia", category: "Sport", start: 1080, end: 1140 };

describe("saveOnboardingStep", () => {
  it("zły numer kroku albo dane → bez zapisu", async () => {
    expect(await saveOnboardingStep(4 as 1, {})).toEqual({ ok: false, message: BLAD });
    expect((await saveOnboardingStep(1, { ...krok1, goals: [] })).ok).toBe(false);
    expect((await saveOnboardingStep(1, { ...krok1, goals: ["admin"] })).ok).toBe(false);
    expect((await saveOnboardingStep(2, { date: "2026-11-28", blocks: [{ ...blok, end: 1080 }] })).ok).toBe(false);
    expect((await saveOnboardingStep(2, { date: "2026-11-28", blocks: [{ ...blok, start: 1085 }] })).ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("po zakończeniu onboardingu nic nie zapisuje i nie rusza bloków", async () => {
    tables.profiles = profil({ onboarded_at: "2026-11-27T10:00:00Z" });
    await expect(saveOnboardingStep(2, { date: "2026-11-28", blocks: [] })).rejects.toThrow("REDIRECT:/dzis");
    expect(tables.blocks.delete).not.toHaveBeenCalled();
  });

  it("krok 1: cele włączają moduły, a sporty „Twój sport”", async () => {
    expect(await saveOnboardingStep(1, krok1)).toEqual({ ok: true });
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

  it("krok 1: czwarty moduł w planie Free kończy się zrozumiałym komunikatem", async () => {
    tables.profiles = fakeTable({ single: { onboarded_at: null, goals: [] } });
    const czytaj = tables.profiles;
    const pisz = fakeTable({ error: { message: "limit_free:modules" } });
    from.mockImplementation((n: string) => (n === "profiles" ? { select: () => czytaj.select(), update: () => pisz.update() } : tables[n]));
    expect(await saveOnboardingStep(1, krok1)).toMatchObject({ ok: false, message: expect.stringContaining("3 moduły") });
  });

  it("krok 2: wieczorem zapisuje jutro i zastępuje wcześniejsze bloki kroku", async () => {
    expect(await saveOnboardingStep(2, { date: "2026-11-29", blocks: [blok] })).toEqual({ ok: true });
    expect(tables.blocks.insert).toHaveBeenCalledWith([
      expect.objectContaining({ title: "Siłownia", category_id: "k-Sport", start_local: "2026-11-29T18:00:00", duration_min: 60, recurrence: null }),
    ]);
    expect(tables.blocks.in).toHaveBeenCalledWith("id", ["stary"]);
  });

  it("krok 2: dzień spoza wczoraj–jutro nie przechodzi i niczego nie usuwa", async () => {
    expect(await saveOnboardingStep(2, { date: "2026-11-30", blocks: [blok] })).toEqual({ ok: false, message: BLAD });
    expect(tables.blocks.delete).not.toHaveBeenCalled();
  });

  it("krok 2: nieudany zapis nie usuwa wcześniejszych bloków", async () => {
    const pisz = fakeTable({ error: { message: "x" } });
    from.mockImplementation((n: string) =>
      n === "blocks" ? { select: () => tables.blocks.select(), insert: () => pisz.insert(), delete: tables.blocks.delete } : tables[n],
    );
    expect(await saveOnboardingStep(2, { date: "2026-11-28", blocks: [blok] })).toEqual({ ok: false, message: BLAD });
    expect(tables.blocks.delete).not.toHaveBeenCalled();
  });

  it("krok 3: nawyk z porą, pominięte „Pierwsze kroki” i koniec na Dziś", async () => {
    tables.profiles = profil({ goals: ["learn"] });
    await expect(saveOnboardingStep(3, { habit: { name: "Czytanie 20 min", time: 1140, frequency: "workdays" } })).rejects.toThrow("REDIRECT:/dzis");
    expect(createHabit).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Czytanie 20 min", remindAt: "19:00", icon: "book", schedule: { type: "weekdays", weekdays: [1, 2, 3, 4, 5], timesPerWeek: null } }),
      { fitToday: true },
    );
    expect(tables.profiles.update).toHaveBeenCalledWith({ first_steps: { pomin: ["blok", "nawyk", "trening"] }, pending_pages: ["Subscriptions"] });
    expect(rpc).toHaveBeenCalledWith("complete_onboarding", { p_categories: [] });
  });

  it("krok 3 pominięty: bez nawyku, ale konto jest gotowe", async () => {
    await expect(saveOnboardingStep(3, { habit: null })).rejects.toThrow("REDIRECT:/dzis");
    expect(createHabit).not.toHaveBeenCalled();
    expect(tables.profiles.update).toHaveBeenCalledWith(expect.objectContaining({ first_steps: { pomin: ["blok"] } }));
  });

  it("krok 3: ponowienie nie zakłada drugiego takiego nawyku, a błąd nawyku zostaje na ekranie", async () => {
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
