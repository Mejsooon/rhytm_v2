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
vi.mock("@/features/calendar/load-calendar", async (oryginal) => ({ ...(await oryginal<object>()), loadCalendar }));
vi.mock("@/features/calendar/occurrences", () => ({ expandOccurrences }));
vi.mock("@/features/money/subscriptions", async (oryginal) => ({ ...(await oryginal<object>()), loadSubscriptions }));

vi.mock("@/features/learn/load-learn", () => ({ loadLearnCount }));
vi.mock("@/features/projects/load-projects", () => ({ loadProjectCount }));
vi.mock("@/features/food/load-food", () => ({ loadRecipeCount }));
vi.mock("@/features/travel/load-travel", () => ({ loadTripCount }));

import { loadSidebar } from "./load-sidebar";

// 2026-12-03 12:00 UTC (czwartek)
const TERAZ = new Date("2026-12-03T12:00:00Z");

function nawyk(id: string, name: string, reszta: Record<string, unknown> = {}) {
  return {
    id,
    name,
    remind_at: null,
    show_on_today: true,
    created_at: "2026-11-01T00:00:00Z",
    goal_qty: null,
    goal_unit: null,
    pinned: false,
    ...reszta,
  };
}

function wersja(habitId: string, type: string, validFrom = "2026-11-01") {
  return { habit_id: habitId, valid_from: validFrom, schedule_type: type, weekdays: [], times_per_week: type === "times_per_week" ? 3 : null };
}

