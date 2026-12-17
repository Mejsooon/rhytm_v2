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
vi.mock("@/features/money/subscriptions", async (importOriginal) => ({ ...(await importOriginal<object>()), loadSubscriptions }));

vi.mock("@/features/learn/load-learn", () => ({ loadLearnCount }));
vi.mock("@/features/projects/load-projects", () => ({ loadProjectCount }));
vi.mock("@/features/food/load-food", () => ({ loadRecipeCount }));
vi.mock("@/features/travel/load-travel", () => ({ loadTripCount }));

import { loadSearchContext } from "./context-actions";

type Fake = ReturnType<typeof fakeTable>;
let tables: Record<string, Fake>;

const habit = (id: string, name: string) => ({ id, name, created_at: "2026-01-01T00:00:00Z" });
const daily = (habitId: string) => ({ id: `s-${habitId}`, habit_id: habitId, schedule_type: "daily", weekdays: [], times_per_week: null, valid_from: "2026-01-01" });
// Checks from yesterday back: a streak of n days
const checks = (habitId: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ habit_id: habitId, date: `2026-11-${String(25 - i).padStart(2, "0")}` }));

// Today: Thursday 2026-11-26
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
  from.mockImplementation((name: string) => tables[name]);
});

const LEARN = { title: "Nauka", meta: "moduł", href: "/nauka" };
const FOOD = { title: "Odżywianie", meta: "moduł", href: "/odzywianie" };
const TRAVEL = { title: "Podróże", meta: "moduł", href: "/podroze" };
const PROJECTS = { title: "Projekty", meta: "moduł", href: "/projekty" };

