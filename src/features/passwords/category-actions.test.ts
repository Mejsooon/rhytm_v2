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

import { deleteCategory, saveCategory, undoDeleteCategory } from "./category-actions";

const error = (message: string) => ({ data: null, error: { message } });
const UNDO = { option: { id: "c1", label: "Studia", color: "" }, index: 1, to: "c2", was_default: false, rows: ["r1"] };

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  from.mockImplementation(() => fakeTable({ single: { config: { options: [{ id: "c1", label: "Studia", color: "" }] } } }));
  rpc.mockResolvedValue({ data: "c1", error: null });
});

describe("saveCategory", () => {
  it("without a session redirects to /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(saveCategory({ id: null, name: "x" })).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("new category: the trimmed name goes to SQL, the passwords and trash pages are refreshed", async () => {
    expect(await saveCategory({ id: null, name: "\t Wolontariat \u00a0" })).toEqual({ ok: true, id: "c1" });
    expect(rpc).toHaveBeenCalledWith("save_password_category", { p_id: null, p_name: "Wolontariat" });
    expect(revalidatePath).toHaveBeenCalledWith("/hasla");
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/kosz");
  });

  it("a rename returns the previous name", async () => {
    expect(await saveCategory({ id: "c1", name: "Uczelnia" })).toEqual({ ok: true, id: "c1", before: { id: "c1", name: "Studia" } });
  });

  it("an empty or too long name does not reach the database", async () => {
    expect(await saveCategory({ id: null, name: " \n " })).toEqual({ ok: false, message: "Wpisz nazwę kategorii." });
    expect((await saveCategory({ id: null, name: "x".repeat(31) })).ok).toBe(false);
    // 30 emoji are 30 characters, although 60 UTF-16 units
    expect((await saveCategory({ id: null, name: "😀".repeat(30) })).ok).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("SQL errors become messages; an unknown category is not saved", async () => {
    rpc.mockResolvedValue(error("category_taken"));
    expect(await saveCategory({ id: null, name: "Praca" })).toEqual({ ok: false, message: "Taka kategoria już jest." });
    rpc.mockResolvedValue(error("boom SEKRET"));
    expect(JSON.stringify(await saveCategory({ id: null, name: "Praca" }))).not.toContain("SEKRET");
    rpc.mockClear();
    expect(await saveCategory({ id: "inna", name: "x" })).toEqual({ ok: false, message: "Nie znaleziono kategorii." });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("deleteCategory", () => {
  it("returns the data for undo", async () => {
    rpc.mockResolvedValue({ data: UNDO, error: null });
    expect(await deleteCategory("c1", "c2")).toEqual({ ok: true, undo: UNDO });
    expect(rpc).toHaveBeenCalledWith("delete_password_category", { p_id: "c1", p_to: "c2" });
  });

  it("a bad target does not reach the database", async () => {
    expect(await deleteCategory("c1", "c1")).toEqual({ ok: false, message: "Wybierz kategorię z listy." });
    expect(await deleteCategory("c1", "")).toEqual({ ok: false, message: "Wybierz kategorię z listy." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["last_category", "Ostatniej kategorii nie da się usunąć."],
    ["category_not_empty", "Ta kategoria ma hasła. Wybierz, dokąd je przenieść."],
    ["category_not_found", "Nie znaleziono kategorii."],
  ])("%s", async (code, message) => {
    rpc.mockResolvedValue(error(code));
    expect(await deleteCategory("c1", null)).toEqual({ ok: false, message });
  });
});

describe("undoDeleteCategory", () => {
  it("undoes the removal", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await undoDeleteCategory(UNDO)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("undo_delete_password_category", { p_undo: UNDO });
  });

  it("data of a wrong shape does not reach the database", async () => {
    expect((await undoDeleteCategory({ option: { id: "c1" } })).ok).toBe(false);
    expect((await undoDeleteCategory(null)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("a name taken in the meantime has its own message", async () => {
    rpc.mockResolvedValue(error("category_taken"));
    expect(await undoDeleteCategory(UNDO)).toEqual({ ok: false, message: "Nie można cofnąć: taka kategoria już jest." });
  });
});
