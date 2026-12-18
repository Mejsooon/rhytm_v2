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
const TAKEN = { ok: false, message: "Taki obszar już jest." };
let areas: ReturnType<typeof fakeTable>;
const error = (code: string, message = "x") => ({ data: null, error: { code, message } });

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  areas = fakeTable({ single: { id: A, name: "Studia", position: 3 } });
  from.mockImplementation(() => areas);
  rpc.mockResolvedValue({ data: null, error: null });
});

describe("saveArea", () => {
  it("redirects to /logowanie without a session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(saveArea({ id: null, name: "x" })).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("a new area goes to the end of the list, a rename returns the previous name", async () => {
    expect(await saveArea({ id: null, name: " Wolontariat " })).toEqual({ ok: true, id: A });
    expect(areas.insert).toHaveBeenCalledWith({ user_id: "u1", name: "Wolontariat", position: 4 });
    expect(await saveArea({ id: A, name: "Uczelnia" })).toEqual({ ok: true, id: A, before: { id: A, name: "Studia" } });
    expect(areas.update).toHaveBeenCalledExactlyOnceWith({ name: "Uczelnia" });
    expect(revalidatePath).toHaveBeenCalledWith("/projekty");
  });

  it("empty, too long and taken name", async () => {
    expect(await saveArea({ id: null, name: " " })).toEqual({ ok: false, message: "Wpisz nazwę obszaru." });
    expect((await saveArea({ id: null, name: "x".repeat(31) })).ok).toBe(false);
    expect(await saveArea({ id: null, name: "wszystkie" })).toEqual(TAKEN);
    expect(areas.insert).not.toHaveBeenCalled();
    areas.insert.mockReturnValue(fakeTable({ error: { code: "23505" } }));
    expect(await saveArea({ id: null, name: "Praca" })).toEqual(TAKEN);
    areas.update.mockReturnValue(fakeTable({ error: { code: "23505" } }));
    expect(await saveArea({ id: A, name: "Praca" })).toEqual(TAKEN);
  });

  it("someone else's area", async () => {
    areas = fakeTable({ single: null });
    expect(await saveArea({ id: B, name: "x" })).toEqual({ ok: false, message: "Nie znaleziono obszaru." });
    expect(areas.update).not.toHaveBeenCalled();
  });
});

describe("deleting an area", () => {
  const undo = { area: { id: A, name: "Studia", position: 0 }, to: B, projects: [{ id: uuid(5), old_at: "2026-11-16T10:00:00.1+00:00", new_at: "2026-11-17T10:00:00.1+00:00" }] };

  it("with and without projects, returns the data for undo", async () => {
    rpc.mockResolvedValue({ data: undo, error: null });
    expect(await deleteArea(A, B)).toEqual({ ok: true, undo });
    expect(await deleteArea(A, null)).toEqual({ ok: true, undo });
    expect(rpc.mock.calls).toEqual([["delete_project_area", { p_id: A, p_to: B }], ["delete_project_area", { p_id: A, p_to: null }]]);
    expect(await undoDeleteArea(undo)).toEqual({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith("undo_delete_project_area", { p_undo: undo });
  });

  it("the target area must be a different one of the user's own, otherwise the last one would disappear", async () => {
    for (const [id, to] of [[A, A], ["x", null], [A, "x"]] as const) expect((await deleteArea(id, to)).ok).toBe(false);
    areas = fakeTable({ single: null });
    expect(await deleteArea(A, B)).toEqual({ ok: false, message: "Wybierz obszar z listy." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("database refusals have readable messages", async () => {
    for (const [code, text] of [
      ["area_not_empty", "Ten obszar ma projekty. Wybierz, dokąd je przenieść."], ["last_area", "Ostatniego obszaru nie da się usunąć."], ["area_not_found", "Nie znaleziono obszaru."],
    ]) {
      rpc.mockResolvedValue(error("P0001", code));
      expect(await deleteArea(A, null)).toEqual({ ok: false, message: text });
    }
    expect((await undoDeleteArea({ area: {} })).ok).toBe(false);
    rpc.mockResolvedValue(error("23505"));
    expect(await undoDeleteArea(undo)).toEqual({ ok: false, message: "Nie można cofnąć: obszar „Studia” już jest." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
