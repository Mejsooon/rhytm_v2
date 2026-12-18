import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { loadSubscriptions, ensureSubscriptionsPage, syncRenewals } = vi.hoisted(() => ({
  loadSubscriptions: vi.fn(),
  ensureSubscriptionsPage: vi.fn(),
  syncRenewals: vi.fn(),
}));
vi.mock("./subscriptions", async (original) => ({ ...(await original<object>()), loadSubscriptions, ensureSubscriptionsPage }));
vi.mock("./renewals-sync", () => ({ syncRenewals }));

import { loadMoney } from "./load-money";

const SUBS = { pageId: "s", blockId: "b", hidden: false, fields: [], rows: [], subs: [] };
const account = (id: string, o = {}) => ({ id, name: id, kind: "own", bank: "", start_date: "2026-08-31", start_set_at: "2026-08-31T10:00:00+00:00", archived_at: null, ...o });
const dbRow = (id: string, o = {}) => ({
  id,
  kind: "expense",
  date: "2026-11-05",
  description: "Lidl",
  amount: 19.99,
  category_id: "food",
  income_other: false,
  account_id: "card",
  to_account_id: null,
  trip_id: null,
  booking_id: null,
  renewal_date: null,
  import_id: null,
  created_at: "2026-11-05T10:00:00+00:00",
  ...o,
});

let tables: Record<string, ReturnType<typeof fakeTable>>;
let balances: Record<string, { account_id: string; balance: number }[]>;
let months: ReturnType<typeof fakeTable>;
const rpc = vi.fn((name: string, args?: { p_at: string }) =>
  name === "money_balances" ? fakeTable({ data: balances[args!.p_at] ?? [] }) : name === "money_months" ? months : fakeTable({ data: [{ account_id: "card", n: 3 }] }),
);
const load = (m?: string) => loadMoney({ rpc, from: (t: string) => tables[t] } as never, "u1", m);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-11-17T12:00:00Z"), toFake: ["Date"] });
  vi.clearAllMocks();
  loadSubscriptions.mockResolvedValue(SUBS);
  ensureSubscriptionsPage.mockResolvedValue({ data: "s", error: null });
  syncRenewals.mockResolvedValue({ ok: true });
  balances = { "2026-11-17": [{ account_id: "card", balance: 412.65 }], "2026-10-31": [{ account_id: "card", balance: 1441.52 }] };
  months = fakeTable({
    data: [
      { month: "2026-11-01", kind: "expense", category_id: "food", total: 19.99, n: 1 },
      { month: "2026-09-01", kind: "income", category_id: null, total: 2000, n: 2 },
    ],
  });
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw", week_start: "sun", currency: "EUR", calendar_show_renewals: false, today_show_renewals: true } }),
    money_settings: fakeTable({ single: { default_account_id: "card" } }),
    money_accounts: fakeTable({ data: [account("card", { kind: "card" }), account("old", { start_date: null, start_set_at: null, archived_at: "2026-11-01" })] }),
    money_categories: fakeTable({ data: [{ id: "food", name: "Jedzenie", color: "#3f7350", system_key: null }] }),
    money_limits: fakeTable({ data: [{ category_id: "food", month: "2026-10-01", amount: 950.5 }] }),
    money_transactions: fakeTable({ pages: [[dbRow("t1", { renewal_date: "2026-11-05", import_id: "i1" })]] }),
    trips: fakeTable({ data: [] }),
    trip_bookings: fakeTable({ data: [] }),
  };
});
afterEach(() => vi.useRealTimers());

