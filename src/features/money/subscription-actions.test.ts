import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { FIELDS, TIME_ZONE, row } from "./test-data";
import type { SubscriptionRow } from "./subscriptions";

const { getUser, from, rpc, revalidatePath, loadSubscriptions, syncRenewals, purgePageRows } = vi.hoisted(() => ({
  purgePageRows: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  loadSubscriptions: vi.fn(),
  syncRenewals: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("./subscriptions", async (original) => ({ ...(await original<object>()), loadSubscriptions }));
vi.mock("@/features/pages/actions", () => ({ purgePageRows }));
vi.mock("./renewals-sync", () => ({ syncRenewals }));

import {
  addSubscription,
  deleteSubscription,
  setSubscriptionActive,
  setSubscriptionRemind,
  setTodayRenewals,
  undoAddSubscription,
  undoImportSubscriptions,
  undoSubscription,
  updateSubscription,
  type SubInput,
} from "./subscription-actions";
import { readSubscriptions } from "./subscriptions";

const ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const SUB = "a1000000-0000-4000-8000-000000000001";
const CARD = "a1000000-0000-4000-8000-000000000002";
const CHANGED_AT = "2026-11-17T12:00:00.123456+00:00";

// A payment on the 31st: in November it falls on the 30th, and the anchor stays the 31st
const NETFLIX = { n: "Netflix", p: { amount: 43.99, cycle: "month" }, r: "2026-10-31", k: "Rozrywka", a: true };
const input: SubInput = { name: "Netflix", price: 4900, cycle: "month", next: "2026-11-30", kindId: "Rozrywka", remind: true, accountId: CARD };

let tables: Record<string, ReturnType<typeof fakeTable>>;
const setup = (o: Record<string, unknown> = {}, rowPatch: Partial<SubscriptionRow> = {}) => {
  const rows = [row(SUB, { ...NETFLIX, ...o }, rowPatch)];
  loadSubscriptions.mockResolvedValue({ pageId: "s", blockId: "block", hidden: false, fields: FIELDS, rows, subs: readSubscriptions(FIELDS, rows, "2026-11-17", TIME_ZONE) });
};
const sentArgs = () => rpc.mock.calls[0][1];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-17T12:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: SUB, error: null });
  syncRenewals.mockResolvedValue({ ok: true });
  setup();
  tables = {
    profiles: fakeTable({ single: { timezone: TIME_ZONE } }),
    money_accounts: fakeTable({ single: { archived_at: null } }),
    money_transactions: fakeTable(),
    page_rows: fakeTable({ data: [{ id: SUB }], single: { updated_at: CHANGED_AT } }),
  };
  from.mockImplementation((t: string) => tables[t]);
});
afterEach(() => vi.useRealTimers());

