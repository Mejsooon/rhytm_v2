import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, storageFrom, linkTitles } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn(), storageFrom: vi.fn(), linkTitles: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc, storage: { from: storageFrom } }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/money/renewals-sync", () => ({ syncRenewals: vi.fn() }));
vi.mock("./link-titles", () => ({ linkTitles }));

import {
  addColumn, addOption, copyRows, deleteColumn, fetchLinkTitles, importRows, insertRow, loadTrash, movePageRows, purgePageRows, restoreColumn, restorePageRows, saveColumn, saveRowBody, setRowValues,
} from "./actions";
import { draftOf, emptyDraft } from "./page-model";

const id = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [BLOCK, NAME, PRICE, STATUS, ROW, TRASHED] = [1, 2, 3, 4, 5, 6].map(id);
const OPTIONS = [{ id: "o1", label: "Nowy", color: "#3f7350" }];
const fields = [
  { id: NAME, name: "Nazwa", type: "text", config: {}, position: 0, is_title: true },
  { id: PRICE, name: "Cena", type: "number", config: { number_format: "pln" }, position: 1, is_title: false },
  { id: STATUS, name: "Status", type: "status", config: { options: OPTIONS }, position: 2, is_title: false },
];
const price = { id: PRICE, name: "Cena", type: "number" as const, config: { number_format: "pln" as const }, position: 1 };
const settings = { sort: [{ field_id: PRICE, dir: "asc" }], filters: [], hidden_field_ids: [], column_summaries: {}, pinned_cards: [], column_widths: {} };
let tables: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.resetAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: null, error: null });
  linkTitles.mockImplementation(async (l: string[]) => l.map((x) => `Tytuł ${x}`));
  tables = {
    page_fields: fakeTable({ data: fields }),
    page_blocks: fakeTable({ single: { content: { name: "T", settings } } }),
    page_rows: fakeTable({ data: [{ id: ROW, values: { [NAME]: "A", [PRICE]: 5 } }, { id: TRASHED, values: { [NAME]: "B", [PRICE]: 7 } }] }),
    pages: fakeTable({ data: [] }),
  };
  from.mockImplementation((n: string) => tables[n] ?? fakeTable({ data: [] }));
});

it("sends every action to sign-in without a session", async () => {
  getUser.mockResolvedValue({ data: { user: null } });
  for (const action of [() => fetchLinkTitles(["x.pl"]), () => setRowValues(BLOCK, {})]) {
    await expect(action()).rejects.toThrow("REDIRECT:/logowanie");
  }
  expect(linkTitles).not.toHaveBeenCalled();
});

