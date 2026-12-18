import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));

import { ensureProjects } from "./ensure-projects";

const pageBlock = (id: string, o = {}) => ({
  id,
  position: 0,
  deleted_at: null,
  page_fields: [
    { id: "t", name: "Nazwa", type: "text", config: {}, position: 0, is_title: true },
    { id: "s", name: "Status", type: "status", config: { options: [{ id: "wip", label: "W toku", color: "" }] }, position: 1, is_title: false },
    { id: "a", name: "Obszar", type: "select", config: { options: [{ id: "dom", label: "Dom", color: "" }] }, position: 2, is_title: false },
  ],
  ...o,
});
const row = (id: string, o = {}) => ({ id, values: { t: `Projekt ${id}`, s: "wip", a: "dom" }, created_at: "2026-10-01T12:00:00+00:00", deleted_at: null, ...o });

let tables: Record<string, ReturnType<typeof fakeTable>>;
const imported = () => rpc.mock.calls[0][1].p_projects as { source_row_id: string; created_at: string; resumed_on: string; deleted_at: string | null }[];

beforeEach(() => {
  vi.clearAllMocks();
  // In Auckland it is already 18.11
  vi.useFakeTimers({ now: new Date("2026-11-17T12:00:00Z"), toFake: ["Date"] });
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: true, error: null });
  tables = {
    project_settings: fakeTable({ single: null }),
    profiles: fakeTable({ single: { timezone: "Pacific/Auckland" } }),
    pages: fakeTable({ data: [{ id: "p1", deleted_at: null, page_blocks: [pageBlock("b1")] }] }),
    page_rows: fakeTable({ pages: [[row("r1")]] }),
  };
  from.mockImplementation((t: string) => tables[t]);
  return () => vi.useRealTimers();
});

describe("ensureProjects", () => {
  it("the first visit imports projects and areas with the day in the profile time zone, the second does not call the RPC", async () => {
    expect(await ensureProjects()).toBe(true);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("ensure_projects", {
      p_areas: ["Dom"],
      p_projects: [expect.objectContaining({ title: "Projekt r1", area: "Dom", status: "wip", resumed_on: "2026-11-18", source_row_id: "r1" })],
    });
    expect(tables.pages.eq).toHaveBeenCalledWith("template_key", "projects");
    tables.project_settings = fakeTable({ single: { user_id: "u1" } });
    expect(await ensureProjects()).toBe(true);
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("all 1500 rows get through, also a row without a creation date", async () => {
    const rows = Array.from({ length: 1500 }, (_, i) => row(`r${i}`, i === 1499 ? { created_at: null } : {}));
    tables.page_rows = fakeTable({ pages: [rows.slice(0, 1000), rows.slice(1000)] });
    await ensureProjects();
    expect(new Set(imported().map((p) => p.source_row_id)).size).toBe(1500);
    expect(Date.parse(imported()[1499].created_at)).not.toBeNaN();
  });

  it("trash: projects from a page in the trash get its deletion date, a row's own date stays", async () => {
    tables.pages = fakeTable({ data: [{ id: "p1", deleted_at: "2026-12-01T10:00:00+00:00", page_blocks: [pageBlock("b1")] }] });
    tables.page_rows = fakeTable({ pages: [[row("r1"), row("r2", { deleted_at: "2026-11-20T10:00:00+00:00" })]] });
    await ensureProjects();
    expect(imported().map((p) => p.deleted_at)).toEqual(["2026-12-01T10:00:00+00:00", "2026-11-20T10:00:00+00:00"]);
    for (const t of [tables.pages, tables.page_rows]) {
      for (const filter of [t.is, t.not, t.eq, t.or]) expect(filter.mock.calls.flat().join(" ")).not.toContain("deleted_at");
    }
  });

  it.each(["profiles", "pages", "page_rows"])("a read error in %s gives false and creates nothing, so that no projects are lost", async (table) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tables[table] = fakeTable({ error: { message: "x" } });
    expect(await ensureProjects()).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
