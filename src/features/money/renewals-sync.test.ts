import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { loadSubscriptions } = vi.hoisted(() => ({ loadSubscriptions: vi.fn() }));
vi.mock("./subscriptions", async (original) => ({ ...(await original<object>()), loadSubscriptions }));

import { syncRenewals } from "./renewals-sync";
import type { Subscription } from "./subscriptions";

const sub = (o: Partial<Subscription> = {}): Subscription => ({
  rowId: "s1",
  name: "Netflix",
  initials: "N",
  kind: { id: null, label: "Inne" },
  price: 4399,
  cycle: "month",
  anchor: "2026-12-31",
  next: null,
  days: null,
  active: true,
  soon: false,
  remind: true,
  accountId: null,
  createdOn: "2026-10-01",
  ...o,
});

let rpc: ReturnType<typeof vi.fn>;
let tables: Record<string, ReturnType<typeof fakeTable>>;
const run = (today: string) => syncRenewals({ rpc, from: (t: string) => tables[t] } as never, "u1", today);

beforeEach(() => {
  rpc = vi.fn(async () => ({ data: null, error: null }));
  tables = {
    money_settings: fakeTable({ single: { default_account_id: "card", renewals_from: "2026-12-01" } }),
    money_accounts: fakeTable({ data: [{ id: "card" }, { id: "personal" }] }),
    money_categories: fakeTable({ single: { id: "stale" } }),
    money_transactions: fakeTable(),
  };
  loadSubscriptions.mockResolvedValue({ subs: [sub()] });
});

describe("syncRenewals", () => {
  it("a gap from December to March gives four dates", async () => {
    expect(await run("2027-03-31")).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("ensure_money", { p_month: "2027-03-01" });
    expect(tables.money_transactions.upsert).toHaveBeenCalledTimes(1);
    expect(tables.money_transactions.upsert).toHaveBeenCalledWith(
      ["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"].map((data) => ({
        user_id: "u1",
        kind: "expense",
        date: data,
        description: "Netflix",
        amount: 43.99,
        category_id: "stale",
        account_id: "card",
        subscription_row_id: "s1",
        renewal_date: data,
      })),
      { onConflict: "subscription_row_id,renewal_date", ignoreDuplicates: true },
    );
    expect(tables.money_settings.update).toHaveBeenCalledWith({ renewals_from: "2027-03-31" });
  });

  it("the subscription's account when active; an archived one is replaced by the default", async () => {
    loadSubscriptions.mockResolvedValue({ subs: [sub({ accountId: "personal" }), sub({ rowId: "s2", accountId: "archived" })] });
    await run("2026-12-31");
    expect(tables.money_accounts.is).toHaveBeenCalledWith("archived_at", null);
    const rows = tables.money_transactions.upsert.mock.calls[0][0] as { account_id: string }[];
    expect(rows.map((r) => r.account_id)).toEqual(["personal", "card"]);
  });

  it("loaded subscriptions are not read again", async () => {
    loadSubscriptions.mockClear();
    const preloaded = { pageId: "s", blockId: "b", hidden: false, fields: [], rows: [], subs: [sub()] };
    expect(await syncRenewals({ rpc, from: (t: string) => tables[t] } as never, "u1", "2026-12-31", preloaded)).toEqual({ ok: true });
    expect(loadSubscriptions).not.toHaveBeenCalled();
    expect(tables.money_transactions.upsert).toHaveBeenCalledTimes(1);
  });

  it("a save error does not move renewals_from", async () => {
    tables.money_transactions = fakeTable({ error: { message: "x" } });
    expect(await run("2027-03-31")).toEqual({ ok: false });
    expect(tables.money_settings.update).not.toHaveBeenCalled();
  });

  it("a subscriptions read error does not move renewals_from", async () => {
    loadSubscriptions.mockRejectedValue(new Error("x"));
    expect(await run("2027-03-31")).toEqual({ ok: false });
    expect(tables.money_settings.update).not.toHaveBeenCalled();
  });

  it("without the system page: no transactions, the date stays", async () => {
    loadSubscriptions.mockResolvedValue(null);
    expect(await run("2027-03-31")).toEqual({ ok: true });
    expect(tables.money_transactions.upsert).not.toHaveBeenCalled();
    expect(tables.money_settings.update).not.toHaveBeenCalled();
  });

  it("the date never goes back (a change to an earlier time zone)", async () => {
    tables.money_settings = fakeTable({ single: { default_account_id: "card", renewals_from: "2027-01-01" } });
    expect(await run("2026-12-31")).toEqual({ ok: true });
    expect(tables.money_transactions.upsert).not.toHaveBeenCalled();
    expect(tables.money_settings.update).not.toHaveBeenCalled();
  });
});
