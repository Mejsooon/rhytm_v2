import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, createBlock } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  createBlock: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from, rpc }),
}));
vi.mock("@/features/calendar/actions", () => ({ createBlock }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { saveOnboardingStep } from "./actions";

const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
let tables: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-28T10:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  createBlock.mockResolvedValue({ ok: true });
  rpc.mockResolvedValue({ error: null });
  tables = {
    profiles: fakeTable({
      single: { roles: ["studia"], timezone: "Europe/Warsaw", pending_pages: ["Subscriptions"], tracked_sports: { run: { on: true, goal: null } } },
    }),
    activity_kinds: fakeTable({ data: [] }),
    categories: fakeTable({ data: [{ id: "k1", name: "Studia", position: 0 }] }),
    blocks: fakeTable({ data: [] }),
    notification_settings: fakeTable(),
  };
  from.mockImplementation((nazwa: string) => tables[nazwa]);
});
afterEach(() => vi.useRealTimers());

const krok2 = { uses: ["run", "pass"], weekly_km_goal: 40, weekly_workouts_goal: 3, other_sports: [] };
const blok = { title: "Zajęcia", category: "Studia", start_min: 480, end_min: 570 };

describe("saveOnboardingStep", () => {
  it("zły numer kroku albo dane → bez zapisu", async () => {
    expect(await saveOnboardingStep(6 as 1, {})).toEqual({ ok: false, message: BLAD });
    expect((await saveOnboardingStep(2, { ...krok2, uses: ["admin"] })).ok).toBe(false);
    expect((await saveOnboardingStep(2, { ...krok2, uses: ["subs"] })).ok).toBe(false);
    expect((await saveOnboardingStep(2, { ...krok2, other_sports: [{ name: "Tenis", goal: 0 }] })).ok).toBe(false);
    expect(
      (await saveOnboardingStep(2, { ...krok2, other_sports: [{ name: "Tenis", goal: 2 }, { name: "tenis", goal: 3 }] })).ok,
    ).toBe(false);
    expect((await saveOnboardingStep(4, { blocks: [{ ...blok, end_min: 480 }] })).ok).toBe(false);
    // Bloki ze starego kreatora (stara karta) nie przechodzą przez krok Kalendarza bez śladu
    expect((await saveOnboardingStep(3, { blocks: [blok] })).ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("po zakończeniu onboardingu (onboarded_at) nic nie zapisuje i wraca na Dziś", async () => {
    tables.profiles = fakeTable({ single: { onboarded_at: "2026-11-27T10:00:00Z" } });
    await expect(saveOnboardingStep(2, krok2)).rejects.toThrow("REDIRECT:/dzis");
    expect(tables.profiles.update).not.toHaveBeenCalled();
    expect(tables.activity_kinds.insert).not.toHaveBeenCalled();
  });

  it("krok 2: wybory, strony (Subskrypcje zawsze) i tylko cele wybranych; postęp na 3", async () => {
    expect(await saveOnboardingStep(2, krok2)).toEqual({ ok: true });
    expect(tables.activity_kinds.insert).not.toHaveBeenCalled();
    expect(tables.profiles.update).toHaveBeenNthCalledWith(1, {
      roles: ["run", "pass"],
      pending_pages: ["Subscriptions"],
      km_goal_on: true,
      workouts_goal_on: false,
      weekly_km_goal: 40,
    });
    expect(tables.profiles.update).toHaveBeenNthCalledWith(2, { onboarding_step: 3 });
  });

  it("krok 2 bez biegania i siłowni nie rusza celów treningowych", async () => {
    await saveOnboardingStep(2, { ...krok2, uses: ["books"] });
    expect(tables.profiles.update).toHaveBeenNthCalledWith(1, {
      roles: ["books"],
      pending_pages: ["Subscriptions", "Books"],
    });
  });

  it("krok 2: inne sporty → activity_kinds (kolor z palety) i tracked_sports z celem", async () => {
    const wynik = await saveOnboardingStep(2, {
      ...krok2,
      uses: ["oth", "web"],
      other_sports: [
        { name: "Tenis", goal: 2 },
        { name: "Kajaki", goal: 1 },
      ],
    });
    expect(wynik).toEqual({ ok: true });
    expect(tables.activity_kinds.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tables.activity_kinds.insert).toHaveBeenCalledWith([
      { user_id: "u1", name: "Tenis", color: "#65a30d", has_distance: false },
      { user_id: "u1", name: "Kajaki", color: "#4f46e5", has_distance: false },
    ]);
    expect(tables.profiles.update).toHaveBeenNthCalledWith(1, {
      roles: ["oth", "web"],
      pending_pages: ["Subscriptions", "Websites"],
      tracked_sports: {
        run: { on: true, goal: null },
        tenis: { on: true, goal: 2 },
        kajaki: { on: true, goal: 1 },
      },
    });
    expect(tables.profiles.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("krok 2 drugi raz: istniejący rodzaj (inna wielkość liter) nie powstaje ponownie, cel się nadpisuje", async () => {
    tables.activity_kinds = fakeTable({ data: [{ name: "tenis" }] });
    tables.profiles = fakeTable({ single: { tracked_sports: { tenis: { on: true, goal: 2 } } } });
    expect(
      await saveOnboardingStep(2, { ...krok2, uses: ["oth"], other_sports: [{ name: "Tenis", goal: 3 }] }),
    ).toEqual({ ok: true });
    expect(tables.activity_kinds.insert).not.toHaveBeenCalled();
    expect(tables.profiles.update).toHaveBeenNthCalledWith(1, {
      roles: ["oth"],
      pending_pages: ["Subscriptions"],
      tracked_sports: { tenis: { on: true, goal: 3 } },
    });
  });

  it("krok 2: wyścig o ten sam rodzaj (23505) to nie błąd, inny błąd zatrzymuje krok", async () => {
    tables.activity_kinds = fakeTable({ data: [], error: null });
    tables.activity_kinds.insert = vi.fn(() => Promise.resolve({ error: { code: "23505" } }));
    expect(
      await saveOnboardingStep(2, { ...krok2, uses: ["oth"], other_sports: [{ name: "Joga", goal: 2 }] }),
    ).toEqual({ ok: true });
    tables.activity_kinds.insert = vi.fn(() => Promise.resolve({ error: { code: "500" } }));
    expect(
      await saveOnboardingStep(2, { ...krok2, uses: ["oth"], other_sports: [{ name: "Joga", goal: 2 }] }),
    ).toEqual({ ok: false, message: BLAD });
  });

  it("krok 3 (Kalendarz) zapisuje tylko postęp na 4", async () => {
    expect(await saveOnboardingStep(3, {})).toEqual({ ok: true });
    expect(tables.profiles.update).toHaveBeenCalledTimes(1);
    expect(tables.profiles.update).toHaveBeenCalledWith({ onboarding_step: 4 });
    expect(tables.profiles.lt).toHaveBeenCalledWith("onboarding_step", 4);
  });

  it("krok 4: blok na dziś w kategorii z wyborów; postęp na 5", async () => {
    expect(await saveOnboardingStep(4, { blocks: [blok] })).toEqual({ ok: true });
    expect(tables.profiles.update).toHaveBeenCalledWith({ onboarding_step: 5 });
    expect(createBlock).toHaveBeenCalledWith({
      title: "Zajęcia",
      categoryId: "k1",
      date: "2026-11-28",
      startMin: 480,
      durationMin: 90,
      recurrence: null,
      note: "",
      remind: true,
    });
  });

  it("krok 4: blok już zapisany (ponowienie) nie powstaje drugi raz; błąd zapisu zatrzymuje krok", async () => {
    tables.blocks = fakeTable({ data: [{ title: "Zajęcia", start_local: "2026-11-28T08:00:00" }] });
    await saveOnboardingStep(4, { blocks: [blok] });
    expect(createBlock).not.toHaveBeenCalled();

    createBlock.mockResolvedValue({ ok: false, message: "x" });
    expect(await saveOnboardingStep(4, { blocks: [{ ...blok, title: "Inny" }] })).toEqual({ ok: false, message: "x" });
  });

  it("krok 5: przypomnienia (5 min), źródło, koniec i przejście na Dziś", async () => {
    await expect(
      saveOnboardingStep(5, { referral_source: "uni", push_enabled: false, before: true, renew: false, habits: true }),
    ).rejects.toThrow("REDIRECT:/dzis");
    expect(tables.notification_settings.upsert).toHaveBeenCalledWith(
      { user_id: "u1", push_enabled: false, before_block_min: 5, renewals_enabled: false, habits_enabled: true },
      { onConflict: "user_id" },
    );
    expect(tables.profiles.update).toHaveBeenCalledWith({ referral_source: "uni", referral_other: null });
    expect(rpc).toHaveBeenCalledWith("complete_onboarding", {
      p_categories: [{ name: "Studia", color: "#1d4ed8", is_system: false }],
    });
  });

  it("krok 5 u konta ze starego kreatora: Subskrypcje dochodzą do pending_pages, reszta zostaje", async () => {
    tables.profiles = fakeTable({ single: { roles: ["books"], timezone: "Europe/Warsaw", pending_pages: ["Books"] } });
    await expect(
      saveOnboardingStep(5, { referral_source: null, push_enabled: false, before: true, renew: true, habits: false }),
    ).rejects.toThrow("REDIRECT:/dzis");
    expect(tables.profiles.update).toHaveBeenCalledWith({ pending_pages: ["Books", "Subscriptions"] });
    expect(rpc).toHaveBeenCalledWith("complete_onboarding", expect.anything());
  });
});
