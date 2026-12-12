import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { loadSubscriptions, ensureSubscriptionsPage, syncRenewals } = vi.hoisted(() => ({
  loadSubscriptions: vi.fn(),
  ensureSubscriptionsPage: vi.fn(),
  syncRenewals: vi.fn(),
}));
vi.mock("./subscriptions", async (oryginal) => ({ ...(await oryginal<object>()), loadSubscriptions, ensureSubscriptionsPage }));
vi.mock("./renewals-sync", () => ({ syncRenewals }));

import { loadMoney } from "./load-money";

const SUBS = { pageId: "s", blockId: "b", hidden: false, fields: [], rows: [], subs: [] };
const konto = (id: string, o = {}) => ({ id, name: id, kind: "own", bank: "", start_date: "2026-08-31", start_set_at: "2026-08-31T10:00:00+00:00", archived_at: null, ...o });
const wBazie = (id: string, o = {}) => ({
  id,
  kind: "expense",
  date: "2026-11-05",
  description: "Lidl",
  amount: 19.99,
  category_id: "food",
  income_other: false,
  account_id: "karta",
  to_account_id: null,
  renewal_date: null,
  import_id: null,
  created_at: "2026-11-05T10:00:00+00:00",
  ...o,
});

let tabele: Record<string, ReturnType<typeof fakeTable>>;
let salda: Record<string, { account_id: string; balance: number }[]>;
let miesiace: ReturnType<typeof fakeTable>;
const rpc = vi.fn((nazwa: string, args?: { p_at: string }) =>
  nazwa === "money_balances" ? fakeTable({ data: salda[args!.p_at] ?? [] }) : nazwa === "money_months" ? miesiace : fakeTable({ data: [{ account_id: "karta", n: 3 }] }),
);
const wczytaj = (m?: string) => loadMoney({ rpc, from: (t: string) => tabele[t] } as never, "u1", m);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-11-17T12:00:00Z"), toFake: ["Date"] });
  vi.clearAllMocks();
  loadSubscriptions.mockResolvedValue(SUBS);
  ensureSubscriptionsPage.mockResolvedValue({ data: "s", error: null });
  syncRenewals.mockResolvedValue({ ok: true });
  salda = { "2026-11-17": [{ account_id: "karta", balance: 412.65 }], "2026-10-31": [{ account_id: "karta", balance: 1441.52 }] };
  miesiace = fakeTable({
    data: [
      { month: "2026-11-01", kind: "expense", category_id: "food", total: 19.99, n: 1 },
      { month: "2026-09-01", kind: "income", category_id: null, total: 2000, n: 2 },
    ],
  });
  tabele = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw", week_start: "sun", currency: "EUR", calendar_show_renewals: false, today_show_renewals: true } }),
    money_settings: fakeTable({ single: { default_account_id: "karta" } }),
    money_accounts: fakeTable({ data: [konto("karta", { kind: "card" }), konto("stare", { start_date: null, start_set_at: null, archived_at: "2026-11-01" })] }),
    money_categories: fakeTable({ data: [{ id: "food", name: "Jedzenie", color: "#3f7350", system_key: null }] }),
    money_limits: fakeTable({ data: [{ category_id: "food", month: "2026-10-01", amount: 950.5 }] }),
    money_transactions: fakeTable({ pages: [[wBazie("t1", { renewal_date: "2026-11-05", import_id: "i1" })]] }),
  };
});
afterEach(() => vi.useRealTimers());

