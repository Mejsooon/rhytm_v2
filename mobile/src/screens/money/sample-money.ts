import type { PhoneMoney } from "@/features/phone/contract";
import type { Account, Tx } from "@/features/money/model";

// Tuesday 17.11.2026, 16:20 in Warsaw
export const NOW = new Date("2026-11-17T15:20:00Z");

export const tx = (over: Partial<Tx> & Pick<Tx, "id" | "date" | "amount">): Tx => ({
  kind: "expense", description: "Zakupy", categoryId: "food", incomeOther: false, accountId: "card", toAccountId: null, tripId: null, bookingId: null, renewal: false, imported: false, createdAt: `${over.date}T12:00:00+00:00`, ...over,
});
const account = (id: string, name: string, kind: Account["kind"], bank: string, balance: number): Account => ({ id, name, kind, bank, startDate: "2026-08-31", startSetAt: "2026-08-31T10:00:00+00:00", balance, balanceToday: balance, archived: false, hasTx: true });

export const money: PhoneMoney = {
  timezone: "Europe/Warsaw",
  today: "2026-11-17",
  month: "2026-11",
  firstMonth: "2026-09",
  weekStart: "mon",
  currency: "zł",
  showRenewals: true,
  todayRenewals: true,
  accounts: [account("own", "Konto osobiste", "own", "PKO", 348_020), account("card", "Karta", "card", "Revolut", 32_365), account("savings", "Oszczędności", "savings", "", 452_000)],
  defaultAccountId: "card",
  categories: [
    { id: "food", name: "Jedzenie i zakupy", color: "#3f7350", system: null },
    { id: "fixed", name: "Stałe płatności", color: "#a16207", system: "fixed" },
    { id: "fun", name: "Rozrywka", color: "#b45309", system: null },
    { id: "trip", name: "Podróże", color: "#0e7490", system: "trip" },
    { id: "misc", name: "Inne", color: "#71717a", system: "other" },
  ],
  limits: [{ categoryId: "food", month: "2026-09", amount: 100_000 }, { categoryId: "fun", month: "2026-09", amount: 15_000 }],
  totals: [
    { month: "2026-11", kind: "expense", categoryId: "food", total: 22_910, n: 2 },
    { month: "2026-11", kind: "expense", categoryId: "fun", total: 16_600, n: 1 },
    { month: "2026-11", kind: "expense", categoryId: "trip", total: 138_000, n: 1 },
    { month: "2026-11", kind: "income", categoryId: null, total: 210_000, n: 1 },
    { month: "2026-11", kind: "correction", categoryId: null, total: 500, n: 1 },
    { month: "2026-09", kind: "expense", categoryId: "food", total: 9000, n: 1 },
  ],
  txs: [
    tx({ id: "t1", date: "2026-11-17", description: "Biedronka", amount: 8640 }),
    tx({ id: "t2", date: "2026-11-15", kind: "income", description: "Stypendium", amount: 210_000, categoryId: null, accountId: "own" }),
    tx({ id: "t3", date: "2026-11-14", description: "Lidl", amount: 14_270 }),
    tx({ id: "t4", date: "2026-11-14", description: "Lot do Lizbony", amount: 138_000, categoryId: "trip", accountId: "savings", tripId: "lis", bookingId: "flight" }),
    tx({ id: "t5", date: "2026-11-12", description: "Escape room", amount: 16_600, categoryId: "fun" }),
    tx({ id: "t6", date: "2026-11-10", kind: "correction", description: "", amount: 500, categoryId: null }),
  ],
  trips: [
    { id: "gdn", title: "Gdańsk", start: "2026-10-10", end: "2026-10-12", budget: 90_000, paid: 86_000 },
    { id: "lis", title: "Lizbona", start: "2027-02-12", end: "2027-02-16", budget: 300_000, paid: 138_000 },
  ],
  due: [{ id: "due", tripId: "lis", tripTitle: "Lizbona", name: "Lisboa Card", date: "2026-12-10", amount: 20_000 }],
  subs: {
    pageId: "page", blockId: "block", hidden: false, fields: [], rows: [],
    subs: [{ rowId: "netflix", name: "Netflix", price: 4300, cycle: "month", anchor: "2026-08-18", next: "2026-11-18", days: 1, active: true }],
  } as unknown as PhoneMoney["subs"],
};

export const october: PhoneMoney = { ...money, month: "2026-10", txs: [], totals: money.totals };
