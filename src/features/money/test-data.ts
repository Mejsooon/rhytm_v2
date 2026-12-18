// Test data from the CMMoney and CMMoneySubs mockups (today = 17.11.2026, the first month = September).
import type { PageField } from "@/features/pages/fields";
import type { LimitRow, MoneyData, MonthTotal, Tx } from "./model";
import { readSubscriptions, type SubscriptionRow } from "./subscriptions";

export const TODAY = "2026-11-17";
export const TIME_ZONE = "Europe/Warsaw";

export const field = (o: Partial<PageField> & Pick<PageField, "id" | "type" | "name">): PageField => ({ position: 0, isTitle: false, ...o, config: { system: true, ...o.config } });
export const FIELDS: PageField[] = [
  field({ id: "n", type: "text", name: "Nazwa", isTitle: true, config: { empty_label: "Bez nazwy" } }),
  field({ id: "p", type: "recurring", name: "Kwota cykliczna", config: { default_cycle: "month" } }),
  field({ id: "r", type: "renewal", name: "Data odnowienia", config: { cycle_field_id: "p", active_field_id: "a" } }),
  field({
    id: "k",
    type: "select",
    name: "Kategoria",
    config: { options: ["Rozrywka", "Praca", "Chmura", "Zdrowie", "Sport", "Nauka"].map((label) => ({ id: label, label, color: "" })) },
  }),
  field({ id: "a", type: "checkbox", name: "Aktywna" }),
];
export const row = (id: string, values: Record<string, unknown>, o: Partial<SubscriptionRow> = {}): SubscriptionRow => ({
  id,
  values,
  position: 0,
  deletedAt: null,
  createdAt: "2026-10-05T12:00:00+00:00",
  remind: true,
  accountId: null,
  ...o,
});

// BASE from the CMMoneySubs mockup: name, price, cycle, renewal, kind, active. GitHub Copilot was added in November.
export const SUB_ROWS = (
  [
    ["Netflix", 43, "month", "2026-11-18", "Rozrywka", true],
    ["YouTube Premium", 29.99, "month", "2026-11-24", "Rozrywka", true],
    ["iCloud+", 4.99, "month", "2026-12-15", "Chmura", true],
    ["Siłownia — karnet", 129, "month", "2026-12-01", "Zdrowie", true],
    ["Spotify", 23.99, "month", "2026-12-02", "Rozrywka", true],
    ["Claude Pro", 99, "month", "2026-12-05", "Praca", true],
    ["GitHub Copilot", 40, "month", "2026-12-08", "Praca", true],
    ["Google One 2 TB", 46.99, "month", "2026-12-12", "Chmura", true],
    ["Disney+", 37.99, "month", "2027-01-03", "Rozrywka", false],
    ["Strava", 249.99, "year", "2027-02-10", "Sport", true],
    ["Framer Mini", 600, "year", "2027-03-14", "Praca", true],
    ["Duolingo Super", 239.99, "year", "2027-04-20", "Nauka", true],
    ["Domena .photo", 120, "year", "2027-06-09", "Praca", true],
  ] as const
).map(([n, amount, cycle, r, k, a], i) =>
  row(`s${i + 1}`, { n, p: { amount, cycle }, r, k, a }, n === "GitHub Copilot" ? { createdAt: "2026-11-02T12:00:00+00:00" } : {}),
);

