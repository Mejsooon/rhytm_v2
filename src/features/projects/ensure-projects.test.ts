import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));

import { ensureProjects } from "./ensure-projects";

const blok = (id: string, o = {}) => ({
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
const wiersz = (id: string, o = {}) => ({ id, values: { t: `Projekt ${id}`, s: "wip", a: "dom" }, created_at: "2026-10-01T12:00:00+00:00", deleted_at: null, ...o });

let tabele: Record<string, ReturnType<typeof fakeTable>>;
const przejete = () => rpc.mock.calls[0][1].p_projects as { source_row_id: string; created_at: string; resumed_on: string; deleted_at: string | null }[];

beforeEach(() => {
  vi.clearAllMocks();
  // W Auckland jest już 18.11
  vi.useFakeTimers({ now: new Date("2026-11-17T12:00:00Z"), toFake: ["Date"] });
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: true, error: null });
  tabele = {
    project_settings: fakeTable({ single: null }),
    profiles: fakeTable({ single: { timezone: "Pacific/Auckland" } }),
    pages: fakeTable({ data: [{ id: "p1", deleted_at: null, page_blocks: [blok("b1")] }] }),
    page_rows: fakeTable({ pages: [[wiersz("r1")]] }),
  };
  from.mockImplementation((t: string) => tabele[t]);
  return () => vi.useRealTimers();
});

describe("ensureProjects", () => {
  it("pierwsze wejście przenosi projekty i obszary z dniem w strefie profilu, drugie nie woła RPC", async () => {
    expect(await ensureProjects()).toBe(true);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("ensure_projects", {
      p_areas: ["Dom"],
      p_projects: [expect.objectContaining({ title: "Projekt r1", area: "Dom", status: "wip", resumed_on: "2026-11-18", source_row_id: "r1" })],
    });
    expect(tabele.pages.eq).toHaveBeenCalledWith("template_key", "projects");
    tabele.project_settings = fakeTable({ single: { user_id: "u1" } });
    expect(await ensureProjects()).toBe(true);
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("1500 wierszy przechodzi w całości, wiersz bez daty utworzenia też", async () => {
    const wiersze = Array.from({ length: 1500 }, (_, i) => wiersz(`r${i}`, i === 1499 ? { created_at: null } : {}));
    tabele.page_rows = fakeTable({ pages: [wiersze.slice(0, 1000), wiersze.slice(1000)] });
    await ensureProjects();
    expect(new Set(przejete().map((p) => p.source_row_id)).size).toBe(1500);
    expect(Date.parse(przejete()[1499].created_at)).not.toBeNaN();
  });

  it("Kosz: projekty ze strony w Koszu mają jej datę usunięcia, własna data wiersza zostaje", async () => {
    tabele.pages = fakeTable({ data: [{ id: "p1", deleted_at: "2026-12-01T10:00:00+00:00", page_blocks: [blok("b1")] }] });
    tabele.page_rows = fakeTable({ pages: [[wiersz("r1"), wiersz("r2", { deleted_at: "2026-11-20T10:00:00+00:00" })]] });
    await ensureProjects();
    expect(przejete().map((p) => p.deleted_at)).toEqual(["2026-12-01T10:00:00+00:00", "2026-11-20T10:00:00+00:00"]);
    for (const t of [tabele.pages, tabele.page_rows]) {
      for (const filtr of [t.is, t.not, t.eq, t.or]) expect(filtr.mock.calls.flat().join(" ")).not.toContain("deleted_at");
    }
  });

  it.each(["profiles", "pages", "page_rows"])("błąd odczytu %s daje false i niczego nie zakłada, żeby projekty nie przepadły", async (tabela) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tabele[tabela] = fakeTable({ error: { message: "x" } });
    expect(await ensureProjects()).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
