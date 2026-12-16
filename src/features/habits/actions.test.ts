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
// Zegar Dziś w strefie celu wyjazdu; domyślnie bez wyjazdu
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

const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
const BRAK = "Nie znaleziono nawyku.";
const NAWYK = "a1000000-0000-4000-8000-000000000001";

const wejscie = {
  name: "Czytanie",
  schedule: { type: "daily" as const, weekdays: [], timesPerWeek: null },
  remindAt: null,
  showOnToday: true,
};

const sen = {
  date: "2026-11-18",
  sleptAt: "23:30",
  wokeAt: "07:00",
  feeling: 4 as const,
  tags: ["Stres"],
  note: null,
};

// Obowiązująca dziś wersja: codziennie od 1 października
const wersjaDaily = {
  habit_id: NAWYK,
  valid_from: "2026-10-01",
  schedule_type: "daily",
  weekdays: [],
  times_per_week: null,
};

let tables: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T10:00:00Z")); // środa
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: true, error: null });
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    habits: fakeTable({
      data: [{ id: NAWYK }],
      single: {
        id: NAWYK,
        name: "Czytanie",
        remind_at: null,
        show_on_today: true,
        created_at: null,
      },
    }),
    habit_schedules: fakeTable({ data: [wersjaDaily] }),
    habit_checks: fakeTable(),
    habit_notes: fakeTable(),
    habit_blocks: fakeTable(),
    sleep_logs: fakeTable(),
  };
  from.mockImplementation((nazwa: string) => tables[nazwa]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createHabit", () => {
  it("bez sesji przekierowuje na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(createHabit(wejscie)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it.each([
    ["min", true],
    ["stron", false],
  ])("„Licz jako czytanie” przy jednostce „%s” → %s", async (unit, wynik) => {
    await createHabit({ ...wejscie, goal: { qty: 20, unit }, countsReading: true });
    expect(tables.habits.insert).toHaveBeenCalledWith(expect.objectContaining({ counts_reading: wynik }));
    await updateHabit(NAWYK, { ...wejscie, goal: { qty: 20, unit }, countsReading: true });
    expect(tables.habits.update).toHaveBeenCalledWith(expect.objectContaining({ counts_reading: wynik }));
  });

  it("pusta nazwa → ok: false, bez insert", async () => {
    const w = await createHabit({ ...wejscie, name: " " });
    expect(w.ok).toBe(false);
    expect(tables.habits.insert).not.toHaveBeenCalled();
  });

  it("wstawia nawyk i pierwszą wersję z valid_from = dziś", async () => {
    tables.habits = fakeTable({ single: { id: NAWYK } });
    const w = await createHabit(wejscie);
    expect(w).toEqual({ ok: true, id: NAWYK });
    expect(tables.habit_schedules.insert).toHaveBeenCalledWith({
      habit_id: NAWYK,
      user_id: "u1",
      valid_from: "2026-11-18",
      schedule_type: "daily",
      weekdays: [],
      times_per_week: null,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it("„Wybrane dni” z 7 dniami zapisuje daily", async () => {
    tables.habits = fakeTable({ single: { id: NAWYK } });
    await createHabit({
      ...wejscie,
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

  it("błąd zapisu wersji cofa nawyk", async () => {
    tables.habits = fakeTable({ single: { id: NAWYK } });
    tables.habit_schedules = fakeTable({ error: { message: "x" } });
    const w = await createHabit(wejscie);
    expect(w).toEqual({ ok: false, message: BLAD });
    expect(tables.habits.delete).toHaveBeenCalled();
  });
});

describe("createHabit — cofnięcie", () => {
  it("błąd samego cofnięcia daje osobny komunikat", async () => {
    tables.habits = fakeTable({ single: { id: NAWYK } });
    tables.habits.delete = vi.fn(() => ({
      eq: () => ({
        eq: () => Promise.resolve({ data: null, error: { message: "y" } }),
      }),
    }));
    tables.habit_schedules = fakeTable({ error: { message: "x" } });
    const w = await createHabit(wejscie);
    expect(w.ok).toBe(false);
    expect(w).not.toEqual({ ok: false, message: BLAD });
  });
});

describe("strefa czasowa", () => {
  beforeEach(() => {
    // 23:30 UTC w środę = 00:30 w czwartek w Warszawie
    vi.setSystemTime(new Date("2026-11-18T23:30:00Z"));
  });

  it("createHabit liczy valid_from w strefie profilu", async () => {
    tables.habits = fakeTable({ single: { id: NAWYK } });
    await createHabit(wejscie);
    expect(tables.habit_schedules.insert).toHaveBeenCalledWith(
      expect.objectContaining({ valid_from: "2026-11-19" }),
    );
  });

  it("setHabitCheck przyjmuje dzień, który w UTC jest jeszcze jutrem", async () => {
    tables.habit_schedules = fakeTable({
      data: [{ ...wersjaDaily, valid_from: "2026-10-01" }],
    });
    expect(await setHabitCheck(NAWYK, "2026-11-19", true)).toEqual({
      ok: true,
    });
  });
});

describe("updateHabit", () => {
  it("zmiana samej nazwy nie wstawia wersji", async () => {
    const w = await updateHabit(NAWYK, {
      ...wejscie,
      name: "Czytanie książek",
    });
    expect(w).toMatchObject({ ok: true });
    expect(tables.habits.update).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Czytanie książek" }),
    );
    expect(tables.habit_schedules.upsert).not.toHaveBeenCalled();
    expect(tables.habit_schedules.insert).not.toHaveBeenCalled();
    expect(tables.habits.eq).toHaveBeenCalledWith("id", NAWYK);
    expect(tables.habits.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki/[id]", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it("zmiana dni wstawia wersję z valid_from = dziś i onConflict", async () => {
    const w = await updateHabit(NAWYK, {
      ...wejscie,
      schedule: { type: "weekdays", weekdays: [1, 3], timesPerWeek: null },
    });
    expect(w).toMatchObject({ ok: true });
    expect(tables.habit_schedules.upsert).toHaveBeenCalledWith(
      {
        habit_id: NAWYK,
        user_id: "u1",
        valid_from: "2026-11-18",
        schedule_type: "weekdays",
        weekdays: [1, 3],
        times_per_week: null,
      },
      { onConflict: "habit_id,valid_from" },
    );
  });

  it("„Wybrane dni” z 7 dniami przy obowiązującym daily nie tworzy wersji", async () => {
    await updateHabit(NAWYK, {
      ...wejscie,
      schedule: {
        type: "weekdays",
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        timesPerWeek: null,
      },
    });
    expect(tables.habit_schedules.upsert).not.toHaveBeenCalled();
  });

  it("zmiana samego X tworzy wersję", async () => {
    tables.habit_schedules = fakeTable({
      data: [
        { ...wersjaDaily, schedule_type: "times_per_week", times_per_week: 3 },
      ],
    });
    await updateHabit(NAWYK, {
      ...wejscie,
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

  it("niezmienione X nie tworzy wersji", async () => {
    tables.habit_schedules = fakeTable({
      data: [
        { ...wersjaDaily, schedule_type: "times_per_week", times_per_week: 3 },
      ],
    });
    await updateHabit(NAWYK, {
      ...wejscie,
      schedule: { type: "times_per_week", weekdays: [], timesPerWeek: 3 },
    });
    expect(tables.habit_schedules.upsert).not.toHaveBeenCalled();
  });

  it("zmiana samego typu (daily → times_per_week) tworzy wersję", async () => {
    await updateHabit(NAWYK, {
      ...wejscie,
      schedule: { type: "times_per_week", weekdays: [], timesPerWeek: 3 },
    });
    expect(tables.habit_schedules.upsert).toHaveBeenCalledTimes(1);
  });

  it("powrót do wersji sprzed dziś usuwa dzisiejszą wersję zamiast dublować", async () => {
    // daily od 01.10, dziś (18.11) już zmienione na pn/śr; użytkownik wraca do daily
    tables.habit_schedules = fakeTable({
      data: [
        wersjaDaily,
        {
          ...wersjaDaily,
          valid_from: "2026-11-18",
          schedule_type: "weekdays",
          weekdays: [1, 3],
        },
      ],
    });
    const w = await updateHabit(NAWYK, wejscie);
    expect(w).toMatchObject({ ok: true });
    expect(tables.habit_schedules.upsert).not.toHaveBeenCalled();
    expect(tables.habit_schedules.delete).toHaveBeenCalledTimes(1);
    expect(tables.habit_schedules.eq).toHaveBeenCalledWith("habit_id", NAWYK);
    expect(tables.habit_schedules.eq).toHaveBeenCalledWith(
      "valid_from",
      "2026-11-18",
    );
  });

  it("nawyk utworzony dziś: zmiana nadpisuje dzisiejszą wersję (nie ma czego przywracać)", async () => {
    tables.habit_schedules = fakeTable({
      data: [
        {
          ...wersjaDaily,
          valid_from: "2026-11-18",
          schedule_type: "weekdays",
          weekdays: [1, 3],
        },
      ],
    });
    await updateHabit(NAWYK, wejscie);
    expect(tables.habit_schedules.delete).not.toHaveBeenCalled();
    expect(tables.habit_schedules.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        valid_from: "2026-11-18",
        schedule_type: "daily",
      }),
      { onConflict: "habit_id,valid_from" },
    );
  });

  it("błąd usunięcia dzisiejszej wersji → ok: false", async () => {
    tables.habit_schedules = fakeTable({
      data: [
        wersjaDaily,
        {
          ...wersjaDaily,
          valid_from: "2026-11-18",
          schedule_type: "weekdays",
          weekdays: [1, 3],
        },
      ],
    });
    // pierwsze zapytanie (lista wersji) się udaje, usunięcie zwraca błąd
    tables.habit_schedules.delete = vi.fn(() => ({
      eq: () => ({
        eq: () => ({ eq: () => Promise.resolve({ error: { message: "x" } }) }),
      }),
    }));
    expect(await updateHabit(NAWYK, wejscie)).toEqual({
      ok: false,
      message: BLAD,
    });
  });

  it("nieistniejący nawyk (0 zmienionych wierszy) → ok: false", async () => {
    tables.habits = fakeTable({ data: [] });
    const w = await updateHabit(NAWYK, wejscie);
    expect(w).toEqual({ ok: false, message: BRAK });
    expect(tables.habit_schedules.upsert).not.toHaveBeenCalled();
  });
});

describe("deleteHabit", () => {
  it("przenosi do Kosza, bez kasowania wiersza; nieznany nawyk → ok: false", async () => {
    expect(await deleteHabit(NAWYK)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("trash_habit", { p_id: NAWYK });
    expect(tables.habits.delete).not.toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/kosz");
    rpc.mockResolvedValue({ data: null, error: { code: "P0002", message: "habit_not_found" } });
    expect(await deleteHabit(NAWYK)).toEqual({ ok: false, message: BRAK });
    expect((await deleteHabit("x")).ok).toBe(false);
  });
});

describe("discardHabit", () => {
  it("usuwa i odświeża widoki", async () => {
    expect(await discardHabit(NAWYK)).toEqual({ ok: true });
    expect(tables.habits.delete).toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
    expect(revalidatePath).not.toHaveBeenCalledWith("/nawyki/[id]", "page");
  });

  it("0 usuniętych wierszy → ok: false", async () => {
    tables.habits = fakeTable({ data: [] });
    expect(await discardHabit(NAWYK)).toEqual({ ok: false, message: BRAK });
  });

  it("zawęża usunięcie do id i user_id", async () => {
    await discardHabit(NAWYK);
    expect(tables.habits.eq).toHaveBeenCalledWith("id", NAWYK);
    expect(tables.habits.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("nieprawidłowe id → ok: false", async () => {
    expect((await discardHabit("x")).ok).toBe(false);
    expect(tables.habits.delete).not.toHaveBeenCalled();
  });
});

describe("setHabitPinned", () => {
  it("zapisuje pinned u własnego nawyku i odświeża powłokę (pasek boczny)", async () => {
    expect(await setHabitPinned(NAWYK, true)).toEqual({ ok: true });
    expect(tables.habits.update).toHaveBeenCalledWith({ pinned: true });
    expect(tables.habits.eq).toHaveBeenCalledWith("id", NAWYK);
    expect(tables.habits.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("brak nawyku → ok: false; złe dane → bez zapisu", async () => {
    tables.habits = fakeTable({ data: [] });
    expect(await setHabitPinned(NAWYK, false)).toEqual({ ok: false, message: BRAK });
    expect((await setHabitPinned("x", true)).ok).toBe(false);
    expect((await setHabitPinned(NAWYK, "tak" as never)).ok).toBe(false);
    expect(tables.habits.update).toHaveBeenCalledTimes(1);
  });
});

describe("setHabitCheck", () => {
  beforeEach(() => {
    tables.habit_schedules = fakeTable({ data: [wersjaDaily] });
  });

  it("jutro → ok: false, bez zapisu", async () => {
    const w = await setHabitCheck(NAWYK, "2026-11-19", true);
    expect(w.ok).toBe(false);
    expect(tables.habit_checks.upsert).not.toHaveBeenCalled();
    expect(tables.habit_checks.insert).not.toHaveBeenCalled();
  });

  it("jutro w strefie profilu, ale dziś u celu wyjazdu → zapisane", async () => {
    awayClock.mockResolvedValue({ today: "2026-11-19", nowMin: 60 });
    expect(await setHabitCheck(NAWYK, "2026-11-19", true)).toEqual({ ok: true });
    expect(tables.habit_checks.upsert).toHaveBeenCalled();
    expect((await setHabitCheck(NAWYK, "2026-11-20", true)).ok).toBe(false);
    awayClock.mockResolvedValue(undefined);
  });

  it("data przed pierwszą wersją → ok: false", async () => {
    expect((await setHabitCheck(NAWYK, "2026-09-30", true)).ok).toBe(false);
  });

  it("dzień niezaplanowany przy weekdays → ok: false", async () => {
    tables.habit_schedules = fakeTable({
      data: [{ ...wersjaDaily, schedule_type: "weekdays", weekdays: [1] }],
    });
    // 2026-11-17 to wtorek
    expect((await setHabitCheck(NAWYK, "2026-11-17", true)).ok).toBe(false);
  });

  it("odhaczenie ignoruje duplikat", async () => {
    const w = await setHabitCheck(NAWYK, "2026-11-17", true);
    expect(w).toEqual({ ok: true });
    expect(tables.habit_checks.upsert).toHaveBeenCalledWith(
      { habit_id: NAWYK, user_id: "u1", date: "2026-11-17" },
      { onConflict: "habit_id,date", ignoreDuplicates: true },
    );
  });

  it("odznaczenie usuwa wiersz", async () => {
    const w = await setHabitCheck(NAWYK, "2026-11-17", false);
    expect(w).toEqual({ ok: true });
    expect(tables.habit_checks.delete).toHaveBeenCalled();
    expect(tables.habit_checks.upsert).not.toHaveBeenCalled();
  });

  it.each([true, false])("nawyk ilościowy (done = %s): oddaje skasowaną częściową ilość", async (done) => {
    tables.habits = fakeTable({
      single: { id: NAWYK, name: "Woda", remind_at: null, show_on_today: true, created_at: null, goal_qty: 2, goal_unit: "l" },
    });
    tables.habit_progress = fakeTable({ data: [{ qty: 1.5 }] });
    expect(await setHabitCheck(NAWYK, "2026-11-17", done)).toEqual({ ok: true, removedQty: 1.5 });
    expect(tables.habit_progress.delete).toHaveBeenCalledOnce();
    // Bez częściowej ilości pola nie ma
    tables.habit_progress = fakeTable({ data: [] });
    expect(await setHabitCheck(NAWYK, "2026-11-17", done)).toEqual({ ok: true });
  });

  describe("cel w minutach", () => {
    const D = "2026-11-17";
    const klucz = { habit_id: NAWYK, user_id: "u1", date: D };
    const cel = (goal_qty: number, goal_unit: string, odhaczenie: { minutes: number | null } | null = null) => {
      tables.habits = fakeTable({
        single: { id: NAWYK, name: "Czytanie", remind_at: null, show_on_today: true, created_at: null, goal_qty, goal_unit },
      });
      tables.habit_checks = fakeTable({ data: odhaczenie ? [odhaczenie] : [], single: odhaczenie });
      tables.habit_progress = fakeTable({ data: [] });
    };

    it("odhaczenie zapisuje cel, a powtórne nie rusza zapisanych minut", async () => {
      cel(20, "min");
      expect(await setHabitCheck(NAWYK, D, true)).toEqual({ ok: true });
      expect(tables.habit_checks.upsert).toHaveBeenCalledWith({ ...klucz, minutes: 20 }, { onConflict: "habit_id,date", ignoreDuplicates: true });
    });

    it("cel podniesiony z 20 na 30 między odznaczeniem a „Cofnij”: dzień znów odhaczony z 20 min", async () => {
      cel(20, "min", { minutes: 20 });
      const w = await setHabitCheck(NAWYK, D, false);
      expect(w).toEqual({ ok: true, removedMinutes: 20 });
      cel(30, "min");
      expect(await setHabitCheck(NAWYK, D, true, w.removedMinutes)).toEqual({ ok: true });
      expect(tables.habit_checks.upsert).toHaveBeenCalledWith({ ...klucz, minutes: 20 }, { onConflict: "habit_id,date", ignoreDuplicates: false });
      expect(tables.habit_progress.upsert).not.toHaveBeenCalled();
    });

    it("45 z 20 min w odhaczonym dniu aktualizuje zapis i oddaje poprzednie minuty", async () => {
      cel(20, "min", { minutes: 25 });
      expect(await setHabitProgress(NAWYK, D, 45)).toEqual({ ok: true, removedMinutes: 25 });
      expect(tables.habit_checks.upsert).toHaveBeenCalledWith({ ...klucz, minutes: 45 }, { onConflict: "habit_id,date", ignoreDuplicates: false });
      expect(tables.habit_progress.delete).toHaveBeenCalled();
      expect(tables.habit_progress.upsert).not.toHaveBeenCalled();
    });

    it("zejście do części ilości oddaje minuty skasowanego odhaczenia; bez zapisanych minut liczy się cel", async () => {
      cel(20, "min", { minutes: 45 });
      expect(await setHabitProgress(NAWYK, D, 10)).toEqual({ ok: true, removedMinutes: 45 });
      expect(tables.habit_progress.upsert).toHaveBeenCalledWith({ ...klucz, qty: 10 }, { onConflict: "habit_id,date" });
      cel(20, "min", { minutes: null });
      expect(await setHabitProgress(NAWYK, D, 0)).toEqual({ ok: true, removedMinutes: 20 });
      cel(20, "min", { minutes: null });
      expect(await setHabitCheck(NAWYK, D, false)).toEqual({ ok: true, removedMinutes: 20 });
    });

    it("cel „2 l” nie zapisuje ani nie oddaje minut", async () => {
      cel(2, "l", { minutes: 5 });
      await setHabitCheck(NAWYK, D, true, 5);
      await setHabitProgress(NAWYK, D, 3);
      for (const [wiersz] of tables.habit_checks.upsert.mock.calls) expect(wiersz).toEqual(klucz);
      expect(tables.habit_checks.upsert).toHaveBeenCalledTimes(2);
      expect(await setHabitCheck(NAWYK, D, false)).toEqual({ ok: true });
    });

    it("złe minuty są odrzucone", async () => {
      cel(20, "min");
      for (const m of [0, -5, NaN, 100001]) expect((await setHabitCheck(NAWYK, D, true, m)).ok).toBe(false);
      expect(tables.habit_checks.upsert).not.toHaveBeenCalled();
    });
  });

  it("cudzy albo nieistniejący nawyk → ok: false", async () => {
    tables.habits = fakeTable({ single: null });
    expect(await setHabitCheck(NAWYK, "2026-11-17", true)).toEqual({
      ok: false,
      message: BRAK,
    });
  });

  it("błąd bazy przy wczytaniu nawyku to ogólny błąd zapisu", async () => {
    tables.habits = fakeTable({ error: { message: "x" } });
    expect(await setHabitCheck(NAWYK, "2026-11-17", true)).toEqual({
      ok: false,
      message: BLAD,
    });
  });

  it("odznaczenie dnia niezaplanowanego (osierocone odhaczenie) jest dozwolone", async () => {
    tables.habit_schedules = fakeTable({
      data: [{ ...wersjaDaily, schedule_type: "weekdays", weekdays: [1] }],
    });
    expect(await setHabitCheck(NAWYK, "2026-11-17", false)).toEqual({
      ok: true,
    });
    expect(tables.habit_checks.delete).toHaveBeenCalled();
  });

  it("odznaczenie jutra → ok: false", async () => {
    expect((await setHabitCheck(NAWYK, "2026-11-19", false)).ok).toBe(false);
    expect(tables.habit_checks.delete).not.toHaveBeenCalled();
  });
});

describe("powiadomienie o serii (setHabitCheck, setHabitProgress)", () => {
  // Praca w after() nie jest awaitowana przez akcję — czekamy, aż dokończy
  const flush = () => new Promise((r) => setTimeout(r, 0));
  // Odhaczone `ile` dni z rzędu, kończąc na `koniec` (dziś to 2026-11-18)
  const dni = (koniec: string, ile: number) =>
    Array.from({ length: ile }, (_, i) => {
      const d = new Date(`${koniec}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - i);
      return { date: d.toISOString().slice(0, 10) };
    });
  const odhaczone = (wiersze: { date: string }[], od = "2026-01-01") => {
    tables.habit_schedules = fakeTable({ data: [{ ...wersjaDaily, valid_from: od }] });
    tables.habit_checks = fakeTable({ data: wiersze });
  };
  const odhacz = async (date = "2026-11-18", done = true) => {
    const wynik = await setHabitCheck(NAWYK, date, done);
    await flush();
    return wynik;
  };
  beforeEach(() => {
    tables.habits = fakeTable({
      data: [{ id: NAWYK }],
      single: { id: NAWYK, name: "Woda 2 l", remind_at: null, show_on_today: true, created_at: null },
    });
  });

  it("7 dni z rzędu → zdarzenie z najdłuższą serią z longestStreak", async () => {
    // Wcześniejsza seria 20 dni (1–20.10), przerwa, teraz 7 dni (12–18.11)
    odhaczone([...dni("2026-10-20", 20), ...dni("2026-11-18", 7)]);
    expect(await odhacz()).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("add_event_notification", {
      p_kind: "streak",
      p_ref: `${NAWYK}:7`,
      p_title: "Woda 2 l: 7 dni z rzędu",
      p_body: "Nawyki · najdłuższa seria to 20 dni",
      p_url: `/nawyki/${NAWYK}`,
    });
    // Odhaczenia z ostatnich 400 dni
    expect(tables.habit_checks.gte).toHaveBeenCalledWith("date", "2025-10-14");
  });

  it.each([7, 10, 14, 21, 30, 60, 90])("próg %i → zdarzenie", async (ile) => {
    odhaczone(dni("2026-11-18", ile));
    await odhacz();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][1]).toMatchObject({
      p_ref: `${NAWYK}:${ile}`,
      p_title: `Woda 2 l: ${ile} dni z rzędu`,
    });
  });

  it.each([1, 8, 31, 45])("%i dni → bez zdarzenia", async (ile) => {
    odhaczone(dni("2026-11-18", ile));
    await odhacz();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("odhaczenie dnia z przeszłości → bez zdarzenia, nawet gdy seria trafia w próg", async () => {
    // Dziś jeszcze nieodhaczone, 12–17.11 + odhaczany 11.11 → seria 7 liczona od wczoraj
    odhaczone(dni("2026-11-17", 7));
    expect(await odhacz("2026-11-11")).toEqual({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("seria tygodniowa (X/tydz.) → bez zdarzenia", async () => {
    tables.habit_schedules = fakeTable({
      data: [{ ...wersjaDaily, schedule_type: "times_per_week", times_per_week: 1 }],
    });
    tables.habit_checks = fakeTable({ data: dni("2026-11-18", 60) });
    await odhacz();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("odznaczenie → bez zdarzenia", async () => {
    odhaczone(dni("2026-11-18", 7));
    await odhacz("2026-11-18", false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("błąd RPC (stara baza) → zapis i tak ok", async () => {
    const blad = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
    odhaczone(dni("2026-11-18", 7));
    expect(await odhacz()).toEqual({ ok: true });
    expect(blad).toHaveBeenCalled();
    blad.mockRestore();
  });

  it("RPC rzuca wyjątek → zapis i tak ok, błąd w logu", async () => {
    const blad = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockRejectedValue(new Error("sieć"));
    odhaczone(dni("2026-11-18", 7));
    expect(await odhacz()).toEqual({ ok: true });
    expect(blad).toHaveBeenCalled();
    blad.mockRestore();
  });

  it("RPC zwraca false (już było / wyłączone) → ok", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    odhaczone(dni("2026-11-18", 7));
    expect(await odhacz()).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("błąd odczytu odhaczeń → bez zdarzenia, zapis ok", async () => {
    const blad = vi.spyOn(console, "error").mockImplementation(() => {});
    // Upsert się udaje, błąd dopiero przy odczycie odhaczeń
    const ok = fakeTable();
    const zly = fakeTable({ error: { message: "x" } });
    from.mockImplementation((nazwa: string) =>
      nazwa === "habit_checks" ? (ok.upsert.mock.calls.length ? zly : ok) : tables[nazwa],
    );
    expect(await odhacz()).toEqual({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
    expect(blad).toHaveBeenCalled();
    blad.mockRestore();
  });

  describe("nawyk ilościowy (setHabitProgress)", () => {
    beforeEach(() => {
      tables.habits = fakeTable({
        single: { id: NAWYK, name: "Woda 2 l", remind_at: null, show_on_today: true, created_at: null, goal_qty: 2, goal_unit: "l" },
      });
      tables.habit_progress = fakeTable();
    });
    const postep = async (qty: number, date = "2026-11-18") => {
      const wynik = await setHabitProgress(NAWYK, date, qty);
      await flush();
      return wynik;
    };

    it("osiągnięty cel dziś → zdarzenie o serii", async () => {
      odhaczone(dni("2026-11-18", 7));
      expect(await postep(2)).toEqual({ ok: true });
      expect(rpc).toHaveBeenCalledWith("add_event_notification", {
        p_kind: "streak",
        p_ref: `${NAWYK}:7`,
        p_title: "Woda 2 l: 7 dni z rzędu",
        p_body: "Nawyki · najdłuższa seria to 7 dni",
        p_url: `/nawyki/${NAWYK}`,
      });
    });

    it("cel nieosiągnięty → bez zdarzenia", async () => {
      odhaczone(dni("2026-11-18", 7));
      expect(await postep(1.5)).toEqual({ ok: true });
      expect(rpc).not.toHaveBeenCalled();
    });

    it("cel osiągnięty dla dnia z przeszłości → bez zdarzenia", async () => {
      odhaczone(dni("2026-11-17", 7));
      expect(await postep(2, "2026-11-11")).toEqual({ ok: true });
      expect(rpc).not.toHaveBeenCalled();
    });

    it("błąd RPC → zapis i tak ok", async () => {
      const blad = vi.spyOn(console, "error").mockImplementation(() => {});
      rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
      odhaczone(dni("2026-11-18", 7));
      expect(await postep(2)).toEqual({ ok: true });
      expect(blad).toHaveBeenCalled();
      blad.mockRestore();
    });
  });
});

describe("addHabitNote", () => {
  it("wstawia notatkę do wybranego dnia i zwraca jej id", async () => {
    tables.habit_notes = fakeTable({ single: { id: "n1" } });
    const w = await addHabitNote(NAWYK, "2026-11-10", "  Dobrze poszło ");
    expect(w).toEqual({ ok: true, id: "n1" });
    expect(tables.habit_notes.insert).toHaveBeenCalledWith({
      habit_id: NAWYK,
      user_id: "u1",
      date: "2026-11-10",
      text: "Dobrze poszło",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki/[id]", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it.each([
    ["z przyszłości", "2026-11-19"],
    ["sprzed początku nawyku", "2026-09-30"],
    ["z nieistniejącą datą", "2026-02-30"],
  ])("notatka %s jest odrzucona", async (_, data) => {
    expect((await addHabitNote(NAWYK, data, "x")).ok).toBe(false);
    expect(tables.habit_notes.insert).not.toHaveBeenCalled();
  });

  it("cudzy nawyk → „Nie znaleziono nawyku.”", async () => {
    tables.habits = fakeTable({ single: null });
    expect(await addHabitNote(NAWYK, "2026-11-18", "x")).toEqual({
      ok: false,
      message: BRAK,
    });
  });

  it("pusta notatka → ok: false", async () => {
    expect((await addHabitNote(NAWYK, "2026-11-18", "  ")).ok).toBe(false);
    expect(tables.habit_notes.insert).not.toHaveBeenCalled();
  });
});

describe("usuwanie notatki i wpisu snu", () => {
  it("notatka: tylko własna, 0 wierszy to błąd", async () => {
    tables.habit_notes = fakeTable({ data: [{ id: NAWYK }] });
    expect(await deleteHabitNote(NAWYK)).toEqual({ ok: true });
    expect(tables.habit_notes.eq).toHaveBeenCalledWith("id", NAWYK);
    expect(tables.habit_notes.eq).toHaveBeenCalledWith("user_id", "u1");
    tables.habit_notes = fakeTable({ data: [] });
    expect((await deleteHabitNote(NAWYK)).ok).toBe(false);
    expect((await deleteHabitNote("x")).ok).toBe(false);
  });

  it("sen: kasuje własny wpis z dnia, błąd bazy zgłasza", async () => {
    expect(await deleteSleepLog("2026-11-18")).toEqual({ ok: true });
    expect(tables.sleep_logs.delete).toHaveBeenCalledTimes(1);
    expect(tables.sleep_logs.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tables.sleep_logs.eq).toHaveBeenCalledWith("date", "2026-11-18");
    expect((await deleteSleepLog("2026-02-30")).ok).toBe(false);
    tables.sleep_logs = fakeTable({ error: { message: "x" } });
    expect(await deleteSleepLog("2026-11-18")).toEqual({
      ok: false,
      message: BLAD,
    });
  });
});

describe("setHabitReminder", () => {
  it("zapisuje godzinę albo null u własnego nawyku; zła godzina i cudzy nawyk odrzucone", async () => {
    expect(await setHabitReminder(NAWYK, "22:30")).toEqual({ ok: true });
    expect(tables.habits.update).toHaveBeenCalledWith({ remind_at: "22:30" });
    expect(tables.habits.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(await setHabitReminder(NAWYK, null)).toEqual({ ok: true });
    expect((await setHabitReminder(NAWYK, "25:00")).ok).toBe(false);
    expect(tables.habits.update).toHaveBeenCalledTimes(2);
    tables.habits = fakeTable({ data: [] });
    expect(await setHabitReminder(NAWYK, null)).toEqual({
      ok: false,
      message: BRAK,
    });
  });
});

describe("saveSleepLog", () => {
  it("dwa razy z tą samą datą robi upsert na user_id,date, nie insert", async () => {
    expect(await saveSleepLog(sen)).toEqual({ ok: true });
    expect(await saveSleepLog({ ...sen, wokeAt: "07:30" })).toEqual({
      ok: true,
    });
    expect(tables.sleep_logs.insert).not.toHaveBeenCalled();
    expect(tables.sleep_logs.upsert).toHaveBeenCalledTimes(2);
    const [wiersz, opcje] = tables.sleep_logs.upsert.mock.calls[0];
    expect(opcje).toEqual({ onConflict: "user_id,date" });
    expect(wiersz).toMatchObject({
      user_id: "u1",
      date: "2026-11-18",
      slept_at: "23:30",
      woke_at: "07:00",
      feeling: 4,
      tags: ["Stres"],
      note: null,
    });
    expect(typeof wiersz.updated_at).toBe("string");
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
  });

  it("pominięte wakeups nie trafia do zapisu", async () => {
    // To, co naprawdę poleci do bazy: JSON gubi undefined
    const wyslane = (i: number) =>
      JSON.parse(JSON.stringify(tables.sleep_logs.upsert.mock.calls[i][0]));
    await saveSleepLog(sen);
    expect(wyslane(0)).not.toHaveProperty("wakeups");
    await saveSleepLog({ ...sen, wakeups: 2 });
    expect(wyslane(1).wakeups).toBe(2);
    await saveSleepLog({ ...sen, wakeups: null });
    expect(wyslane(2).wakeups).toBeNull();
    expect((await saveSleepLog({ ...sen, wakeups: 10 })).ok).toBe(false);
  });

  it("data z przyszłości → komunikat, bez upsert", async () => {
    const w = await saveSleepLog({ ...sen, date: "2026-11-19" });
    expect(w).toEqual({
      ok: false,
      message: "Nie można zapisać snu z przyszłości.",
    });
    expect(tables.sleep_logs.upsert).not.toHaveBeenCalled();
  });

  it("odświeża też stronę szczegółów nawyku", async () => {
    await saveSleepLog(sen);
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki/[id]", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it("błąd profilu → ogólny błąd, bez upsert", async () => {
    tables.profiles = fakeTable({ error: { message: "x" } });
    expect(await saveSleepLog(sen)).toEqual({ ok: false, message: BLAD });
    expect(tables.sleep_logs.upsert).not.toHaveBeenCalled();
  });

  it("równe godziny → komunikat, bez upsert", async () => {
    const w = await saveSleepLog({ ...sen, wokeAt: "23:30" });
    expect(w).toEqual({
      ok: false,
      message: "Godziny zaśnięcia i pobudki muszą się różnić.",
    });
    expect(tables.sleep_logs.upsert).not.toHaveBeenCalled();
  });

  it("nieznany tag → ok: false", async () => {
    expect((await saveSleepLog({ ...sen, tags: ["Pizza"] })).ok).toBe(false);
  });

  it("błąd bazy → ok: false", async () => {
    tables.sleep_logs = fakeTable({ error: { message: "x" } });
    expect(await saveSleepLog(sen)).toEqual({ ok: false, message: BLAD });
  });
});

// Mała baza w pamięci: akcje robią tu kilka zapisów po kolei, a liczy się stan końcowy
type Wiersz = Record<string, unknown>;
function baza(dane: Record<string, Wiersz[]>) {
  // "tabela.operacja" → zapis kończy się błędem i niczego nie zmienia
  const bledy = new Set<string>();
  const KLUCZE: Record<string, string[]> = {
    habit_schedules: ["habit_id", "valid_from"],
    habit_blocks: ["habit_id", "valid_from"],
  };
  from.mockImplementation((tabela: string) => {
    const filtry: ((w: Wiersz) => boolean)[] = [];
    let operacja = "select";
    let wartosci: Wiersz[] = [];
    let jeden = false;
    const mniejsze = (a: unknown, b: unknown) =>
      a != null && String(a) < String(b);
    const q = {
      select: () => q,
      order: () => q,
      insert: (w: Wiersz | Wiersz[]) => zapis("insert", w),
      upsert: (w: Wiersz | Wiersz[]) => zapis("upsert", w),
      update: (w: Wiersz) => zapis("update", w),
      delete: () => zapis("delete", []),
      eq: (k: string, v: unknown) => filtr((w) => w[k] === v),
      neq: (k: string, v: unknown) => filtr((w) => w[k] !== v),
      in: (k: string, v: unknown[]) => filtr((w) => v.includes(w[k])),
      lt: (k: string, v: unknown) => filtr((w) => mniejsze(w[k], v)),
      gte: (k: string, v: unknown) =>
        filtr((w) => w[k] != null && !mniejsze(w[k], v)),
      not: (k: string) => filtr((w) => w[k] != null),
      or: (tekst: string) => {
        const data = /^valid_to\.is\.null,valid_to\.gte\.(.+)$/.exec(tekst)![1];
        return filtr((w) => w.valid_to == null || !mniejsze(w.valid_to, data));
      },
      single: () => ((jeden = true), q),
      maybeSingle: () => ((jeden = true), q),
      then: (ok: (v: unknown) => unknown) =>
        Promise.resolve(wykonaj()).then(ok),
    };
    function filtr(f: (w: Wiersz) => boolean) {
      filtry.push(f);
      return q;
    }
    function zapis(jaka: string, w: Wiersz | Wiersz[]) {
      operacja = jaka;
      // Jak w żądaniu: undefined nie dociera do bazy
      wartosci = JSON.parse(JSON.stringify([w].flat()));
      return q;
    }
    function wykonaj() {
      // Wyzwalacz limitu Free
      if (bledy.has(`limit:${tabela}.${operacja}`))
        return { data: null, error: { message: "limit_free:habits" } };
      if (bledy.has(`${tabela}.${operacja}`))
        return { data: null, error: { message: "x" } };
      const wiersze = (dane[tabela] ??= []);
      let wynik = wiersze.filter((w) => filtry.every((f) => f(w)));
      if (operacja === "update")
        for (const w of wynik) Object.assign(w, wartosci[0]);
      if (operacja === "delete") {
        dane[tabela] = wiersze.filter((w) => !wynik.includes(w));
        // Kaskada po usunięciu nawyku
        if (tabela === "habits")
          for (const t of Object.keys(KLUCZE))
            dane[t] = (dane[t] ?? []).filter(
              (w) => !wynik.some((h) => h.id === w.habit_id),
            );
      }
      if (operacja === "insert" || operacja === "upsert") {
        const klucz = KLUCZE[tabela] ?? ["id"];
        wynik = wartosci.map((w) => {
          const jest = wiersze.find((x) => klucz.every((k) => x[k] === w[k]));
          if (jest && operacja === "insert" && w[klucz[0]] !== undefined)
            throw new Error(`Duplikat klucza w ${tabela}`);
          if (jest) return Object.assign(jest, w);
          const nowy = {
            ...(tabela === "habits"
              ? { id: "a1000000-0000-4000-8000-0000000000ff" }
              : {}),
            ...(tabela === "habit_blocks" ? { valid_to: null } : {}),
            ...w,
          };
          wiersze.push(nowy);
          return nowy;
        });
      }
      const kopia = structuredClone(wynik);
      return { data: jeden ? (kopia[0] ?? null) : kopia, error: null };
    }
    return q;
  });
  return { dane, bledy };
}

const A = "b1000000-0000-4000-8000-00000000000a";
const B = "b1000000-0000-4000-8000-00000000000b";
const C = "b1000000-0000-4000-8000-00000000000c";
const CUDZY = "b1000000-0000-4000-8000-00000000000d";
const JEDNORAZOWY = "b1000000-0000-4000-8000-00000000000e";
const PELNA =
  "Na Dziś jest już 5 z 5 nawyków. Wyłącz któryś, żeby dodać ten.";

const wierszNawyku = (id: string, naDzis = true): Wiersz => ({
  id,
  user_id: "u1",
  name: "Czytanie",
  remind_at: "20:00:00",
  show_on_today: naDzis,
  created_at: "2026-10-01T00:00:00Z",
  goal_qty: null,
  goal_unit: null,
  counts_reading: false,
  pinned: false,
  icon: "book",
  color: "piasek",
});
const wersja = (id: string, od: string, typ = "daily"): Wiersz => ({
  habit_id: id,
  user_id: "u1",
  valid_from: od,
  schedule_type: typ,
  weekdays: [],
  times_per_week: null,
});
const link = (
  blok: string,
  od: string,
  koniec: string | null = null,
): Wiersz => ({
  habit_id: NAWYK,
  user_id: "u1",
  block_id: blok,
  valid_from: od,
  valid_to: koniec,
});
const inne = (ile: number) =>
  Array.from(
    { length: ile },
    (_, i) => `a2000000-0000-4000-8000-00000000000${i}`,
  );

// Edytowany nawyk + `ile` innych pokazywanych na Dziś
function zNawykami(
  ile: number,
  o: { naDzis?: boolean; wersje?: Wiersz[]; linki?: Wiersz[] } = {},
) {
  const daily = { freq: "daily" };
  return baza({
    profiles: [{ user_id: "u1", timezone: "Europe/Warsaw" }],
    habits: [
      wierszNawyku(NAWYK, o.naDzis),
      ...inne(ile).map((id) => wierszNawyku(id)),
    ],
    habit_schedules: [
      ...(o.wersje ?? [wersja(NAWYK, "2026-10-01")]),
      ...inne(ile).map((id) => wersja(id, "2026-10-01")),
    ],
    habit_blocks: o.linki ?? [],
    blocks: [
      { id: A, user_id: "u1", recurrence: daily },
      { id: B, user_id: "u1", recurrence: daily },
      { id: C, user_id: "u1", recurrence: daily },
      { id: CUDZY, user_id: "u2", recurrence: daily },
      { id: JEDNORAZOWY, user_id: "u1", recurrence: null },
    ],
  });
}
const linki = (b: ReturnType<typeof baza>) =>
  b.dane.habit_blocks
    .map((l) => [l.block_id, l.valid_from, l.valid_to ?? null])
    .sort((x, y) => String(x[1]).localeCompare(String(y[1])));
const nawyk = (b: ReturnType<typeof baza>, id = NAWYK) =>
  b.dane.habits.find((h) => h.id === id)!;

describe("limit 5 na Dziś", () => {
  it("dodanie przy pełnej liście: komunikat, a z fitToday zapis bez Dziś", async () => {
    const b = zNawykami(4);
    expect(await createHabit(wejscie)).toEqual({ ok: false, message: PELNA });
    expect(b.dane.habits).toHaveLength(5);
    const w = await createHabit(wejscie, { fitToday: true });
    expect(w).toMatchObject({ ok: true, hiddenFromToday: true });
    expect(nawyk(b, w.id).show_on_today).toBe(false);
  });

  it("nawyk poza Dziś dodaje się zawsze, a z miejscem na liście fitToday nic nie zmienia", async () => {
    zNawykami(6);
    expect((await createHabit({ ...wejscie, showOnToday: false })).ok).toBe(
      true,
    );
    const b = zNawykami(3);
    const w = await createHabit(wejscie, { fitToday: true });
    expect(w.hiddenFromToday).toBeUndefined();
    expect(nawyk(b, w.id).show_on_today).toBe(true);
  });

  it("nawyki z archiwum i cudze nie zajmują miejsca", async () => {
    const b = zNawykami(4);
    b.dane.habit_schedules.push(wersja(inne(1)[0], "2026-11-01", "paused"));
    b.dane.habits.push({ ...wierszNawyku(CUDZY), user_id: "u2" });
    expect((await createHabit(wejscie)).ok).toBe(true);
  });

  it("edycja false → true przy pełnej liście jest odrzucona przed zapisem", async () => {
    const b = zNawykami(5, { naDzis: false });
    expect(await updateHabit(NAWYK, { ...wejscie, name: "Inna" })).toEqual({
      ok: false,
      message: PELNA,
    });
    expect(nawyk(b).name).toBe("Czytanie");
    zNawykami(4, { naDzis: false });
    expect((await updateHabit(NAWYK, wejscie)).ok).toBe(true);
  });

  it("ponowne „Przywróć” aktywnego nawyku liczy tylko inne nawyki i zostawia go na Dziś", async () => {
    const b = zNawykami(4);
    const w = await setHabitArchived(NAWYK, false, { fitToday: true });
    expect(w).toMatchObject({ ok: true });
    expect(w).not.toHaveProperty("hiddenFromToday");
    expect(nawyk(b).show_on_today).toBe(true);
  });

  it("edycja przy 7 już pokazywanych przechodzi, a jej cofnięcie oddaje miejsce na Dziś", async () => {
    const b = zNawykami(6);
    expect((await updateHabit(NAWYK, wejscie)).ok).toBe(true);
    const w = await updateHabit(NAWYK, { ...wejscie, showOnToday: false });
    expect(nawyk(b).show_on_today).toBe(false);
    expect(await undoHabitEdit(NAWYK, w.undo!)).toEqual({ ok: true });
    expect(nawyk(b).show_on_today).toBe(true);
  });

  it("błąd odczytu listy → błąd zapisu, bez dodania", async () => {
    const b = zNawykami(5);
    b.bledy.add("habit_schedules.select");
    expect(await createHabit(wejscie)).toEqual({ ok: false, message: BLAD });
    expect(b.dane.habits).toHaveLength(6);
  });
});

describe("nawyk w bloku", () => {
  it("nowy nawyk: powiązanie od dziś, ikona i kolor", async () => {
    const b = zNawykami(0);
    const w = await createHabit({
      ...wejscie,
      icon: "water",
      color: "lupek",
      blockId: A,
    });
    expect(nawyk(b, w.id)).toMatchObject({ icon: "water", color: "lupek" });
    expect(b.dane.habit_blocks).toEqual([
      {
        habit_id: w.id,
        user_id: "u1",
        block_id: A,
        valid_from: "2026-11-18",
        valid_to: null,
      },
    ]);
  });

  it("błąd powiązania przy dodaniu nie zostawia nawyku", async () => {
    const b = zNawykami(0);
    b.bledy.add("habit_blocks.insert");
    expect(await createHabit({ ...wejscie, blockId: A })).toEqual({
      ok: false,
      message: BLAD,
    });
    expect(b.dane.habits).toHaveLength(1);
  });

  it("cudzy albo jednorazowy blok odrzucony", async () => {
    const b = zNawykami(0, { linki: [link(A, "2026-10-01")] });
    for (const blockId of [CUDZY, JEDNORAZOWY, NAWYK, "x"]) {
      expect((await createHabit({ ...wejscie, blockId })).ok).toBe(false);
      expect(
        (await updateHabit(NAWYK, { ...wejscie, name: "Inna", blockId })).ok,
      ).toBe(false);
    }
    expect(b.dane.habits).toHaveLength(1);
    expect(nawyk(b).name).toBe("Czytanie");
    expect(linki(b)).toEqual([[A, "2026-10-01", null]]);
  });

  it("dwie zmiany bloku jednego dnia nie nakładają powiązań", async () => {
    const b = zNawykami(0, { linki: [link(A, "2026-10-01")] });
    await updateHabit(NAWYK, { ...wejscie, blockId: B });
    const poPierwszej = [
      [A, "2026-10-01", "2026-11-17"],
      [B, "2026-11-18", null],
    ];
    expect(linki(b)).toEqual(poPierwszej);
    const w = await updateHabit(NAWYK, { ...wejscie, blockId: C });
    expect(linki(b)).toEqual([
      [A, "2026-10-01", "2026-11-17"],
      [C, "2026-11-18", null],
    ]);
    // „Cofnij” przywraca poprzednie, a nie pierwsze
    expect(await undoHabitEdit(NAWYK, w.undo!)).toEqual({ ok: true });
    expect(linki(b)).toEqual(poPierwszej);
  });

  it("null odłącza od dziś razem z przyszłym powiązaniem, przeszłość zostaje", async () => {
    const b = zNawykami(0, {
      linki: [
        link(C, "2026-09-01", "2026-09-30"),
        link(A, "2026-10-01", "2026-12-31"),
        link(B, "2027-01-01"),
      ],
    });
    await updateHabit(NAWYK, { ...wejscie, blockId: null });
    expect(linki(b)).toEqual([
      [C, "2026-09-01", "2026-09-30"],
      [A, "2026-10-01", "2026-11-17"],
    ]);
  });

  it("ten sam blok i pominięte pola niczego nie ruszają", async () => {
    const b = zNawykami(0, {
      linki: [link(A, "2026-10-01", "2026-12-31"), link(B, "2027-01-01")],
    });
    const przed = linki(b);
    await updateHabit(NAWYK, { ...wejscie, blockId: A });
    await updateHabit(NAWYK, wejscie);
    expect(linki(b)).toEqual(przed);
    expect(nawyk(b)).toMatchObject({ icon: "book", color: "piasek" });
  });

  it.each(["delete", "update", "insert"])(
    "błąd w połowie zmiany bloku (%s): historia zostaje, a ponowienie naprawia",
    async (operacja) => {
      const b = zNawykami(0, {
        linki: [link(A, "2026-10-01", "2026-12-31"), link(B, "2027-01-01")],
      });
      b.bledy.add(`habit_blocks.${operacja}`);
      expect(await updateHabit(NAWYK, { ...wejscie, blockId: C })).toEqual({
        ok: false,
        message: BLAD,
      });
      expect(linki(b)[0].slice(0, 2)).toEqual([A, "2026-10-01"]);
      b.bledy.clear();
      expect((await updateHabit(NAWYK, { ...wejscie, blockId: C })).ok).toBe(
        true,
      );
      expect(linki(b)).toEqual([
        [A, "2026-10-01", "2026-11-17"],
        [C, "2026-11-18", null],
      ]);
    },
  );

  it("nawyk z archiwum: zmiana bloku się zapisuje, harmonogram zostaje „paused”", async () => {
    const b = zNawykami(0, {
      wersje: [
        wersja(NAWYK, "2026-10-01"),
        wersja(NAWYK, "2026-11-01", "paused"),
      ],
      linki: [link(A, "2026-10-01")],
    });
    const w = await updateHabit(NAWYK, { ...wejscie, blockId: B });
    expect(linki(b)).toEqual([
      [A, "2026-10-01", "2026-11-17"],
      [B, "2026-11-18", null],
    ]);
    expect(b.dane.habit_schedules).toHaveLength(2);
    expect(await undoHabitEdit(NAWYK, w.undo!)).toEqual({ ok: true });
    expect(linki(b)).toEqual([[A, "2026-10-01", null]]);
    expect(b.dane.habit_schedules).toHaveLength(2);
  });
});

describe("undoHabitEdit", () => {
  it("edycja bez zmiany bloku: „Cofnij” nie rusza powiązań zmienionych w międzyczasie", async () => {
    const b = zNawykami(0, { linki: [link(A, "2026-10-01")] });
    const w = await updateHabit(NAWYK, { ...wejscie, name: "Inna", blockId: A });
    expect(w.undo).not.toHaveProperty("links");
    // Podział serii „ten i następne”
    b.dane.habit_blocks = [
      link(A, "2026-10-01", "2026-11-17"),
      link(B, "2026-11-18"),
    ];
    expect(await undoHabitEdit(NAWYK, w.undo!)).toEqual({ ok: true });
    expect(nawyk(b).name).toBe("Czytanie");
    expect(linki(b)).toEqual([
      [A, "2026-10-01", "2026-11-17"],
      [B, "2026-11-18", null],
    ]);
  });

  it.each(["habit_schedules.upsert", "habit_blocks.insert"])(
    "błąd po pierwszym zapisie (%s) i tak odświeża widoki",
    async (blad) => {
      const b = zNawykami(0);
      b.bledy.add(blad);
      const w = await updateHabit(NAWYK, {
        ...wejscie,
        schedule: { type: "weekdays", weekdays: [1], timesPerWeek: null },
        blockId: A,
      });
      expect(w.ok).toBe(false);
      expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    },
  );

  it("cofnięcie edycji przywraca datę powiązania i „Licz jako czytanie”", async () => {
    const b = zNawykami(0, {
      linki: [link(A, "2026-10-01", "2026-12-31"), link(B, "2027-01-01")],
    });
    Object.assign(nawyk(b), { goal_qty: 20, goal_unit: "min", counts_reading: true });
    const przed = structuredClone(b.dane);
    const w = await updateHabit(NAWYK, {
      name: "Inna",
      schedule: { type: "weekdays", weekdays: [1], timesPerWeek: null },
      remindAt: null,
      showOnToday: false,
      goal: { qty: 2, unit: "l" },
      icon: "water",
      color: "grafit",
      blockId: C,
    });
    expect(nawyk(b)).toMatchObject({
      name: "Inna",
      goal_qty: 2,
      counts_reading: false,
      icon: "water",
    });
    expect(await undoHabitEdit(NAWYK, w.undo!)).toEqual({ ok: true });
    // Godzina idzie do bazy jako „20:00” (kolumna i tak jest typu time)
    expect(nawyk(b)).toEqual({ ...przed.habits[0], remind_at: "20:00" });
    expect(b.dane.habit_schedules).toEqual(przed.habit_schedules);
    expect(linki(b)).toEqual([
      [A, "2026-10-01", "2026-12-31"],
      [B, "2027-01-01", null],
    ]);
  });

  it("blok zniknął w międzyczasie: reszta wraca, nawyk zostaje bez bloku", async () => {
    const b = zNawykami(0, { linki: [link(A, "2026-10-01")] });
    const w = await updateHabit(NAWYK, {
      ...wejscie,
      name: "Inna",
      blockId: B,
    });
    b.dane.blocks = b.dane.blocks.filter((x) => x.id !== A);
    b.dane.habit_blocks = b.dane.habit_blocks.filter((x) => x.block_id !== A);
    expect(await undoHabitEdit(NAWYK, w.undo!)).toEqual({ ok: true });
    expect(nawyk(b).name).toBe("Czytanie");
    expect(linki(b)).toEqual([]);
  });

  it("cudzy i jednorazowy blok od klienta nie trafia do zapisu", async () => {
    const b = zNawykami(0);
    await undoHabitEdit(NAWYK, {
      input: wejscie,
      links: [
        { blockId: CUDZY, from: "2026-09-01", to: "2026-09-30" },
        { blockId: JEDNORAZOWY, from: "2026-10-01", to: "2026-10-31" },
        { blockId: A, from: "2026-11-01", to: null },
      ],
    });
    expect(linki(b)).toEqual([[A, "2026-11-01", null]]);
  });

  it.each([
    [
      "nakładające się",
      [
        { blockId: A, from: "2026-10-01", to: null },
        { blockId: B, from: "2026-11-01", to: null },
      ],
    ],
    [
      "ze wspólnym dniem, nie po kolei",
      [
        { blockId: B, from: "2026-11-01", to: null },
        { blockId: A, from: "2026-10-01", to: "2026-11-01" },
      ],
    ],
    [
      "z końcem przed początkiem",
      [{ blockId: A, from: "2026-10-01", to: "2026-09-01" }],
    ],
    ["ze złą datą", [{ blockId: A, from: "2026-02-30", to: null }]],
    ["ze złym blokiem", [{ blockId: "x", from: "2026-10-01", to: null }]],
  ])("powiązania %s → odrzucone bez zapisu", async (_, links) => {
    const b = zNawykami(0, { linki: [link(C, "2026-10-01")] });
    const w = await undoHabitEdit(NAWYK, {
      input: { ...wejscie, name: "Inna" },
      links,
    });
    expect(w.ok).toBe(false);
    expect(nawyk(b).name).toBe("Czytanie");
    expect(linki(b)).toEqual([[C, "2026-10-01", null]]);
  });

  it("cudzy nawyk i śmieciowy ładunek → ok: false", async () => {
    const b = zNawykami(0);
    nawyk(b).user_id = "u2";
    expect(
      await undoHabitEdit(NAWYK, { input: wejscie, links: [] }),
    ).toEqual({ ok: false, message: BRAK });
    expect((await undoHabitEdit(NAWYK, null as never)).ok).toBe(false);
  });

  it.each(["delete", "upsert"])(
    "błąd w połowie cofania (%s): historia zostaje, to samo „Cofnij” naprawia",
    async (operacja) => {
      const b = zNawykami(0, {
        linki: [link(C, "2026-09-01", "2026-09-30"), link(A, "2026-10-01")],
      });
      const w = await updateHabit(NAWYK, { ...wejscie, blockId: B });
      b.bledy.add(`habit_blocks.${operacja}`);
      expect(await undoHabitEdit(NAWYK, w.undo!)).toEqual({
        ok: false,
        message: BLAD,
      });
      expect(linki(b).slice(0, 2)).toEqual([
        [C, "2026-09-01", "2026-09-30"],
        [A, "2026-10-01", "2026-11-17"],
      ]);
      b.bledy.clear();
      expect(await undoHabitEdit(NAWYK, w.undo!)).toEqual({ ok: true });
      expect(linki(b)).toEqual([
        [C, "2026-09-01", "2026-09-30"],
        [A, "2026-10-01", null],
      ]);
    },
  );
});

describe("setHabitArchived i undoHabitArchive", () => {
  type Baza = ReturnType<typeof baza>;
  const wiersze = (b: Baza) =>
    b.dane.habit_schedules
      .filter((w) => w.habit_id === NAWYK)
      .sort((x, y) =>
        String(x.valid_from).localeCompare(String(y.valid_from)),
      );
  const wersje = (b: Baza) =>
    wiersze(b).map((w) => [w.valid_from, w.schedule_type]);
  const zArchiwum = () => [
    wersja(NAWYK, "2026-09-01"),
    wersja(NAWYK, "2026-10-10", "paused"),
  ];
  const PIERWOTNE = [
    ["2026-09-01", "daily"],
    ["2026-10-10", "paused"],
  ];
  const pnSrPt = (od: string): Wiersz => ({
    ...wersja(NAWYK, od, "weekdays"),
    weekdays: [1, 3, 5],
  });
  async function zmien(archiwum: boolean, o?: { fitToday?: boolean }) {
    const w = await setHabitArchived(NAWYK, archiwum, o);
    if (!w.ok) throw new Error(w.message);
    return { ...w, undo: w.undo! };
  }

  it("przywróć i cofnij tego samego dnia zostawia pierwotną pauzę", async () => {
    const b = zNawykami(0, { wersje: zArchiwum() });
    const w = await zmien(false);
    expect(wersje(b)).toEqual([...PIERWOTNE, ["2026-11-18", "daily"]]);
    expect(await undoHabitArchive(NAWYK, w.undo)).toEqual({ ok: true });
    expect(wersje(b)).toEqual(PIERWOTNE);
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki/archiwum");
    // To samo bez „Cofnij”: zwykła archiwizacja w dniu przywrócenia
    await zmien(false);
    await zmien(true);
    expect(wersje(b)).toEqual(PIERWOTNE);
  });

  it("nawyk dodany dziś: archiwizacja i „Cofnij” zostawiają dzisiejszy początek", async () => {
    const b = zNawykami(0, { wersje: [wersja(NAWYK, "2026-11-18")] });
    const w = await zmien(true);
    expect(wersje(b)).toEqual([
      ["2026-11-17", "daily"],
      ["2026-11-18", "paused"],
    ]);
    expect(await undoHabitArchive(NAWYK, w.undo)).toEqual({ ok: true });
    expect(wersje(b)).toEqual([["2026-11-18", "daily"]]);
  });

  it("harmonogram zmieniony dziś: „Cofnij” nie planuje wczoraj i nie zrywa serii", async () => {
    const b = zNawykami(0, {
      wersje: [pnSrPt("2026-10-01"), wersja(NAWYK, "2026-11-18")],
    });
    // pn 16.11, pt 13.11, śr 11.11; wt 17.11 bez planu
    const checks = new Map([
      [NAWYK, new Set(["2026-11-16", "2026-11-13", "2026-11-11"])],
    ]);
    const seria = () =>
      currentStreak(
        mapHabits([nawyk(b)] as never, wiersze(b) as never)[0],
        checks,
        "2026-11-18",
        "mon",
      ).value;
    const przed = structuredClone(wiersze(b));
    expect(seria()).toBe(3);
    const w = await zmien(true);
    expect(await undoHabitArchive(NAWYK, w.undo)).toEqual({ ok: true });
    expect(wiersze(b)).toEqual(przed);
    expect(seria()).toBe(3);
  });

  it("wersja z wczoraj nadpisana przy archiwizacji wraca", async () => {
    const b = zNawykami(0, {
      wersje: [
        wersja(NAWYK, "2026-10-01"),
        pnSrPt("2026-11-17"),
        wersja(NAWYK, "2026-11-18"),
      ],
    });
    const przed = structuredClone(wiersze(b));
    const w = await zmien(true);
    expect(await undoHabitArchive(NAWYK, w.undo)).toEqual({ ok: true });
    expect(wiersze(b)).toEqual(przed);
  });

  it("przywrócenie, zmiana harmonogramu, archiwizacja i „Cofnij” oddaje dzisiejszą zmianę", async () => {
    const b = zNawykami(0, { wersje: zArchiwum() });
    await zmien(false);
    await updateHabit(NAWYK, {
      ...wejscie,
      schedule: { type: "weekdays", weekdays: [1, 3, 5], timesPerWeek: null },
    });
    const przed = structuredClone(wiersze(b));
    const w = await zmien(true);
    expect(wersje(b)).toEqual(PIERWOTNE);
    expect(await undoHabitArchive(NAWYK, w.undo)).toEqual({ ok: true });
    expect(wiersze(b)).toEqual(przed);
  });

  it("„Przywróć” z fitToday przy pełnej liście chowa z Dziś, a „Cofnij” oddaje poprzedni stan", async () => {
    const b = zNawykami(5, { wersje: zArchiwum() });
    const w = await zmien(false, { fitToday: true });
    expect(w.hiddenFromToday).toBe(true);
    expect(nawyk(b).show_on_today).toBe(false);
    expect(await undoHabitArchive(NAWYK, w.undo)).toEqual({ ok: true });
    expect(nawyk(b).show_on_today).toBe(true);
    expect(wersje(b)).toEqual(PIERWOTNE);
  });

  it("„Cofnij” po archiwizacji oddaje nawyk na Dziś mimo pełnej listy", async () => {
    const b = zNawykami(6);
    const w = await zmien(true);
    expect(await undoHabitArchive(NAWYK, w.undo)).toEqual({ ok: true });
    expect(nawyk(b).show_on_today).toBe(true);
    expect(wersje(b)).toEqual([["2026-10-01", "daily"]]);
  });

  it("„Cofnij” po północy: cofa wczorajszą archiwizację, nowszej wersji nie kasuje", async () => {
    const b = zNawykami(0, { wersje: [wersja(NAWYK, "2026-11-18")] });
    const w = await zmien(true);
    vi.setSystemTime(new Date("2026-11-19T00:10:00Z"));
    expect(await undoHabitArchive(NAWYK, w.undo)).toEqual({ ok: true });
    expect(wersje(b)).toEqual([["2026-11-18", "daily"]]);

    b.dane.habit_schedules = [
      wersja(NAWYK, "2026-11-17"),
      wersja(NAWYK, "2026-11-18", "paused"),
      pnSrPt("2026-11-19"),
    ];
    expect(await undoHabitArchive(NAWYK, w.undo)).toEqual({ ok: true });
    expect(wersje(b)).toEqual([
      ["2026-11-18", "daily"],
      ["2026-11-19", "weekdays"],
    ]);
    // Dwa dni później „Cofnij” jest nieaktualne
    vi.setSystemTime(new Date("2026-11-20T10:00:00Z"));
    expect((await undoHabitArchive(NAWYK, w.undo)).ok).toBe(false);
  });

  it.each(["habit_schedules.upsert", "habit_schedules.delete", "habits.update"])(
    "błąd w połowie „Cofnij” (%s): zostaje harmonogram, ponowienie dokańcza, widoki się odświeżają",
    async (blad) => {
      const b = zNawykami(5, { wersje: [wersja(NAWYK, "2026-11-18")] });
      const w = await zmien(true);
      nawyk(b).show_on_today = false;
      revalidatePath.mockClear();
      b.bledy.add(blad);
      expect((await undoHabitArchive(NAWYK, w.undo)).ok).toBe(false);
      expect(wiersze(b).some((x) => x.schedule_type === "daily")).toBe(true);
      expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
      b.bledy.clear();
      expect(await undoHabitArchive(NAWYK, w.undo)).toEqual({ ok: true });
      expect(wersje(b)).toEqual([["2026-11-18", "daily"]]);
      expect(nawyk(b).show_on_today).toBe(true);
    },
  );

  it("limit Free przy „Cofnij” wraca jako limit, nawyk zostaje w archiwum", async () => {
    const b = zNawykami(0);
    const w = await zmien(true);
    b.bledy.add("limit:habit_schedules.delete");
    expect(await undoHabitArchive(NAWYK, w.undo)).toMatchObject({
      ok: false,
      limit: "habits",
    });
    expect(wersje(b)).toEqual([
      ["2026-10-01", "daily"],
      ["2026-11-18", "paused"],
    ]);
  });

  it("zły ładunek „Cofnij” i cudzy nawyk → odrzucone bez zapisu", async () => {
    const b = zNawykami(0, { wersje: [wersja(NAWYK, "2026-11-18")] });
    const przed = structuredClone(b.dane);
    const v = {
      validFrom: "2026-11-18",
      type: "daily" as const,
      weekdays: [] as number[],
      timesPerWeek: null as number | null,
    };
    const dobry = { day: "2026-11-18", schedules: [v], showOnToday: false };
    for (const zly of [
      null,
      { ...dobry, day: "2026-11-19" },
      { ...dobry, day: "2026-11-16" },
      { ...dobry, schedules: [{ ...v, validFrom: "2026-11-16" }] },
      { ...dobry, schedules: [v, v] },
      { ...dobry, schedules: [{ ...v, weekdays: [1] }] },
      { ...dobry, schedules: [{ ...v, type: "weekdays" }] },
      { ...dobry, schedules: [{ ...v, type: "paused", timesPerWeek: 2 }] },
      { ...dobry, schedules: [{ ...v, type: "times_per_week", timesPerWeek: 8 }] },
      // Nawyk zostałby bez harmonogramu do przywrócenia
      { ...dobry, schedules: [] },
      { ...dobry, schedules: [{ ...v, type: "paused" }] },
    ])
      expect((await undoHabitArchive(NAWYK, zly as never)).ok).toBe(false);
    expect(b.dane).toEqual(przed);
    nawyk(b).user_id = "u2";
    expect(await undoHabitArchive(NAWYK, dobry)).toEqual({
      ok: false,
      message: BRAK,
    });
  });

  it("błąd chowania z Dziś po przywróceniu: nawyk jest przywrócony, a „Cofnij” oddaje archiwum", async () => {
    const b = zNawykami(5, { wersje: zArchiwum() });
    b.bledy.add("habits.update");
    const w = await zmien(false, { fitToday: true });
    expect(w.hiddenFromToday).toBe(false);
    expect(wersje(b)).toEqual([...PIERWOTNE, ["2026-11-18", "daily"]]);
    expect(nawyk(b).show_on_today).toBe(true);
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    b.bledy.clear();
    expect(await undoHabitArchive(NAWYK, w.undo)).toEqual({ ok: true });
    expect(wersje(b)).toEqual(PIERWOTNE);
  });

  it("drugie „Przywróć” przy pełnej liście chowa z Dziś, ale nie obiecuje „Cofnij”", async () => {
    const b = zNawykami(5);
    expect(await zmien(false, { fitToday: true })).toEqual({ ok: true, hiddenFromToday: true });
    expect(nawyk(b).show_on_today).toBe(false);
  });
});