describe("loadMoney", () => {
  it("current month: cents, currency symbol, balance, account use, renewal", async () => {
    expect(await load()).toEqual({
      today: "2026-11-17",
      month: "2026-11",
      firstMonth: "2026-09",
      weekStart: "sun",
      currency: "€",
      showRenewals: false,
      todayRenewals: true,
      accounts: [
        { id: "card", name: "card", kind: "card", bank: "", startDate: "2026-08-31", startSetAt: "2026-08-31T10:00:00+00:00", balance: 41265, balanceToday: 41265, archived: false, hasTx: true },
        { id: "old", name: "old", kind: "own", bank: "", startDate: null, startSetAt: null, balance: null, balanceToday: null, archived: true, hasTx: false },
      ],
      defaultAccountId: "card",
      categories: [{ id: "food", name: "Jedzenie", color: "#3f7350", system: null }],
      limits: [{ categoryId: "food", month: "2026-10", amount: 95050 }],
      totals: [
        { month: "2026-11", kind: "expense", categoryId: "food", total: 1999, n: 1 },
        { month: "2026-09", kind: "income", categoryId: null, total: 200000, n: 2 },
      ],
      txs: [
        {
          id: "t1", kind: "expense", date: "2026-11-05", description: "Lidl", amount: 1999, categoryId: "food", incomeOther: false,
          accountId: "card", toAccountId: null, tripId: null, bookingId: null, renewal: true, imported: true, createdAt: "2026-11-05T10:00:00+00:00",
        },
      ],
      trips: [],
      due: [],
      subs: SUBS,
    });
    expect(tables.money_transactions.is).toHaveBeenCalledWith("deleted_at", null);
    expect(tables.money_transactions.eq).toHaveBeenCalledWith("outside", false);
    expect(tables.money_categories.is).toHaveBeenCalledWith("deleted_at", null);
    expect(syncRenewals).toHaveBeenCalledWith(expect.anything(), "u1", "2026-11-17", SUBS);
  });

  it("a payment left after a trashed booking is no longer its payment", async () => {
    const payment = (id: string, deleted_at: string | null) => dbRow(id, { trip_id: "lis", booking_id: "casa", trip_bookings: { deleted_at } });
    tables.money_transactions = fakeTable({ data: [payment("live", null), payment("left", "2026-11-16T10:00:00Z")] });
    expect((await load()).txs.map((t) => [t.bookingId, t.cancelled ?? false])).toEqual([["casa", false], [null, true]]);
  });

  it("renewals in the calendar: on only when both the profile and the field are on", async () => {
    const field = (show_in_calendar?: boolean) => ({ ...SUBS, fields: [{ id: "r", name: "Data", type: "renewal", position: 0, isTitle: false, config: { system: true, show_in_calendar } }] });
    tables.profiles = fakeTable({ single: { timezone: "Europe/Warsaw", calendar_show_renewals: true } });
    for (const [shown, result] of [[undefined, true], [true, true], [false, false]] as const) {
      loadSubscriptions.mockResolvedValue(field(shown));
      expect([shown, (await load()).showRenewals]).toEqual([shown, result]);
    }
  });

  it("an older month: its transactions and balances at its end, next to today's", async () => {
    const d = await load("2026-10");
    expect(d).toMatchObject({ month: "2026-10", accounts: [{ balance: 144152, balanceToday: 41265 }, {}] });
    expect(tables.money_transactions.gte).toHaveBeenCalledWith("date", "2026-10-01");
    expect(tables.money_transactions.lte).toHaveBeenCalledWith("date", "2026-10-31");
  });

  it("\"?miesiac=2031-01\", one before the first month and garbage give the current one", async () => {
    for (const m of ["2031-01", "2026-12", "2026-08", "0000-05", "2026-13", "x", "", "2026-10-01"]) {
      expect([m, (await load(m)).month]).toEqual([m, "2026-11"]);
    }
    // Postgres has no year 0000, so a query for it would throw
    expect(tables.money_transactions.gte).not.toHaveBeenCalledWith("date", "0000-05-01");
    months = fakeTable({ data: [] });
    expect(await load("2026-10")).toMatchObject({ month: "2026-11", firstMonth: "2026-11" });
  });

  it("reads transactions over 1000 rows in pages", async () => {
    tables.money_transactions = fakeTable({ pages: [Array.from({ length: 1000 }, (_, i) => dbRow(`t${i}`)), [dbRow("last")]] });
    expect((await load()).txs).toHaveLength(1001);
  });

  it("reads month sums and limits over 1000 rows in pages", async () => {
    const sum = { month: "2026-11-01", kind: "expense", category_id: "food", total: 1, n: 1 };
    const limit = { category_id: "food", month: "2026-10-01", amount: 10 };
    months = fakeTable({ pages: [Array.from({ length: 1000 }, () => sum), [{ ...sum, month: "2019-01-01" }]] });
    tables.money_limits = fakeTable({ pages: [Array.from({ length: 1000 }, () => limit), [limit]] });
    const d = await load();
    expect([d.totals.length, d.limits.length, d.firstMonth]).toEqual([1001, 1001, "2019-01"]);
  });

  it("a failed renewal save does not block the read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    syncRenewals.mockResolvedValueOnce({ ok: false }).mockRejectedValueOnce(new Error("sieć"));
    expect((await load()).txs).toHaveLength(1);
    expect((await load()).month).toBe("2026-11");
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it("without the system page it creates it first, then saves renewals", async () => {
    loadSubscriptions.mockResolvedValueOnce(null);
    expect((await load()).subs).toBe(SUBS);
    expect(ensureSubscriptionsPage.mock.invocationCallOrder[0]).toBeLessThan(syncRenewals.mock.invocationCallOrder[0]);
    // The second read goes by id: an identical GET would get the memoized missing page in the same render
    expect(loadSubscriptions.mock.calls.map((c) => c[4])).toEqual([undefined, "s"]);
  });

  it("a read error throws instead of showing zeros", async () => {
    tables.money_limits = fakeTable({ error: { message: "x" } });
    await expect(load()).rejects.toThrow("x");
  });

  it("trips: the sum of payments from all months and the rest due for bookings", async () => {
    tables.trips = fakeTable({ data: [{ id: "lis", title: "Lizbona", start_date: "2027-02-12", end_date: "2027-02-16", budget: 3000, people: 2 }] });
    const booking = { trip_id: "lis", per: "group", due_date: "2026-12-10" };
    tables.trip_bookings = fakeTable({
      data: [
        { ...booking, id: "casa", title: "Casa Alfama · 4 noce", price: 920 },
        { ...booking, id: "card", title: "Lisboa Card 72 h", price: 100, per: "person" },
        { ...booking, id: "flight", title: "Lot", price: 300 },
        // a trip outside money or in the trash
        { ...booking, id: "foreign", trip_id: "other", title: "Obca", price: 50 },
      ],
    });
    const payment = (booking_id: string | null, amount: number) => dbRow("p", { trip_id: "lis", booking_id, amount });
    tables.money_transactions = fakeTable({ data: [payment("casa", 300), payment("flight", 300), payment("flight", -100), payment(null, 39.5)] });
    const d = await load();
    expect(d.trips).toEqual([{ id: "lis", title: "Lizbona", start: "2027-02-12", end: "2027-02-16", budget: 300000, paid: 53950 }]);
    expect(d.due.map((x) => [x.name, x.tripTitle, x.amount])).toEqual([["Casa Alfama, reszta", "Lizbona", 62000], ["Lisboa Card 72 h", "Lizbona", 20000]]);
    expect(tables.trips.eq).toHaveBeenCalledWith("in_money", true);
    expect(tables.trips.is).toHaveBeenCalledWith("deleted_at", null);
    expect(tables.trip_bookings.gte).toHaveBeenCalledWith("due_date", "2026-11-17");
    expect(tables.trip_bookings.lte).toHaveBeenCalledWith("due_date", "2026-12-17");
  });
});
