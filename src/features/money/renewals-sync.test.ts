import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { loadSubscriptions } = vi.hoisted(() => ({ loadSubscriptions: vi.fn() }));
vi.mock("./subscriptions", async (oryginal) => ({ ...(await oryginal<object>()), loadSubscriptions }));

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
let tabele: Record<string, ReturnType<typeof fakeTable>>;
const uruchom = (dzis: string) => syncRenewals({ rpc, from: (t: string) => tabele[t] } as never, "u1", dzis);

beforeEach(() => {
  rpc = vi.fn(async () => ({ data: null, error: null }));
  tabele = {
    money_settings: fakeTable({ single: { default_account_id: "karta", renewals_from: "2026-12-01" } }),
    money_accounts: fakeTable({ data: [{ id: "karta" }, { id: "osobiste" }] }),
    money_categories: fakeTable({ single: { id: "stale" } }),
    money_transactions: fakeTable(),
  };
  loadSubscriptions.mockResolvedValue({ subs: [sub()] });
});

describe("syncRenewals", () => {
  it("przerwa od grudnia do marca daje cztery daty", async () => {
    expect(await uruchom("2027-03-31")).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("ensure_money", { p_month: "2027-03-01" });
    expect(tabele.money_transactions.upsert).toHaveBeenCalledTimes(1);
    expect(tabele.money_transactions.upsert).toHaveBeenCalledWith(
      ["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"].map((data) => ({
        user_id: "u1",
        kind: "expense",
        date: data,
        description: "Netflix",
        amount: 43.99,
        category_id: "stale",
        account_id: "karta",
        subscription_row_id: "s1",
        renewal_date: data,
      })),
      { onConflict: "subscription_row_id,renewal_date", ignoreDuplicates: true },
    );
    expect(tabele.money_settings.update).toHaveBeenCalledWith({ renewals_from: "2027-03-31" });
  });

  it("konto subskrypcji, gdy aktywne; zarchiwizowane zastępuje domyślne", async () => {
    loadSubscriptions.mockResolvedValue({ subs: [sub({ accountId: "osobiste" }), sub({ rowId: "s2", accountId: "archiwum" })] });
    await uruchom("2026-12-31");
    expect(tabele.money_accounts.is).toHaveBeenCalledWith("archived_at", null);
    const wiersze = tabele.money_transactions.upsert.mock.calls[0][0] as { account_id: string }[];
    expect(wiersze.map((w) => w.account_id)).toEqual(["osobiste", "karta"]);
  });

  it("wczytane subskrypcje nie są czytane drugi raz", async () => {
    loadSubscriptions.mockClear();
    const wczytane = { pageId: "s", blockId: "b", hidden: false, fields: [], rows: [], subs: [sub()] };
    expect(await syncRenewals({ rpc, from: (t: string) => tabele[t] } as never, "u1", "2026-12-31", wczytane)).toEqual({ ok: true });
    expect(loadSubscriptions).not.toHaveBeenCalled();
    expect(tabele.money_transactions.upsert).toHaveBeenCalledTimes(1);
  });

  it("błąd zapisu nie przesuwa renewals_from", async () => {
    tabele.money_transactions = fakeTable({ error: { message: "x" } });
    expect(await uruchom("2027-03-31")).toEqual({ ok: false });
    expect(tabele.money_settings.update).not.toHaveBeenCalled();
  });

  it("błąd odczytu subskrypcji nie przesuwa renewals_from", async () => {
    loadSubscriptions.mockRejectedValue(new Error("x"));
    expect(await uruchom("2027-03-31")).toEqual({ ok: false });
    expect(tabele.money_settings.update).not.toHaveBeenCalled();
  });

  it("bez strony systemowej: bez transakcji, data zostaje", async () => {
    loadSubscriptions.mockResolvedValue(null);
    expect(await uruchom("2027-03-31")).toEqual({ ok: true });
    expect(tabele.money_transactions.upsert).not.toHaveBeenCalled();
    expect(tabele.money_settings.update).not.toHaveBeenCalled();
  });

  it("data nigdy się nie cofa (zmiana strefy na wcześniejszą)", async () => {
    tabele.money_settings = fakeTable({ single: { default_account_id: "karta", renewals_from: "2027-01-01" } });
    expect(await uruchom("2026-12-31")).toEqual({ ok: true });
    expect(tabele.money_transactions.upsert).not.toHaveBeenCalled();
    expect(tabele.money_settings.update).not.toHaveBeenCalled();
  });
});
