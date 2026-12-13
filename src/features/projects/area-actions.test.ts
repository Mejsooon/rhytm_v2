import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));

import { deleteArea, saveArea, undoDeleteArea } from "./area-actions";

const uuid = (n: number) => `c1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [A, B] = [1, 2].map(uuid);
const ZAJETY = { ok: false, message: "Taki obszar już jest." };
let obszary: ReturnType<typeof fakeTable>;
const blad = (code: string, message = "x") => ({ data: null, error: { code, message } });

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  obszary = fakeTable({ single: { id: A, name: "Studia", position: 3 } });
  from.mockImplementation(() => obszary);
  rpc.mockResolvedValue({ data: null, error: null });
});

describe("saveArea", () => {
  it("bez sesji przekierowuje na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(saveArea({ id: null, name: "x" })).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("nowy idzie na koniec listy, zmiana nazwy oddaje poprzednią", async () => {
    expect(await saveArea({ id: null, name: " Wolontariat " })).toEqual({ ok: true, id: A });
    expect(obszary.insert).toHaveBeenCalledWith({ user_id: "u1", name: "Wolontariat", position: 4 });
    expect(await saveArea({ id: A, name: "Uczelnia" })).toEqual({ ok: true, id: A, before: { id: A, name: "Studia" } });
    expect(obszary.update).toHaveBeenCalledExactlyOnceWith({ name: "Uczelnia" });
    expect(revalidatePath).toHaveBeenCalledWith("/projekty");
  });

  it("pusta, za długa i zajęta nazwa", async () => {
    expect(await saveArea({ id: null, name: " " })).toEqual({ ok: false, message: "Wpisz nazwę obszaru." });
    expect((await saveArea({ id: null, name: "x".repeat(31) })).ok).toBe(false);
    expect(await saveArea({ id: null, name: "wszystkie" })).toEqual(ZAJETY);
    expect(obszary.insert).not.toHaveBeenCalled();
    obszary.insert.mockReturnValue(fakeTable({ error: { code: "23505" } }));
    expect(await saveArea({ id: null, name: "Praca" })).toEqual(ZAJETY);
    obszary.update.mockReturnValue(fakeTable({ error: { code: "23505" } }));
    expect(await saveArea({ id: A, name: "Praca" })).toEqual(ZAJETY);
  });

  it("cudzy obszar", async () => {
    obszary = fakeTable({ single: null });
    expect(await saveArea({ id: B, name: "x" })).toEqual({ ok: false, message: "Nie znaleziono obszaru." });
    expect(obszary.update).not.toHaveBeenCalled();
  });
});

describe("usunięcie obszaru", () => {
  const undo = { area: { id: A, name: "Studia", position: 0 }, to: B, projects: [{ id: uuid(5), old_at: "2026-11-16T10:00:00.1+00:00", new_at: "2026-11-17T10:00:00.1+00:00" }] };

  it("z projektami i bez, oddaje dane do „Cofnij”", async () => {
    rpc.mockResolvedValue({ data: undo, error: null });
    expect(await deleteArea(A, B)).toEqual({ ok: true, undo });
    expect(await deleteArea(A, null)).toEqual({ ok: true, undo });
    expect(rpc.mock.calls).toEqual([["delete_project_area", { p_id: A, p_to: B }], ["delete_project_area", { p_id: A, p_to: null }]]);
    expect(await undoDeleteArea(undo)).toEqual({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith("undo_delete_project_area", { p_undo: undo });
  });

  it("obszar docelowy musi być inny i własny, inaczej zniknąłby ostatni", async () => {
    for (const [id, to] of [[A, A], ["x", null], [A, "x"]] as const) expect((await deleteArea(id, to)).ok).toBe(false);
    obszary = fakeTable({ single: null });
    expect(await deleteArea(A, B)).toEqual({ ok: false, message: "Wybierz obszar z listy." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("odmowy bazy mają czytelne komunikaty", async () => {
    for (const [kod, tekst] of [
      ["area_not_empty", "Ten obszar ma projekty. Wybierz, dokąd je przenieść."], ["last_area", "Ostatniego obszaru nie da się usunąć."], ["area_not_found", "Nie znaleziono obszaru."],
    ]) {
      rpc.mockResolvedValue(blad("P0001", kod));
      expect(await deleteArea(A, null)).toEqual({ ok: false, message: tekst });
    }
    expect((await undoDeleteArea({ area: {} })).ok).toBe(false);
    rpc.mockResolvedValue(blad("23505"));
    expect(await undoDeleteArea(undo)).toEqual({ ok: false, message: "Nie można cofnąć: obszar „Studia” już jest." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