function baza(tabele: Record<string, ReturnType<typeof fakeTable>>) {
  const pusta = fakeTable({ data: [], single: null });
  return { from: vi.fn((t: string) => tabele[t] ?? pusta) };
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

  it("nowe konto: bez liczników i bez przypiętych nawyków (zera ukryte)", async () => {
    const wynik = await loadSidebar(baza({}) as never, "u1", TERAZ);
    expect(wynik).toEqual({ counts: {}, pinned: [], habits: [], today: "2026-12-03" });
  });

  it("„dziś” i tydzień liczy w strefie profilu", async () => {
    // Kiritimati to UTC+14: 3.12 12:00 UTC to już 4.12; tydzień od poniedziałku do niedzieli 6.12
    const profil = fakeTable({ single: { timezone: "Pacific/Kiritimati", week_start: "mon", clock: "24" } });
    const odhaczenia = fakeTable({ data: [] });
    await loadSidebar(baza({ profiles: profil, habit_checks: odhaczenia }) as never, "u1", TERAZ);
    expect(loadCalendar).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      { from: "2026-12-04", to: "2026-12-06" },
      { timezone: "Pacific/Kiritimati", weekStart: "mon", clock: "24", currency: "zł" },
      "2026-12-04",
      { wszystkieTreningi: true },
    );
    // 4.12.2026 to piątek: odhaczenia czytamy od poniedziałku (X/tydz. liczy cały tydzień)
    expect(odhaczenia.gte).toHaveBeenCalledWith("date", "2026-11-30");
    expect(odhaczenia.lte).toHaveBeenCalledWith("date", "2026-12-04");
  });

  it("Kalendarz = wystąpienia dziś, Sport = nieukończone treningi do końca tygodnia", async () => {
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
    const { counts } = await loadSidebar(baza({}) as never, "u1", TERAZ);
    expect(expandOccurrences).toHaveBeenCalledWith([], [], "2026-12-03", "2026-12-03");
    expect(counts.kalendarz).toBe(3);
    expect(counts.sport).toBe(2);
  });

  it("licznik Sportu w pasku nie liczy niezrobionych", async () => {
    const trening = (date: string, startMin: number, reszta: Record<string, unknown> = {}) => ({
      date,
      startMin,
      durationMin: 60,
      planned: true,
      ...reszta,
    });
    loadCalendar.mockResolvedValue({
      blocks: [],
      exceptions: [],
      sport: [
        trening("2026-12-03", 18 * 60), // zaplanowany
        trening("2026-12-03", 6 * 60, { skippedAt: "2026-12-03T10:00:00Z" }), // pominięty dziś
        trening("2026-12-02", 18 * 60), // wczoraj, niezrobiony
        trening("2026-12-05", 18 * 60, { skippedAt: "2026-12-03T10:00:00Z" }),
      ],
    });
    const { counts } = await loadSidebar(baza({}) as never, "u1", TERAZ);
    expect(counts.sport).toBe(1);
  });

  it("Nawyki = zrobione/należne dziś; nawyk z archiwum się nie liczy", async () => {
    const { counts } = await loadSidebar(
      baza({
        habits: fakeTable({ data: [nawyk("a", "Woda"), nawyk("b", "Czytanie"), nawyk("c", "Stary")] }),
        habit_schedules: fakeTable({
          data: [wersja("a", "daily"), wersja("b", "daily"), wersja("c", "daily"), wersja("c", "paused", "2026-11-20")],
        }),
        habit_checks: fakeTable({ data: [{ habit_id: "a", date: "2026-12-03" }] }),
      }) as never,
      "u1",
      TERAZ,
    );
    expect(counts.nawyki).toBe("1/2");
  });

  it("Nawyki: X/tydz. z niespełnionym celem należy do dzisiejszych, ze spełnionym nie", async () => {
    const wersjaTydzien = (id: string) => ({ ...wersja(id, "times_per_week"), times_per_week: 1 });
    const wczytaj = (odhaczenia: { habit_id: string; date: string }[]) =>
      loadSidebar(
        baza({
          habits: fakeTable({ data: [nawyk("a", "Woda"), nawyk("x", "Siłownia")] }),
          habit_schedules: fakeTable({ data: [wersja("a", "daily"), wersjaTydzien("x")] }),
          habit_checks: fakeTable({ data: odhaczenia }),
        }) as never,
        "u1",
        TERAZ,
      );
    expect((await wczytaj([{ habit_id: "a", date: "2026-12-03" }])).counts.nawyki).toBe("1/2");
    expect((await wczytaj([{ habit_id: "x", date: "2026-12-01" }])).counts.nawyki).toBe("0/1");
  });

  it("przypięty nawyk: seria z odhaczeń sprzed miesiąca", async () => {
    // odhaczenia od 40 dni wstecz do wczoraj (2.12), dziś (3.12) jeszcze nie
    const odhaczenia = Array.from({ length: 40 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 11, 2 - i));
      return { habit_id: "a", date: d.toISOString().slice(0, 10) };
    });
    const habit_checks = fakeTable({ data: odhaczenia });
    const { pinned } = await loadSidebar(
      baza({
        habits: fakeTable({ data: [nawyk("a", "Woda 2 l", { pinned: true }), nawyk("c", "Nieprzypięty")] }),
        habit_schedules: fakeTable({ data: [wersja("a", "daily", "2026-01-01"), wersja("c", "daily", "2026-01-01")] }),
        habit_checks,
      }) as never,
      "u1",
      TERAZ,
    );
    expect(pinned).toEqual([{ id: "a", name: "Woda 2 l", streak: 40, doneToday: false, scheduledToday: true }]);
    expect(habit_checks.in).toHaveBeenCalledWith("habit_id", ["a"]);
    expect(habit_checks.gte).toHaveBeenCalledWith("date", "2025-12-02");
  });

  it("historia przypiętych czytana stronami: ponad 1000 wierszy wszystkie wliczone", async () => {
    // 3 nawyki × 366 dni = 1098 wierszy: pełna pierwsza strona (1000) i reszta na drugiej
    const wiersze = ["a", "b", "c"].flatMap((id) =>
      Array.from({ length: 366 }, (_, i) => ({
        habit_id: id,
        date: new Date(Date.UTC(2026, 11, 3 - i)).toISOString().slice(0, 10),
      })),
    );
    const habit_checks = fakeTable({ data: [], pages: [wiersze.slice(0, 1000), wiersze.slice(1000)] });
    const { pinned } = await loadSidebar(
      baza({
        habits: fakeTable({
          data: [nawyk("a", "A", { pinned: true }), nawyk("b", "B", { pinned: true }), nawyk("c", "C", { pinned: true })],
        }),
        habit_schedules: fakeTable({
          data: ["a", "b", "c"].map((id) => wersja(id, "daily", "2025-01-01")),
        }),
        habit_checks,
      }) as never,
      "u1",
      TERAZ,
    );
    // nawyk „c” leży w całości na drugiej stronie (wiersze 732–1097)
    expect(pinned.map((p) => p.streak)).toEqual([366, 366, 366]);
    expect(habit_checks.range).toHaveBeenCalledWith(1000, 1999);
  });

  it("nawyk spoza planu na dziś ma scheduledToday: false", async () => {
    // 3.12.2026 to czwartek; nawyk tylko w weekendy (6, 7)
    const { pinned } = await loadSidebar(
      baza({
        habits: fakeTable({ data: [nawyk("a", "Długi spacer", { pinned: true })] }),
        habit_schedules: fakeTable({
          data: [{ habit_id: "a", valid_from: "2026-11-01", schedule_type: "weekdays", weekdays: [6, 7], times_per_week: null }],
        }),
      }) as never,
      "u1",
      TERAZ,
    );
    expect(pinned).toHaveLength(1);
    expect(pinned[0].scheduledToday).toBe(false);
  });

  it("bez przypiętych, z aktywnymi nawykami: pinned [] i hasHabits true", async () => {
    const { pinned, habits } = await loadSidebar(
      baza({
        habits: fakeTable({ data: [nawyk("a", "Woda")] }),
        habit_schedules: fakeTable({ data: [wersja("a", "daily")] }),
      }) as never,
      "u1",
      TERAZ,
    );
    expect(pinned).toEqual([]);
    expect(habits).toEqual([{ id: "a", name: "Woda", pinned: false, doneToday: false, scheduledToday: true }]);
  });

  it("Pieniądze = aktywne subskrypcje (także bez ceny), Hasła = liczba wpisów ze strony systemowej", async () => {
    loadSubscriptions.mockResolvedValue({
      subs: [
        { active: true, price: 4300, cycle: "month", next: null },
        { active: false, price: 100, cycle: "month", next: null },
        { active: true, price: null, cycle: "month", next: null },
      ],
    });
    const hasla = fakeTable({ data: [{ page_blocks: [{ page_rows: [{ count: 3 }] }] }] });
    const { counts } = await loadSidebar(baza({ pages: hasla }) as never, "u1", TERAZ);
    expect(loadSubscriptions).toHaveBeenCalledWith(expect.anything(), "u1", "2026-12-03", "Europe/Warsaw");
    expect(hasla.eq).toHaveBeenCalledWith("template_key", "passwords");
    expect(hasla.eq).toHaveBeenCalledWith("is_system", true);
    expect(hasla.is).toHaveBeenCalledWith("page_blocks.page_rows.deleted_at", null);
    expect(counts).toEqual({ pieniadze: 2, hasla: 3 });
  });

  it("Nauka = książki i kursy w toku", async () => {
    loadLearnCount.mockResolvedValue(5);
    expect((await loadSidebar(baza({}) as never, "u1", TERAZ)).counts).toEqual({ nauka: 5 });
  });

  it("Projekty = wszystkie żywe projekty", async () => {
    loadProjectCount.mockResolvedValue(8);
    expect((await loadSidebar(baza({}) as never, "u1", TERAZ)).counts).toEqual({ projekty: 8 });
  });

  it("Odżywianie = wszystkie żywe przepisy", async () => {
    loadRecipeCount.mockResolvedValue(6);
    expect((await loadSidebar(baza({}) as never, "u1", TERAZ)).counts).toEqual({ odzywianie: 6 });
  });

  it("Podróże = wyjazdy, które kończą się dziś (w strefie profilu) albo później", async () => {
    loadTripCount.mockResolvedValue(2);
    const profil = fakeTable({ single: { timezone: "Pacific/Kiritimati", week_start: "mon", clock: "24" } });
    expect((await loadSidebar(baza({ profiles: profil }) as never, "u1", TERAZ)).counts).toEqual({ podroze: 2 });
    expect(loadTripCount).toHaveBeenCalledWith(expect.anything(), "u1", "2026-12-04");
  });

  it("błąd odczytu chowa tylko swój licznik", async () => {
    loadCalendar.mockRejectedValue(new Error("x"));
    loadSubscriptions.mockRejectedValue(new Error("x"));
    loadLearnCount.mockRejectedValue(new Error("x"));
    loadProjectCount.mockRejectedValue(new Error("x"));
    loadRecipeCount.mockRejectedValue(new Error("x"));
    loadTripCount.mockRejectedValue(new Error("x"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { counts, pinned, habits } = await loadSidebar(
      baza({
        habits: fakeTable({ error: { message: "x" } }),
        pages: fakeTable({ data: [{ page_blocks: [{ page_rows: [{ count: 1 }] }] }] }),
      }) as never,
      "u1",
      TERAZ,
    );
    expect(counts).toEqual({ hasla: 1 });
    expect(pinned).toEqual([]);
    // błąd odczytu to nie „brak nawyków”
    expect(habits).toBeNull();
    expect(log).toHaveBeenCalledTimes(3);
    log.mockRestore();
  });
});
