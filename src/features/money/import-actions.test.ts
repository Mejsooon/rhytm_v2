import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, revalidatePath, syncRenewals } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), revalidatePath: vi.fn(), syncRenewals: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("./renewals-sync", () => ({ syncRenewals }));

import { importStatement, loadKnown, undoImport } from "./import-actions";
import { rowKey } from "./statement";

const ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const uuid = (n: number) => `a1000000-0000-4000-8000-00000000000${n}`;
const [CARD, PERSONAL, FOOD, FOREIGN, IMPORT] = [1, 2, 3, 4, 5].map(uuid);
type Row = Parameters<typeof importStatement>[1][number];
const row = (o: Partial<Row> = {}): Row => {
  const merged = { date: "2026-11-16", amount: -1999, description: "Lidl", categoryId: FOOD, transferAccountId: null, ...o };
  return { ...merged, key: o.key ?? rowKey(merged.date, merged.amount, merged.description) };
};
const dbRow = (o: Record<string, unknown> = {}) => ({
  kind: "expense", date: "2026-11-10", description: "Lidl", amount: 19.99, category_id: FOOD, account_id: CARD, to_account_id: null,
  renewal_date: null, import_key: null, deleted_at: null, ...o,
});

let tables: Record<string, ReturnType<typeof fakeTable>>;
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-17T12:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  syncRenewals.mockResolvedValue({ ok: true });
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    money_accounts: fakeTable({ data: [{ id: CARD }, { id: PERSONAL }] }),
    money_categories: fakeTable({ data: [{ id: FOOD }] }),
    money_transactions: fakeTable(),
  };
  from.mockImplementation((t: string) => tables[t]);
});
afterEach(() => vi.useRealTimers());