describe("rows", () => {
  it("a move sends checked values; a bad value, a foreign id and a missing row are rejected", async () => {
    const move = { positions: { [ROW]: 3 }, parents: { [ROW]: null }, values: { [ROW]: { [STATUS]: "o1" } }, settings: null };
    expect(await movePageRows(BLOCK, move)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("move_page_rows", { p_block_id: BLOCK, p_positions: move.positions, p_parents: move.parents, p_values: move.values, p_settings: null });
    rpc.mockClear();
    expect(await movePageRows(BLOCK, { ...move, values: { [ROW]: { [STATUS]: "nie-ma" } } })).toMatchObject({ ok: false, code: "stale" });
    expect((await movePageRows(BLOCK, { ...move, parents: { x: null } })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { message: "row_missing" } });
    expect(await movePageRows(BLOCK, move)).toMatchObject({ ok: false, code: "stale" });
  });

  it("cells: checked values reach the database, bad and unknown ones are rejected", async () => {
    rpc.mockResolvedValue({ data: 1, error: null });
    expect(await setRowValues(BLOCK, { [ROW]: { [PRICE]: 12, [STATUS]: null } })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("set_row_values", { p_block_id: BLOCK, p_values: { [ROW]: { [PRICE]: 12, [STATUS]: null } } });
    rpc.mockClear();
    for (const bad of [{ [STATUS]: "nie-ma" }, { [id(99)]: 1 }, { [PRICE]: "dużo" }]) expect((await setRowValues(BLOCK, { [ROW]: bad })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(await setRowValues(BLOCK, { [ROW]: { [NAME]: null } })).toEqual({ ok: true });
  });
  it("a row deleted elsewhere, also one in the trash, gives a message instead of a silent save", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0002", message: "row_missing" } });
    expect(await setRowValues(BLOCK, { [ROW]: { [PRICE]: 1 } })).toEqual({ ok: false, message: "Tego wiersza już nie ma. Odśwież stronę.", code: "stale" });
  });
  it("a new row and a copy with its body", async () => {
    await insertRow(BLOCK, { id: id(10), parentId: ROW, values: { [NAME]: "X" } });
    expect(rpc).toHaveBeenLastCalledWith("insert_page_rows", { p_block_id: BLOCK, p_rows: [{ id: id(10), parent_id: ROW, values: { [NAME]: "X" } }] });
    tables.page_rows = fakeTable({ data: [{ id: ROW, values: { [NAME]: "A", [PRICE]: 5 }, body: [{ id: "k", t: "text", v: "t" }], icon: "emoji:🛒" }] });
    await copyRows(BLOCK, [{ from: ROW, id: id(11), parentId: null, position: 4, title: "A (kopia)" }]);
    expect(rpc).toHaveBeenLastCalledWith("insert_page_rows", {
      p_block_id: BLOCK,
      p_rows: [{ id: id(11), parent_id: null, position: 4, values: { [NAME]: "A (kopia)", [PRICE]: 5 }, body: [{ id: "k", t: "text", v: "t" }], icon: "emoji:🛒" }],
    });
    expect((await copyRows(BLOCK, [{ from: id(50), id: id(12), parentId: null, position: 4 }])).ok).toBe(false);
  });
  it("many copies of one large row are refused before they fill the memory", async () => {
    tables.page_rows = fakeTable({ data: [{ id: ROW, values: {}, body: [{ id: "k", t: "text", v: "x".repeat(400_000) }], icon: "" }] });
    const copies = Array.from({ length: 60 }, (_, i) => ({ from: ROW, id: id(100 + i), parentId: null, position: i }));
    expect(await copyRows(BLOCK, copies)).toMatchObject({ ok: false, message: "Za dużo treści naraz. Skopiuj mniej wierszy." });
    expect(rpc).not.toHaveBeenCalled();
    expect((await copyRows(BLOCK, copies.slice(0, 2))).ok).toBe(true);
  });
  it("copying a row with a database in its body: the database gets a new id and its own copy, a trashed one stays; a failed copy takes the rows back", async () => {
    const body = [{ id: "x", type: "database", props: { ref: id(70) } }, { id: "y", type: "database", props: { ref: id(71) } }];
    tables.page_rows = fakeTable({ data: [{ id: ROW, values: {}, body, icon: "" }] });
    tables.page_blocks = fakeTable({ data: [{ id: id(70) }], single: { page_id: id(80) } });
    const copies = [{ from: ROW, id: id(11), parentId: null, position: 4 }];
    const result = await copyRows(BLOCK, copies);
    const newRefs = result.ok ? result.bodies[id(11)].map((b) => b.props?.ref) : [];
    expect(newRefs[0]).not.toBe(id(70));
    expect(newRefs[1]).toBe(id(71));
    expect(rpc).toHaveBeenLastCalledWith("clone_page_database", { p_from: id(70), p_id: newRefs[0], p_page_id: id(80), p_row_id: id(11) });
    rpc.mockImplementation(async (n: string) => ({ data: null, error: n === "clone_page_database" ? { message: "limit_free:pages" } : null }));
    expect(await copyRows(BLOCK, copies)).toMatchObject({ ok: false, limit: "pages" });
    expect(rpc).toHaveBeenLastCalledWith("purge_page_rows", { p_block_id: BLOCK, p_ids: [id(11)], p_field_ids: [] });
  });
  it("a child whose parent is in the trash says what to restore first", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "parent_in_trash", details: "Remont" } });
    expect(await restorePageRows([ROW])).toEqual({ ok: false, message: "Najpierw przywróć wiersz „Remont”." });
  });
  it("trash: entries and the number of children come from the database", async () => {
    rpc.mockResolvedValue({ data: [{ id: id(20), title: "Remont", page_title: "S", deleted_at: "t2", children: 1200 }, { id: id(22), title: " ", page_title: "S", deleted_at: "t1", children: 0 }], error: null });
    const trash = await loadTrash();
    expect(rpc).toHaveBeenCalledWith("trash_page_rows");
    expect(trash.ok && trash.rows).toEqual([
      { id: id(20), title: "Remont", pageTitle: "S", children: 1200, deletedAt: "t2" },
      { id: id(22), title: "Bez nazwy", pageTitle: "S", children: 0, deletedAt: "t1" },
    ]);
  });
  it("new option: the database saves it and returns the option it chose; errors carry a reason", async () => {
    const newOption = { id: "n", label: " Pilne ", color: "#111" };
    rpc.mockResolvedValue({ data: { ...newOption, id: "o7" }, error: null });
    expect(await addOption(STATUS, newOption, [ROW])).toMatchObject({ ok: true, option: { id: "o7" } });
    expect(rpc).toHaveBeenCalledWith("add_field_option", { p_field_id: STATUS, p_option: { ...newOption, label: "Pilne" }, p_row_ids: [ROW] });
    for (const [reason, text] of [["options_limit", "najwyżej 100 opcji"], ["row_missing", "już nie ma"], ["field_changed", "zmienił się"]]) {
      rpc.mockResolvedValue({ data: null, error: { message: reason } });
      expect(await addOption(STATUS, newOption, [])).toEqual({ ok: false, message: expect.stringContaining(text), code: "stale" });
    }
  });
});

