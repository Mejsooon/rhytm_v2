import { AuthError, AuthSessionMissingError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));

import { ensureLearn } from "./ensure-learn";

const blok = (id: string, o = {}) => ({
  id,
  content: {},
  position: 0,
  deleted_at: null,
  page_fields: [{ id: "t", name: "Tytuł", type: "text", config: {}, position: 0, is_title: true }],
  ...o,
});
const wiersz = (id: string, o = {}) => ({ id, values: { t: `Książka ${id}` }, created_at: "2026-10-01T12:00:00+00:00", deleted_at: null, ...o });

let tabele: Record<string, ReturnType<typeof fakeTable>>;
const przejete = () => rpc.mock.calls[0][1].p_books as { title: string; source_row_id: string; created_at: string; deleted_at: string | null }[];

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: true, error: null });
  tabele = {
    learn_settings: fakeTable({ single: null }),
    pages: fakeTable({ data: [{ id: "p1", deleted_at: null, page_blocks: [blok("b1", { content: { settings: { year_goal: 24 } } })] }] }),
    page_rows: fakeTable({ pages: [[wiersz("r1")]] }),
  };
  from.mockImplementation((t: string) => tabele[t]);
});

describe("ensureLearn", () => {
  it("pierwsze wejście przenosi książki i cel, drugie nie woła RPC", async () => {
    expect(await ensureLearn()).toBe(true);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("ensure_learn", { p_goal: 24, p_books: [expect.objectContaining({ title: "Książka r1", source_row_id: "r1" })] });
    tabele.learn_settings = fakeTable({ single: { user_id: "u1" } });
    expect(await ensureLearn()).toBe(true);
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("1500 wierszy przechodzi w całości, wiersz bez daty utworzenia też", async () => {
    const wiersze = Array.from({ length: 1500 }, (_, i) => wiersz(`r${i}`, i === 1499 ? { created_at: null } : {}));
    tabele.page_rows = fakeTable({ pages: [wiersze.slice(0, 1000), wiersze.slice(1000)] });
    await ensureLearn();
    expect(new Set(przejete().map((k) => k.source_row_id)).size).toBe(1500);
    expect(Date.parse(przejete()[1499].created_at)).not.toBeNaN();
  });

  it("strona w Koszu: książki z datą usunięcia strony, własna data wiersza zostaje, cel z niej się nie liczy", async () => {
    tabele.pages = fakeTable({
      data: [{ id: "p1", deleted_at: "2026-12-01T10:00:00+00:00", page_blocks: [blok("b1", { content: { settings: { year_goal: 24 } } })] }],
    });
    tabele.page_rows = fakeTable({ pages: [[wiersz("r1"), wiersz("r2", { deleted_at: "2026-11-20T10:00:00+00:00" })]] });
    await ensureLearn();
    expect(rpc.mock.calls[0][1].p_goal).toBeNull();
    expect(przejete().map((k) => k.deleted_at)).toEqual(["2026-12-01T10:00:00+00:00", "2026-11-20T10:00:00+00:00"]);
  });

  it("cel spoza zakresu nie blokuje przejęcia", async () => {
    tabele.pages = fakeTable({ data: [{ id: "p1", deleted_at: null, page_blocks: [blok("b1", { content: { settings: { year_goal: 5000 } } })] }] });
    expect(await ensureLearn()).toBe(true);
    expect(rpc.mock.calls[0][1].p_goal).toBeNull();
  });

  it("błąd odczytu wierszy daje false i niczego nie zakłada, żeby książki nie przepadły", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tabele.page_rows = fakeTable({ error: { message: "x" } });
    expect(await ensureLearn()).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("cel z żywej tabeli najwyżej na stronie, pierwszy poprawny", async () => {
    const zCelem = (id: string, position: number, year_goal: unknown, o = {}) => blok(id, { position, content: { settings: { year_goal } }, ...o });
    tabele.pages = fakeTable({
      data: [{
        id: "p1",
        deleted_at: null,
        page_blocks: [zCelem("b2", 2, 20), zCelem("b3", 3, 30), zCelem("b1", 1, "x"), zCelem("b0", 0, 10, { deleted_at: "2026-12-01T10:00:00+00:00" })],
      }],
    });
    tabele.page_rows = fakeTable({ data: [] });
    await ensureLearn();
    expect(rpc.mock.calls[0][1].p_goal).toBe(20);
  });

  it("czyta też strony i wiersze z Kosza, wiersze w kolejności id", async () => {
    await ensureLearn();
    for (const t of [tabele.pages, tabele.page_rows]) {
      for (const filtr of [t.is, t.not, t.eq, t.or]) expect(filtr.mock.calls.flat().join(" ")).not.toContain("deleted_at");
    }
    expect(tabele.page_rows.order).toHaveBeenCalledWith("id", { ascending: true });
  });

  it("błąd logowania trafia do logu, sam brak sesji nie", async () => {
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
