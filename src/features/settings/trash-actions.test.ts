import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, from, rpc } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { fakeTable } from "@/test-utils/fake-supabase";
import { deleteTransactionForever, emptyTrash, noteRestore, restoreTrashItem } from "./trash-actions";

const ID = "7d3f2a4e-1b2c-4d5e-8f90-123456789abc";

describe("Kosz: akcje", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    rpc.mockResolvedValue({ error: null });
  });

  it("restoreTrashItem: limit planu wraca z rodzajem, a brak migawki z powodem", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "limit_free:habits" } });
    expect(await restoreTrashItem(ID)).toMatchObject({ ok: false, limit: "habits" });
    rpc.mockResolvedValueOnce({ error: { code: "P0002", message: "trash_item_not_found" } });
    expect(await restoreTrashItem(ID)).toEqual({ ok: false, message: "Tej pozycji nie ma już w Koszu." });
    expect(await restoreTrashItem(ID)).toEqual({ ok: true });
    expect((await restoreTrashItem("zle")).ok).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("deleteTransactionForever rusza tylko własną transakcję z Kosza, która nie jest odnowieniem", async () => {
    const tabela = fakeTable({ data: [] });
    from.mockReturnValue(tabela);
    expect((await deleteTransactionForever(ID)).ok).toBe(false);
    expect(tabela.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tabela.not).toHaveBeenCalledWith("deleted_at", "is", null);
    expect(tabela.is).toHaveBeenCalledWith("renewal_date", null);
  });

  it("emptyTrash wymaga chwili w ISO", async () => {
    expect((await emptyTrash("wczoraj")).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(await emptyTrash("2026-12-16T12:00:00.000Z")).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("empty_trash", { p_before: "2026-12-16T12:00:00.000Z" });
  });

  it("noteRestore: błąd dziennika nie rzuca", async () => {
    from.mockReturnValue(fakeTable({ data: null, error: { message: "x" } }));
    expect(await noteRestore("Medytacja")).toEqual({ id: null });
  });

  it("bez sesji przekierowuje", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(emptyTrash("2026-12-16T12:00:00Z")).rejects.toThrow("REDIRECT:/logowanie");
  });
});