describe("loadMoney", () => {
  it("bieżący miesiąc: grosze, symbol waluty, saldo, użycie kont, odnowienie", async () => {
    expect(await wczytaj()).toEqual({
      today: "2026-11-17",
      month: "2026-11",
      firstMonth: "2026-09",
      weekStart: "sun",
      currency: "€",
      showRenewals: false,
      todayRenewals: true,
      accounts: [
        { id: "karta", name: "karta", kind: "card", bank: "", startDate: "2026-08-31", startSetAt: "2026-08-31T10:00:00+00:00", balance: 41265, balanceToday: 41265, archived: false, hasTx: true },
        { id: "stare", name: "stare", kind: "own", bank: "", startDate: null, startSetAt: null, balance: null, balanceToday: null, archived: true, hasTx: false },
      ],
      defaultAccountId: "karta",
      categories: [{ id: "food", name: "Jedzenie", color: "#3f7350", system: null }],
      limits: [{ categoryId: "food", month: "2026-10", amount: 95050 }],
      totals: [
        { month: "2026-11", kind: "expense", categoryId: "food", total: 1999, n: 1 },
        { month: "2026-09", kind: "income", categoryId: null, total: 200000, n: 2 },
      ],
      txs: [
        {
          id: "t1", kind: "expense", date: "2026-11-05", description: "Lidl", amount: 1999, categoryId: "food", incomeOther: false,
          accountId: "karta", toAccountId: null, renewal: true, imported: true, createdAt: "2026-11-05T10:00:00+00:00",
        },
      ],
      subs: SUBS,
    });
    expect(tabele.money_transactions.is).toHaveBeenCalledWith("deleted_at", null);
    expect(tabele.money_categories.is).toHaveBeenCalledWith("deleted_at", null);
    expect(syncRenewals).toHaveBeenCalledWith(expect.anything(), "u1", "2026-11-17", SUBS);
  });

  it("odnowienia w kalendarzu: włączone tylko, gdy włączone są i profil, i pole", async () => {
    const pole = (show_in_calendar?: boolean) => ({ ...SUBS, fields: [{ id: "r", name: "Data", type: "renewal", position: 0, isTitle: false, config: { system: true, show_in_calendar } }] });
    tabele.profiles = fakeTable({ single: { timezone: "Europe/Warsaw", calendar_show_renewals: true } });
    for (const [pokazane, wynik] of [[undefined, true], [true, true], [false, false]] as const) {
      loadSubscriptions.mockResolvedValue(pole(pokazane));
      expect([pokazane, (await wczytaj()).showRenewals]).toEqual([pokazane, wynik]);
    }
  });

  it("starszy miesiąc: jego transakcje i salda na jego koniec, obok dzisiejszych", async () => {
    const d = await wczytaj("2026-10");
    expect(d).toMatchObject({ month: "2026-10", accounts: [{ balance: 144152, balanceToday: 41265 }, {}] });
    expect(tabele.money_transactions.gte).toHaveBeenCalledWith("date", "2026-10-01");
    expect(tabele.money_transactions.lte).toHaveBeenCalledWith("date", "2026-10-31");
  });

  it("?miesiac=2031-01, sprzed pierwszego miesiąca i śmieci dają bieżący", async () => {
    for (const m of ["2031-01", "2026-12", "2026-08", "0000-05", "2026-13", "x", "", "2026-10-01"]) {
      expect([m, (await wczytaj(m)).month]).toEqual([m, "2026-11"]);
    }
    // Roku 0000 nie ma w Postgresie, więc zapytanie o niego rzuciłoby błąd
    expect(tabele.money_transactions.gte).not.toHaveBeenCalledWith("date", "0000-05-01");
    miesiace = fakeTable({ data: [] });
    expect(await wczytaj("2026-10")).toMatchObject({ month: "2026-11", firstMonth: "2026-11" });
  });

  it("transakcje ponad 1000 wierszy czyta stronami", async () => {
    tabele.money_transactions = fakeTable({ pages: [Array.from({ length: 1000 }, (_, i) => wBazie(`t${i}`)), [wBazie("ost")]] });
    expect((await wczytaj()).txs).toHaveLength(1001);
  });

  it("sumy miesięcy i limity ponad 1000 wierszy czyta stronami", async () => {
    const suma = { month: "2026-11-01", kind: "expense", category_id: "food", total: 1, n: 1 };
    const limit = { category_id: "food", month: "2026-10-01", amount: 10 };
    miesiace = fakeTable({ pages: [Array.from({ length: 1000 }, () => suma), [{ ...suma, month: "2019-01-01" }]] });
    tabele.money_limits = fakeTable({ pages: [Array.from({ length: 1000 }, () => limit), [limit]] });
    const d = await wczytaj();
    expect([d.totals.length, d.limits.length, d.firstMonth]).toEqual([1001, 1001, "2019-01"]);
  });

  it("nieudany zapis odnowień nie blokuje odczytu", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    syncRenewals.mockResolvedValueOnce({ ok: false }).mockRejectedValueOnce(new Error("sieć"));
    expect((await wczytaj()).txs).toHaveLength(1);
    expect((await wczytaj()).month).toBe("2026-11");
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it("bez strony systemowej najpierw ją zakłada, potem zapisuje odnowienia", async () => {
    loadSubscriptions.mockResolvedValueOnce(null);
    expect((await wczytaj()).subs).toBe(SUBS);
    expect(ensureSubscriptionsPage.mock.invocationCallOrder[0]).toBeLessThan(syncRenewals.mock.invocationCallOrder[0]);
    // Drugi odczyt po id: identyczny GET dostałby w tym samym renderze zapamiętany brak strony
    expect(loadSubscriptions.mock.calls.map((c) => c[4])).toEqual([undefined, "s"]);
  });

  it("błąd odczytu rzuca, zamiast pokazać zera", async () => {
    tabele.money_limits = fakeTable({ error: { message: "x" } });
    await expect(wczytaj()).rejects.toThrow("x");
  });
});
