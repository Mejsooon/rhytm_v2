// Akcje Stron użytkownika (use-page-store); pozostałe akcje tego pliku są w actions.test.ts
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
  addColumn, copyRows, createPage, deleteColumn, fetchLinkTitles, importRows, insertRow, loadTrash, purgePageRows, restoreColumn, restorePageRows, saveColumn, saveRowBody, setRowValues, signImages, updatePage,
} from "./actions";
import { draftOf, emptyDraft } from "./page-model";

const id = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [BLOK, NAZWA, CENA, STATUS, WIERSZ, KOSZ] = [1, 2, 3, 4, 5, 6].map(id);
const OPCJE = [{ id: "o1", label: "Nowy", color: "#3f7350" }];
const pola = [
  { id: NAZWA, name: "Nazwa", type: "text", config: {}, position: 0, is_title: true },
  { id: CENA, name: "Cena", type: "number", config: { number_format: "pln" }, position: 1, is_title: false },
  { id: STATUS, name: "Status", type: "status", config: { options: OPCJE }, position: 2, is_title: false },
];
const cena = { id: CENA, name: "Cena", type: "number" as const, config: { number_format: "pln" as const }, position: 1 };
const ustawienia = { sort: [{ field_id: CENA, dir: "asc" }], filters: [], hidden_field_ids: [], column_summaries: {}, pinned_cards: [], column_widths: {} };
let tables: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.resetAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: null, error: null });
  linkTitles.mockImplementation(async (l: string[]) => l.map((x) => `Tytuł ${x}`));
  tables = {
    page_fields: fakeTable({ data: pola }),
    page_blocks: fakeTable({ single: { content: { name: "T", settings: ustawienia } } }),
    page_rows: fakeTable({ data: [{ id: WIERSZ, values: { [NAZWA]: "A", [CENA]: 5 } }, { id: KOSZ, values: { [NAZWA]: "B", [CENA]: 7 } }] }),
    pages: fakeTable({ data: [] }),
  };
  from.mockImplementation((n: string) => tables[n] ?? fakeTable({ data: [] }));
});

it("bez sesji każda akcja odsyła do logowania", async () => {
  getUser.mockResolvedValue({ data: { user: null } });
  for (const akcja of [() => fetchLinkTitles(["x.pl"]), () => signImages([]), () => setRowValues(BLOK, {}), () => createPage({ start: "blank", title: "A", color: "#18181b" })]) {
    await expect(akcja()).rejects.toThrow("REDIRECT:/logowanie");
  }
  expect(linkTitles).not.toHaveBeenCalled();
});

