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

const blad = (message: string) => ({ data: null, error: { message } });
const UNDO = { option: { id: "c1", label: "Studia", color: "" }, index: 1, to: "c2", was_default: false, rows: ["r1"] };

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  from.mockImplementation(() => fakeTable({ single: { config: { options: [{ id: "c1", label: "Studia", color: "" }] } } }));
  rpc.mockResolvedValue({ data: "c1", error: null });
});

describe("saveCategory", () => {
  it("bez sesji przekierowuje na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(saveCategory({ id: null, name: "x" })).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("nowa kategoria: przycięta nazwa idzie do SQL, odświeża Hasła i Kosz", async () => {
    expect(await saveCategory({ id: null, name: "\t Wolontariat \u00a0" })).toEqual({ ok: true, id: "c1" });
    expect(rpc).toHaveBeenCalledWith("save_password_category", { p_id: null, p_name: "Wolontariat" });
    expect(revalidatePath).toHaveBeenCalledWith("/hasla");
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/kosz");
  });

  it("zmiana nazwy oddaje poprzednią", async () => {
    expect(await saveCategory({ id: "c1", name: "Uczelnia" })).toEqual({ ok: true, id: "c1", before: { id: "c1", name: "Studia" } });
  });

  it("pusta i za długa nazwa nie dochodzą do bazy", async () => {
    expect(await saveCategory({ id: null, name: " \n " })).toEqual({ ok: false, message: "Wpisz nazwę kategorii." });
    expect((await saveCategory({ id: null, name: "x".repeat(31) })).ok).toBe(false);
    // 30 emoji to 30 znaków, choć 60 jednostek UTF-16
    expect((await saveCategory({ id: null, name: "😀".repeat(30) })).ok).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("błędy SQL na komunikaty; nieznana kategoria bez zapisu", async () => {
    rpc.mockResolvedValue(blad("category_taken"));
    expect(await saveCategory({ id: null, name: "Praca" })).toEqual({ ok: false, message: "Taka kategoria już jest." });
    rpc.mockResolvedValue(blad("boom SEKRET"));
    expect(JSON.stringify(await saveCategory({ id: null, name: "Praca" }))).not.toContain("SEKRET");
    rpc.mockClear();
    expect(await saveCategory({ id: "inna", name: "x" })).toEqual({ ok: false, message: "Nie znaleziono kategorii." });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("deleteCategory", () => {
  it("zwraca dane do cofnięcia", async () => {
    rpc.mockResolvedValue({ data: UNDO, error: null });
    expect(await deleteCategory("c1", "c2")).toEqual({ ok: true, undo: UNDO });
    expect(rpc).toHaveBeenCalledWith("delete_password_category", { p_id: "c1", p_to: "c2" });
  });

  it("zły cel nie dochodzi do bazy", async () => {
    expect(await deleteCategory("c1", "c1")).toEqual({ ok: false, message: "Wybierz kategorię z listy." });
    expect(await deleteCategory("c1", "")).toEqual({ ok: false, message: "Wybierz kategorię z listy." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["last_category", "Ostatniej kategorii nie da się usunąć."],
    ["category_not_empty", "Ta kategoria ma hasła. Wybierz, dokąd je przenieść."],
    ["category_not_found", "Nie znaleziono kategorii."],
  ])("%s", async (kod, message) => {
    rpc.mockResolvedValue(blad(kod));
    expect(await deleteCategory("c1", null)).toEqual({ ok: false, message });
  });
});

describe("undoDeleteCategory", () => {
  it("cofa usunięcie", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await undoDeleteCategory(UNDO)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("undo_delete_password_category", { p_undo: UNDO });
  });

  it("zły kształt danych nie dochodzi do bazy", async () => {
    expect((await undoDeleteCategory({ option: { id: "c1" } })).ok).toBe(false);
    expect((await undoDeleteCategory(null)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("nazwa zajęta w międzyczasie ma własny komunikat", async () => {
    rpc.mockResolvedValue(blad("category_taken"));
    expect(await undoDeleteCategory(UNDO)).toEqual({ ok: false, message: "Nie można cofnąć: kategoria „Studia” już jest." });
  });
});
