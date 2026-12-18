import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  addTransaction,
  deleteCategory,
  deleteTransactions,
  duplicateTransaction,
  removeAccount,
  restoreTransactions,
  saveAccount,
  saveCategory,
  saveLimit,
  unarchiveAccount,
  undoAccount,
  undoCategory,
  undoLimit,
  updateTransaction,
  type TxInput,
} from "./actions";

const ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const uuid = (n: number) => `a1000000-0000-4000-8000-00000000000${n}`;
const [TX, CARD, PERSONAL, FOOD, TRANSPORT, TRAVEL, LISBON, TATRAS, CASA] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(uuid);

const expense: TxInput = {
  kind: "expense",
  amount: 1999,
  date: "2026-11-16",
  description: " Lidl ",
  categoryId: FOOD,
  incomeOther: false,
  accountId: CARD,
  toAccountId: null,
  tripId: null,
};
const dbRow = {
  kind: "expense",
  date: "2026-11-05",
  description: "Netflix",
  amount: 43.99,
  category_id: TRANSPORT,
  income_other: false,
  account_id: CARD,
  to_account_id: null,
  trip_id: null,
  booking_id: null,
  renewal_date: "2026-11-05",
};
const account = {
  id: CARD, user_id: "u1", name: "Karta", kind: "card", bank: "", start_amount: null, start_date: null, start_set_at: null,
  position: 1, archived_at: "2026-11-01T10:00:00.123456+00:00", deleted_at: null, created_at: "2026-10-01T10:00:00+00:00",
};
const accountUndo = { id: CARD, created: false, before: { ...account, archived_at: null }, correction_id: null, default_before: CARD };

let tables: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-17T12:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: null, error: null });
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    money_accounts: fakeTable({ data: [{ id: CARD, archived_at: null }] }),
    money_categories: fakeTable({ single: { id: FOOD } }),
    money_transactions: fakeTable({ single: { id: TX, ...dbRow } }),
    money_limits: fakeTable(),
    money_settings: fakeTable({ single: { default_account_id: PERSONAL } }),
  };
  from.mockImplementation((t: string) => tables[t]);
});
afterEach(() => vi.useRealTimers());