describe("createPage", () => {
  const bloki = () => rpc.mock.calls[0][1].p_blocks[0];
  it("z szablonu: nazwa z szablonu, gdy pusta; dawnego „websites” nie przyjmuje", async () => {
    rpc.mockResolvedValue({ data: "p1", error: null });
    expect(await createPage({ start: "tpl", template: "films", title: " ", color: "#9a3412" })).toEqual({ ok: true, id: "p1" });
    expect(rpc).toHaveBeenCalledWith("create_page", expect.objectContaining({ p_title: "Filmy i seriale", p_template_key: "films", p_color: "#9a3412" }));
    expect((await createPage({ start: "tpl", template: "websites" as never, title: "X", color: "#9a3412" })).ok).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("pusta wymaga nazwy, a limit planu wraca z rodzajem", async () => {
    expect(await createPage({ start: "blank", title: "  ", color: "#71717a" })).toEqual({ ok: false, message: "Wpisz nazwę strony." });
    rpc.mockResolvedValue({ data: null, error: { message: "limit_free:pages" } });
    expect(await createPage({ start: "blank", title: "A", color: "#71717a" })).toMatchObject({ ok: false, limit: "pages" });
    expect(bloki().fields).toHaveLength(1);
  });
  it("z linków: zły link nie blokuje pozostałych", async () => {
    rpc.mockResolvedValue({ data: "p1", error: null });
    await createPage({ start: "paste", title: "Linki", color: "#71717a", links: ["x.pl", "to nie link"] });
    const { fields, rows } = bloki();
    expect(fields.map((f: { name: string }) => f.name)).toEqual(["Nazwa", "Adres", "Notatka"]);
    expect(rows).toEqual([{ values: { [fields[0].id]: "Tytuł x.pl", [fields[1].id]: "x.pl" } }]);
    expect(await createPage({ start: "paste", title: "Linki", color: "#71717a", links: ["nie"] })).toEqual({ ok: false, message: "Wklej co najmniej jeden poprawny link." });
  });
  it("z CSV: podwiersze mają parent_id", async () => {
    rpc.mockResolvedValue({ data: "p1", error: null });
    await createPage({ start: "csv", title: "Plik", color: "#71717a", csv: { header: ["Nazwa", "Wiersz nadrzędny"], rows: [["A", ""], ["B", "A"]] } });
    const { fields, rows } = bloki();
    expect(fields).toHaveLength(1);
    expect(rows[1].parent_id).toBe(rows[0].id);
  });
});

describe("wiersze", () => {
  it("komórki: sprawdzone wartości idą do bazy, złe i nieznane są odrzucone", async () => {
    rpc.mockResolvedValue({ data: 1, error: null });
    expect(await setRowValues(BLOK, { [WIERSZ]: { [CENA]: 12, [STATUS]: null } })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("set_row_values", { p_block_id: BLOK, p_values: { [WIERSZ]: { [CENA]: 12, [STATUS]: null } } });
    rpc.mockClear();
    for (const zle of [{ [STATUS]: "nie-ma" }, { [id(99)]: 1 }, { [NAZWA]: null }, { [CENA]: "dużo" }]) expect((await setRowValues(BLOK, { [WIERSZ]: zle })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("wiersz usunięty gdzie indziej: mniej zapisanych niż wysłanych", async () => {
    rpc.mockResolvedValue({ data: 0, error: null });
    expect(await setRowValues(BLOK, { [WIERSZ]: { [CENA]: 1 } })).toEqual({ ok: false, message: "Tego wiersza już nie ma. Odśwież stronę." });
  });
  it("nowy wiersz i kopia z treścią", async () => {
    await insertRow(BLOK, { id: id(10), parentId: WIERSZ, values: { [NAZWA]: "X" } });
    expect(rpc).toHaveBeenLastCalledWith("insert_page_rows", { p_block_id: BLOK, p_rows: [{ id: id(10), parent_id: WIERSZ, values: { [NAZWA]: "X" } }] });
    tables.page_rows = fakeTable({ data: [{ id: WIERSZ, values: { [NAZWA]: "A", [CENA]: 5 }, body: [{ id: "k", t: "text", v: "t" }] }] });
    await copyRows(BLOK, [{ from: WIERSZ, id: id(11), parentId: null, position: 4, title: "A (kopia)" }]);
    expect(rpc).toHaveBeenLastCalledWith("insert_page_rows", {
      p_block_id: BLOK,
      p_rows: [{ id: id(11), parent_id: null, position: 4, values: { [NAZWA]: "A (kopia)", [CENA]: 5 }, body: [{ id: "k", t: "text", v: "t" }] }],
    });
    expect((await copyRows(BLOK, [{ from: id(50), id: id(12), parentId: null, position: 4 }])).ok).toBe(false);
  });
  it("podwiersz z nadrzędnym w Koszu mówi, co przywrócić najpierw", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "parent_in_trash", details: "Remont" } });
    expect(await restorePageRows([WIERSZ])).toEqual({ ok: false, message: "Najpierw przywróć wiersz „Remont”." });
  });
  it("Kosz: podwiersz usunięty razem z nadrzędnym nie ma osobnego wpisu", async () => {
    const w = (n: number, parent_id: string | null, deleted_at: string) => ({ id: id(n), parent_id, deleted_at, values: {}, page_blocks: { page_fields: [], pages: { title: "S" } } });
    tables.page_rows = fakeTable({ data: [w(20, null, "t2"), w(21, id(20), "t2"), w(22, id(20), "t1"), w(23, id(40), "t1")] });
    const kosz = await loadTrash();
    expect(kosz.ok && kosz.rows.map((r) => r.id)).toEqual([id(20), id(22), id(23)]);
  });
});

describe("treść i zdjęcia", () => {
  it("konflikt wersji ma kod, a zła treść nie idzie do bazy", async () => {
    rpc.mockResolvedValue({ data: 4, error: null });
    expect(await saveRowBody(WIERSZ, [{ id: "a", t: "text", v: "x" }], 3)).toEqual({ ok: true, version: 4 });
    rpc.mockResolvedValue({ data: null, error: { message: "body_conflict" } });
    expect(await saveRowBody(WIERSZ, [], 3)).toMatchObject({ ok: false, code: "conflict" });
    rpc.mockClear();
    const blok = (o: object) => ({ id: "a", t: "text" as const, v: "x", ...o });
    for (const zla of [[blok({ v: "x".repeat(5001) })], Array(201).fill(blok({})), [blok({ path: "../x.png" })], Array(100).fill(blok({ v: "ą".repeat(5000) }))]) {
      expect((await saveRowBody(WIERSZ, zla, 0)).ok).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it("podpisuje tylko poprawne ścieżki, na godzinę", async () => {
    const path = `${id(1)}/${id(2)}.png`;
    const createSignedUrls = vi.fn().mockResolvedValue({ data: [{ path, signedUrl: "https://s/x" }, { path: "inna", signedUrl: "", error: "brak" }], error: null });
    storageFrom.mockReturnValue({ createSignedUrls });
    expect(await signImages([path])).toEqual({ ok: true, urls: { [path]: "https://s/x" } });
    expect(storageFrom).toHaveBeenCalledWith("page-images");
    expect(createSignedUrls).toHaveBeenCalledWith([path], 3600);
    expect((await signImages(["u1/../x.svg"])).ok).toBe(false);
  });
});

describe("kolumny", () => {
  it("zmiana typu idzie jednym poleceniem, a undo ma wartości także z Kosza i ustawienia sprzed zmiany (Review Focus 2)", async () => {
    const draft = { ...draftOf({ ...cena, isTitle: false }), name: "Kiedy", type: "date" as const };
    const w = await saveColumn(BLOK, CENA, draft);
    expect(tables.page_rows.is).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith("restore_field", {
      p_block_id: BLOK,
      p_field: { id: CENA, name: "Kiedy", type: "date", config: {}, position: 1 },
      p_values: { [WIERSZ]: null, [KOSZ]: null },
      p_settings: expect.objectContaining({ sort: [] }),
    });
    expect(w).toEqual({ ok: true, undo: { field: cena, values: { [WIERSZ]: 5, [KOSZ]: 7 }, settings: ustawienia } });
    if (!w.ok) return;
    await restoreColumn(BLOK, w.undo);
    expect(rpc).toHaveBeenLastCalledWith("restore_field", { p_block_id: BLOK, p_field: cena, p_values: { [WIERSZ]: 5, [KOSZ]: 7 }, p_settings: ustawienia });
  });
  it("wartości czyta stronami po 1000", async () => {
    const wiersze = Array.from({ length: 1001 }, (_, i) => ({ id: id(i + 100), values: { [CENA]: i } }));
    tables.page_rows = fakeTable({ pages: [wiersze.slice(0, 1000), wiersze.slice(1000)] });
    const w = await deleteColumn(BLOK, CENA);
    expect(w.ok && Object.keys(w.undo.values)).toHaveLength(1001);
    expect(rpc).toHaveBeenCalledWith("delete_field", { p_field_id: CENA });
  });
  it("kolumny nazwy nie da się usunąć, a nowy Status trafia do wszystkich wierszy", async () => {
    expect(await deleteColumn(BLOK, NAZWA)).toEqual({ ok: false, message: "Kolumny z nazwą wiersza nie da się usunąć." });
    await addColumn(BLOK, id(30), { ...emptyDraft(), name: "Etap", type: "status", options: OPCJE }, 3);
    expect(rpc).toHaveBeenCalledWith("restore_field", expect.objectContaining({ p_values: { [WIERSZ]: "o1", [KOSZ]: "o1" }, p_settings: null }));
  });
});

describe("import", () => {
  const dane = {
    fields: [{ id: id(31), name: "Uwagi", type: "text" as const, config: {}, position: 3 }],
    options: { [STATUS]: [{ id: "o2", label: "Inny", color: "#d4a20c" }] },
    columns: [NAZWA, STATUS, id(31)],
    rows: [{ id: id(32), parentId: null, position: 9, cells: ["Lampa", "o2", "x"] }],
  };
  it("dopisuje opcje i wstawia wiersze; błąd wierszy zabiera kolumny i opcje z powrotem", async () => {
    expect(await importRows(BLOK, dane)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("insert_page_rows", { p_block_id: BLOK, p_rows: [{ id: id(32), parent_id: null, position: 9, values: { [NAZWA]: "Lampa", [STATUS]: "o2", [id(31)]: "x" } }] });
    rpc.mockImplementation(async (n: string) => ({ data: null, error: n === "insert_page_rows" ? { message: "boom" } : null }));
    expect((await importRows(BLOK, dane)).ok).toBe(false);
    expect(rpc).toHaveBeenLastCalledWith("purge_page_rows", { p_block_id: BLOK, p_ids: [], p_field_ids: [id(31)] });
    expect(tables.page_fields.update).toHaveBeenLastCalledWith({ config: { options: OPCJE } });
  });
  it("cofnięcie zdejmuje opcje z importu", async () => {
    await purgePageRows(BLOK, [id(32)], [id(31)], { [STATUS]: ["o1"] });
    expect(rpc).toHaveBeenCalledWith("purge_page_rows", { p_block_id: BLOK, p_ids: [id(32)], p_field_ids: [id(31)] });
    expect(tables.page_fields.update).toHaveBeenCalledWith({ config: { options: [] } });
  });
});

it("opis strony do 300 znaków", async () => {
  expect((await updatePage(BLOK, { description: "x".repeat(301) })).ok).toBe(false);
  expect(await updatePage(BLOK, { description: "x".repeat(300), color: "#0e7490" })).toEqual({ ok: true });
});
