import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath, syncRenewals } = vi.hoisted(() => ({
  syncRenewals: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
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
vi.mock("@/features/money/renewals-sync", () => ({ syncRenewals }));

import {
  addRow,
  restorePage,
  deletePage,
  deleteRow,
  importCsvRows,
  movePage,
  renamePage,
  restoreRow,
  saveTableSettings,
  updateField,
  updateRow,
  countPageRows,
  loadTrash,
  setFavorite,
  setPageIcon,
} from "./actions";

const PAGE = "a1000000-0000-4000-8000-000000000001";
const BLOCK = "a2000000-0000-4000-8000-000000000001";
const TITLE_FIELD = "a3000000-0000-4000-8000-000000000001";
const NUMBER_FIELD = "a3000000-0000-4000-8000-000000000002";
const ROW = "a4000000-0000-4000-8000-000000000001";

type Fake = ReturnType<typeof fakeTable>;
let tables: Record<string, Fake>;

const fields = [
  {
    id: TITLE_FIELD,
    name: "Nazwa",
    type: "text",
    config: { empty_label: "Bez nazwy" },
    position: 0,
    is_title: true,
  },
  { id: NUMBER_FIELD, name: "Cena", type: "number", config: {}, position: 1, is_title: false },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-19T10:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: PAGE, error: null });
  tables = {
    pages: fakeTable({ single: { id: PAGE } }),
    page_blocks: fakeTable({ single: { type: "table", content: {}, position: 0 } }),
    page_fields: fakeTable({ data: fields, single: { block_id: BLOCK, is_title: false } }),
    page_rows: fakeTable({
      data: [],
      single: { block_id: BLOCK, values: { [TITLE_FIELD]: "Dune" } },
    }),
  };
  from.mockImplementation((name: string) => tables[name]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("without a session", () => {
  it.each([
    ["deleteRow", () => deleteRow(ROW)],
    ["updateRow", () => updateRow(ROW, {})],
    ["importCsvRows", () => importCsvRows(BLOCK, [], [])],
  ])("%s redirects to /logowanie", async (_name, action) => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(action()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("pages", () => {
  it("rejects a page title longer than 200 characters", async () => {
    const result = await renamePage(PAGE, "x".repeat(201));
    expect(result.ok).toBe(false);
    expect(tables.pages.update).not.toHaveBeenCalled();
  });

  it("deletePage sets deleted_at and refreshes the sidebar", async () => {
    expect(await deletePage(PAGE)).toEqual({ ok: true });
    expect(tables.pages.update).toHaveBeenCalledWith({ deleted_at: "2026-11-19T10:00:00.000Z" });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });
});

describe("a legacy module from the catalog", () => {
  it("restorePage: a module of this kind already exists (23505) → a readable message", async () => {
    tables.pages = fakeTable({ error: { code: "23505", message: "duplicate key" } });
    expect(await restorePage(PAGE)).toEqual({
      ok: false,
      message: "Masz już taką stronę z dawnego katalogu. Usuń ją, żeby przywrócić tę z Kosza.",
    });
  });
});

describe("countPageRows", () => {
  it("counts live rows in live blocks of the page (head + count, filters on the block)", async () => {
    tables.page_rows = fakeTable({ data: null });
    (tables.page_rows as { then: unknown }).then = (ok: (v: unknown) => unknown) =>
      Promise.resolve({ data: null, error: null, count: 7 }).then(ok);
    const result = await countPageRows(PAGE);
    expect(result).toEqual({ ok: true, count: 7 });
    const q = tables.page_rows;
    expect(q.select).toHaveBeenCalledWith("id, page_blocks!inner(page_id, deleted_at)", {
      count: "exact",
      head: true,
    });
    expect(q.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(q.is).toHaveBeenCalledWith("deleted_at", null);
    expect(q.eq).toHaveBeenCalledWith("page_blocks.page_id", PAGE);
    expect(q.is).toHaveBeenCalledWith("page_blocks.deleted_at", null);
  });

  it("rejects an id that is not a UUID without a query", async () => {
    const result = await countPageRows("x");
    expect(result.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("a query error returns ok:false", async () => {
    tables.page_rows = fakeTable({ error: { message: "x" } });
    expect((await countPageRows(PAGE)).ok).toBe(false);
  });
});

describe("fields", () => {
  it("rejects an empty field name and one longer than 60 characters", async () => {
    for (const name of ["", "   ", "x".repeat(61)]) {
      const result = await updateField(NUMBER_FIELD, { name });
      expect(result.ok).toBe(false);
    }
    expect(tables.page_fields.update).not.toHaveBeenCalled();
  });
});

describe("rows", () => {
  it("updateRow with an empty title saves empty_label, and \"abc\" in a number saves null", async () => {
    tables.page_fields = fakeTable({ data: fields });
    const result = await updateRow(ROW, { [TITLE_FIELD]: "  ", [NUMBER_FIELD]: "abc", unknown: 1 });
    expect(result).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenCalledWith({
      values: { [TITLE_FIELD]: "Bez nazwy", [NUMBER_FIELD]: null },
    });
  });

  it("updateRow keeps the other cells and parses a number from text", async () => {
    tables.page_fields = fakeTable({ data: fields });
    await updateRow(ROW, { [NUMBER_FIELD]: "12,5" });
    expect(tables.page_rows.update).toHaveBeenCalledWith({
      values: { [TITLE_FIELD]: "Dune", [NUMBER_FIELD]: 12.5 },
    });
  });

  it("deleteRow sets deleted_at and restoreRow clears it", async () => {
    expect(await deleteRow(ROW)).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenCalledWith({ deleted_at: "2026-11-19T10:00:00.000Z" });
    expect(await restoreRow(ROW)).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenLastCalledWith({ deleted_at: null });
    expect(syncRenewals).not.toHaveBeenCalled();
  });

  it.each([
    ["restoreRow", () => restoreRow(ROW)],
  ])("%s of a subscription: overdue renewals first, and a failed save stops the restore", async (_name, restore) => {
    tables.page_rows = fakeTable({ data: [{ id: ROW }] });
    tables.profiles = fakeTable({ single: { timezone: "Pacific/Kiritimati" } });
    syncRenewals.mockResolvedValue({ ok: false });
    expect((await restore()).ok).toBe(false);
    expect(tables.page_rows.eq).toHaveBeenCalledWith("page_blocks.pages.is_system", true);
    // Today in the profile time zone (UTC+14)
    expect(syncRenewals).toHaveBeenCalledWith(expect.anything(), "u1", "2026-11-20");
    expect(revalidatePath).toHaveBeenCalledWith("/pieniadze/subskrypcje");
    expect(tables.page_rows.update).not.toHaveBeenCalled();

    syncRenewals.mockResolvedValue({ ok: true });
    expect(await restore()).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenCalledWith({ deleted_at: null });
  });

  it("addRow normalizes values, inserts at the end and fills an empty title", async () => {
    tables.page_fields = fakeTable({ data: fields });
    tables.page_rows = fakeTable({
      single: { id: ROW, values: {}, position: 4, deleted_at: null, },
    });
    // maybeSingle (the last position) and single (the inserted row) share the fake result
    const result = await addRow(BLOCK, { [NUMBER_FIELD]: "7" });
    expect(result.ok).toBe(true);
    expect(tables.page_rows.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        block_id: BLOCK,
        user_id: "u1",
        values: { [TITLE_FIELD]: "Bez nazwy", [NUMBER_FIELD]: 7 },
      }),
    );
  });
});

describe("rows: version and strict", () => {
  const VERSION = "2026-12-13T10:00:00.123456+00:00";
  const CONFLICT = { ok: false, code: "conflict", message: "Ten wpis zmienił się w innej karcie. Sprawdź go i spróbuj ponownie." };
  const OPTION_FIELD = "a3000000-0000-4000-8000-000000000008";
  const SECRET_FIELD = "a3000000-0000-4000-8000-000000000009";
  const strictFields = [
    ...fields,
    { id: OPTION_FIELD, name: "Typ", type: "select", config: { options: [{ id: "o1", label: "A" }] }, position: 2, is_title: false },
    { id: SECRET_FIELD, name: "Hasło", type: "secret", config: {}, position: 3, is_title: false },
  ];
  const SECRET = { v: 1 as const, g: 2, iv: "A".repeat(16), ct: "A".repeat(24) };

  // The first maybeSingle is the row read in updateRow, the last one is the result of the UPDATE; only that one gets
  // `writeResult`
  function rowsTable(readResult: unknown, writeResult: unknown) {
    const t = fakeTable();
    const queue = [readResult, writeResult];
    t.maybeSingle = vi.fn(() => Promise.resolve({ data: queue.shift() ?? writeResult, error: null }));
    return t;
  }

  it("updateRow with expected adds eq(updated_at) and returns the database version unchanged", async () => {
    tables.page_fields = fakeTable({ data: fields });
    tables.page_rows = rowsTable({ block_id: BLOCK, values: {} }, { updated_at: VERSION });
    const result = await updateRow(ROW, { [NUMBER_FIELD]: "1" }, { expected: "2026-12-13T09:00:00.000001+00:00" });
    expect(result).toEqual({ ok: true, updatedAt: VERSION });
    expect(tables.page_rows.eq).toHaveBeenCalledWith("updated_at", "2026-12-13T09:00:00.000001+00:00");
    expect(tables.page_rows.select).toHaveBeenCalledWith("updated_at");
  });

  it("no rows changed: a conflict with expected, a missing row without it (also delete and restore)", async () => {
    tables.page_fields = fakeTable({ data: fields });
    tables.page_rows = rowsTable({ block_id: BLOCK, values: {} }, null);
    expect(await updateRow(ROW, { [NUMBER_FIELD]: "1" }, { expected: VERSION })).toEqual(CONFLICT);
    tables.page_rows = rowsTable({ block_id: BLOCK, values: {} }, null);
    expect(await updateRow(ROW, { [NUMBER_FIELD]: "1" })).toEqual({ ok: false, message: "Nie znaleziono wiersza." });
    for (const [action, result] of [
      [deleteRow, CONFLICT],
      [restoreRow, CONFLICT],
    ] as const) {
      tables.page_rows = rowsTable(null, null);
      expect(await action(ROW, VERSION)).toEqual(result);
      expect(tables.page_rows.eq).toHaveBeenCalledWith("updated_at", VERSION);
      tables.page_rows = rowsTable(null, null);
      expect(await action(ROW)).toEqual({ ok: false, message: "Nie znaleziono wiersza." });
      expect(tables.page_rows.eq).not.toHaveBeenCalledWith("updated_at", expect.anything());
    }
  });

  it("deleteRow and restoreRow return the version from the database", async () => {
    tables.page_rows = rowsTable(null, { updated_at: VERSION });
    expect(await deleteRow(ROW, VERSION)).toEqual({ ok: true, updatedAt: VERSION });
    tables.page_rows = rowsTable(null, { updated_at: VERSION });
    expect(await restoreRow(ROW, VERSION)).toEqual({ ok: true, updatedAt: VERSION });
  });

  it("addRow returns updatedAt of the inserted row", async () => {
    tables.page_fields = fakeTable({ data: fields });
    tables.page_rows = fakeTable({ single: { id: ROW, values: {}, position: 0, deleted_at: null, updated_at: VERSION } });
    const result = await addRow(BLOCK, { [NUMBER_FIELD]: "7" });
    expect(result.ok && result.row.updatedAt).toBe(VERSION);
  });

  it("strict: an unknown field or option is rejected without saving; without strict nothing changes", async () => {
    tables.page_fields = fakeTable({ data: strictFields });
    const error = { ok: false, message: "Ten wpis zmienił się w innej karcie. Sprawdź go i spróbuj ponownie." };
    expect(await updateRow(ROW, { unknown: "x" }, { strict: true })).toEqual(error);
    expect(await updateRow(ROW, { [OPTION_FIELD]: "skasowana" }, { strict: true })).toEqual(error);
    expect(await addRow(BLOCK, { unknown: "x" }, { strict: true })).toEqual(error);
    expect(await addRow(BLOCK, { [OPTION_FIELD]: "skasowana" }, { strict: true })).toEqual(error);
    expect(tables.page_rows.update).not.toHaveBeenCalled();
    expect(tables.page_rows.insert).not.toHaveBeenCalled();

    expect((await updateRow(ROW, { unknown: "x", [OPTION_FIELD]: "skasowana" })).ok).toBe(true);
    expect(tables.page_rows.update).toHaveBeenLastCalledWith({ values: { [TITLE_FIELD]: "Dune", [OPTION_FIELD]: null } });
  });

  it("strict lets a known option and a null option through", async () => {
    tables.page_fields = fakeTable({ data: strictFields });
    expect((await updateRow(ROW, { [OPTION_FIELD]: "o1" }, { strict: true })).ok).toBe(true);
    expect((await updateRow(ROW, { [OPTION_FIELD]: null }, { strict: true })).ok).toBe(true);
  });

  it("a string in a Secret field is still rejected with expected and strict", async () => {
    tables.page_fields = fakeTable({ data: strictFields });
    tables.vaults = fakeTable({ single: { status: "active", generation: 2 } });
    const refusal = { ok: false, message: "Nie zapisano. Sejf musi być odblokowany." };
    expect(await updateRow(ROW, { [SECRET_FIELD]: "jawne" }, { expected: VERSION, strict: true })).toEqual(refusal);
    expect(await addRow(BLOCK, { [SECRET_FIELD]: "jawne" }, { strict: true })).toEqual(refusal);
    expect(tables.page_rows.update).not.toHaveBeenCalled();
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
    tables.page_rows = rowsTable({ block_id: BLOCK, values: {} }, { updated_at: VERSION });
    expect(await updateRow(ROW, { [SECRET_FIELD]: SECRET }, { expected: VERSION, strict: true })).toEqual({ ok: true, updatedAt: VERSION });
    expect(await updateRow(ROW, { [SECRET_FIELD]: { ...SECRET, g: 1 } }, { expected: VERSION, strict: true })).toMatchObject({ code: "stale_generation" });
  });
});

describe("blocks and settings", () => {
  it("setPageIcon saves `lucide:<name>` and an empty text; rejects emoji, a color and text longer than 64 characters", async () => {
    for (const icon of ["lucide:rocket", "lucide:book-open", ""]) {
      expect(await setPageIcon(PAGE, icon)).toEqual({ ok: true });
      expect(tables.pages.update).toHaveBeenLastCalledWith({ icon });
    }
    tables.pages.update.mockClear();
    for (const bad of ["📚", "lucide:rocket:blue", "x".repeat(65)]) {
      expect((await setPageIcon(PAGE, bad)).ok).toBe(false);
    }
    expect(tables.pages.update).not.toHaveBeenCalled();
  });

  it("movePage calls move_page once (favorites + order in one transaction) and refreshes the sidebar", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await movePage([BLOCK, PAGE], PAGE, true)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("move_page", { p_ids: [BLOCK, PAGE], p_page_id: PAGE, p_favorite: true });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("movePage rejects a page outside the list, a bad id and a non-boolean; a database error → SAVE_ERROR", async () => {
    expect((await movePage([BLOCK], PAGE, true)).ok).toBe(false);
    expect((await movePage(["x"], "x", true)).ok).toBe(false);
    expect((await movePage([PAGE], PAGE, "tak" as unknown as boolean)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    expect(await movePage([PAGE], PAGE, false)).toEqual({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
  });

  it("setFavorite rejects a non-boolean", async () => {
    expect((await setFavorite(PAGE, "tak" as unknown as boolean)).ok).toBe(false);
    expect(tables.pages.update).not.toHaveBeenCalled();
  });

  const view = { id: "v1", name: "Tabela", icon: "", layout: "table" as const, filters: [], sort: [{ field_id: NUMBER_FIELD, dir: "desc" as const }], hidden_field_ids: [], group_by: null, date_field: null, hide_title: false, grouping: null };
  const next = { version: 2 as const, views: [view], active_view_id: "v1", column_widths: { a: 80, b: 4000 } };

  it("saveTableSettings saves views and widths, while old keys and the title stay", async () => {
    tables.page_blocks = fakeTable({ single: { type: "table", content: { title: "T", settings: { pinned_cards: [1], sort: [] } } } });
    expect(await saveTableSettings(BLOCK, next)).toEqual({ ok: true });
    expect(tables.page_blocks.update).toHaveBeenCalledWith({ content: { title: "T", settings: { pinned_cards: [1], sort: [], ...next } } });
  });

  it("saveTableSettings rejects bad widths, a database without a view and an unknown layout", async () => {
    tables.page_blocks = fakeTable({ single: { type: "table", content: {} } });
    for (const bad of [{ column_widths: { a: 71 } }, { column_widths: { a: 4001 } }, { column_widths: { a: 100.5 } }, { views: [] }, { views: [{ ...view, layout: "timeline" as never }] }]) {
      expect((await saveTableSettings(BLOCK, { ...next, ...bad })).ok).toBe(false);
    }
    expect(tables.page_blocks.update).not.toHaveBeenCalled();
  });

  it("saveTableSettings rejects a block that is not a table", async () => {
    tables.page_blocks = fakeTable({ single: { type: "text", content: {} } });
    const result = await saveTableSettings(BLOCK, next);
    expect(result.ok).toBe(false);
    expect(tables.page_blocks.update).not.toHaveBeenCalled();
  });
});

describe("loadTrash", () => {
  beforeEach(() => {
    tables.trash_items = fakeTable({ data: [] });
    tables.money_transactions = fakeTable({ data: [] });
  });

  it("maps pages, rows, books, courses, projects and tasks, without the old Books and Projects pages", async () => {
    tables.pages = fakeTable({
      data: [
        {
          id: PAGE,
          title: "Stara",
          deleted_at: "2026-11-18T10:00:00Z",
          template_key: null,
        },
        { id: BLOCK, title: "Książki", deleted_at: "2026-11-18T10:00:00Z", template_key: "books" },
        { id: ROW, title: "Projekty", deleted_at: "2026-11-18T10:00:00Z", template_key: "projects" },
      ],
    });
    tables.projects = fakeTable({ data: [{ id: "p1", title: "rhytm v3", deleted_at: "2026-11-14T10:00:00Z", project_areas: { name: "Własne" } }] });
    tables.project_tasks = fakeTable({ data: [{ id: "z1", title: "Makiety", deleted_at: "2026-11-13T10:00:00Z", projects: { title: "Portfolio" } }] });
    tables.food_recipes = fakeTable({ data: [{ id: "r1", name: "Makaron z tuńczykiem", time_min: 20, servings: 2, deleted_at: "2026-11-12T10:00:00Z" }] });
    tables.food_products = fakeTable({ data: [{ id: "f1", name: "Ryż", unit: "g", kcal: 350.4, deleted_at: "2026-11-11T10:00:00Z" }] });
    tables.trips = fakeTable({ data: [{ id: "w1", title: "Gdańsk", start_date: "2026-09-04", end_date: "2026-09-06", deleted_at: "2026-11-10T10:00:00Z" }] });
    tables.trip_points = fakeTable({ data: [{ id: "u1", title: "Oceanarium", day: 2, deleted_at: "2026-11-09T10:00:00Z", trips: { title: "Lizbona" } }] });
    tables.trip_bookings = fakeTable({ data: [{ id: "r1", title: "Hostel", code: "", deleted_at: "2026-11-08T10:00:00Z", trips: { title: "Lizbona" } }] });
    tables.trash_items = fakeTable({
      data: [
        { id: "n1", kind: "habit", title: "Woda", detail: "", inside: 4, deleted_at: "2026-11-07T10:00:00Z", start: null, duration: null, recurrence: null },
        { id: "b1", kind: "block", title: "Basen", detail: "Sport", inside: 1, deleted_at: "2026-11-06T10:00:00Z", start: "2026-11-14T18:00:00", duration: "60", recurrence: null },
      ],
    });
    tables.money_transactions = fakeTable({
      data: [
        { id: "t1", kind: "expense", description: "Kino", amount: 38, deleted_at: "2026-11-05T10:00:00Z", money_categories: { name: "Rozrywka" }, trips: null, trip_bookings: null },
        // Deleted together with its trip: it returns with the trip, so it has no entry
        { id: "t2", kind: "expense", description: "Hotel", amount: 500, deleted_at: "2026-11-04T10:00:00Z", money_categories: null, trips: { deleted_at: "2026-11-04T10:00:00Z" }, trip_bookings: null },
      ],
    });
    tables.learn_books = fakeTable({
      data: [
        { id: "k1", title: "Mindset", author: "Carol Dweck", status: "drop", deleted_at: "2026-11-17T10:00:00Z" },
        { id: "k2", title: "Diuna", author: "", status: "now", deleted_at: "2026-11-16T10:00:00Z" },
      ],
    });
    tables.learn_courses = fakeTable({ data: [{ id: "c1", title: "Sieci", platform: "Udemy", deleted_at: "2026-11-15T10:00:00Z" }] });
    rpc.mockImplementation(async (n: string) =>
      n === "trash_page_databases"
        ? { data: [{ id: BLOCK, title: null, page_title: "Dom", rows: 3, deleted_at: "2026-11-19T08:00:00Z" }], error: null }
        : { data: [{ id: ROW, title: "Dune", page_title: "Strony WWW", deleted_at: "2026-11-19T09:00:00Z", children: 2 }], error: null },
    );
    const result = await loadTrash();
    expect(result).toEqual({
      ok: true,
      pages: [{ id: PAGE, title: "Stara", subpages: 0, deletedAt: "2026-11-18T10:00:00Z" }],
      databases: [{ id: BLOCK, title: "", pageTitle: "Dom", rows: 3, deletedAt: "2026-11-19T08:00:00Z" }],
      rows: [
        { id: ROW, title: "Dune", pageTitle: "Strony WWW", children: 2, deletedAt: "2026-11-19T09:00:00Z" },
      ],
      learn: [
        { kind: "book", id: "k1", title: "Mindset", detail: "Książka · Carol Dweck · porzucona", deletedAt: "2026-11-17T10:00:00Z" },
        { kind: "book", id: "k2", title: "Diuna", detail: "Książka", deletedAt: "2026-11-16T10:00:00Z" },
        { kind: "course", id: "c1", title: "Sieci", detail: "Kurs · Udemy", deletedAt: "2026-11-15T10:00:00Z" },
      ],
      projects: [
        { kind: "project", id: "p1", title: "rhytm v3", detail: "Projekt · Własne", inside: 0, deletedAt: "2026-11-14T10:00:00Z" },
        { kind: "task", id: "z1", title: "Makiety", detail: "Zadanie · Projekt · Portfolio", deletedAt: "2026-11-13T10:00:00Z" },
      ],
      habits: [{ id: "n1", title: "Woda", inside: 4, deletedAt: "2026-11-07T10:00:00Z" }],
      blocks: [{ id: "b1", title: "Basen", category: "Sport", inside: 1, start: "2026-11-14T18:00:00", durationMin: 60, series: false, deletedAt: "2026-11-06T10:00:00Z" }],
      transactions: [{ id: "t1", title: "Kino", amount: -38, category: "Rozrywka", deletedAt: "2026-11-05T10:00:00Z" }],
      travel: [
        { kind: "trip", id: "w1", title: "Gdańsk", detail: "Wyjazd · 4–06.09.2026", inside: 0, deletedAt: "2026-11-10T10:00:00Z" },
        { kind: "point", id: "u1", title: "Oceanarium", detail: "Punkt planu · Podróż · Lizbona, dzień 2", deletedAt: "2026-11-09T10:00:00Z" },
        { kind: "booking", id: "r1", title: "Hostel", detail: "Rezerwacja · Podróż · Lizbona", deletedAt: "2026-11-08T10:00:00Z" },
      ],
      food: [
        { kind: "recipe", id: "r1", title: "Makaron z tuńczykiem", detail: "Przepis · 20 min · 2 porcje", deletedAt: "2026-11-12T10:00:00Z" },
        { kind: "product", id: "f1", title: "Ryż", detail: "Produkt · 350 kcal na 100 g", deletedAt: "2026-11-11T10:00:00Z" },
      ],
    });
    // A task deleted on its own waits until its project leaves the trash
    expect(tables.project_tasks.is).toHaveBeenCalledWith("projects.deleted_at", null);
  });

  it("a subpage deleted with its parent or row has no entry, one deleted earlier does", async () => {
    const [together, earlier] = ["2026-11-18T10:00:00Z", "2026-11-17T10:00:00Z"];
    const s = (id: string, parent_id: string | null, deleted_at: string, row_id: string | null = null) => ({ id, title: id, deleted_at, template_key: null, parent_id, row_id });
    tables.pages = fakeTable({ data: [s("a", null, together), s("b", "a", together), s("c", "b", together), s("d", "a", earlier), s("e", "zywa", together, "w1")] });
    for (const t of ["learn_books", "learn_courses", "projects", "project_tasks", "food_recipes", "food_products", "trips", "trip_points", "trip_bookings"]) tables[t] = fakeTable({ data: [] });
    rpc.mockImplementation(async (n: string) => ({ data: n === "trash_page_rows" ? [{ id: "w1", title: "", page_title: "S", children: 0, deleted_at: together }] : [], error: null }));
    const result = await loadTrash();
    expect(result.ok && result.pages.map((p) => [p.id, p.subpages])).toEqual([["a", 2], ["d", 0]]);
  });

  it("a read error in Projects, Travel or Food is logged and the rest of the trash stays", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.pages = fakeTable({ data: [{ id: PAGE, title: "Stara", deleted_at: "2026-11-18T10:00:00Z", template_key: null }] });
    rpc.mockResolvedValue({ data: [], error: null });
    for (const t of ["learn_books", "learn_courses"]) tables[t] = fakeTable({ data: [] });
    for (const t of ["projects", "project_tasks", "food_recipes", "food_products", "trips", "trip_points", "trip_bookings"]) tables[t] = fakeTable({ error: { message: "x" } });
    expect(await loadTrash()).toMatchObject({ ok: true, pages: [{ id: PAGE }], projects: [], travel: [], food: [] });
    expect(log).toHaveBeenCalledTimes(7);
    log.mockRestore();
  });
});


describe("secret field", () => {
  const SECRET_FIELD = "a3000000-0000-4000-8000-000000000009";
  const fieldsWithSecret = [
    ...fields,
    { id: SECRET_FIELD, name: "Hasło", type: "secret", config: {}, position: 2, is_title: false },
  ];
  const SECRET = { v: 1 as const, g: 2, iv: "A".repeat(16), ct: "A".repeat(24) };
  const LOCKED = "Nie zapisano. Sejf musi być odblokowany.";
  const OTHER_TAB = "Sejf zmienił się w innej karcie. Odblokuj go ponownie.";

  beforeEach(() => {
    tables.page_fields = fakeTable({ data: fieldsWithSecret });
    tables.vaults = fakeTable({ single: { status: "active", generation: 2 } });
  });

  it("updateRow rejects a string in a secret field", async () => {
    const result = await updateRow(ROW, { [SECRET_FIELD]: "tajne-haslo" });
    expect(result).toEqual({ ok: false, message: LOCKED });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
  });

  it("updateRow rejects a SecretValue whose g differs from vaults.generation", async () => {
    const result = await updateRow(ROW, { [SECRET_FIELD]: { ...SECRET, g: 1 } });
    expect(result).toEqual({ ok: false, message: OTHER_TAB, code: "stale_generation" });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
  });

  it("updateRow rejects a SecretValue when the vault is not active", async () => {
    tables.vaults = fakeTable({ single: null });
    const result = await updateRow(ROW, { [SECRET_FIELD]: SECRET });
    expect(result).toEqual({ ok: false, message: LOCKED });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
  });

  it("updateRow: vault row with status reset — a wrong g means \"another tab\", a matching g means \"unlocked\"", async () => {
    tables.vaults = fakeTable({ single: { status: "reset", generation: 3 } });
    expect(await updateRow(ROW, { [SECRET_FIELD]: { ...SECRET, g: 2 } })).toEqual({ ok: false, message: OTHER_TAB, code: "stale_generation" });
    expect(await updateRow(ROW, { [SECRET_FIELD]: { ...SECRET, g: 3 } })).toEqual({ ok: false, message: LOCKED });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
  });

  it("addRow: vault row with status reset — a wrong g means \"another tab\", a matching g means \"unlocked\"", async () => {
    tables.vaults = fakeTable({ single: { status: "reset", generation: 3 } });
    expect(await addRow(BLOCK, { [SECRET_FIELD]: { ...SECRET, g: 2 } })).toEqual({ ok: false, message: OTHER_TAB, code: "stale_generation" });
    expect(await addRow(BLOCK, { [SECRET_FIELD]: { ...SECRET, g: 3 } })).toEqual({ ok: false, message: LOCKED });
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
  });

  it("updateRow accepts null and a SecretValue with the current g", async () => {
    expect(await updateRow(ROW, { [SECRET_FIELD]: SECRET })).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenLastCalledWith({
      values: { [TITLE_FIELD]: "Dune", [SECRET_FIELD]: SECRET },
    });
    tables.vaults = fakeTable({ single: null });
    expect(await updateRow(ROW, { [SECRET_FIELD]: null })).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenLastCalledWith({
      values: { [TITLE_FIELD]: "Dune", [SECRET_FIELD]: null },
    });
  });

  it("addRow — the same for secret", async () => {
    tables.page_rows = fakeTable({ single: { id: ROW, values: {}, position: 0, deleted_at: null } });
    expect(await addRow(BLOCK, { [SECRET_FIELD]: "tajne" })).toEqual({ ok: false, message: LOCKED });
    expect(await addRow(BLOCK, { [SECRET_FIELD]: { ...SECRET, g: 9 } })).toEqual({ ok: false, message: OTHER_TAB, code: "stale_generation" });
    expect(tables.page_rows.insert).not.toHaveBeenCalled();

    expect((await addRow(BLOCK, { [SECRET_FIELD]: SECRET })).ok).toBe(true);
    expect(tables.page_rows.insert).toHaveBeenLastCalledWith(
      expect.objectContaining({ values: { [TITLE_FIELD]: "Bez nazwy", [SECRET_FIELD]: SECRET } }),
    );
    expect((await addRow(BLOCK, { [SECRET_FIELD]: null })).ok).toBe(true);
  });

  it("addRow rejects a SecretValue when there is no vaults row", async () => {
    tables.vaults = fakeTable({ single: null });
    expect(await addRow(BLOCK, { [SECRET_FIELD]: SECRET })).toEqual({ ok: false, message: LOCKED });
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
  });

  it("without a vaults row a ct that is too long still means the vault must be unlocked (updateRow and addRow)", async () => {
    tables.vaults = fakeTable({ single: null });
    const tooLong = { ...SECRET, ct: "A".repeat(8196) };
    expect(await updateRow(ROW, { [SECRET_FIELD]: tooLong })).toEqual({ ok: false, message: LOCKED });
    expect(await addRow(BLOCK, { [SECRET_FIELD]: tooLong })).toEqual({ ok: false, message: LOCKED });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
  });

  it("updateRow and addRow reject a ct longer than 8192 characters with their own message; they save without extra keys", async () => {
    const tooLong = { ...SECRET, ct: "A".repeat(8196) };
    const TOO_LONG = "Nie zapisano. Tekst jest za długi.";
    expect(await updateRow(ROW, { [SECRET_FIELD]: tooLong })).toEqual({ ok: false, message: TOO_LONG });
    expect(await addRow(BLOCK, { [SECRET_FIELD]: tooLong })).toEqual({ ok: false, message: TOO_LONG });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
    // Exactly 8192 characters pass; extra keys never reach the database
    const longest = { ...SECRET, ct: "A".repeat(8192) };
    expect(await updateRow(ROW, { [SECRET_FIELD]: { ...longest, plain: "x" } })).toEqual({ ok: true });
    expect(tables.page_rows.update).toHaveBeenLastCalledWith({
      values: { [TITLE_FIELD]: "Dune", [SECRET_FIELD]: longest },
    });
  });

;
});

describe("importCsvRows", () => {
  const NEW_FIELD = "a3000000-0000-4000-8000-000000000009";
  beforeEach(() => {
    tables.page_blocks = fakeTable({ single: { type: "table", page_id: PAGE, content: {} } });
    tables.pages = fakeTable({ single: { is_system: false } });
    tables.page_rows = fakeTable({ data: [], single: { position: 4 } });
  });

  it("refuses a block of a system page (Passwords)", async () => {
    tables.pages = fakeTable({ single: { is_system: true, template_key: "passwords" } });
    const result = await importCsvRows(BLOCK, [], [{ [TITLE_FIELD]: "x" }]);
    expect(result.ok).toBe(false);
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
    expect(tables.page_fields.insert).not.toHaveBeenCalled();
  });

  it("import into subscriptions: overdue renewals first, and a failed save stops the import", async () => {
    tables.pages = fakeTable({ single: { is_system: true, template_key: "subscriptions" } });
    tables.profiles = fakeTable({ single: { timezone: "Europe/Warsaw" } });
    tables.page_fields = fakeTable({ data: fields });
    syncRenewals.mockResolvedValue({ ok: false });
    expect((await importCsvRows(BLOCK, [], [{ [TITLE_FIELD]: "Netflix" }])).ok).toBe(false);
    expect(tables.page_rows.insert).not.toHaveBeenCalled();

    syncRenewals.mockResolvedValue({ ok: true });
    expect((await importCsvRows(BLOCK, [], [{ [TITLE_FIELD]: "Netflix" }])).ok).toBe(true);
    expect(syncRenewals.mock.invocationCallOrder[1]).toBeLessThan(tables.page_rows.insert.mock.invocationCallOrder[0]);
    expect(revalidatePath).toHaveBeenCalledWith("/pieniadze");
  });

  it("a full plan says how many fit", async () => {
    tables.page_fields = fakeTable({ data: fields });
    tables.page_rows = fakeTable({ error: { message: "limit_free:subscriptions" }, single: null });
    tables.page_rows.maybeSingle?.mockResolvedValue({ data: null, error: null });
    expect(await importCsvRows(BLOCK, [], [{ [TITLE_FIELD]: "Netflix" }])).toEqual({ ok: false, message: "W tym pliku jest za dużo wierszy. Twój plan mieści 15 subskrypcji." });
  });

  it("refuses when the block or page is in the trash", async () => {
    tables.page_blocks = fakeTable({ single: null });
    expect(await importCsvRows(BLOCK, [], [{}])).toEqual({ ok: false, message: "Nie znaleziono bloku." });
    expect(tables.page_blocks.is).toHaveBeenCalledWith("deleted_at", null);
    tables.page_blocks = fakeTable({ single: { type: "table", page_id: PAGE, content: {} } });
    tables.pages = fakeTable({ single: null });
    expect(await importCsvRows(BLOCK, [], [{}])).toEqual({ ok: false, message: "Nie znaleziono strony." });
    expect(tables.pages.is).toHaveBeenCalledWith("deleted_at", null);
    expect(tables.page_rows.insert).not.toHaveBeenCalled();
  });

  it("rejects new options with a non-hex color", async () => {
    const result = await importCsvRows(BLOCK, [], [{}], { x: [{ id: "o", label: "A", color: "red" }] });
    expect(result.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("an error in the second batch of rows cleans up rows and new fields and restores options", async () => {
    const CHOICE_FIELD = "a3000000-0000-4000-8000-000000000007";
    const CREATED = "a3000000-0000-4000-8000-000000000009";
    const oldConfig = { options: [{ id: "o1", label: "A", color: "#000" }] };
    tables.page_fields = fakeTable({
      data: [
        fields[0],
        { id: CHOICE_FIELD, name: "Status", type: "status", config: oldConfig, position: 1, is_title: false },
      ],
      single: { id: CREATED, name: "Uwagi", type: "text", config: {}, position: 2, is_title: false },
    });
    const succeeded = { select: vi.fn(() => Promise.resolve({ data: [{ id: "r1" }, { id: "r2" }], error: null })) };
    const failed = { select: vi.fn(() => Promise.resolve({ data: null, error: { message: "x" } })) };
    tables.page_rows.insert.mockReturnValueOnce(succeeded).mockReturnValueOnce(failed);
    const result = await importCsvRows(
      BLOCK,
      [{ name: "Uwagi", type: "text" }],
      Array.from({ length: 501 }, () => ({ [TITLE_FIELD]: "x" })),
      { [CHOICE_FIELD]: [{ id: "o2", label: "B", color: "#15803d" }] },
    );
    expect(result).toEqual({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
    expect(tables.page_rows.delete).toHaveBeenCalled();
    expect(tables.page_rows.in).toHaveBeenCalledWith("id", ["r1", "r2"]);
    expect(tables.page_fields.delete).toHaveBeenCalled();
    expect(tables.page_fields.in).toHaveBeenCalledWith("id", [CREATED]);
    expect(tables.page_fields.update).toHaveBeenLastCalledWith({ config: oldConfig });
    expect(tables.page_rows.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tables.page_fields.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("columns without a mapping get the field defaults (checkbox, select), mapped empty ones do not", async () => {
    const ACTIVE_FIELD = "a3000000-0000-4000-8000-0000000000a1";
    const CATEGORY_FIELD = "a3000000-0000-4000-8000-0000000000a2";
    const CATEGORY_FIELD_2 = "a3000000-0000-4000-8000-0000000000a3";
    tables.page_fields = fakeTable({
      data: [
        fields[0],
        { id: ACTIVE_FIELD, name: "Aktywna", type: "checkbox", config: { default_checked: true }, position: 1, is_title: false },
        {
          id: CATEGORY_FIELD,
          name: "Kategoria",
          type: "select",
          config: { options: [{ id: "o1", label: "A", color: "#000000" }], default_option: "o1" },
          position: 2,
          is_title: false,
        },
        {
          id: CATEGORY_FIELD_2,
          name: "Inna",
          type: "select",
          config: { options: [{ id: "o1", label: "A", color: "#000000" }], default_option: "nie-ma" },
          position: 3,
          is_title: false,
        },
      ],
    });
    const result = await importCsvRows(BLOCK, [], [{ [TITLE_FIELD]: "Netflix" }, { [TITLE_FIELD]: "HBO", [ACTIVE_FIELD]: false, [CATEGORY_FIELD]: null }]);
    expect(result.ok).toBe(true);
    const inserted = tables.page_rows.insert.mock.calls[0][0];
    expect(inserted[0].values).toEqual({ [TITLE_FIELD]: "Netflix", [ACTIVE_FIELD]: true, [CATEGORY_FIELD]: "o1" });
    expect(inserted[1].values).toEqual({ [TITLE_FIELD]: "HBO", [ACTIVE_FIELD]: false });
  });

  it("refuses more than 5000 rows", async () => {
    const result = await importCsvRows(BLOCK, [], Array.from({ length: 5001 }, () => ({})));
    expect(result.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("does not accept a new Secret field", async () => {
    const result = await importCsvRows(BLOCK, [{ name: "H", type: "secret" }], []);
    expect(result.ok).toBe(false);
  });

  it("adds new fields at the end, then rows positioned after the last one; values go through normalizeValue", async () => {
    tables.page_fields = fakeTable({
      data: fields,
      single: { id: NEW_FIELD, name: "Uwagi", type: "text", config: {}, position: 2, is_title: false },
    });
    const result = await importCsvRows(
      BLOCK,
      [{ name: "Uwagi", type: "text" }],
      [
        { [TITLE_FIELD]: "Dune", [NUMBER_FIELD]: "tekst", "new:0": "hej", foreign: "x" },
        { [NUMBER_FIELD]: 5 },
      ],
    );
    expect(result).toEqual({ ok: true, fieldIds: [NEW_FIELD], rowIds: expect.any(Array), count: 2 });
    expect(tables.page_fields.insert).toHaveBeenCalledWith(
      expect.objectContaining({ block_id: BLOCK, user_id: "u1", name: "Uwagi", type: "text", position: 2, is_title: false }),
    );
    const inserted = tables.page_rows.insert.mock.calls[0][0];
    expect(inserted).toHaveLength(2);
    expect(inserted[0]).toMatchObject({ block_id: BLOCK, user_id: "u1", position: 5 });
    expect(inserted[0].values).toEqual({ [TITLE_FIELD]: "Dune", [NEW_FIELD]: "hej" });
    expect(inserted[1]).toMatchObject({ position: 6, values: { [TITLE_FIELD]: "Bez nazwy", [NUMBER_FIELD]: 5 } });
  });

  it("new options extend the config of a select field, and a value outside the options is rejected", async () => {
    const CHOICE_FIELD = "a3000000-0000-4000-8000-000000000007";
    tables.page_fields = fakeTable({
      data: [
        fields[0],
        { id: CHOICE_FIELD, name: "Status", type: "status", config: { options: [{ id: "o1", label: "A", color: "#000" }] }, position: 1, is_title: false },
      ],
    });
    const result = await importCsvRows(
      BLOCK,
      [],
      [{ [CHOICE_FIELD]: "o2" }, { [CHOICE_FIELD]: "zly" }],
      { [CHOICE_FIELD]: [{ id: "o2", label: "B", color: "#15803d" }] },
    );
    expect(result).toEqual({ ok: true, fieldIds: [], rowIds: expect.any(Array), count: 2 });
    expect(tables.page_fields.update).toHaveBeenCalledWith({
      config: { options: [{ id: "o1", label: "A", color: "#000" }, { id: "o2", label: "B", color: "#15803d" }] },
    });
    const inserted = tables.page_rows.insert.mock.calls[0][0];
    expect(inserted[0].values[CHOICE_FIELD]).toBe("o2");
    expect(inserted[1].values[CHOICE_FIELD]).toBeUndefined();
  });

  it("does not save values of secret fields", async () => {
    const SECRET_FIELD = "a3000000-0000-4000-8000-000000000008";
    tables.page_fields = fakeTable({
      data: [fields[0], { id: SECRET_FIELD, name: "Hasło", type: "secret", config: {}, position: 1, is_title: false }],
    });
    await importCsvRows(BLOCK, [], [{ [TITLE_FIELD]: "x", [SECRET_FIELD]: { v: 1, g: 1, iv: "a", ct: "b" } }]);
    const inserted = tables.page_rows.insert.mock.calls[0][0];
    expect(inserted[0].values).toEqual({ [TITLE_FIELD]: "x" });
  });
});