// [day, description, category or "in"/"xfer", account, amount in cents, target account], newest first
type Entry = [day: number, description: string, category: string, account: string, amount: number, to?: string];
const ENTRIES: Record<string, Entry[]> = {
  "2026-11": [
    [17, "Biedronka", "food", "card", 8640], [16, "Kino, Diuna", "fun", "card", 3800], [15, "Stypendium", "in", "personal", 90000],
    [15, "iCloud+", "fixed", "card", 499], [14, "Lidl", "food", "card", 14270], [12, "Pizza ze znajomymi", "fun", "card", 5800],
    [12, "Google One 2 TB", "fixed", "card", 4699], [11, "Bilet miesięczny MPK", "trans", "personal", 9900],
    [10, "Zlecenie Framer, strona fotografki", "in", "personal", 120000], [8, "GitHub Copilot", "fixed", "card", 4000],
    [8, "Książka do matematyki", "uni", "card", 6400], [6, "Orlen", "trans", "card", 8300], [5, "Claude Pro", "fixed", "card", 9900],
    [5, "Żabka", "food", "card", 2450], [3, "Biedronka", "food", "card", 11830], [2, "Escape room", "fun", "card", 7000],
    [2, "Spotify", "fixed", "card", 2399], [1, "Siłownia — karnet", "fixed", "card", 12900],
  ],
  "2026-10": [
    [31, "Halloween, przebranie", "fun", "card", 6500], [30, "Biedronka", "food", "card", 11230],
    [26, "", "xfer", "personal", 30000, "savings"], [24, "Koncert", "fun", "card", 12000], [24, "YouTube Premium", "fixed", "card", 2999],
    [23, "Lidl", "food", "card", 14350], [20, "Orlen", "trans", "card", 9100], [18, "Netflix", "fixed", "card", 4300],
    [17, "Biedronka", "food", "card", 9890], [15, "Stypendium", "in", "personal", 90000], [15, "iCloud+", "fixed", "card", 499],
    [14, "Buty do biegania, dopłata", "sport", "card", 13900], [13, "Żabka", "food", "card", 3140], [12, "Google One 2 TB", "fixed", "card", 4699],
    [10, "Kino", "fun", "card", 4200], [9, "Lidl", "food", "card", 15620], [8, "Zlecenie Framer, sklep", "in", "personal", 97500],
    [8, "GitHub Copilot", "fixed", "card", 4000], [6, "Bilet miesięczny MPK", "trans", "personal", 9900], [5, "Skrypty na studia", "uni", "card", 5800],
    [5, "Claude Pro", "fixed", "card", 9900], [3, "Biedronka", "food", "card", 12460], [2, "", "xfer", "personal", 120000, "card"],
    [2, "Spotify", "fixed", "card", 2399], [1, "Siłownia — karnet", "fixed", "card", 12900],
  ],
};

const transactions = (month: string): Tx[] =>
  ENTRIES[month].map(([day, description, category, accountId, amount, to], i) => {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    return {
      id: `${month}-${i + 1}`,
      kind: category === "in" ? "income" : category === "xfer" ? "transfer" : "expense",
      date,
      description,
      amount,
      categoryId: category === "in" || category === "xfer" ? null : category,
      incomeOther: false,
      accountId,
      toAccountId: to ?? null,
      tripId: null,
      bookingId: null,
      renewal: category === "fixed",
      imported: false,
      createdAt: `${date}T12:00:00+00:00`,
    };
  });

// Month sums as from money_months()
export const sumByMonth = (txs: Tx[]): MonthTotal[] =>
  Object.values(
    txs.reduce<Record<string, MonthTotal>>((r, t) => {
      const month = t.date.slice(0, 7);
      const sum = (r[`${month} ${t.kind} ${t.categoryId}`] ??= { month, kind: t.kind, categoryId: t.categoryId, total: 0, n: 0 });
      sum.total += t.amount;
      sum.n += 1;
      return r;
    }, {}),
  );

// September from the mockup as sums only
const SEPTEMBER: MonthTotal[] = (
  [
    ["income", null, 200000, 2],
    ["transfer", null, 120000, 2],
    ["expense", "food", 50430, 4],
    ["expense", "fixed", 37696, 7],
    ["expense", "trans", 18700, 2],
    ["expense", "fun", 4900, 1],
    ["expense", "sport", 15000, 1],
    ["expense", "uni", 7250, 1],
  ] as const
).map(([kind, categoryId, total, n]) => ({ month: "2026-09", kind, categoryId, total, n }));

const LIMITS: LimitRow[] = (
  [
    ["2026-09", { food: 90000, trans: 25000, fun: 20000, sport: 17000, uni: 15000 }],
    ["2026-10", { food: 95000 }],
    ["2026-11", { food: 100000, fun: 15000 }],
  ] as [string, Record<string, number>][]
).flatMap(([month, amounts]) => Object.entries(amounts).map(([categoryId, amount]) => ({ categoryId, month, amount })));

