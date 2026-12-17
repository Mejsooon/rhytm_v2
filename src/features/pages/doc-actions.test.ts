import { beforeEach, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));

import { createBlankPage, createSubpage, duplicatePage, fillDatabase, restoreDatabase, savePageBody, setDatabase, setRowIcon, updatePage } from "./doc-actions";

const id = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let tables: Record<string, ReturnType<typeof fakeTable>>;
beforeEach(() => {
  vi.resetAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: null, error: null });
  tables = {
    pages: fakeTable({ single: { id: id(1), position: 4, title: "Dom" } }),
    page_blocks: fakeTable({ single: { content: { title: "Stary", fresh: true, settings: { version: 2 } } } }),
    page_rows: fakeTable({ data: [{ id: id(3) }] }),
  };
  from.mockImplementation((n: string) => tables[n]);
});

it("bez sesji akcje odsyłają do logowania", async () => {
  getUser.mockResolvedValue({ data: { user: null } });
  for (const akcja of [() => createBlankPage(), () => savePageBody(id(1), [], 0, [], []), () => duplicatePage(id(1)), () => restoreDatabase(id(2))]) await expect(akcja()).rejects.toThrow("REDIRECT:/logowanie");
});

it("pusta strona idzie na koniec listy i odświeża pasek; podstrona zna nadrzędną i wiersz, a paska nie rusza", async () => {
  expect(await createBlankPage()).toEqual({ ok: true, id: id(1) });
  expect(tables.pages.insert).toHaveBeenCalledWith({ title: "", icon: "", body: [], position: 5, parent_id: null, row_id: null });
  expect(revalidatePath).toHaveBeenCalledTimes(1);
  await createSubpage(id(1), id(3));
  expect(tables.pages.insert).toHaveBeenLastCalledWith(expect.objectContaining({ parent_id: id(1), row_id: id(3) }));
  expect(revalidatePath).toHaveBeenCalledTimes(1);
  expect((await createSubpage("x", null)).ok).toBe(false);
});

it("dokument: konflikt i brak strony mają kody, limit planu ma rodzaj", async () => {
  rpc.mockResolvedValue({ data: 3, error: null });
  expect(await savePageBody(id(1), [], 2, [id(2)], [])).toEqual({ ok: true, version: 3 });
  for (const [error, wynik] of [
    [{ message: "body_conflict" }, { code: "conflict" }],
    [{ code: "P0002", message: "Nie znaleziono strony" }, { code: "stale" }],
    [{ message: "limit_free:pages" }, { limit: "pages" }],
  ] as const) {
    rpc.mockResolvedValue({ data: null, error });
    expect(await savePageBody(id(1), [], 2, [], [id(2)])).toMatchObject({ ok: false, ...wynik });
  }
});

it("nagłówek strony: zła ikona i okładka odrzucone", async () => {
  expect(await updatePage(id(1), { title: " Dom ", icon: "emoji:🏠", cover: 5, narrow: true })).toEqual({ ok: true });
  expect(tables.pages.update).toHaveBeenCalledWith({ title: "Dom", icon: "emoji:🏠", cover: 5, narrow: true });
  for (const zle of [{ icon: "▦" }, { cover: 6 }, { title: "x".repeat(201) }]) expect((await updatePage(id(1), zle)).ok).toBe(false);
  expect(tables.pages.update).toHaveBeenCalledTimes(1);
});

it("tytuł bazy nie rusza jej widoków", async () => {
  expect(await setDatabase(id(2), { title: "Nowy" })).toEqual({ ok: true });
  expect(tables.page_blocks.update).toHaveBeenCalledWith({ content: { title: "Nowy", fresh: true, settings: { version: 2 } } });
});

it("szablon albo CSV: wartości sprawdzone, kolumny po kolei; baza z wierszami odmawia", async () => {
  const [N, C] = [id(10), id(11)];
  const widok = { id: "v", name: "Tabela", icon: "", layout: "table" as const, filters: [], sort: [], hidden_field_ids: [], group_by: null, date_field: null, hide_title: false, grouping: null };
  const dane = {
    title: "Zakupy",
    settings: { version: 2 as const, views: [widok], active_view_id: "v", column_widths: {} },
    fields: [
      { id: C, name: "Cena", type: "number" as const, config: {}, position: 1, isTitle: false },
      { id: N, name: "Nazwa", type: "text" as const, config: {}, position: 0, isTitle: true },
    ],
    columns: [N, C],
    rows: [{ id: id(20), parentId: null, position: 0, cells: ["Lampa", "dużo"] }],
  };
  expect(await fillDatabase(id(2), dane)).toEqual({ ok: true });
  const { p_fields, p_rows, p_content } = rpc.mock.calls[0][1];
  expect(p_fields.map((f: { name: string }) => f.name)).toEqual(["Nazwa", "Cena"]);
  expect(p_rows).toEqual([{ id: id(20), parent_id: null, position: 0, values: { [N]: "Lampa" } }]);
  expect(p_content).toMatchObject({ title: "Zakupy", fresh: false });
  expect((await fillDatabase(id(2), { ...dane, fields: [dane.fields[0]] })).ok).toBe(false);
  rpc.mockResolvedValue({ data: null, error: { message: "database_not_empty" } });
  expect(await fillDatabase(id(2), dane)).toMatchObject({ ok: false, code: "stale" });
});

it("ikona wiersza, którego już nie ma, i baza, której wiersz jest w Koszu", async () => {
  tables.page_rows = fakeTable({ data: [] });
  expect(await setRowIcon(id(3), "")).toMatchObject({ ok: false, code: "stale" });
  tables.page_blocks = fakeTable({ error: { message: "parent_in_trash", details: "Kuchnia" } });
  expect(await restoreDatabase(id(2))).toEqual({ ok: false, message: "Najpierw przywróć wiersz „Kuchnia”." });
});