describe("body and images", () => {
  it("row body: refs go to the database, a conflict has a code, and a bad body is never sent", async () => {
    rpc.mockResolvedValue({ data: 4, error: null });
    const paragraph = { id: "a", type: "paragraph", props: { start: undefined } };
    expect(await saveRowBody(ROW, [paragraph], 3, [id(70)], [])).toEqual({ ok: true, version: 4 });
    expect(rpc).toHaveBeenCalledWith("save_row_body", { p_row_id: ROW, p_body: [paragraph], p_version: 3, p_removed: [id(70)], p_restored: [] });
    rpc.mockResolvedValue({ data: null, error: { message: "body_conflict" } });
    expect(await saveRowBody(ROW, [], 3, [], [])).toMatchObject({ ok: false, code: "conflict" });
    rpc.mockClear();
    const block = (type: string, props: Record<string, unknown> = {}, children: object[] = []) => ({ id: "a", type, props, children }) as never;
    for (const bad of [
      [block("script")],
      [block("image", { url: "https://obcy.pl/x.png" })],
      [block("paragraph", {}, [block("image", { url: "img:../x.png" })])],
      [block("database", { ref: "x" })],
      Array(2001).fill(block("paragraph")),
      Array(120).fill({ id: "a", type: "paragraph", content: "ą".repeat(5000) }),
    ]) {
      expect((await saveRowBody(ROW, bad, 0, [], [])).ok).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("columns", () => {
  it("a type change is one command, and undo holds the values, trashed rows included, and the settings from before", async () => {
    const draft = { ...draftOf({ ...price, isTitle: false }), name: "Kiedy", type: "date" as const };
    const result = await saveColumn(BLOCK, PRICE, draft);
    expect(tables.page_rows.is).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith("restore_field", {
      p_block_id: BLOCK,
      p_field: { id: PRICE, name: "Kiedy", type: "date", config: {}, position: 1 },
      p_values: { [ROW]: null, [TRASHED]: null },
      p_settings: expect.objectContaining({ version: 2, views: [expect.objectContaining({ sort: [] })] }),
    });
    expect(result).toEqual({ ok: true, undo: { field: price, values: { [ROW]: 5, [TRASHED]: 7 }, settings } });
    if (!result.ok) return;
    await restoreColumn(BLOCK, result.undo);
    expect(rpc).toHaveBeenLastCalledWith("restore_field", { p_block_id: BLOCK, p_field: price, p_values: { [ROW]: 5, [TRASHED]: 7 }, p_settings: settings });
  });
  it("an option added in another tab after the popover opened: the save is rejected; a deliberate removal passes", async () => {
    const status = { id: STATUS, name: "Status", type: "status" as const, config: { options: OPTIONS }, position: 2, isTitle: false };
    const draft = { ...draftOf(status), name: "Etap", options: [{ id: "o9", label: "Inny", color: "#000" }] };
    tables.page_fields = fakeTable({ data: fields.map((p) => (p.id === STATUS ? { ...p, config: { options: [...OPTIONS, { id: "cudza", label: "Pilne", color: "" }] } } : p)) });
    expect(await saveColumn(BLOCK, STATUS, draft)).toMatchObject({ ok: false, code: "stale" });
    expect(rpc).not.toHaveBeenCalled();
    tables.page_fields = fakeTable({ data: fields });
    expect((await saveColumn(BLOCK, STATUS, draft)).ok).toBe(true);
    expect(rpc.mock.calls[0][1].p_field.config).toEqual({ options: draft.options });
  });
  it("undoing the deletion of a recurring amount or renewal date from an old page works, of a secret does not", async () => {
    for (const [type, v, ok] of [["recurring", { amount: 43, cycle: "month" }, true], ["renewal", "2026-12-20", true], ["secret", "jawne", false]] as const) {
      tables.page_fields = fakeTable({ data: [...fields, { id: id(40), name: "Stara", type, config: {}, position: 5, is_title: false }] });
      tables.page_rows = fakeTable({ data: [{ id: ROW, values: { [id(40)]: v } }] });
      const result = await deleteColumn(BLOCK, id(40));
      expect(result.ok).toBe(ok);
      const undo = result.ok ? result.undo : { field: { id: id(40), name: "Stara", type, config: {}, position: 5 }, values: { [ROW]: v }, settings: null };
      rpc.mockClear();
      expect((await restoreColumn(BLOCK, undo)).ok).toBe(ok);
      if (ok) expect(rpc).toHaveBeenCalledWith("restore_field", expect.objectContaining({ p_values: { [ROW]: v } }));
      else expect(rpc).not.toHaveBeenCalled();
    }
  });
  it("reads values in pages of 1000", async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => ({ id: id(i + 100), values: { [PRICE]: i } }));
    tables.page_rows = fakeTable({ pages: [rows.slice(0, 1000), rows.slice(1000)] });
    const result = await deleteColumn(BLOCK, PRICE);
    expect(result.ok && Object.keys(result.undo.values)).toHaveLength(1001);
    expect(rpc).toHaveBeenCalledWith("delete_field", { p_field_id: PRICE });
  });
  it("the name column cannot be deleted, and a new Status reaches every row", async () => {
    expect(await deleteColumn(BLOCK, NAME)).toEqual({ ok: false, message: "Kolumny z nazwą wiersza nie da się usunąć." });
    await addColumn(BLOCK, id(30), { ...emptyDraft(), name: "Etap", type: "status", options: OPTIONS }, 3);
    expect(rpc).toHaveBeenCalledWith("restore_field", expect.objectContaining({ p_values: { [ROW]: "o1", [TRASHED]: "o1" }, p_settings: null }));
  });
});

describe("import", () => {
  const input = {
    fields: [{ id: id(31), name: "Uwagi", type: "text" as const, config: {}, position: 3 }],
    options: { [STATUS]: [{ id: "o2", label: "Inny", color: "#d4a20c" }] },
    columns: [NAME, STATUS, id(31)],
    rows: [{ id: id(32), parentId: null, position: 9, cells: ["Lampa", "o2", "x"] }],
  };
  it("adds options and inserts rows; a row error takes the columns and options back", async () => {
    expect(await importRows(BLOCK, input)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("insert_page_rows", { p_block_id: BLOCK, p_rows: [{ id: id(32), parent_id: null, position: 9, values: { [NAME]: "Lampa", [STATUS]: "o2", [id(31)]: "x" } }] });
    rpc.mockImplementation(async (n: string) => ({ data: null, error: n === "insert_page_rows" ? { message: "boom" } : null }));
    expect((await importRows(BLOCK, input)).ok).toBe(false);
    expect(rpc).toHaveBeenLastCalledWith("purge_page_rows", { p_block_id: BLOCK, p_ids: [], p_field_ids: [id(31)] });
    expect(tables.page_fields.update).toHaveBeenLastCalledWith({ config: { options: OPTIONS } });
  });
  it("retry after a lost response: either the whole import is there or the rest is added, without repeated options", async () => {
    tables.page_rows = fakeTable({ data: [{ id: id(32) }] });
    expect(await importRows(BLOCK, input)).toEqual({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
    tables.page_rows = fakeTable({ data: [] });
    const withOption = [...OPTIONS, input.options[STATUS][0]];
    tables.page_fields = fakeTable({ data: [...fields.map((p) => (p.id === STATUS ? { ...p, config: { options: withOption } } : p)), { ...input.fields[0], is_title: false }] });
    expect(await importRows(BLOCK, input)).toEqual({ ok: true });
    expect(tables.page_fields.upsert).toHaveBeenCalledWith(expect.anything(), { onConflict: "id", ignoreDuplicates: true });
    expect(tables.page_fields.update).toHaveBeenCalledWith({ config: { options: withOption } });
    expect(rpc).toHaveBeenCalledWith("insert_page_rows", expect.anything());
  });
  it("undo removes the options added by the import", async () => {
    await purgePageRows(BLOCK, [id(32)], [id(31)], { [STATUS]: ["o1"] });
    expect(rpc).toHaveBeenCalledWith("purge_page_rows", { p_block_id: BLOCK, p_ids: [id(32)], p_field_ids: [id(31)] });
    expect(tables.page_fields.update).toHaveBeenCalledWith({ config: { options: [] } });
  });
});

