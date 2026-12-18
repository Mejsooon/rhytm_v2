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

const PAGE = "a1000000-0000-4000-8000-000000000001";

let tables: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  tables = {
    learn_settings: fakeTable({ single: { user_id: "u1" } }),
    project_settings: fakeTable({ single: { user_id: "u1" } }),
    pages: fakeTable({
      data: [
        {
          id: PAGE,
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
  from.mockImplementation((name: string) => tables[name]);
});

describe("loadPages", () => {
  it("the page list skips the system page (Passwords module)", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await loadPages();
    expect(tables.pages.eq).toHaveBeenCalledWith("is_system", false);
  });

  it("sets up Projects on entry, and an error there does not take the page list away", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.project_settings = fakeTable({ single: null });
    tables.profiles = fakeTable({ single: { timezone: "Europe/Warsaw" } });
    tables.page_rows = fakeTable({ data: [] });
    tables.pages = fakeTable({ data: [{ id: PAGE, template_key: null, page_blocks: [{ position: 0, page_fields: [], page_rows: [{ count: 3 }] }] }] });
    rpc.mockImplementation(async (name: string) => (name === "ensure_projects" ? { data: null, error: { message: "boom" } } : { data: [], error: null }));
    expect(await loadPages()).toHaveLength(1);
    expect(rpc).toHaveBeenCalledWith("ensure_projects", expect.anything());
    log.mockRestore();
  });

  it("claim_pending_pages → ['Websites'] creates one page from the sites template; does not ask about \"Projects\"", async () => {
    rpc.mockImplementation(async (name: string) =>
      name === "claim_pending_pages"
        ? { data: ["Websites"], error: null }
        : { data: PAGE, error: null },
    );
    await loadPages();
    expect(rpc).toHaveBeenCalledWith("claim_pending_pages", {
      p_available: ["Subscriptions", "Websites"],
    });
    const created = rpc.mock.calls.filter((c) => c[0] === "create_page");
    expect(created).toHaveLength(1);
    expect(created[0][1]).toMatchObject({
      p_title: "Strony internetowe",
      p_template_key: "sites",
    });
  });

  it("Passwords in pending_pages is not claimed (it is a module)", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await loadPages();
    const claim = rpc.mock.calls.find((c) => c[0] === "claim_pending_pages");
    expect(claim?.[1].p_available).not.toContain("Passwords");
  });

  it("Passwords, Books and Projects from claim create nothing and do not return to the queue", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockImplementation(async (name: string) =>
      name === "claim_pending_pages"
        ? { data: ["Passwords", "Books", "Projects"], error: null }
        : { data: PAGE, error: null },
    );
    tables.profiles = fakeTable();
    await loadPages();
    expect(rpc.mock.calls.filter((c) => c[0] === "create_page")).toHaveLength(0);
    expect(tables.profiles.update).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("does not call create_page when claim_pending_pages is empty", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await loadPages();
    expect(rpc.mock.calls.filter((c) => c[0] === "create_page")).toHaveLength(0);
  });

  it("when create_page fails after claim, the name returns to pending_pages", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.profiles = fakeTable({ single: { pending_pages: ["Subscriptions"] } });
    rpc.mockImplementation(async (name: string) =>
      name === "claim_pending_pages"
        ? { data: ["Websites"], error: null }
        : { data: null, error: { message: "boom" } },
    );
    await loadPages();
    expect(tables.profiles.update).toHaveBeenCalledWith({
      pending_pages: ["Subscriptions", "Websites"],
    });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("create_page returning 23505 (the module exists) is a success: the name does not return, no log", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.profiles = fakeTable({ single: { pending_pages: [] } });
    rpc.mockImplementation(async (name: string) =>
      name === "claim_pending_pages"
        ? { data: ["Websites"], error: null }
        : { data: null, error: { code: "23505", message: "duplicate key" } },
    );
    await loadPages();
    expect(tables.profiles.update).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it.each([
    ["błąd odczytu profilu", { error: { message: "boom" } }],
    ["brak profilu", { single: null }],
  ])("when create_page fails and %s, pending_pages is not overwritten", async (_description, result) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.profiles = fakeTable(result);
    rpc.mockImplementation(async (name: string) =>
      name === "claim_pending_pages"
        ? { data: ["Websites"], error: null }
        : { data: null, error: { message: "boom" } },
    );
    await loadPages();
    expect(tables.profiles.update).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });

  it("maps columns to camelCase and sums the rows of the tables", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const pages = await loadPages();
    expect(pages).toEqual([
      { id: PAGE, title: "Strony WWW", icon: "▦", color: "#18181b", favorite: true, templateKey: "websites", position: 0, rowCount: 5, children: [] },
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
    // The old hidden flag does not hide a page: there is no way to show it again
    expect(tables.pages.eq).not.toHaveBeenCalledWith("hidden", expect.anything());
  });

  it("the old Books and Projects pages are not listed, a page without a template stays", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const page = (id: string, template_key: string | null) => ({ id, title: id, icon: "▦", favorite: false, template_key, position: 0, page_blocks: [] });
    tables.pages = fakeTable({ data: [page("k", "books"), page("p", "projects"), page("z", null)] });
    expect((await loadPages()).map((s) => s.id)).toEqual(["z"]);
  });

  it("a failed Learn setup does not throw: the page list returns as usual and the error is logged", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.learn_settings = fakeTable({ single: null });
    tables.pages = fakeTable({ data: [{ id: PAGE, title: "Strony WWW", icon: "▦", favorite: false, template_key: "websites", position: 0, page_blocks: [] }] });
    rpc.mockImplementation(async (name: string) =>
      name === "ensure_learn" ? { data: null, error: { message: "boom" } } : { data: [], error: null },
    );
    expect(await loadPages()).toHaveLength(1);
    expect(rpc).toHaveBeenCalledWith("ensure_learn", { p_goal: null, p_books: [] });
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  it("subpages are not listed, a top-level page knows all its descendants; a subpage without a live parent stays", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const page = (id: string, parent_id: string | null) => ({ id, title: id, icon: "", color: "#18181b", favorite: false, template_key: null, position: 0, parent_id, page_blocks: [] });
    tables.pages = fakeTable({ data: [page("a", null), page("wnuk", "dziecko"), page("dziecko", "a"), page("sierota", "w-koszu")] });
    expect((await loadPages()).map((s) => [s.id, s.children])).toEqual([["a", ["dziecko", "wnuk"]], ["sierota", []]]);
  });

  it("the row counter counts top-level rows only", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await loadPages();
    expect(tables.pages.is).toHaveBeenCalledWith("page_blocks.page_rows.parent_id", null);
  });

  it("without a session returns an empty list without queries", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect(await loadPages()).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("loadPage", () => {
  it("returns null for a bad id and for a missing page", async () => {
    expect(await loadPage("nie-uuid")).toBeNull();
    tables = {
      pages: fakeTable({ single: null }),
      profiles: fakeTable({ single: null }),
      page_blocks: fakeTable({ data: [] }),
    };
    expect(await loadPage(PAGE)).toBeNull();
  });

  it("builds a document with a database and a subpage; an old page without a document gets its description", async () => {
    tables = {
      pages: fakeTable({
        single: { id: PAGE, title: "T", icon: "lucide:globe", favorite: false, color: "#0e7490", description: "Opis", cover: null, narrow: false, body: null, body_version: 0, parent_id: "nad", row_id: null },
        data: [
          { id: "nad", title: "Dom", icon: "", color: "#71717a", parent_id: null, row_id: null },
          { id: "pod", title: "Kuchnia", icon: "", color: "#71717a", parent_id: PAGE, row_id: null },
          { id: "z-wiersza", title: "Blat", icon: "", color: "#71717a", parent_id: PAGE, row_id: "r1" },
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
    const result = (await loadPage(PAGE))!;
    expect(result.page).toMatchObject({ parent: { id: "nad", title: "Dom" }, color: "#0e7490", rowId: null });
    // A subpage from a row body belongs to the row, not to the page document
    expect(result.doc.map((b) => [b.type, b.props?.ref])).toEqual([["paragraph", undefined], ["database", "b1"], ["page", "pod"]]);
    expect(result.subpages.map((s) => s.id)).toEqual(["nad", "pod", "z-wiersza"]);
    const [database] = result.databases;
    expect(database).toMatchObject({ id: "b1", title: "Zakupy", fresh: false });
    expect(database.fields[0].isTitle).toBe(true);
    expect(database.rows[0]).toMatchObject({ id: "r1", bodyVersion: 2, icon: "emoji:🛒", body: [{ id: "k", type: "paragraph" }] });
    expect(database.rows[1].parentId).toBe("r1");
    expect(tables.page_rows.is).toHaveBeenCalledWith("deleted_at", null);
  });
});