describe("editing a subscription", () => {
  it("an edit without a date or cycle change does not send the date", async () => {
    expect(await updateSubscription(SUB, input)).toEqual({
      ok: true,
      undo: { rowId: SUB, at: CHANGED_AT, values: { n: "Netflix", p: { amount: 43.99, cycle: "month" }, k: "Rozrywka" }, remind: true, accountId: null },
    });
    expect(rpc).toHaveBeenCalledWith("save_money_subscription", {
      p_row: SUB, p_block: null, p_values: { n: "Netflix", p: { amount: 49, cycle: "month" }, k: "Rozrywka" }, p_remind: true, p_account: CARD,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(tables.page_rows.select).toHaveBeenCalledWith("updated_at");
    expect(tables.page_rows.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("a cycle change saves the date from the dialog as the anchor", async () => {
    const result = await updateSubscription(SUB, { ...input, cycle: "year" });
    expect(sentArgs().p_values).toMatchObject({ p: { amount: 49, cycle: "year" }, r: "2026-11-30" });
    expect(result).toMatchObject({ undo: { values: { r: "2026-10-31" } } });
  });

  it("a changed date is tomorrow at the earliest, today's unchanged one passes", async () => {
    expect(await updateSubscription(SUB, { ...input, next: "2026-11-17" })).toEqual({ ok: false, message: "Data od jutra, np. 18.11.2026." });
    expect((await updateSubscription(SUB, { ...input, next: "2026-11-18" })).ok).toBe(true);
    setup({ r: "2026-10-17" });
    expect((await updateSubscription(SUB, { ...input, next: "2026-11-17" })).ok).toBe(true);
    // The cycle alone with today's date is rejected too: the anchor would change to today
    expect(await updateSubscription(SUB, { ...input, cycle: "year", next: "2026-11-17" })).toEqual({ ok: false, message: "Data od jutra, np. 18.11.2026." });
  });

  it("without an assigned account it stays without one and without a check", async () => {
    expect((await updateSubscription(SUB, { ...input, accountId: null })).ok).toBe(true);
    expect(sentArgs().p_account).toBeNull();
    expect(from).not.toHaveBeenCalledWith("money_accounts");
  });

  it("a failed renewal save stops the edit", async () => {
    syncRenewals.mockResolvedValue({ ok: false });
    expect(await updateSubscription(SUB, input)).toEqual({ ok: false, message: ERROR });
    loadSubscriptions.mockRejectedValue(new Error("sieć"));
    expect(await updateSubscription(SUB, input)).toEqual({ ok: false, message: ERROR });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("an archived account stays only where it already was", async () => {
    tables.money_accounts = fakeTable({ single: { archived_at: "2026-11-01" } });
    expect((await updateSubscription(SUB, input)).ok).toBe(false);
    setup({}, { accountId: CARD });
    expect((await updateSubscription(SUB, input)).ok).toBe(true);
  });
});

describe("switches and deleting", () => {
  it("pausing first saves overdue renewals", async () => {
    const result = await setSubscriptionActive(SUB, false);
    expect(syncRenewals).toHaveBeenCalledWith(expect.anything(), "u1", "2026-11-17", expect.objectContaining({ blockId: "block" }));
    expect(syncRenewals.mock.invocationCallOrder[0]).toBeLessThan(rpc.mock.invocationCallOrder[0]);
    expect(sentArgs()).toMatchObject({ p_values: { a: false }, p_remind: true, p_account: null });
    expect(result).toMatchObject({ ok: true, undo: { values: { a: true }, at: CHANGED_AT } });
  });

  it("the reminder changes only the reminder", async () => {
    expect(await setSubscriptionRemind(SUB, false)).toMatchObject({ undo: { values: {}, remind: true } });
    expect(sentArgs()).toMatchObject({ p_values: {}, p_remind: false });
  });

  it("undoing a resume deletes the renewal saved after it", async () => {
    expect(await undoSubscription({ rowId: SUB, at: CHANGED_AT, values: { a: false, foreign: 1 }, remind: true, accountId: null })).toEqual({ ok: true });
    expect(syncRenewals).not.toHaveBeenCalled();
    expect(rpc.mock.calls).toEqual([["undo_money_subscription", { p_row: SUB, p_values: { a: false }, p_remind: true, p_account: null, p_at: CHANGED_AT }]]);
    expect(from).not.toHaveBeenCalledWith("money_transactions");
  });

  it("deleting saves overdue renewals and moves to the trash", async () => {
    expect(await deleteSubscription(SUB)).toEqual({ ok: true });
    expect(syncRenewals).toHaveBeenCalled();
    expect(tables.page_rows.update).toHaveBeenCalledWith({ deleted_at: "2026-11-17T12:00:00.000Z" });
    syncRenewals.mockResolvedValue({ ok: false });
    tables.page_rows.update.mockClear();
    expect(await deleteSubscription(SUB)).toEqual({ ok: false, message: ERROR });
    expect(tables.page_rows.update).not.toHaveBeenCalled();
  });
});

describe("adding", () => {
  it("saves an active subscription at the end of the module's table", async () => {
    expect(await addSubscription({ ...input, name: " Dysk ", kindId: null, next: "2026-11-18" })).toEqual({ ok: true, id: SUB });
    expect(rpc).toHaveBeenCalledWith("save_money_subscription", {
      p_row: null, p_block: "block", p_values: { n: "Dysk", p: { amount: 49, cycle: "month" }, k: null, r: "2026-11-18", a: true }, p_remind: true, p_account: CARD,
    });
  });

  it("rejects today's date, a zero price and an empty name", async () => {
    for (const patch of [{ next: "2026-11-17" }, { price: 0 }, { name: " " }]) expect([patch, (await addSubscription({ ...input, ...patch })).ok]).toEqual([patch, false]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("a kind outside the field's options is an error, not an empty kind", async () => {
    expect(await addSubscription({ ...input, kindId: "nie ma" })).toEqual({ ok: false, message: ERROR });
    expect(await updateSubscription(SUB, { ...input, kindId: "nie ma" })).toEqual({ ok: false, message: ERROR });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("undo deletes for good only the module's row", async () => {
    expect((await undoAddSubscription(CARD)).ok).toBe(false);
    expect(tables.money_transactions.delete).not.toHaveBeenCalled();
    expect(tables.page_rows.delete).not.toHaveBeenCalled();
    expect(await undoAddSubscription(SUB)).toEqual({ ok: true });
    expect(tables.page_rows.delete).toHaveBeenCalled();
    expect(tables.page_rows.eq).toHaveBeenCalledWith("block_id", "block");
  });

  it("undoing an import deletes its rows, the renewals saved since and the kinds it added", async () => {
    purgePageRows.mockResolvedValue({ ok: true });
    expect(await undoImportSubscriptions([SUB], { [CARD]: ["new"] })).toEqual({ ok: true });
    expect(tables.money_transactions.delete).toHaveBeenCalled();
    expect(tables.money_transactions.in).toHaveBeenCalledWith("subscription_row_id", [SUB]);
    expect(purgePageRows).toHaveBeenCalledWith("block", [SUB], [], { [CARD]: ["new"] });
  });

  it("the Today switch is saved in the profile", async () => {
    expect(await setTodayRenewals(false)).toEqual({ ok: true });
    expect(tables.profiles.update).toHaveBeenCalledWith({ today_show_renewals: false });
  });
});
