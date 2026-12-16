import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, loadCalendar, loadCalendarProfile, loadSubscriptions, loadLearnCount, loadProjectCount, loadRecipeCount, loadTripCount } = vi.hoisted(() => ({
  loadTripCount: vi.fn(),
  loadRecipeCount: vi.fn(),
  loadProjectCount: vi.fn(),
  loadLearnCount: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  loadCalendar: vi.fn(),
  loadCalendarProfile: vi.fn(),
  loadSubscriptions: vi.fn(),
}));

vi.mock("@/features/modules/load-modules", () => ({ loadModules: async () => ["pieniadze", "nauka", "projekty", "podroze", "odzywianie"] }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from }),
}));
vi.mock("@/features/calendar/load-calendar", () => ({ loadCalendar, loadCalendarProfile, minutesNow: () => 600 }));
vi.mock("@/features/money/subscriptions", async (oryginal) => ({ ...(await oryginal<object>()), loadSubscriptions }));

vi.mock("@/features/learn/load-learn", () => ({ loadLearnCount }));
vi.mock("@/features/projects/load-projects", () => ({ loadProjectCount }));
vi.mock("@/features/food/load-food", () => ({ loadRecipeCount }));
vi.mock("@/features/travel/load-travel", () => ({ loadTripCount }));

import { loadSearchContext } from "./context-actions";

type Fake = ReturnType<typeof fakeTable>;
let tables: Record<string, Fake>;

const nawyk = (id: string, name: string) => ({ id, name, created_at: "2026-01-01T00:00:00Z" });
const codziennie = (habitId: string) => ({ id: `s-${habitId}`, habit_id: habitId, schedule_type: "daily", weekdays: [], times_per_week: null, valid_from: "2026-01-01" });
// Odhaczenia od wczoraj wstecz: seria = n dni
const odhaczenia = (habitId: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ habit_id: habitId, date: `2026-11-${String(25 - i).padStart(2, "0")}` }));

// Dziś: czwartek 2026-11-26
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-26T10:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  loadCalendarProfile.mockResolvedValue({ timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", currency: "€" });
  loadCalendar.mockResolvedValue({ blocks: [], exceptions: [], tasks: [], categories: [], sport: [], profile: {} });
  loadSubscriptions.mockResolvedValue(null);
  loadLearnCount.mockResolvedValue(0);
  loadProjectCount.mockResolvedValue(0);
  loadRecipeCount.mockResolvedValue(0);
  loadTripCount.mockResolvedValue(0);
  tables = {
    habits: fakeTable({ data: [] }),
    habit_schedules: fakeTable({ data: [] }),
    habit_checks: fakeTable({ data: [] }),
    workout_templates: fakeTable({ data: [] }),
    pages: fakeTable({ data: [] }),
    learn_books: fakeTable({ data: [] }),
    learn_courses: fakeTable({ data: [] }),
    projects: fakeTable({ data: [] }),
    project_tasks: fakeTable({ data: [] }),
    food_recipes: fakeTable({ data: [] }),
    trips: fakeTable({ data: [] }),
  };
  from.mockImplementation((nazwa: string) => tables[nazwa]);
});

const NAUKA = { title: "Nauka", meta: "moduł", href: "/nauka" };
const ODZYWIANIE = { title: "Odżywianie", meta: "moduł", href: "/odzywianie" };
const PODROZE = { title: "Podróże", meta: "moduł", href: "/podroze" };
const PROJEKTY = { title: "Projekty", meta: "moduł", href: "/projekty" };

