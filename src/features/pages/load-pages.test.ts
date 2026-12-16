import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from, rpc }),
}));

import { loadPages } from "./load-pages";
import { loadPage } from "./load-page";

const STRONA = "a1000000-0000-4000-8000-000000000001";

let tables: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  tables = {
    // Nauka i Projekty już założone
    learn_settings: fakeTable({ single: { user_id: "u1" } }),
    project_settings: fakeTable({ single: { user_id: "u1" } }),
    pages: fakeTable({
      data: [
        {
          id: STRONA,
          title: "Strony WWW",
          icon: "▦",
          color: "#18181b",
          parent_id: null,
          favorite: true,
          template_key: "websites",
          position: 0,
          page_blocks: [{ page_rows: [{ count: 3 }] }, { page_rows: [{ count: 2 }] }],
        },
        {
          id: "a1000000-0000-4000-8000-000000000002",
          title: "",
          icon: "▦",
          color: "#18181b",
          parent_id: null,
          favorite: false,
          template_key: null,
          position: 1,
          page_blocks: [{ page_rows: [{ count: 0 }] }],
        },
      ],
    }),
  };
  from.mockImplementation((nazwa: string) => tables[nazwa]);
});

describe("loadPages", () => {
  it("lista stron pomija stronę systemową (moduł Hasła)", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await loadPages();
    expect(tables.pages.eq).toHaveBeenCalledWith("is_system", false);
  });

  it("zakłada Projekty przy wejściu, a ich błąd nie zabiera listy stron", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.project_settings = fakeTable({ single: null });
    tables.profiles = fakeTable({ single: { timezone: "Europe/Warsaw" } });
    tables.page_rows = fakeTable({ data: [] });
    tables.pages = fakeTable({ data: [{ id: STRONA, template_key: null, page_blocks: [{ position: 0, page_fields: [], page_rows: [{ count: 3 }] }] }] });
    rpc.mockImplementation(async (nazwa: string) => (nazwa === "ensure_projects" ? { data: null, error: { message: "boom" } } : { data: [], error: null }));
    expect(await loadPages()).toHaveLength(1);
    expect(rpc).toHaveBeenCalledWith("ensure_projects", expect.anything());
    log.mockRestore();
  });

  it("claim_pending_pages → ['Websites'] tworzy jedną stronę z szablonu sites; o „Projects” nie pyta", async () => {
    rpc.mockImplementation(async (nazwa: string) =>
      nazwa === "claim_pending_pages"
        ? { data: ["Websites"], error: null }
        : { data: STRONA, error: null },
    );
    await loadPages();
    expect(rpc).toHaveBeenCalledWith("claim_pending_pages", {
      p_available: ["Subscriptions", "Websites"],
    });
    const utworzenia = rpc.mock.calls.filter((c) => c[0] === "create_page");
    expect(utworzenia).toHaveLength(1);
    expect(utworzenia[0][1]).toMatchObject({
      p_title: "Strony internetowe",
      p_template_key: "sites",
    });
  });

  it("Passwords w pending_pages nie jest pobierane (to moduł)", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await loadPages();
    const claim = rpc.mock.calls.find((c) => c[0] === "claim_pending_pages");
    expect(claim?.[1].p_available).not.toContain("Passwords");
  });

  it("Passwords, Books i Projects z claim niczego nie zakładają i nie wracają do kolejki", async () => {
    const blad = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockImplementation(async (nazwa: string) =>
      nazwa === "claim_pending_pages"
        ? { data: ["Passwords", "Books", "Projects"], error: null }
        : { data: STRONA, error: null },
    );
    tables.profiles = fakeTable();
    await loadPages();
    expect(rpc.mock.calls.filter((c) => c[0] === "create_page")).toHaveLength(0);
    expect(tables.profiles.update).not.toHaveBeenCalled();
    expect(blad).not.toHaveBeenCalled();
    blad.mockRestore();
  });

  it("przy pustym claim_pending_pages nie woła create_page", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await loadPages();
    expect(rpc.mock.calls.filter((c) => c[0] === "create_page")).toHaveLength(0);
  });

  it("gdy create_page zawiedzie po claim, wraca nazwę do pending_pages", async () => {
    const blad = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.profiles = fakeTable({ single: { pending_pages: ["Subscriptions"] } });
    rpc.mockImplementation(async (nazwa: string) =>
      nazwa === "claim_pending_pages"
        ? { data: ["Websites"], error: null }
        : { data: null, error: { message: "boom" } },
    );
    await loadPages();
    expect(tables.profiles.update).toHaveBeenCalledWith({
      pending_pages: ["Subscriptions", "Websites"],
    });
    expect(blad).toHaveBeenCalled();
    blad.mockRestore();
  });

  it("gdy create_page zwróci 23505 (moduł już jest), to sukces: nazwa nie wraca, bez logu", async () => {
    const blad = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.profiles = fakeTable({ single: { pending_pages: [] } });
    rpc.mockImplementation(async (nazwa: string) =>
      nazwa === "claim_pending_pages"
        ? { data: ["Websites"], error: null }
        : { data: null, error: { code: "23505", message: "duplicate key" } },
    );
    await loadPages();
    expect(tables.profiles.update).not.toHaveBeenCalled();
    expect(blad).not.toHaveBeenCalled();
    blad.mockRestore();
  });

  it.each([
    ["błąd odczytu profilu", { error: { message: "boom" } }],
    ["brak profilu", { single: null }],
  ])("gdy create_page zawiedzie, a %s — nie nadpisuje pending_pages", async (_opis, wynik) => {
    const blad = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.profiles = fakeTable(wynik);
    rpc.mockImplementation(async (nazwa: string) =>
      nazwa === "claim_pending_pages"
        ? { data: ["Websites"], error: null }
        : { data: null, error: { message: "boom" } },
    );
    await loadPages();
    expect(tables.profiles.update).not.toHaveBeenCalled();
    expect(blad).toHaveBeenCalledTimes(2);
    blad.mockRestore();
  });

  it("mapuje kolumny na camelCase i sumuje wiersze tabel", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const strony = await loadPages();
    expect(strony).toEqual([
      { id: STRONA, title: "Strony WWW", icon: "▦", color: "#18181b", favorite: true, templateKey: "websites", position: 0, rowCount: 5, children: [] },
      {
        id: "a1000000-0000-4000-8000-000000000002",
        title: "",
        icon: "▦",
        color: "#18181b",
        favorite: false,
        templateKey: null,
        position: 1,
        rowCount: 0,
        children: [],
      },
    ]);
    expect(tables.pages.is).toHaveBeenCalledWith("deleted_at", null);
    // Dawne ukrycie modułu nie chowa strony: nie ma już jak jej odkryć
    expect(tables.pages.eq).not.toHaveBeenCalledWith("hidden", expect.anything());
  });

  it("dawne strony Książek i Projektów nie są na liście, strona bez szablonu zostaje", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const strona = (id: string, template_key: string | null) => ({ id, title: id, icon: "▦", favorite: false, template_key, position: 0, page_blocks: [] });
    tables.pages = fakeTable({ data: [strona("k", "books"), strona("p", "projects"), strona("z", null)] });
    expect((await loadPages()).map((s) => s.id)).toEqual(["z"]);
  });

  it("nieudane założenie Nauki nie rzuca: lista stron wraca jak zwykle, błąd jest w logu", async () => {
    const blad = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.learn_settings = fakeTable({ single: null });
    tables.pages = fakeTable({ data: [{ id: STRONA, title: "Strony WWW", icon: "▦", favorite: false, template_key: "websites", position: 0, page_blocks: [] }] });
    rpc.mockImplementation(async (nazwa: string) =>
      nazwa === "ensure_learn" ? { data: null, error: { message: "boom" } } : { data: [], error: null },
    );
    expect(await loadPages()).toHaveLength(1);
    expect(rpc).toHaveBeenCalledWith("ensure_learn", { p_goal: null, p_books: [] });
    expect(blad).toHaveBeenCalledOnce();
    blad.mockRestore();
  });

  it("podstrony nie są na liście, strona główna zna wszystkich potomków; podstrona bez żywej nadrzędnej zostaje", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const strona = (id: string, parent_id: string | null) => ({ id, title: id, icon: "", color: "#18181b", favorite: false, template_key: null, position: 0, parent_id, page_blocks: [] });
    tables.pages = fakeTable({ data: [strona("a", null), strona("wnuk", "dziecko"), strona("dziecko", "a"), strona("sierota", "w-koszu")] });
    expect((await loadPages()).map((s) => [s.id, s.children])).toEqual([["a", ["dziecko", "wnuk"]], ["sierota", []]]);
  });

  it("licznik wierszy liczy tylko wiersze główne", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await loadPages();
    expect(tables.pages.is).toHaveBeenCalledWith("page_blocks.page_rows.parent_id", null);
  });

  it("bez sesji zwraca pustą listę bez zapytań", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect(await loadPages()).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("loadPage", () => {
  it("zwraca null dla złego id i dla nieistniejącej strony", async () => {
    expect(await loadPage("nie-uuid")).toBeNull();
    tables = {
      pages: fakeTable({ single: null }),
      profiles: fakeTable({ single: null }),
      page_blocks: fakeTable({ data: [] }),
    };
    expect(await loadPage(STRONA)).toBeNull();
  });

  it("składa dokument z bazą i podstroną; dawna strona bez dokumentu dostaje opis", async () => {
    tables = {
      pages: fakeTable({
        single: { id: STRONA, title: "T", icon: "lucide:globe", favorite: false, color: "#0e7490", description: "Opis", cover: null, narrow: false, body: null, body_version: 0, parent_id: "nad", row_id: null },
        data: [
          { id: "nad", title: "Dom", icon: "", color: "#71717a", parent_id: null, row_id: null },
          { id: "pod", title: "Kuchnia", icon: "", color: "#71717a", parent_id: STRONA, row_id: null },
          { id: "z-wiersza", title: "Blat", icon: "", color: "#71717a", parent_id: STRONA, row_id: "r1" },
        ],
      }),
      profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
      page_blocks: fakeTable({ data: [{ id: "b1", content: { name: "T", title: "Zakupy" } }] }),
      page_fields: fakeTable({ data: [{ id: "f1", block_id: "b1", name: "Nazwa", type: "text", config: {}, position: 0, is_title: true }] }),
      page_rows: fakeTable({
        data: [
          { id: "r1", block_id: "b1", values: { f1: "x" }, position: 0, deleted_at: null, updated_at: null, parent_id: null, body: [{ id: "k", t: "text", v: "dawna" }], body_version: 2, icon: "emoji:🛒" },
          { id: "r2", block_id: "b1", values: {}, position: 1, deleted_at: null, updated_at: null, parent_id: "r1", body: [], body_version: 0, icon: "" },
        ],
      }),
    };
    const w = (await loadPage(STRONA))!;
    expect(w.page).toMatchObject({ parent: { id: "nad", title: "Dom" }, color: "#0e7490", rowId: null });
    // Podstrona z treści wiersza należy do wiersza, nie do dokumentu strony
    expect(w.doc.map((b) => [b.type, b.props?.ref])).toEqual([["paragraph", undefined], ["database", "b1"], ["page", "pod"]]);
    expect(w.subpages.map((s) => s.id)).toEqual(["nad", "pod", "z-wiersza"]);
    const [baza] = w.databases;
    expect(baza).toMatchObject({ id: "b1", title: "Zakupy", fresh: false });
    expect(baza.fields[0].isTitle).toBe(true);
    expect(baza.rows[0]).toMatchObject({ id: "r1", bodyVersion: 2, icon: "emoji:🛒", body: [{ id: "k", type: "paragraph" }] });
    expect(baza.rows[1].parentId).toBe("r1");
    expect(tables.page_rows.is).toHaveBeenCalledWith("deleted_at", null);
  });
});
