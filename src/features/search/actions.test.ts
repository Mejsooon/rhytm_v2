import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, loadLearnCount, loadProjectCount, loadRecipeCount, loadTripCount } = vi.hoisted(() => ({ loadTripCount: vi.fn(), loadRecipeCount: vi.fn(), getUser: vi.fn(), from: vi.fn(), loadLearnCount: vi.fn(), loadProjectCount: vi.fn() }));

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

const STRONA = "a1000000-0000-4000-8000-000000000001";
const STRONA_SYS = "a1000000-0000-4000-8000-000000000002";
const BLOK_TAB = "a2000000-0000-4000-8000-000000000001";
const BLOK_SYS = "a2000000-0000-4000-8000-000000000002";
const POLE = "a3000000-0000-4000-8000-000000000001";
const POLE_SYS = "a3000000-0000-4000-8000-000000000002";
const NAWYK = "a5000000-0000-4000-8000-000000000001";

type Fake = ReturnType<typeof fakeTable>;
let tables: Record<string, Fake>;

// Dziś: czwartek 2026-11-26, 10:00 UTC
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
  from.mockImplementation((nazwa: string) => tables[nazwa]);
});

describe("searchAll", () => {
  it("fraza krótsza niż 2 znaki daje pusty wynik bez zapytań", async () => {
    expect(await searchAll(" a ")).toEqual({ ok: true, groups: [] });
    expect(from).not.toHaveBeenCalled();
  });

  it("za długa fraza to błąd bez zapytań", async () => {
    const wynik = await searchAll("a".repeat(81));
    expect(wynik.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("brak sesji przekierowuje do logowania", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(searchAll("mat")).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("escapuje %, _ i \\ we wzorcu ilike", async () => {
    await searchAll("50%_a\\b");
    expect(tables.pages.ilike).toHaveBeenCalledWith("title", "%50\\%\\_a\\\\b%");
    expect(tables.blocks.ilike).toHaveBeenCalledWith("title", "%50\\%\\_a\\\\b%");
    expect(tables.habits.ilike).toHaveBeenCalledWith("name", "%50\\%\\_a\\\\b%");
    expect(tables.sport_sessions.ilike).toHaveBeenCalledWith("title", "%50\\%\\_a\\\\b%");
  });

  it("każde zapytanie ma user_id i limit 5", async () => {
    tables.page_fields = fakeTable({
      data: [
        {
          id: POLE,
          block_id: BLOK_TAB,
          page_blocks: { id: BLOK_TAB, page_id: STRONA, pages: { id: STRONA, title: "Books", is_system: false } },
        },
      ],
    });
    tables.habits = fakeTable({ data: [{ id: NAWYK, name: "Czytanie", habit_schedules: [] }] });
    await searchAll("czy");
    for (const nazwa of ["profiles", "pages", "page_fields", "page_rows", "blocks", "habits", "habit_checks", "sport_sessions", "learn_books", "learn_courses", "projects", "project_tasks", "food_recipes", "trips", "trip_points", "trip_bookings"]) {
      expect(tables[nazwa].eq, nazwa).toHaveBeenCalledWith("user_id", "u1");
    }
    for (const nazwa of ["pages", "blocks", "habits", "sport_sessions", "page_rows", "learn_books", "learn_courses", "projects", "project_tasks", "food_recipes", "trips", "trip_points", "trip_bookings"]) {
      expect(tables[nazwa].limit, nazwa).toHaveBeenCalledWith(5);
    }
  });

  it("nie przeszukuje Sekretu ani modułu Hasła", async () => {
    tables.page_fields = fakeTable({
      data: [
        {
          id: POLE,
          block_id: BLOK_TAB,
          page_blocks: { id: BLOK_TAB, page_id: STRONA, pages: { id: STRONA, title: "Books", is_system: false } },
        },
        // Gdyby baza zwróciła pole strony systemowej, i tak nie trafia do zapytania o wiersze
        {
          id: POLE_SYS,
          block_id: BLOK_SYS,
          page_blocks: { id: BLOK_SYS, page_id: STRONA_SYS, pages: { id: STRONA_SYS, title: "Hasła", is_system: true, template_key: "passwords" } },
        },
      ],
    });
    await searchAll("git");
    expect(tables.page_fields.neq).toHaveBeenCalledWith("type", "secret");
    expect(tables.page_rows.in).toHaveBeenCalledWith("block_id", [BLOK_TAB]);
    const filtr = tables.page_rows.or.mock.calls[0][0] as string;
    expect(filtr).toContain(POLE);
    expect(filtr).not.toContain(POLE_SYS);
    // Kolumna secret nie bierze udziału w żadnym zapytaniu
    expect(tables.page_rows.select).toHaveBeenCalledWith(`id,block_id,t0:values->>${POLE}`);
  });

  it("moduł Pieniądze: znajduje go nazwa i dawna strona Subskrypcje, zawsze jeden wpis", async () => {
    const modul = { title: "Moduły", items: [{ title: "Pieniądze", meta: "moduł", href: "/pieniadze" }] };
    for (const fraza of ["Pieni", "pieniadze", "PIENIĄDZE"]) expect([fraza, await searchAll(fraza)]).toEqual([fraza, { ok: true, groups: [modul] }]);
    tables.pages = fakeTable({ data: [{ id: STRONA_SYS, title: "Subskrypcje", is_system: true, hidden: false, template_key: "subscriptions", page_blocks: [] }] });
    expect(await searchAll("subskr")).toEqual({ ok: true, groups: [modul] });
  });

  it("ukryty moduł Pieniądze nie wychodzi po nazwie", async () => {
    tables.page_fields = fakeTable({
      data: [{ id: POLE, block_id: BLOK_TAB, page_blocks: { id: BLOK_TAB, page_id: STRONA_SYS, pages: { id: STRONA_SYS, title: "Subskrypcje", is_system: true, hidden: true, template_key: "subscriptions" } } }],
    });
    expect(await searchAll("pieniądze")).toEqual({ ok: true, groups: [] });
  });

  it("Nauka: moduł pod każdą nazwą z liczbą w toku, błąd licznika chowa tylko liczbę", async () => {
    const modul = (meta: string) => ({ ok: true, groups: [{ title: "Moduły", items: [{ title: "Nauka", meta, href: "/nauka" }] }] });
    loadLearnCount.mockResolvedValue(5);
    for (const fraza of ["nauk", "Książki", "kursy"]) expect([fraza, await searchAll(fraza)]).toEqual([fraza, modul("5 w toku")]);
    loadLearnCount.mockRejectedValue(new Error("x"));
    expect(await searchAll("nauka")).toEqual(modul("moduł"));
  });

  it("Nauka: książki po tytule i autorze, kursy z linkiem do panelu; bez usuniętych", async () => {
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

  it("Projekty: moduł z liczbą wszystkich, błąd licznika chowa tylko liczbę", async () => {
    const modul = (meta: string) => ({ ok: true, groups: [{ title: "Moduły", items: [{ title: "Projekty", meta, href: "/projekty" }] }] });
    loadProjectCount.mockResolvedValue(8);
    expect(await searchAll("Projek")).toEqual(modul("8 projektów"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    loadProjectCount.mockRejectedValue(new Error("x"));
    expect(await searchAll("projekty")).toEqual(modul("moduł"));
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("Projekty: projekty i otwarte zadania żywych, niezakończonych projektów", async () => {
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

  it("Odżywianie: żywe przepisy po nazwie, moduł z liczbą; błąd odczytu idzie do logu", async () => {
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

  it("Podróże: wyjazdy (też minione), punkty i rezerwacje po kodzie, bez Kosza; moduł z liczbą nadchodzących", async () => {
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

    // Błąd (np. baza sprzed migracji) chowa tylko Podróże
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const t of ["trips", "trip_points", "trip_bookings"]) tables[t] = fakeTable({ error: { message: "x" } });
    loadTripCount.mockResolvedValue(2);
    expect(await searchAll("podróż")).toEqual({ ok: true, groups: [{ title: "Moduły", items: [{ title: "Podróże", meta: "2 nadchodzące", href: "/podroze" }] }] });
    expect(loadTripCount).toHaveBeenCalledWith(expect.anything(), "u1", "2026-11-26");
    expect(log).toHaveBeenCalledTimes(3);
    log.mockRestore();
  });

  it("błąd odczytu Projektów idzie do logu, reszta wyników zostaje", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.exercises = fakeTable({ data: [{ id: "c1", name: "Przysiad" }] });
    tables.projects = fakeTable({ error: { message: "x" } });
    tables.project_tasks = fakeTable({ error: { message: "x" } });
    const wynik = await searchAll("przy");
    expect(wynik.ok && wynik.groups.map((g) => g.title)).toEqual(["Sport"]);
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it.each([["books", "Książki"], ["projects", "Projekty"]])("wiersze i tytuł dawnej strony „%s” nie wychodzą", async (template_key, title) => {
    tables.page_fields = fakeTable({
      data: [{ id: POLE, block_id: BLOK_TAB, page_blocks: { id: BLOK_TAB, page_id: STRONA, pages: { id: STRONA, title, is_system: false, template_key } } }],
    });
    tables.page_rows = fakeTable({ data: [{ id: "r1", block_id: BLOK_TAB, t0: "Dune" }] });
    expect(await searchAll("dune")).toEqual({ ok: true, groups: [] });
    expect(tables.page_rows.select).not.toHaveBeenCalled();
    expect(tables.pages.or).toHaveBeenCalledWith("template_key.is.null,template_key.not.in.(books,projects)");
  });

  it("gwiazdki są usuwane z frazy (PostgREST traktuje * jak %)", async () => {
    await searchAll("a*b");
    expect(tables.pages.ilike).toHaveBeenCalledWith("title", "%ab%");
  });

  it("bez pól tytułowych nie pyta o wiersze", async () => {
    await searchAll("git");
    expect(tables.page_rows.select).not.toHaveBeenCalled();
  });

  it("wartość w filtrze or jest w cudzysłowie, a \" i \\ są escapowane", async () => {
    tables.page_fields = fakeTable({
      data: [{ id: POLE, block_id: BLOK_TAB, page_blocks: { id: BLOK_TAB, page_id: STRONA, pages: { id: STRONA, title: "B", is_system: false } } }],
    });
    await searchAll('a,"b)');
    const filtr = tables.page_rows.or.mock.calls[0][0] as string;
    expect(filtr).toBe(`values->>${POLE}.ilike."%a,\\"b)%"`);
  });

  it("grupy: moduły (systemowe i z katalogu z licznikiem wierszy), wiersze, kalendarz, sport (z szablonami i ćwiczeniami), nawyki; puste pomijane", async () => {
    tables.pages = fakeTable({
      data: [
        { id: STRONA, title: "Books", is_system: false, page_blocks: [{ page_rows: [{ count: 11 }] }] },
        { id: "p2", title: "Pusta", is_system: false, page_blocks: [] },
        { id: STRONA_SYS, title: "Hasła", is_system: true, page_blocks: [{ page_rows: [{ count: 9 }] }] },
      ],
    });
    tables.page_fields = fakeTable({
      data: [{ id: POLE, block_id: BLOK_TAB, page_blocks: { id: BLOK_TAB, page_id: STRONA, pages: { id: STRONA, title: "Books", is_system: false } } }],
    });
    tables.page_rows = fakeTable({ data: [{ id: "r1", block_id: BLOK_TAB, t0: "Dune" }] });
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
          id: NAWYK,
          name: "Czytanie",
          remind_at: null,
          show_on_today: true,
          created_at: "2026-11-01T00:00:00Z",
          habit_schedules: [
            { habit_id: NAWYK, schedule_type: "daily", times_per_week: null, valid_from: "2026-11-01", weekdays: [] },
          ],
        },
      ],
    });
    tables.habit_checks = fakeTable({
      data: [
        { habit_id: NAWYK, date: "2026-11-25" },
        { habit_id: NAWYK, date: "2026-11-24" },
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

    const wynik = await searchAll("ee");
    expect(wynik).toEqual({
      ok: true,
      groups: [
        {
          title: "Moduły",
          items: [
            { title: "Books", meta: "11 wierszy", href: `/strony/${STRONA}` },
            { title: "Pusta", meta: "0 wierszy", href: "/strony/p2" },
            { title: "Hasła", meta: "moduł", href: "/hasla" },
          ],
        },
        { title: "Wiersze stron", items: [{ title: "Dune", meta: "w Books", href: `/strony/${STRONA}` }] },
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
        { title: "Nawyki i sen", items: [{ title: "Czytanie", meta: "seria 2 dni", href: `/nawyki/${NAWYK}` }] },
      ],
    });
  });

  it("ukryte moduły nie trafiają do wyników (filtr w zapytaniu)", async () => {
    await searchAll("ksi");
    expect(tables.pages.select).toHaveBeenCalledWith(expect.stringContaining("hidden"));
    expect(tables.pages.eq).toHaveBeenCalledWith("hidden", false);
  });

  it("wynik grupy Moduły nie przekracza 5 pozycji", async () => {
    const strony = Array.from({ length: 5 }, (_, i) => ({
      id: `p${i}`,
      title: `Strona ${i}`,
      is_system: false,
      page_blocks: [],
    }));
    tables.pages = fakeTable({ data: strony });
    tables.page_fields = fakeTable({
      data: [{ id: POLE, block_id: BLOK_TAB, page_blocks: { id: BLOK_TAB, page_id: STRONA, pages: { id: STRONA, title: "B", is_system: false } } }],
    });
    tables.page_rows = fakeTable({ data: [{ id: "r1", block_id: BLOK_TAB, t0: "Strona x" }] });
    const wynik = await searchAll("stro");
    expect(wynik.ok && wynik.groups[0].items).toHaveLength(5);
  });

  it("blok bez przyszłego wystąpienia pokazuje datę ostatniego", async () => {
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
    const wynik = await searchAll("egz");
    expect(wynik.ok && wynik.groups[0]).toEqual({
      title: "Kalendarz",
      items: [{ title: "Egzamin", meta: "pt 20.11 09:00", href: "/kalendarz?widok=dzien&data=2026-11-20" }],
    });
  });

  it("błąd zapytania daje komunikat", async () => {
    tables.pages = fakeTable({ error: { message: "x" } });
    expect(await searchAll("mat")).toEqual({ ok: false, message: "Nie udało się wyszukać." });
  });
});