describe("loadSearchContext", () => {
  it("bez zalogowania: ok false", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const wynik = await loadSearchContext();
    expect(wynik.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("nawyki malejąco po serii, maks. 5", async () => {
    const ids = ["h1", "h2", "h3", "h4", "h5", "h6"];
    tables.habits = fakeTable({ data: ids.map((id) => nawyk(id, `Nawyk ${id}`)) });
    tables.habit_schedules = fakeTable({ data: ids.map(codziennie) });
    tables.habit_checks = fakeTable({ pages: [ids.flatMap((id, i) => odhaczenia(id, i + 1))] });
    const wynik = await loadSearchContext();
    if (!wynik.ok) throw new Error(wynik.message);
    const nawyki = wynik.groups.find((g) => g.scope === "hab");
    expect(nawyki?.title).toBe("Nawyki");
    expect(nawyki?.items.map((i) => i.title)).toEqual(["Nawyk h6", "Nawyk h5", "Nawyk h4", "Nawyk h3", "Nawyk h2"]);
    expect(nawyki?.items[0]).toEqual({ title: "Nawyk h6", meta: "codziennie · seria 6 dni", href: "/nawyki/h6" });
    expect(tables.habit_checks.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("Pieniądze: suma miesięczna i najbliższe odnowienie", async () => {
    loadSubscriptions.mockResolvedValue({
      hidden: false,
      subs: [
        { name: "Netflix", active: true, price: 4300, cycle: "month", next: "2026-11-27", days: 1 },
        { name: "Strava", active: true, price: 24000, cycle: "year", next: "2027-02-10", days: 76 },
        { name: "Disney+", active: false, price: 3799, cycle: "month", next: "2026-11-26", days: 0 },
      ],
    });
    const wynik = await loadSearchContext();
    if (!wynik.ok) throw new Error(wynik.message);
    expect(wynik.groups.find((g) => g.scope === "mod")?.items).toEqual([
      { title: "Pieniądze", meta: "2 aktywne subskrypcje · 63,00 € / mies.", href: "/pieniadze" },
      { title: "Netflix", meta: "Subskrypcje · 43,00 € · odnowienie jutro", href: "/pieniadze/subskrypcje" },
      NAUKA,
      PROJEKTY,
      PODROZE,
      ODZYWIANIE,
    ]);
  });

  it("Pieniądze bez aktywnych subskrypcji i przed pierwszym wejściem: sam moduł, bez sumy", async () => {
    const modul = [{ scope: "mod", title: "Moduły", items: [{ title: "Pieniądze", meta: "moduł", href: "/pieniadze" }, NAUKA, PROJEKTY, PODROZE, ODZYWIANIE] }];
    expect(await loadSearchContext()).toEqual({ ok: true, groups: modul });
    loadSubscriptions.mockResolvedValue({ hidden: false, subs: [{ name: "A", active: false, price: 100, cycle: "month", next: "2026-11-27", days: 1 }] });
    expect(await loadSearchContext()).toEqual({ ok: true, groups: modul });
  });

  it("ukryty moduł i błąd odczytu: bez pozycji Subskrypcji, reszta działa", async () => {
    const bezPieniedzy = [{ scope: "mod", title: "Moduły", items: [NAUKA, PROJEKTY, PODROZE, ODZYWIANIE] }];
    loadSubscriptions.mockResolvedValue({ hidden: true, subs: [{ name: "A", active: true, price: 100, cycle: "month", next: "2026-11-27", days: 1 }] });
    expect(await loadSearchContext()).toEqual({ ok: true, groups: bezPieniedzy });
    loadSubscriptions.mockRejectedValue(new Error("x"));
    expect(await loadSearchContext()).toEqual({ ok: true, groups: bezPieniedzy });
  });

  it("Nauka: liczba w toku przy module oraz czytane książki i kursy w trakcie; błąd nie psuje reszty", async () => {
    loadLearnCount.mockResolvedValue(2);
    tables.learn_books = fakeTable({ data: [{ title: "Diuna", author: "Frank Herbert", status: "now" }] });
    tables.learn_courses = fakeTable({ data: [{ id: "c1", title: "Sieci", platform: "Udemy", status: "active" }] });
    const wynik = await loadSearchContext();
    if (!wynik.ok) throw new Error(wynik.message);
    expect(wynik.groups.find((g) => g.scope === "mod")?.items[1]).toEqual({ title: "Nauka", meta: "2 w toku", href: "/nauka" });
    expect(wynik.groups.find((g) => g.scope === "learn")).toEqual({
      scope: "learn",
      title: "Nauka",
      items: [
        { title: "Diuna", meta: "Frank Herbert · Czytam", href: "/nauka" },
        { title: "Sieci", meta: "Udemy · W trakcie", href: "/nauka/kursy?kurs=c1" },
      ],
    });
    loadLearnCount.mockRejectedValue(new Error("x"));
    tables.learn_books = fakeTable({ error: { message: "x" } });
    tables.learn_courses = fakeTable({ error: { message: "x" } });
    expect(await loadSearchContext()).toMatchObject({ ok: true, groups: [{ items: [{ title: "Pieniądze" }, NAUKA, PROJEKTY, PODROZE, ODZYWIANIE] }] });
  });

  it("Projekty: liczba wszystkich przy module oraz projekty w toku i ich najbliższe otwarte zadania; błąd nie psuje reszty", async () => {
    loadProjectCount.mockResolvedValue(3);
    tables.projects = fakeTable({ data: [{ id: "p1", title: "rhytm v3", project_areas: { name: "Własne" } }] });
    tables.project_tasks = fakeTable({ data: [{ id: "z1", title: "Makiety", projects: { id: "p1", title: "rhytm v3" } }] });
    const wynik = await loadSearchContext();
    if (!wynik.ok) throw new Error(wynik.message);
    expect(wynik.groups.find((g) => g.scope === "mod")?.items.at(-3)).toEqual({ title: "Projekty", meta: "3 projekty", href: "/projekty" });
    expect(wynik.groups.find((g) => g.scope === "proj")).toEqual({
      scope: "proj",
      title: "Projekty",
      items: [
        { title: "rhytm v3", meta: "Własne · W toku", href: "/projekty/p1" },
        { title: "Makiety", meta: "zadanie · rhytm v3", href: "/projekty/p1?zadanie=z1" },
      ],
    });
    expect(tables.project_tasks.neq).toHaveBeenCalledWith("status", "done");
    expect(tables.project_tasks.is.mock.calls).toEqual(expect.arrayContaining([["deleted_at", null], ["projects.deleted_at", null]]));
    expect(tables.project_tasks.eq).toHaveBeenCalledWith("projects.status", "wip");

    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    loadProjectCount.mockRejectedValue(new Error("x"));
    tables.projects = fakeTable({ error: { message: "x" } });
    tables.project_tasks = fakeTable({ error: { message: "x" } });
    expect(await loadSearchContext()).toMatchObject({ ok: true, groups: [{ items: [{ title: "Pieniądze" }, NAUKA, PROJEKTY, PODROZE, ODZYWIANIE] }] });
    expect(log).toHaveBeenCalledTimes(3);
    log.mockRestore();
  });

  it("Odżywianie: liczba przepisów przy module i trzy przepisy, ulubione najpierw", async () => {
    loadRecipeCount.mockResolvedValue(6);
    tables.food_recipes = fakeTable({ data: [{ id: "r1", name: "Owsianka", meal: "br", time_min: 10 }] });
    const wynik = await loadSearchContext();
    if (!wynik.ok) throw new Error(wynik.message);
    expect(wynik.groups.find((g) => g.scope === "mod")?.items.at(-1)).toEqual({ title: "Odżywianie", meta: "6 przepisów", href: "/odzywianie" });
    expect(wynik.groups.find((g) => g.scope === "food")?.items).toEqual([{ title: "Owsianka", meta: "Śniadanie · 10 min", href: "/odzywianie/przepisy?przepis=r1" }]);
    expect(tables.food_recipes.order.mock.calls[0]).toEqual(["favorite", { ascending: false }]);
  });

  it("Podróże: liczba nadchodzących przy module i najbliższe wyjazdy; błąd nie psuje reszty", async () => {
    loadTripCount.mockResolvedValue(1);
    tables.trips = fakeTable({ data: [{ id: "w1", title: "Lizbona", start_date: "2026-11-25", end_date: "2026-11-28" }] });
    const wynik = await loadSearchContext();
    if (!wynik.ok) throw new Error(wynik.message);
    expect(wynik.groups.find((g) => g.scope === "mod")?.items.at(-2)).toEqual({ title: "Podróże", meta: "1 nadchodzący", href: "/podroze" });
    expect(wynik.groups.find((g) => g.scope === "travel")?.items).toEqual([{ title: "Lizbona", meta: "25–28.11.2026 · trwa", href: "/podroze/w1" }]);
    expect(tables.trips.gte).toHaveBeenCalledWith("end_date", "2026-11-26");

    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    loadTripCount.mockRejectedValue(new Error("x"));
    tables.trips = fakeTable({ error: { message: "x" } });
    expect(await loadSearchContext()).toMatchObject({ ok: true, groups: [{ items: [{ title: "Pieniądze" }, NAUKA, PROJEKTY, PODROZE, ODZYWIANIE] }] });
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it("hasła i dawne strony Książek i Projektów nie trafiają do kontekstu", async () => {
    tables.pages = fakeTable({
      data: [
        { id: "p1", title: "Filmy", is_system: false, template_key: null, page_blocks: [{ page_rows: [{ count: 11 }] }] },
        { id: "p3", title: "Moje książki", is_system: false, template_key: "books", page_blocks: [{ page_rows: [{ count: 4 }] }] },
        { id: "p4", title: "Moje projekty", is_system: false, template_key: "projects", page_blocks: [{ page_rows: [{ count: 4 }] }] },
        // Gdyby baza zwróciła stronę systemową Hasła, i tak jej nie pokazujemy
        { id: "p2", title: "Hasła", is_system: true, template_key: "passwords", page_blocks: [{ page_rows: [{ count: 3 }] }] },
      ],
    });
    const wynik = await loadSearchContext();
    if (!wynik.ok) throw new Error(wynik.message);
    expect(tables.pages.eq).toHaveBeenCalledWith("is_system", false);
    expect(wynik.groups.find((g) => g.scope === "mod")?.items).toEqual([
      { title: "Pieniądze", meta: "moduł", href: "/pieniadze" },
      NAUKA,
      PROJEKTY,
      PODROZE,
      ODZYWIANIE,
    ]);
    expect(wynik.groups.find((g) => g.scope === "page")).toEqual({ scope: "page", title: "Strony", items: [{ title: "Filmy", meta: "11 pozycji", href: "/strony/p1" }] });
    expect(JSON.stringify(wynik)).not.toContain("Hasła");
  });
});
