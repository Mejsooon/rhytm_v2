import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, loadLearnCount, loadProjectCount, loadRecipeCount, loadTripCount } = vi.hoisted(() => ({ loadTripCount: vi.fn(), loadRecipeCount: vi.fn(), getUser: vi.fn(), from: vi.fn(), loadLearnCount: vi.fn(), loadProjectCount: vi.fn() }));

vi.mock("@/features/modules/load-modules", () => ({ loadModules: async () => ["pieniadze", "nauka", "projekty", "podroze", "odzywianie"] }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from }),
}));
vi.mock("@/features/learn/load-learn", () => ({ loadLearnCount }));
vi.mock("@/features/projects/load-projects", () => ({ loadProjectCount }));
vi.mock("@/features/food/load-food", () => ({ loadRecipeCount }));
vi.mock("@/features/travel/load-travel", () => ({ loadTripCount }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { searchAll } from "./actions";

const PAGE = "a1000000-0000-4000-8000-000000000001";
const SYSTEM_PAGE = "a1000000-0000-4000-8000-000000000002";
const TABLE_BLOCK = "a2000000-0000-4000-8000-000000000001";
const SYSTEM_BLOCK = "a2000000-0000-4000-8000-000000000002";
const FIELD = "a3000000-0000-4000-8000-000000000001";
const SYSTEM_FIELD = "a3000000-0000-4000-8000-000000000002";
const HABIT = "a5000000-0000-4000-8000-000000000001";

type Fake = ReturnType<typeof fakeTable>;
let tables: Record<string, Fake>;

// Today: Thursday 2026-11-26, 10:00 UTC
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-26T10:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  loadLearnCount.mockResolvedValue(0);
  loadProjectCount.mockResolvedValue(0);
  loadRecipeCount.mockResolvedValue(0);
  loadTripCount.mockResolvedValue(0);
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw", week_start: "mon", clock: "24" } }),
    pages: fakeTable({ data: [] }),
    page_fields: fakeTable({ data: [] }),
    page_rows: fakeTable({ data: [] }),
    blocks: fakeTable({ data: [] }),
    habits: fakeTable({ data: [] }),
    habit_checks: fakeTable({ data: [] }),
    sport_sessions: fakeTable({ data: [] }),
    workout_templates: fakeTable({ data: [] }),
    exercises: fakeTable({ data: [] }),
    learn_books: fakeTable({ data: [] }),
    learn_courses: fakeTable({ data: [] }),
    projects: fakeTable({ data: [] }),
    project_tasks: fakeTable({ data: [] }),
    food_recipes: fakeTable({ data: [] }),
    trips: fakeTable({ data: [] }),
    trip_points: fakeTable({ data: [] }),
    trip_bookings: fakeTable({ data: [] }),
  };
  from.mockImplementation((name: string) => tables[name]);
});

