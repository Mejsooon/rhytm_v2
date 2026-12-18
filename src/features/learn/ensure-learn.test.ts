import { AuthError, AuthSessionMissingError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));

import { ensureLearn } from "./ensure-learn";

const block = (id: string, o = {}) => ({
  id,
  content: {},
  position: 0,
  deleted_at: null,
  page_fields: [{ id: "t", name: "Tytuł", type: "text", config: {}, position: 0, is_title: true }],
  ...o,
});
const row = (id: string, o = {}) => ({ id, values: { t: `Książka ${id}` }, created_at: "2026-10-01T12:00:00+00:00", deleted_at: null, ...o });

let tables: Record<string, ReturnType<typeof fakeTable>>;
const imported = () => rpc.mock.calls[0][1].p_books as { title: string; source_row_id: string; created_at: string; deleted_at: string | null }[];

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: true, error: null });
  tables = {
    learn_settings: fakeTable({ single: null }),
    pages: fakeTable({ data: [{ id: "p1", deleted_at: null, page_blocks: [block("b1", { content: { settings: { year_goal: 24 } } })] }] }),
    page_rows: fakeTable({ pages: [[row("r1")]] }),
  };
  from.mockImplementation((t: string) => tables[t]);
});

describe("ensureLearn", () => {
  it("the first visit moves the books and the goal, the second one does not call the RPC", async () => {
    expect(await ensureLearn()).toBe(true);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("ensure_learn", { p_goal: 24, p_books: [expect.objectContaining({ title: "Książka r1", source_row_id: "r1" })] });
    tables.learn_settings = fakeTable({ single: { user_id: "u1" } });
    expect(await ensureLearn()).toBe(true);
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("1500 rows pass in full, also a row without a creation date", async () => {
    const rows = Array.from({ length: 1500 }, (_, i) => row(`r${i}`, i === 1499 ? { created_at: null } : {}));
    tables.page_rows = fakeTable({ pages: [rows.slice(0, 1000), rows.slice(1000)] });
    await ensureLearn();
    expect(new Set(imported().map((k) => k.source_row_id)).size).toBe(1500);
    expect(Date.parse(imported()[1499].created_at)).not.toBeNaN();
  });

  it("a page in the trash: the books get its deletion date, a row keeps its own date, its goal does not count", async () => {
    tables.pages = fakeTable({
      data: [{ id: "p1", deleted_at: "2026-12-01T10:00:00+00:00", page_blocks: [block("b1", { content: { settings: { year_goal: 24 } } })] }],
    });
    tables.page_rows = fakeTable({ pages: [[row("r1"), row("r2", { deleted_at: "2026-11-20T10:00:00+00:00" })]] });
    await ensureLearn();
    expect(rpc.mock.calls[0][1].p_goal).toBeNull();
    expect(imported().map((k) => k.deleted_at)).toEqual(["2026-12-01T10:00:00+00:00", "2026-11-20T10:00:00+00:00"]);
  });

  it("a goal out of range does not block the import", async () => {
    tables.pages = fakeTable({ data: [{ id: "p1", deleted_at: null, page_blocks: [block("b1", { content: { settings: { year_goal: 5000 } } })] }] });
    expect(await ensureLearn()).toBe(true);
    expect(rpc.mock.calls[0][1].p_goal).toBeNull();
  });

  it("a failed read of the rows gives false and creates nothing, so that the books are not lost", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.page_rows = fakeTable({ error: { message: "x" } });
    expect(await ensureLearn()).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("the goal comes from a live table highest on the page, the first valid one", async () => {
    const withGoal = (id: string, position: number, year_goal: unknown, o = {}) => block(id, { position, content: { settings: { year_goal } }, ...o });
    tables.pages = fakeTable({
      data: [{
        id: "p1",
        deleted_at: null,
        page_blocks: [withGoal("b2", 2, 20), withGoal("b3", 3, 30), withGoal("b1", 1, "x"), withGoal("b0", 0, 10, { deleted_at: "2026-12-01T10:00:00+00:00" })],
      }],
    });
    tables.page_rows = fakeTable({ data: [] });
    await ensureLearn();
    expect(rpc.mock.calls[0][1].p_goal).toBe(20);
  });

  it("also reads pages and rows from the trash, rows ordered by id", async () => {
    await ensureLearn();
    for (const t of [tables.pages, tables.page_rows]) {
      for (const filter of [t.is, t.not, t.eq, t.or]) expect(filter.mock.calls.flat().join(" ")).not.toContain("deleted_at");
    }
    expect(tables.page_rows.order).toHaveBeenCalledWith("id", { ascending: true });
  });

  it("a login error goes to the log, a missing session alone does not", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    getUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() });
    expect(await ensureLearn()).toBe(false);
    expect(log).not.toHaveBeenCalled();
    getUser.mockResolvedValue({ data: { user: null }, error: new AuthError("sieć") });
    expect(await ensureLearn()).toBe(false);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