describe("transactions", () => {
  it("redirects to /logowanie without a session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(addTransaction(expense)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("saves zloty from cents and refreshes both screens", async () => {
    expect(await addTransaction(expense)).toEqual({ ok: true, id: TX });
    expect(tables.money_transactions.insert).toHaveBeenCalledWith({
      user_id: "u1", kind: "expense", date: "2026-11-16", description: "Lidl", amount: 19.99,
      category_id: FOOD, income_other: false, account_id: CARD, to_account_id: null, trip_id: null,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/pieniadze");
    expect(revalidatePath).toHaveBeenCalledWith("/pieniadze/subskrypcje");
  });

  it("rejects a future date", async () => {
    for (const date of ["2026-11-18", "1999-12-31", "2026-02-30"]) expect((await addTransaction({ ...expense, date })).ok).toBe(false);
    expect((await addTransaction({ ...expense, date: "2026-11-17" })).ok).toBe(true);
    // 23:30 UTC is already the next day in Warsaw
    vi.setSystemTime(new Date("2026-11-17T23:30:00Z"));
    expect((await addTransaction({ ...expense, date: "2026-11-18" })).ok).toBe(true);
  });

  it("a bad amount, empty description, missing category and a transfer to the same account save nothing", async () => {
    const invalid: Partial<TxInput>[] = [
      { amount: 0 }, { amount: 10.5 }, { amount: 1_000_000_000 }, { description: " " }, { categoryId: null },
      { kind: "transfer", toAccountId: CARD }, { kind: "transfer", toAccountId: null },
    ];
    for (const patch of invalid) expect([patch, (await addTransaction({ ...expense, ...patch })).ok]).toEqual([patch, false]);
    expect(tables.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("a transfer needs no description and saves no category", async () => {
    tables.money_accounts = fakeTable({ data: [{ id: CARD, archived_at: null }, { id: PERSONAL, archived_at: null }] });
    expect((await addTransaction({ ...expense, kind: "transfer", description: "", toAccountId: PERSONAL })).ok).toBe(true);
    expect(tables.money_transactions.insert).toHaveBeenCalledWith(expect.objectContaining({ category_id: null, to_account_id: PERSONAL, description: "" }));
  });

  it("archived account: a new entry is rejected, an edit may keep it", async () => {
    tables.money_accounts = fakeTable({ data: [{ id: CARD, archived_at: "2026-11-01" }] });
    expect((await addTransaction(expense)).ok).toBe(false);
    expect((await updateTransaction(TX, expense)).ok).toBe(true);
    tables.money_accounts = fakeTable({ data: [] });
    expect((await updateTransaction(TX, expense)).ok).toBe(false);
  });

  it("an edit returns the previous values and leaves the creation date and links alone", async () => {
    expect(await updateTransaction(TX, expense)).toEqual({
      ok: true,
      before: { kind: "expense", amount: 4399, date: "2026-11-05", description: "Netflix", categoryId: TRANSPORT, incomeOther: false, accountId: CARD, toAccountId: null, tripId: null },
    });
    expect(Object.keys(tables.money_transactions.update.mock.calls[0][0]).sort()).toEqual([
      "account_id", "amount", "category_id", "date", "description", "income_other", "kind", "to_account_id", "trip_id",
    ]);
  });

  it("a correction cannot be edited or duplicated", async () => {
    tables.money_transactions = fakeTable({ single: { ...dbRow, kind: "correction", amount: -5, category_id: null } });
    expect((await updateTransaction(TX, expense)).ok).toBe(false);
    expect((await duplicateTransaction(TX)).ok).toBe(false);
    expect(tables.money_transactions.update).not.toHaveBeenCalled();
    expect(tables.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("a duplicate of a renewal is not linked", async () => {
    expect(await duplicateTransaction(TX)).toEqual({ ok: true, id: TX });
    expect(tables.money_transactions.insert).toHaveBeenCalledWith({
      user_id: "u1", kind: "expense", date: "2026-11-17", description: "Netflix", amount: 43.99,
      category_id: TRANSPORT, income_other: false, account_id: CARD, to_account_id: null, trip_id: null,
    });
  });

  it("deleting is soft, undo clears deleted_at on the same ones", async () => {
    await deleteTransactions([TX]);
    expect(tables.money_transactions.update).toHaveBeenLastCalledWith({ deleted_at: "2026-11-17T12:00:00.000Z" });
    await restoreTransactions([TX]);
    expect(tables.money_transactions.update).toHaveBeenLastCalledWith({ deleted_at: null });
    expect(tables.money_transactions.in).toHaveBeenLastCalledWith("id", [TX]);
    expect(tables.money_transactions.delete).not.toHaveBeenCalled();
  });
});

describe("trip transactions", () => {
  const payment: TxInput = { ...expense, description: "Karta SIM", categoryId: TRAVEL, tripId: LISBON };
  const inTrip = { ...dbRow, id: TX, description: "Casa Alfama", amount: 300, category_id: TRAVEL, trip_id: LISBON, renewal_date: null };
  const live = { booking_id: CASA, trip_bookings: { deleted_at: null } };
  const fromBooking: TxInput = { ...payment, description: "Casa Alfama", amount: 30000 };
  beforeEach(() => {
    tables.money_categories = fakeTable({ single: { id: TRAVEL, system_key: "trip" } });
    tables.trips = fakeTable({ single: { in_money: true } });
  });

  it("saves own trip only with the \"Podróże\" category", async () => {
    expect((await addTransaction(payment)).ok).toBe(true);
    expect(tables.money_transactions.insert).toHaveBeenLastCalledWith(expect.objectContaining({ category_id: TRAVEL, trip_id: LISBON }));
    expect(tables.trips.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tables.trips.is).toHaveBeenCalledWith("deleted_at", null);
    expect(revalidatePath).toHaveBeenCalledWith("/podroze", "layout");
    tables.money_categories = fakeTable({ single: { id: FOOD, system_key: null } });
    expect((await addTransaction({ ...payment, categoryId: FOOD })).ok).toBe(true);
    expect(tables.money_transactions.insert).toHaveBeenLastCalledWith(expect.objectContaining({ category_id: FOOD, trip_id: null }));
  });

  it("rejects someone else's trip, one in the trash and one outside money", async () => {
    tables.trips = fakeTable({ data: null });
    expect(await addTransaction(payment)).toEqual({ ok: false, message: "Nie znaleziono wyjazdu." });
    tables.trips = fakeTable({ single: { in_money: false } });
    expect(await addTransaction(payment)).toEqual({ ok: false, message: "Ten wyjazd jest poza Pieniędzmi." });
    expect((await addTransaction({ ...payment, tripId: "x" })).ok).toBe(false);
    expect(tables.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("an entry of a trashed trip can be edited without changing the trip", async () => {
    tables.money_transactions = fakeTable({ single: inTrip });
    tables.trips = fakeTable({ data: null });
    expect((await updateTransaction(TX, { ...payment, amount: 35000 })).ok).toBe(true);
    expect(tables.money_transactions.update).toHaveBeenLastCalledWith(expect.objectContaining({ amount: 350, trip_id: LISBON }));
    expect((await updateTransaction(TX, { ...payment, tripId: TATRAS })).ok).toBe(false);
  });

  it("booking payment: the amount can change, the category, kind and trip cannot", async () => {
    tables.money_transactions = fakeTable({ single: { ...inTrip, ...live } });
    expect((await updateTransaction(TX, { ...fromBooking, amount: 25000 })).ok).toBe(true);
    tables.money_transactions.update.mockClear();
    for (const patch of [{ tripId: null }, { tripId: TATRAS }, { kind: "income" as const }]) expect([patch, (await updateTransaction(TX, { ...fromBooking, ...patch })).ok]).toEqual([patch, false]);
    tables.money_categories = fakeTable({ single: { id: FOOD, system_key: null } });
    expect((await updateTransaction(TX, { ...fromBooking, categoryId: FOOD })).ok).toBe(false);
    expect(tables.money_transactions.update).not.toHaveBeenCalled();
  });

  it("a refund keeps its minus and cannot exceed the payments; a new refund is not possible here", async () => {
    tables.money_transactions = fakeTable({ single: { ...inTrip, amount: -100, ...live } });
    expect((await updateTransaction(TX, { ...fromBooking, amount: -25000 })).ok).toBe(true);
    expect(tables.money_transactions.update).toHaveBeenLastCalledWith(expect.objectContaining({ amount: -250 }));
    expect((await updateTransaction(TX, { ...fromBooking, amount: 25000 })).ok).toBe(false);
    expect((await addTransaction({ ...fromBooking, amount: -25000 })).ok).toBe(false);
    expect((await duplicateTransaction(TX)).ok).toBe(false);
    expect(tables.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("a payment left after a deleted booking is a regular expense; moving it drops the link, correcting it does not", async () => {
    tables.money_transactions = fakeTable({ single: { ...inTrip, booking_id: CASA, trip_bookings: { deleted_at: "2026-11-16T10:00:00Z" } } });
    expect((await updateTransaction(TX, { ...fromBooking, amount: 25000 })).ok).toBe(true);
    expect(tables.money_transactions.update.mock.lastCall?.[0]).not.toHaveProperty("booking_id");
    expect((await updateTransaction(TX, { ...fromBooking, tripId: TATRAS })).ok).toBe(true);
    expect(tables.money_transactions.update).toHaveBeenLastCalledWith(expect.objectContaining({ trip_id: TATRAS, booking_id: null }));
  });

  it("booking payments summing below zero: an explanation instead of the general error", async () => {
    const refundTooBig = { ok: false, message: "Zwroty tej rezerwacji byłyby większe niż jej wpłaty. Najpierw usuń albo zmniejsz zwrot." };
    tables.money_transactions = fakeTable({ error: { message: "refund_too_big" } });
    expect(await deleteTransactions([TX])).toEqual(refundTooBig);
    // The read succeeds, the database rejects the write
    const rejected = fakeTable({ error: { message: "refund_too_big" } });
    tables.money_transactions = fakeTable({ single: { ...inTrip, ...live } });
    tables.money_transactions.update = rejected.update;
    expect(await updateTransaction(TX, { ...fromBooking, amount: 100 })).toEqual(refundTooBig);
  });

  it("a duplicate stays in the trip but without the booking", async () => {
    tables.money_transactions = fakeTable({ single: { ...inTrip, ...live } });
    expect((await duplicateTransaction(TX)).ok).toBe(true);
    const inserted = tables.money_transactions.insert.mock.calls[0][0];
    expect(inserted).toMatchObject({ trip_id: LISBON, amount: 300, date: "2026-11-17" });
    expect(inserted).not.toHaveProperty("booking_id");
  });

  it("\"Podróże\" accept no limit", async () => {
    expect((await saveLimit(TRAVEL, 10000)).ok).toBe(false);
    expect((await saveCategory({ id: TRAVEL, name: "Podróże", color: "#0e7490", limit: 10000 })).ok).toBe(false);
    expect(tables.money_limits.upsert).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("limits", () => {
  it("saves for the current month, from 10 PLN, and returns the previous entry", async () => {
    expect((await saveLimit(FOOD, 999)).ok).toBe(false);
    expect(await saveLimit(FOOD, 1000)).toEqual({ ok: true, before: { month: "2026-11", entry: null } });
    expect(tables.money_limits.upsert).toHaveBeenCalledWith(
      { user_id: "u1", category_id: FOOD, month: "2026-11-01", amount: 10 },
      { onConflict: "category_id,month" },
    );
    tables.money_limits = fakeTable({ single: { amount: 950.5 } });
    expect(await saveLimit(FOOD, null)).toEqual({ ok: true, before: { month: "2026-11", entry: { amount: 95050 } } });
  });

  it("undoing a limit that did not exist deletes the entry", async () => {
    expect(await undoLimit(FOOD, { month: "2026-11", entry: null })).toEqual({ ok: true });
    expect(tables.money_limits.delete).toHaveBeenCalled();
    expect(tables.money_limits.eq).toHaveBeenCalledWith("month", "2026-11-01");
    expect(tables.money_limits.upsert).not.toHaveBeenCalled();
  });

  it("undo after the month turns changes the month of the save, not the current one", async () => {
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
    expect(await undoLimit(FOOD, { month: "2026-11", entry: { amount: 95050 } })).toEqual({ ok: true });
    expect(tables.money_limits.upsert).toHaveBeenCalledWith(
      { user_id: "u1", category_id: FOOD, month: "2026-11-01", amount: 950.5 },
      { onConflict: "category_id,month" },
    );
    await undoLimit(FOOD, { month: "2026-11", entry: { amount: null } });
    expect(tables.money_limits.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ month: "2026-11-01", amount: null }), expect.anything());
    tables.money_limits.upsert.mockClear();
    for (const before of [null, {}, { month: "2026-11" }, { month: "2026-13", entry: null }, { month: "2026-11", entry: { amount: 5 } }]) {
      expect(await undoLimit(FOOD, before as never)).toEqual({ ok: false, message: ERROR });
    }
    expect(tables.money_limits.upsert).not.toHaveBeenCalled();
    expect(tables.money_limits.delete).not.toHaveBeenCalled();
  });
});

describe("accounts", () => {
  const newAccount = { name: " Wspólne ", kind: "own" as const, bank: "", isDefault: false, balance: -1050, startDate: "2026-11-10" };

  it("saves through save_money_account in zloty, undo is the whole returned object", async () => {
    rpc.mockResolvedValue({ data: accountUndo, error: null });
    expect(await saveAccount(newAccount)).toEqual({ ok: true, id: CARD, undo: accountUndo });
    expect(rpc).toHaveBeenCalledWith("save_money_account", {
      p_id: null, p_name: "Wspólne", p_kind: "own", p_bank: "", p_default: false, p_balance: -10.5, p_start_date: "2026-11-10", p_today: "2026-11-17",
    });
    expect(await undoAccount(accountUndo)).toEqual({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith("undo_money_account", { p_undo: accountUndo });
  });

  it("rejects a balance dated in the future", async () => {
    expect((await saveAccount({ ...newAccount, startDate: "2026-11-18" })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("a taken name and the last account have their own messages", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "23505", message: "x" } });
    expect(await saveAccount(newAccount)).toEqual({ ok: false, message: "Masz już konto o tej nazwie." });
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "last_account" } });
    expect(await removeAccount(CARD)).toEqual({ ok: false, message: "To ostatnie konto, musi zostać." });
  });

  it("removeAccount says whether the account went to the archive", async () => {
    rpc.mockResolvedValue({ data: accountUndo, error: null });
    tables.money_accounts = fakeTable({ single: { deleted_at: null } });
    expect(await removeAccount(CARD)).toEqual({ ok: true, undo: accountUndo, archived: true });
    tables.money_accounts = fakeTable({ single: { deleted_at: "2026-11-17T12:00:00+00:00" } });
    expect(await removeAccount(CARD)).toEqual({ ok: true, undo: accountUndo, archived: false });
  });

  it("undoing an unarchive returns the account with the same archive date", async () => {
    tables.money_accounts = fakeTable({ data: [{ id: CARD }], single: account });
    const result = await unarchiveAccount(CARD);
    expect(tables.money_accounts.update).toHaveBeenCalledWith({ archived_at: null });
    expect(result).toEqual({ ok: true, undo: { id: CARD, created: false, before: account, correction_id: null, default_before: null } });
    expect(await undoAccount(result.undo!)).toEqual({ ok: true });
  });

  it("undoing the creation of an account with a transaction has a clear message", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "23503", message: "x" } });
    expect(await undoAccount({ ...accountUndo, created: true, before: null })).toEqual({ ok: false, message: "Nie można cofnąć: są już z nim transakcje." });
  });

  it("a broken undo object does not reach the database", async () => {
    for (const undo of [null, {}, { ...accountUndo, before: null }, { ...accountUndo, id: "x" }, { ...accountUndo, before: { name: "Karta" } }]) {
      expect(await undoAccount(undo as never)).toEqual({ ok: false, message: ERROR });
    }
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("categories", () => {
  const categoryUndo = { id: FOOD, created: true, before: null, month: "2026-11-01", limit_before: null };
  const newCategory = { name: "Zwierzęta", color: "#0e7490", limit: 12000 };

  it("saves together with a limit from the current month", async () => {
    rpc.mockResolvedValue({ data: categoryUndo, error: null });
    expect(await saveCategory(newCategory)).toEqual({ ok: true, id: FOOD, undo: categoryUndo });
    expect(rpc).toHaveBeenCalledWith("save_money_category", { p_id: null, p_name: "Zwierzęta", p_color: "#0e7490", p_limit: 120, p_month: "2026-11-01" });
    expect((await saveCategory({ ...newCategory, color: "red" })).ok).toBe(false);
    expect((await saveCategory({ ...newCategory, limit: 500 })).ok).toBe(false);
  });

  it("a taken name and undoing a category with a transaction have their own messages", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "23505", message: "x" } });
    expect(await saveCategory(newCategory)).toEqual({ ok: false, message: "Taka kategoria już jest." });
    rpc.mockResolvedValue({ data: null, error: { code: "23503", message: "x" } });
    expect(await undoCategory(categoryUndo)).toEqual({ ok: false, message: "Nie można cofnąć: są już z nią transakcje." });
    expect(rpc).toHaveBeenLastCalledWith("undo_money_category", { p_undo: categoryUndo });
  });

  it("undoing a category requires a month", async () => {
    expect(await undoCategory({ ...categoryUndo, month: undefined } as never)).toEqual({ ok: false, message: ERROR });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("deleting returns the moved transactions", async () => {
    rpc.mockResolvedValue({ data: [TX], error: null });
    expect(await deleteCategory(FOOD, TRANSPORT)).toEqual({ ok: true, moved: [TX] });
  });
});