describe("loadSearchContext", () => {
  it("returns ok false without a signed-in user", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const result = await loadSearchContext();
    expect(result.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("habits by streak, longest first, 5 at most", async () => {
    const ids = ["h1", "h2", "h3", "h4", "h5", "h6"];
    tables.habits = fakeTable({ data: ids.map((id) => habit(id, `Nawyk ${id}`)) });
    tables.habit_schedules = fakeTable({ data: ids.map(daily) });
    tables.habit_checks = fakeTable({ pages: [ids.flatMap((id, i) => checks(id, i + 1))] });
    const result = await loadSearchContext();
    if (!result.ok) throw new Error(result.message);
    const habits = result.groups.find((g) => g.scope === "hab");
    expect(habits?.title).toBe("Nawyki");
    expect(habits?.items.map((i) => i.title)).toEqual(["Nawyk h6", "Nawyk h5", "Nawyk h4", "Nawyk h3", "Nawyk h2"]);
    expect(habits?.items[0]).toEqual({ title: "Nawyk h6", meta: "codziennie · seria 6 dni", href: "/nawyki/h6" });
    expect(tables.habit_checks.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("money: the monthly total and the nearest renewal", async () => {
    loadSubscriptions.mockResolvedValue({
      hidden: false,
      subs: [
        { name: "Netflix", active: true, price: 4300, cycle: "month", next: "2026-11-27", days: 1 },
        { name: "Strava", active: true, price: 24000, cycle: "year", next: "2027-02-10", days: 76 },
        { name: "Disney+", active: false, price: 3799, cycle: "month", next: "2026-11-26", days: 0 },
      ],
    });
    const result = await loadSearchContext();
    if (!result.ok) throw new Error(result.message);
    expect(result.groups.find((g) => g.scope === "mod")?.items).toEqual([
      { title: "Pieniądze", meta: "2 aktywne subskrypcje · 63,00 € / mies.", href: "/pieniadze" },
      { title: "Netflix", meta: "Subskrypcje · 43,00 € · odnowienie jutro", href: "/pieniadze/subskrypcje" },
      LEARN,
      PROJECTS,
      TRAVEL,
      FOOD,
    ]);
  });

  it("money without active subscriptions and before the first visit: only the module, without a total", async () => {
    const moduleGroup = [{ scope: "mod", title: "Moduły", items: [{ title: "Pieniądze", meta: "moduł", href: "/pieniadze" }, LEARN, PROJECTS, TRAVEL, FOOD] }];
    expect(await loadSearchContext()).toEqual({ ok: true, groups: moduleGroup });
    loadSubscriptions.mockResolvedValue({ hidden: false, subs: [{ name: "A", active: false, price: 100, cycle: "month", next: "2026-11-27", days: 1 }] });
    expect(await loadSearchContext()).toEqual({ ok: true, groups: moduleGroup });
  });

  it("a hidden module and a read error: no subscription item, the rest works", async () => {
    const withoutMoney = [{ scope: "mod", title: "Moduły", items: [LEARN, PROJECTS, TRAVEL, FOOD] }];
    loadSubscriptions.mockResolvedValue({ hidden: true, subs: [{ name: "A", active: true, price: 100, cycle: "month", next: "2026-11-27", days: 1 }] });
    expect(await loadSearchContext()).toEqual({ ok: true, groups: withoutMoney });
    loadSubscriptions.mockRejectedValue(new Error("x"));
    expect(await loadSearchContext()).toEqual({ ok: true, groups: withoutMoney });
  });

  it("learning: the number in progress next to the module, books being read and active courses; an error does not break the rest", async () => {
    loadLearnCount.mockResolvedValue(2);
    tables.learn_books = fakeTable({ data: [{ title: "Diuna", author: "Frank Herbert", status: "now" }] });
    tables.learn_courses = fakeTable({ data: [{ id: "c1", title: "Sieci", platform: "Udemy", status: "active" }] });
    const result = await loadSearchContext();
    if (!result.ok) throw new Error(result.message);
    expect(result.groups.find((g) => g.scope === "mod")?.items[1]).toEqual({ title: "Nauka", meta: "2 w toku", href: "/nauka" });
    expect(result.groups.find((g) => g.scope === "learn")).toEqual({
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
    expect(await loadSearchContext()).toMatchObject({ ok: true, groups: [{ items: [{ title: "Pieniądze" }, LEARN, PROJECTS, TRAVEL, FOOD] }] });
  });

  it("projects: the total next to the module, projects in progress and their nearest open tasks; an error does not break the rest", async () => {
    loadProjectCount.mockResolvedValue(3);
    tables.projects = fakeTable({ data: [{ id: "p1", title: "rhytm v3", project_areas: { name: "Własne" } }] });
    tables.project_tasks = fakeTable({ data: [{ id: "z1", title: "Makiety", projects: { id: "p1", title: "rhytm v3" } }] });
    const result = await loadSearchContext();
    if (!result.ok) throw new Error(result.message);
    expect(result.groups.find((g) => g.scope === "mod")?.items.at(-3)).toEqual({ title: "Projekty", meta: "3 projekty", href: "/projekty" });
    expect(result.groups.find((g) => g.scope === "proj")).toEqual({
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
    expect(await loadSearchContext()).toMatchObject({ ok: true, groups: [{ items: [{ title: "Pieniądze" }, LEARN, PROJECTS, TRAVEL, FOOD] }] });
    expect(log).toHaveBeenCalledTimes(3);
    log.mockRestore();
  });

  it("food: the number of recipes next to the module and three recipes, favorites first", async () => {
    loadRecipeCount.mockResolvedValue(6);
    tables.food_recipes = fakeTable({ data: [{ id: "r1", name: "Owsianka", meal: "br", time_min: 10 }] });
    const result = await loadSearchContext();
    if (!result.ok) throw new Error(result.message);
    expect(result.groups.find((g) => g.scope === "mod")?.items.at(-1)).toEqual({ title: "Odżywianie", meta: "6 przepisów", href: "/odzywianie" });
    expect(result.groups.find((g) => g.scope === "food")?.items).toEqual([{ title: "Owsianka", meta: "Śniadanie · 10 min", href: "/odzywianie/przepisy?przepis=r1" }]);
    expect(tables.food_recipes.order.mock.calls[0]).toEqual(["favorite", { ascending: false }]);
  });

  it("travel: the number of upcoming trips next to the module and the nearest trips; an error does not break the rest", async () => {
    loadTripCount.mockResolvedValue(1);
    tables.trips = fakeTable({ data: [{ id: "w1", title: "Lizbona", start_date: "2026-11-25", end_date: "2026-11-28" }] });
    const result = await loadSearchContext();
    if (!result.ok) throw new Error(result.message);
    expect(result.groups.find((g) => g.scope === "mod")?.items.at(-2)).toEqual({ title: "Podróże", meta: "1 nadchodzący", href: "/podroze" });
    expect(result.groups.find((g) => g.scope === "travel")?.items).toEqual([{ title: "Lizbona", meta: "25–28.11.2026 · trwa", href: "/podroze/w1" }]);
    expect(tables.trips.gte).toHaveBeenCalledWith("end_date", "2026-11-26");

    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    loadTripCount.mockRejectedValue(new Error("x"));
    tables.trips = fakeTable({ error: { message: "x" } });
    expect(await loadSearchContext()).toMatchObject({ ok: true, groups: [{ items: [{ title: "Pieniądze" }, LEARN, PROJECTS, TRAVEL, FOOD] }] });
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it("passwords and the former books and projects pages never reach the context", async () => {
    tables.pages = fakeTable({
      data: [
        { id: "p1", title: "Filmy", is_system: false, template_key: null, page_blocks: [{ page_rows: [{ count: 11 }] }] },
        { id: "p3", title: "Moje książki", is_system: false, template_key: "books", page_blocks: [{ page_rows: [{ count: 4 }] }] },
        { id: "p4", title: "Moje projekty", is_system: false, template_key: "projects", page_blocks: [{ page_rows: [{ count: 4 }] }] },
        // Even if the database returned the system passwords page, it must not be shown
        { id: "p2", title: "Hasła", is_system: true, template_key: "passwords", page_blocks: [{ page_rows: [{ count: 3 }] }] },
      ],
    });
    const result = await loadSearchContext();
    if (!result.ok) throw new Error(result.message);
    expect(tables.pages.eq).toHaveBeenCalledWith("is_system", false);
    expect(result.groups.find((g) => g.scope === "mod")?.items).toEqual([
      { title: "Pieniądze", meta: "moduł", href: "/pieniadze" },
      LEARN,
      PROJECTS,
      TRAVEL,
      FOOD,
    ]);
    expect(result.groups.find((g) => g.scope === "page")).toEqual({ scope: "page", title: "Strony", items: [{ title: "Filmy", meta: "11 pozycji", href: "/strony/p1" }] });
    expect(JSON.stringify(result)).not.toContain("Hasła");
  });
});