describe("searchAll", () => {
  it("a query shorter than 2 characters gives an empty result without requests", async () => {
    expect(await searchAll(" a ")).toEqual({ ok: true, groups: [] });
    expect(from).not.toHaveBeenCalled();
  });

  it("finds Rozmowy only on an account with the assistant", async () => {
    expect(await searchAll("rozm")).toEqual({ ok: true, groups: [] });
    tables.profiles = fakeTable({ single: { assistant_enabled: true } });
    expect(await searchAll("rozm")).toEqual({ ok: true, groups: [{ title: "Moduły", items: [{ title: "Rozmowy", meta: "asystent", href: "/rozmowy" }] }] });
  });

  it("a query that is too long is an error without requests", async () => {
    const result = await searchAll("a".repeat(81));
    expect(result.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("redirects to the sign-in page without a session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(searchAll("mat")).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("escapes %, _ and \\ in the ilike pattern", async () => {
    await searchAll("50%_a\\b");
    expect(tables.pages.ilike).toHaveBeenCalledWith("title", "%50\\%\\_a\\\\b%");
    expect(tables.blocks.ilike).toHaveBeenCalledWith("title", "%50\\%\\_a\\\\b%");
    expect(tables.habits.ilike).toHaveBeenCalledWith("name", "%50\\%\\_a\\\\b%");
    expect(tables.sport_sessions.ilike).toHaveBeenCalledWith("title", "%50\\%\\_a\\\\b%");
  });

  it("every request has user_id and a limit of 5", async () => {
    tables.page_fields = fakeTable({
      data: [
        {
          id: FIELD,
          block_id: TABLE_BLOCK,
          page_blocks: { id: TABLE_BLOCK, page_id: PAGE, pages: { id: PAGE, title: "Books", is_system: false } },
        },
      ],
    });
    tables.habits = fakeTable({ data: [{ id: HABIT, name: "Czytanie", habit_schedules: [] }] });
    await searchAll("czy");
    for (const name of ["profiles", "pages", "page_fields", "page_rows", "blocks", "habits", "habit_checks", "sport_sessions", "learn_books", "learn_courses", "projects", "project_tasks", "food_recipes", "trips", "trip_points", "trip_bookings"]) {
      expect(tables[name].eq, name).toHaveBeenCalledWith("user_id", "u1");
    }
    for (const name of ["pages", "blocks", "habits", "sport_sessions", "page_rows", "learn_books", "learn_courses", "projects", "project_tasks", "food_recipes", "trips", "trip_points", "trip_bookings"]) {
      expect(tables[name].limit, name).toHaveBeenCalledWith(5);
    }
  });

  it("never searches the secret field or the passwords module", async () => {
    tables.page_fields = fakeTable({
      data: [
        {
          id: FIELD,
          block_id: TABLE_BLOCK,
          page_blocks: { id: TABLE_BLOCK, page_id: PAGE, pages: { id: PAGE, title: "Books", is_system: false } },
        },
        // Even if the database returned a field of a system page, it must not reach the row query
        {
          id: SYSTEM_FIELD,
          block_id: SYSTEM_BLOCK,
          page_blocks: { id: SYSTEM_BLOCK, page_id: SYSTEM_PAGE, pages: { id: SYSTEM_PAGE, title: "Hasła", is_system: true, template_key: "passwords" } },
        },
      ],
    });
    await searchAll("git");
    expect(tables.page_fields.neq).toHaveBeenCalledWith("type", "secret");
    expect(tables.page_rows.in).toHaveBeenCalledWith("block_id", [TABLE_BLOCK]);
    const filter = tables.page_rows.or.mock.calls[0][0] as string;
    expect(filter).toContain(FIELD);
    expect(filter).not.toContain(SYSTEM_FIELD);
    // The secret column takes part in no query
    expect(tables.page_rows.select).toHaveBeenCalledWith(`id,block_id,t0:values->>${FIELD}`);
  });

  it("money module: found by its name and by the former subscriptions page, always as one entry", async () => {
    const moduleGroup = { title: "Moduły", items: [{ title: "Pieniądze", meta: "moduł", href: "/pieniadze" }] };
    for (const query of ["Pieni", "pieniadze", "PIENIĄDZE"]) expect([query, await searchAll(query)]).toEqual([query, { ok: true, groups: [moduleGroup] }]);
    tables.pages = fakeTable({ data: [{ id: SYSTEM_PAGE, title: "Subskrypcje", is_system: true, hidden: false, template_key: "subscriptions", page_blocks: [] }] });
    expect(await searchAll("subskr")).toEqual({ ok: true, groups: [moduleGroup] });
  });

  it("a hidden money module is not found by name", async () => {
    tables.page_fields = fakeTable({
      data: [{ id: FIELD, block_id: TABLE_BLOCK, page_blocks: { id: TABLE_BLOCK, page_id: SYSTEM_PAGE, pages: { id: SYSTEM_PAGE, title: "Subskrypcje", is_system: true, hidden: true, template_key: "subscriptions" } } }],
    });
    expect(await searchAll("pieniądze")).toEqual({ ok: true, groups: [] });
  });

  it("learning: the module under every name with the number in progress; a counter error hides only the number", async () => {
    const moduleGroup = (meta: string) => ({ ok: true, groups: [{ title: "Moduły", items: [{ title: "Nauka", meta, href: "/nauka" }] }] });
    loadLearnCount.mockResolvedValue(5);
    for (const query of ["nauk", "Książki", "kursy"]) expect([query, await searchAll(query)]).toEqual([query, moduleGroup("5 w toku")]);
    loadLearnCount.mockRejectedValue(new Error("x"));
    expect(await searchAll("nauka")).toEqual(moduleGroup("moduł"));
  });

  it("learning: books by title and author, courses with a link to the panel; no deleted ones", async () => {
    tables.learn_books = fakeTable({ data: [{ title: "Diuna", author: "Frank Herbert", status: "now" }, { title: "Bez autora", author: "", status: "want" }] });
    tables.learn_courses = fakeTable({ data: [{ id: "c1", title: "Sieci", platform: "Udemy", status: "active" }] });
    expect(await searchAll('a,"b')).toEqual({
      ok: true,
      groups: [
        {
          title: "Nauka",
          items: [
            { title: "Diuna", meta: "Frank Herbert · Czytam", href: "/nauka" },
            { title: "Bez autora", meta: "Do przeczytania", href: "/nauka" },
            { title: "Sieci", meta: "Udemy · W trakcie", href: "/nauka/kursy?kurs=c1" },
          ],
        },
      ],
    });
    expect(tables.learn_books.or).toHaveBeenCalledWith('title.ilike."%a,\\"b%",author.ilike."%a,\\"b%"');
    for (const t of [tables.learn_books, tables.learn_courses]) expect(t.is).toHaveBeenCalledWith("deleted_at", null);
  });

  it("projects: the module with the total number; a counter error hides only the number", async () => {
    const moduleGroup = (meta: string) => ({ ok: true, groups: [{ title: "Moduły", items: [{ title: "Projekty", meta, href: "/projekty" }] }] });
    loadProjectCount.mockResolvedValue(8);
    expect(await searchAll("Projek")).toEqual(moduleGroup("8 projektów"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    loadProjectCount.mockRejectedValue(new Error("x"));
    expect(await searchAll("projekty")).toEqual(moduleGroup("moduł"));
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("projects: projects and open tasks of live, unfinished projects", async () => {
    tables.projects = fakeTable({ data: [{ id: "p1", title: "rhytm v3", status: "wip", project_areas: { name: "Własne" } }] });
    tables.project_tasks = fakeTable({ data: [{ id: "z1", title: "Makiety rhytm", projects: { id: "p2", title: "Portfolio" } }] });
    expect(await searchAll("rhytm")).toEqual({
      ok: true,
      groups: [
        {
          title: "Projekty",
          items: [
            { title: "rhytm v3", meta: "Własne · W toku", href: "/projekty/p1" },
            { title: "Makiety rhytm", meta: "zadanie · Portfolio", href: "/projekty/p2?zadanie=z1" },
          ],
        },
      ],
    });
    for (const t of [tables.projects, tables.project_tasks]) expect(t.is).toHaveBeenCalledWith("deleted_at", null);
    expect(tables.project_tasks.is).toHaveBeenCalledWith("projects.deleted_at", null);
    expect(tables.project_tasks.neq.mock.calls).toEqual(expect.arrayContaining([["status", "done"], ["projects.status", "done"]]));
  });

  it("food: live recipes by name, the module with the number; a read error goes to the log", async () => {
    tables.food_recipes = fakeTable({ data: [{ id: "r1", name: "Makaron z tuńczykiem", meal: "lu", time_min: 20 }] });
    expect(await searchAll("makar")).toEqual({
      ok: true,
      groups: [{ title: "Odżywianie", items: [{ title: "Makaron z tuńczykiem", meta: "Obiad · 20 min", href: "/odzywianie/przepisy?przepis=r1" }] }],
    });
    expect(tables.food_recipes.ilike).toHaveBeenCalledWith("name", "%makar%");
    expect(tables.food_recipes.is).toHaveBeenCalledWith("deleted_at", null);

    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    loadRecipeCount.mockResolvedValue(3);
    tables.food_recipes = fakeTable({ error: { message: "x" } });
    expect(await searchAll("odżyw")).toEqual({ ok: true, groups: [{ title: "Moduły", items: [{ title: "Odżywianie", meta: "3 przepisy", href: "/odzywianie" }] }] });
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("travel: trips (past ones too), points and bookings by code, without the trash; the module with the number of upcoming trips", async () => {
    tables.trips = fakeTable({
      data: [
        { id: "w1", title: "Lizbona", start_date: "2027-02-12", end_date: "2027-02-16" },
        { id: "w2", title: "Gdańsk", start_date: "2026-09-04", end_date: "2026-09-06" },
      ],
    });
    tables.trip_points = fakeTable({ data: [{ id: "p1", title: "Oceanarium", day: 2, trips: { id: "w1", title: "Lizbona" } }] });
    tables.trip_bookings = fakeTable({ data: [{ id: "r1", title: "Lot WAW ⇄ LIS", code: "QX7R2M", trips: { id: "w1", title: "Lizbona" } }] });
    expect(await searchAll("qx7,r")).toEqual({
      ok: true,
      groups: [
        {
          title: "Podróże",
          items: [
            { title: "Lizbona", meta: "12–16.02.2027 · za 78 dni", href: "/podroze/w1" },
            { title: "Gdańsk", meta: "4–06.09.2026 · minione", href: "/podroze/w2" },
            { title: "Oceanarium", meta: "punkt planu · Lizbona, dzień 2", href: "/podroze/w1" },
            { title: "Lot WAW ⇄ LIS", meta: "rezerwacja · Lizbona · QX7R2M", href: "/podroze/w1" },
          ],
        },
      ],
    });
    expect(tables.trip_bookings.or).toHaveBeenCalledWith('title.ilike."%qx7,r%",code.ilike."%qx7,r%"');
    for (const t of [tables.trips, tables.trip_points, tables.trip_bookings]) expect(t.is).toHaveBeenCalledWith("deleted_at", null);
    for (const t of [tables.trip_points, tables.trip_bookings]) expect(t.is).toHaveBeenCalledWith("trips.deleted_at", null);

    // An error (such as a database before the migration) hides only travel
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const t of ["trips", "trip_points", "trip_bookings"]) tables[t] = fakeTable({ error: { message: "x" } });
    loadTripCount.mockResolvedValue(2);
    expect(await searchAll("podróż")).toEqual({ ok: true, groups: [{ title: "Moduły", items: [{ title: "Podróże", meta: "2 nadchodzące", href: "/podroze" }] }] });
    expect(loadTripCount).toHaveBeenCalledWith(expect.anything(), "u1", "2026-11-26");
    expect(log).toHaveBeenCalledTimes(3);
    log.mockRestore();
  });

  it("a read error of projects goes to the log and the other results stay", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.exercises = fakeTable({ data: [{ id: "c1", name: "Przysiad" }] });
    tables.projects = fakeTable({ error: { message: "x" } });
    tables.project_tasks = fakeTable({ error: { message: "x" } });
    const result = await searchAll("przy");
    expect(result.ok && result.groups.map((g) => g.title)).toEqual(["Sport"]);
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it.each([["books", "Książki"], ["projects", "Projekty"]])("rows and the title of the former \"%s\" page are not found", async (template_key, title) => {
    tables.page_fields = fakeTable({
      data: [{ id: FIELD, block_id: TABLE_BLOCK, page_blocks: { id: TABLE_BLOCK, page_id: PAGE, pages: { id: PAGE, title, is_system: false, template_key } } }],
    });
    tables.page_rows = fakeTable({ data: [{ id: "r1", block_id: TABLE_BLOCK, t0: "Dune" }] });
    expect(await searchAll("dune")).toEqual({ ok: true, groups: [] });
    expect(tables.page_rows.select).not.toHaveBeenCalled();
    expect(tables.pages.or).toHaveBeenCalledWith("template_key.is.null,template_key.not.in.(books,projects)");
  });

  it("asterisks are removed from the query (PostgREST treats * like %)", async () => {
    await searchAll("a*b");
    expect(tables.pages.ilike).toHaveBeenCalledWith("title", "%ab%");
  });

  it("asks for no rows without title fields", async () => {
    await searchAll("git");
    expect(tables.page_rows.select).not.toHaveBeenCalled();
  });

  it("the value in the or filter is quoted, with \" and \\ escaped", async () => {
    tables.page_fields = fakeTable({
      data: [{ id: FIELD, block_id: TABLE_BLOCK, page_blocks: { id: TABLE_BLOCK, page_id: PAGE, pages: { id: PAGE, title: "B", is_system: false } } }],
    });
    await searchAll('a,"b)');
    const filter = tables.page_rows.or.mock.calls[0][0] as string;
    expect(filter).toBe(`values->>${FIELD}.ilike."%a,\\"b)%"`);
  });

  it("groups: modules, pages with their row count, rows, calendar, sport (with templates and exercises), habits; empty ones are skipped", async () => {
    tables.pages = fakeTable({
      data: [
        { id: PAGE, title: "Books", is_system: false, page_blocks: [{ page_rows: [{ count: 11 }] }] },
        { id: "p2", title: "Pusta", is_system: false, page_blocks: [] },
        { id: SYSTEM_PAGE, title: "Hasła", is_system: true, page_blocks: [{ page_rows: [{ count: 9 }] }] },
      ],
    });
    tables.page_fields = fakeTable({
      data: [{ id: FIELD, block_id: TABLE_BLOCK, page_blocks: { id: TABLE_BLOCK, page_id: PAGE, pages: { id: PAGE, title: "Books", is_system: false } } }],
    });
    tables.page_rows = fakeTable({ data: [{ id: "r1", block_id: TABLE_BLOCK, t0: "Dune" }] });
    tables.blocks = fakeTable({
      data: [
        {
          id: "b1",
          title: "Matematyka",
          start_local: "2026-11-26T10:30:00",
          duration_min: 120,
          recurrence: null,
          category_id: null,
          note: null,
          remind: false,
          block_exceptions: [],
        },
      ],
    });
    tables.habits = fakeTable({
      data: [
        {
          id: HABIT,
          name: "Czytanie",
          remind_at: null,
          show_on_today: true,
          created_at: "2026-11-01T00:00:00Z",
          habit_schedules: [
            { habit_id: HABIT, schedule_type: "daily", times_per_week: null, valid_from: "2026-11-01", weekdays: [] },
          ],
        },
      ],
    });
    tables.habit_checks = fakeTable({
      data: [
        { habit_id: HABIT, date: "2026-11-25" },
        { habit_id: HABIT, date: "2026-11-24" },
      ],
    });
    tables.sport_sessions = fakeTable({
      data: [
        { id: "s1", title: "Bieg poranny", type: "run", start_local: "2026-11-12T07:00:00", runs: { distance_km: 10.2 } },
        { id: "s2", title: "Push", type: "gym", start_local: "2026-11-10T18:00:00", runs: null },
      ],
    });

    tables.workout_templates = fakeTable({
      data: [{ id: "t1", name: "Pull", workout_template_items: [{ count: 5 }] }],
    });
    tables.exercises = fakeTable({ data: [{ id: "c1", name: "Wiosłowanie" }] });

    const result = await searchAll("ee");
    expect(result).toEqual({
      ok: true,
      groups: [
        {
          title: "Moduły",
          items: [{ title: "Hasła", meta: "moduł", href: "/hasla" }],
        },
        {
          title: "Strony",
          items: [
            { title: "Books", meta: "11 wierszy", href: `/strony/${PAGE}` },
            { title: "Pusta", meta: "0 wierszy", href: "/strony/p2" },
          ],
        },
        // A row opens its own panel
        { title: "Wiersze stron", items: [{ title: "Dune", meta: "w Books", href: `/strony/${PAGE}?wiersz=r1` }] },
        {
          title: "Kalendarz",
          items: [
            { title: "Matematyka", meta: "dziś 10:30–12:30", href: "/kalendarz?widok=dzien&data=2026-11-26" },
          ],
        },
        {
          title: "Sport",
          items: [
            { title: "Bieg poranny", meta: "czw 12.11 · 10,2 km", href: "/sport?miesiac=2026-11&bieg=s1" },
            { title: "Push", meta: "wt 10.11", href: "/sport/trening/s2" },
            { title: "Szablon Pull", meta: "trening siłowy · 5 ćwiczeń", href: "/sport/szablony/t1" },
            { title: "Wiosłowanie", meta: "ćwiczenie · historia i rekordy", href: "/sport/cwiczenia/c1" },
          ],
        },
        { title: "Nawyki i sen", items: [{ title: "Czytanie", meta: "seria 2 dni", href: `/nawyki/${HABIT}` }] },
      ],
    });
  });

  it("the pages group has at most 5 items", async () => {
    const pages = Array.from({ length: 5 }, (_, i) => ({
      id: `p${i}`,
      title: `Strona ${i}`,
      is_system: false,
      page_blocks: [],
    }));
    tables.pages = fakeTable({ data: pages });
    tables.page_fields = fakeTable({
      data: [{ id: FIELD, block_id: TABLE_BLOCK, page_blocks: { id: TABLE_BLOCK, page_id: PAGE, pages: { id: PAGE, title: "B", is_system: false } } }],
    });
    tables.page_rows = fakeTable({ data: [{ id: "r1", block_id: TABLE_BLOCK, t0: "Strona x" }] });
    const result = await searchAll("stro");
    expect(result.ok && result.groups[0].items).toHaveLength(5);
  });

  it("a block without a future occurrence shows the date of the last one", async () => {
    tables.blocks = fakeTable({
      data: [
        {
          id: "b1",
          title: "Egzamin",
          start_local: "2026-11-20T09:00:00",
          duration_min: 60,
          recurrence: null,
          category_id: null,
          note: null,
          remind: false,
          block_exceptions: [],
        },
      ],
    });
    const result = await searchAll("egz");
    expect(result.ok && result.groups[0]).toEqual({
      title: "Kalendarz",
      items: [{ title: "Egzamin", meta: "pt 20.11 09:00", href: "/kalendarz?widok=dzien&data=2026-11-20" }],
    });
  });

  it("a failed request gives a message", async () => {
    tables.pages = fakeTable({ error: { message: "x" } });
    expect(await searchAll("mat")).toEqual({ ok: false, message: "Nie udało się wyszukać." });
  });
});