describe("importStatement", () => {
  it("a single write: minus is an expense, plus is income, a transfer goes the way of the sign", async () => {
    const result = await importStatement(CARD, [
      row(),
      row({ amount: 90000, description: "Stypendium" }),
      row({ amount: 4500, description: "Zwrot", incomeOther: true }),
      row({ amount: -30000, description: "Na konto", transferAccountId: PERSONAL }),
      row({ amount: 30000, description: "Z konta", transferAccountId: PERSONAL, categoryId: null }),
    ], IMPORT);
    expect(result).toEqual({ ok: true, importId: IMPORT, count: 5 });
    const shared = { user_id: "u1", date: "2026-11-16", income_other: false, import_id: IMPORT };
    expect(tables.money_transactions.insert.mock.calls).toEqual([
      [
        [
          { ...shared, kind: "expense", description: "Lidl", amount: 19.99, category_id: FOOD, account_id: CARD, to_account_id: null, import_key: "2026-11-16|-1999|lidl" },
          { ...shared, kind: "income", description: "Stypendium", amount: 900, category_id: null, account_id: CARD, to_account_id: null, import_key: "2026-11-16|90000|stypendium" },
          { ...shared, income_other: true, kind: "income", description: "Zwrot", amount: 45, category_id: null, account_id: CARD, to_account_id: null, import_key: "2026-11-16|4500|zwrot" },
          { ...shared, kind: "transfer", description: "Na konto", amount: 300, category_id: null, account_id: CARD, to_account_id: PERSONAL, import_key: "2026-11-16|-30000|na konto" },
          { ...shared, kind: "transfer", description: "Z konta", amount: 300, category_id: null, account_id: PERSONAL, to_account_id: CARD, import_key: "2026-11-16|30000|z konta" },
        ],
      ],
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/pieniadze");
    expect(tables.money_accounts.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tables.money_accounts.is).toHaveBeenCalledWith("archived_at", null);
    expect(tables.money_categories.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tables.money_categories.is).toHaveBeenCalledWith("deleted_at", null);
  });

  it("one bad row rejects the whole import", async () => {
    const invalid: Row[][] = [
      [],
      Array.from({ length: 2001 }, () => row()),
      [row(), row({ date: "2026-11-18" })],
      [row({ date: "1999-12-31" })],
      [row({ amount: 0 })],
      [row({ amount: 10.5 })],
      [row({ amount: 1_000_000_000 })],
      [row({ description: " " })],
      [row({ key: "other" })],
      [row({ categoryId: null })],
      [row({ transferAccountId: CARD })],
      // An account and a category the database did not return: someone else's, archived or deleted
      [row({ transferAccountId: FOREIGN })],
      [row({ categoryId: FOREIGN })],
    ];
    for (const rows of invalid) expect([rows.length, (await importStatement(CARD, rows, IMPORT)).ok]).toEqual([rows.length, false]);
    expect((await importStatement(FOREIGN, [row()], IMPORT)).ok).toBe(false);
    expect(tables.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("saves renewals first, and nothing without them", async () => {
    await importStatement(CARD, [row()], IMPORT);
    expect(syncRenewals).toHaveBeenCalledWith(expect.anything(), "u1", "2026-11-17");
    expect(syncRenewals.mock.invocationCallOrder[0]).toBeLessThan(tables.money_transactions.insert.mock.invocationCallOrder[0]);
    tables.money_transactions.insert.mockClear();
    syncRenewals.mockResolvedValue({ ok: false });
    expect(await importStatement(CARD, [row()], IMPORT)).toEqual({ ok: false, message: ERROR });
    expect(tables.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("saving the same preview again adds nothing", async () => {
    tables.money_transactions = fakeTable({ count: 2 });
    expect(await importStatement(CARD, [row()], IMPORT)).toEqual({ ok: true, importId: IMPORT, count: 2 });
    expect(tables.money_transactions.eq.mock.calls).toEqual([["user_id", "u1"], ["import_id", IMPORT]]);
    expect(tables.money_transactions.insert).not.toHaveBeenCalled();
    // The screen may not have refreshed after a lost response
    expect(revalidatePath).toHaveBeenCalledWith("/pieniadze");
  });

  it("a bad import id and a failed check save nothing", async () => {
    expect(await importStatement(CARD, [row()], "x")).toEqual({ ok: false, message: ERROR });
    tables.money_transactions = fakeTable({ error: { message: "sieć" } });
    expect(await importStatement(CARD, [row()], IMPORT)).toEqual({ ok: false, message: ERROR });
    expect(tables.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("undo deletes the whole import for good", async () => {
    expect(await undoImport("x")).toEqual({ ok: false, message: ERROR });
    expect(tables.money_transactions.delete).not.toHaveBeenCalled();
    expect(await undoImport(FOREIGN)).toEqual({ ok: true });
    expect(tables.money_transactions.delete).toHaveBeenCalled();
    expect(tables.money_transactions.eq.mock.calls).toEqual([["user_id", "u1"], ["import_id", FOREIGN]]);
  });
});

describe("loadKnown", () => {
  it("knows payments of trips outside money only when they came from a statement", async () => {
    tables.money_transactions = fakeTable({ pages: [[]] });
    await loadKnown("2026-11-01", "2026-11-17");
    expect(tables.money_transactions.or).toHaveBeenCalledWith("outside.eq.false,import_key.not.is.null");
  });

  it("reads in pages: the range with a 3-day margin, bank data from that range and the latest categories", async () => {
    const page = Array.from({ length: 1000 }, (_, i) => dbRow({ date: "2026-12-01", description: `Późniejsza ${i}`, category_id: null, kind: "income" }));
    tables.money_transactions = fakeTable({
      pages: [
        page,
        [
          dbRow({ date: "2026-11-13", description: "Netflix", renewal_date: "2026-11-13" }),
          dbRow({ date: "2026-11-07", description: "Usunięta", deleted_at: "2026-11-08", import_key: "2026-11-07|-1999|usunięta" }),
          // The date changed after the import
          dbRow({ date: "2026-10-01", description: "Przesunięta", import_key: "2026-11-10|-1999|bank" }),
          dbRow({ date: "2026-09-09", description: "LIDL" }),
          dbRow({ date: "2026-09-08", description: "Lidl" }),
        ],
      ],
    });
    const result = await loadKnown("2026-11-10", "2026-11-10");
    expect(result.ok && result.known.map((t) => t.description)).toEqual(["Netflix", "Usunięta", "Przesunięta", "LIDL"]);
    expect(result.ok && result.known[0]).toEqual({
      kind: "expense", date: "2026-11-13", amount: 1999, description: "Netflix", accountId: CARD, toAccountId: null,
      renewal: true, importKey: null, categoryId: FOOD, deleted: false,
    });
    expect(result.ok && result.known[1].deleted).toBe(true);
    expect(tables.money_transactions.range.mock.calls).toEqual([[0, 999], [1000, 1999]]);
    expect(tables.money_transactions.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("a bad range and a read error give a message", async () => {
    expect((await loadKnown("2026-11-10", "x")).ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
    tables.money_transactions = fakeTable({ error: { message: "sieć" } });
    expect((await loadKnown("2026-11-10", "2026-11-10")).ok).toBe(false);
  });

  it("redirects to /logowanie without a session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(loadKnown("2026-11-10", "2026-11-10")).rejects.toThrow("REDIRECT:/logowanie");
  });
});