export function moneyData(month: "2026-11" | "2026-10" = "2026-11", o: Partial<MoneyData> = {}): MoneyData {
  const isNovember = month === "2026-11";
  const base = { startDate: "2026-08-31", startSetAt: "2026-08-31T10:00:00+00:00", archived: false, hasTx: true };
  return {
    today: TODAY,
    month,
    firstMonth: "2026-09",
    weekStart: "mon",
    currency: "zł",
    showRenewals: true,
    todayRenewals: true,
    accounts: [
      { ...base, id: "personal", name: "Konto osobiste", kind: "own", bank: "PKO", balance: isNovember ? 348020 : 147920, balanceToday: 348020 },
      { ...base, id: "card", name: "Karta", kind: "card", bank: "Revolut", balance: isNovember ? 41265 : 144152, balanceToday: 41265 },
      { ...base, id: "savings", name: "Oszczędności", kind: "savings", bank: "cel: wyjazd w lato", balance: 620000, balanceToday: 620000 },
    ],
    defaultAccountId: "card",
    categories: [
      { id: "food", name: "Jedzenie i zakupy", color: "#3f7350", system: null },
      { id: "fixed", name: "Stałe płatności", color: "#a16207", system: "fixed" },
      { id: "trans", name: "Transport", color: "#2643a8", system: null },
      { id: "fun", name: "Rozrywka", color: "#b45309", system: null },
      { id: "sport", name: "Sport i zdrowie", color: "#c2410c", system: null },
      { id: "uni", name: "Studia", color: "#6366f1", system: null },
      { id: "trip", name: "Podróże", color: "#0e7490", system: "trip" },
      { id: "misc", name: "Inne", color: "#71717a", system: "other" },
    ],
    limits: LIMITS,
    totals: [...SEPTEMBER, ...sumByMonth([...transactions("2026-10"), ...transactions("2026-11")])],
    txs: transactions(month),
    trips: [],
    due: [],
    subs: { pageId: "page", blockId: "block", hidden: false, fields: FIELDS, rows: SUB_ROWS, subs: readSubscriptions(FIELDS, SUB_ROWS, TODAY, TIME_ZONE) },
    ...o,
  };
}

// November and October with trips from the CMMoney mockup (14.12)
const payment = (date: string, description: string, amount: number, accountId: string, tripId: string, bookingId: string | null): Tx => ({
  id: `${tripId}-${description}`,
  kind: "expense",
  date,
  description,
  amount,
  categoryId: "trip",
  incomeOther: false,
  accountId,
  toAccountId: null,
  tripId,
  bookingId,
  renewal: false,
  imported: false,
  createdAt: `${date}T13:00:00+00:00`,
});
const TRIP_PAYMENTS: Tx[] = [
  payment("2026-11-16", "Karta SIM", 3900, "card", "lis", null),
  payment("2026-11-14", "Lot WAW ⇄ LIS · TAP", 138000, "savings", "lis", "flight"),
  payment("2026-11-14", "Casa Alfama, zaliczka", 30000, "savings", "lis", "casa"),
  payment("2026-11-14", "Ubezpieczenie podróżne", 5000, "card", "lis", null),
  payment("2026-10-11", "Gdańsk, jedzenie i wstępy", 24000, "savings", "gdn", null),
  payment("2026-10-05", "Pociąg i hostel, Gdańsk", 62000, "savings", "gdn", "hostel"),
];
export function tripMoneyData(month: "2026-11" | "2026-10" = "2026-11", o: Partial<MoneyData> = {}): MoneyData {
  const d = moneyData(month);
  return {
    ...d,
    accounts: d.accounts.map((a) =>
      a.id === "card" ? { ...a, balance: month === "2026-11" ? 32365 : a.balance, balanceToday: 32365 } : a.id === "savings" ? { ...a, balance: month === "2026-11" ? 452000 : a.balance, balanceToday: 452000 } : a,
    ),
    totals: [...d.totals, ...sumByMonth(TRIP_PAYMENTS)],
    txs: [...d.txs, ...TRIP_PAYMENTS.filter((t) => t.date.startsWith(month))].sort((a, b) => b.date.localeCompare(a.date)),
    trips: [
      { id: "gdn", title: "Gdańsk", start: "2026-10-10", end: "2026-10-12", budget: 90000, paid: 86000 },
      { id: "lis", title: "Lizbona", start: "2027-02-12", end: "2027-02-16", budget: 300000, paid: 176900 },
      { id: "tat", title: "Tatry", start: "2027-03-21", end: "2027-03-23", budget: 120000, paid: 0 },
    ],
    due: [{ id: "lisboa", tripId: "lis", tripTitle: "Lizbona", name: "Lisboa Card", date: "2026-12-10", amount: 20000 }],
    ...o,
  };
}
