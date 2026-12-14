// Dane testowe Pieniędzy z makiet CMMoney i CMMoneySubs (dziś = 17.11.2026, pierwszy miesiąc = wrzesień).
// Wspólne dla testów liczb i ekranów oraz stron podglądowych.
import type { PageField } from "@/features/pages/fields";
import type { LimitRow, MoneyData, MonthTotal, Tx } from "./model";
import { readSubscriptions, type SubscriptionRow } from "./subscriptions";

export const DZIS = "2026-11-17";
export const STREFA = "Europe/Warsaw";

export const pole = (o: Partial<PageField> & Pick<PageField, "id" | "type" | "name">): PageField => ({ position: 0, isTitle: false, ...o, config: { system: true, ...o.config } });
export const POLA: PageField[] = [
  pole({ id: "n", type: "text", name: "Nazwa", isTitle: true, config: { empty_label: "Bez nazwy" } }),
  pole({ id: "p", type: "recurring", name: "Kwota cykliczna", config: { default_cycle: "month" } }),
  pole({ id: "r", type: "renewal", name: "Data odnowienia", config: { cycle_field_id: "p", active_field_id: "a" } }),
  pole({
    id: "k",
    type: "select",
    name: "Kategoria",
    config: { options: ["Rozrywka", "Praca", "Chmura", "Zdrowie", "Sport", "Nauka"].map((label) => ({ id: label, label, color: "" })) },
  }),
  pole({ id: "a", type: "checkbox", name: "Aktywna" }),
];
export const wiersz = (id: string, values: Record<string, unknown>, o: Partial<SubscriptionRow> = {}): SubscriptionRow => ({
  id,
  values,
  position: 0,
  deletedAt: null,
  createdAt: "2026-10-05T12:00:00+00:00",
  remind: true,
  accountId: null,
  ...o,
});

// BASE z makiety CMMoneySubs: nazwa, cena, cykl, odnowienie, rodzaj, aktywna. GitHub Copilot dodany w listopadzie.
export const SUBS0 = (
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
  wiersz(`s${i + 1}`, { n, p: { amount, cycle }, r, k, a }, n === "GitHub Copilot" ? { createdAt: "2026-11-02T12:00:00+00:00" } : {}),
);

// [dzień, opis, kategoria albo „in”/„xfer”, konto, kwota w groszach, konto docelowe], od najnowszych
type Wpis = [day: number, description: string, category: string, account: string, amount: number, to?: string];
const WPISY: Record<string, Wpis[]> = {
  "2026-11": [
    [17, "Biedronka", "food", "karta", 8640], [16, "Kino, Diuna", "fun", "karta", 3800], [15, "Stypendium", "in", "osobiste", 90000],
    [15, "iCloud+", "fixed", "karta", 499], [14, "Lidl", "food", "karta", 14270], [12, "Pizza ze znajomymi", "fun", "karta", 5800],
    [12, "Google One 2 TB", "fixed", "karta", 4699], [11, "Bilet miesięczny MPK", "trans", "osobiste", 9900],
    [10, "Zlecenie Framer, strona fotografki", "in", "osobiste", 120000], [8, "GitHub Copilot", "fixed", "karta", 4000],
    [8, "Książka do matematyki", "uni", "karta", 6400], [6, "Orlen", "trans", "karta", 8300], [5, "Claude Pro", "fixed", "karta", 9900],
    [5, "Żabka", "food", "karta", 2450], [3, "Biedronka", "food", "karta", 11830], [2, "Escape room", "fun", "karta", 7000],
    [2, "Spotify", "fixed", "karta", 2399], [1, "Siłownia — karnet", "fixed", "karta", 12900],
  ],
  "2026-10": [
    [31, "Halloween, przebranie", "fun", "karta", 6500], [30, "Biedronka", "food", "karta", 11230],
    [26, "", "xfer", "osobiste", 30000, "oszczednosci"], [24, "Koncert", "fun", "karta", 12000], [24, "YouTube Premium", "fixed", "karta", 2999],
    [23, "Lidl", "food", "karta", 14350], [20, "Orlen", "trans", "karta", 9100], [18, "Netflix", "fixed", "karta", 4300],
    [17, "Biedronka", "food", "karta", 9890], [15, "Stypendium", "in", "osobiste", 90000], [15, "iCloud+", "fixed", "karta", 499],
    [14, "Buty do biegania, dopłata", "sport", "karta", 13900], [13, "Żabka", "food", "karta", 3140], [12, "Google One 2 TB", "fixed", "karta", 4699],
    [10, "Kino", "fun", "karta", 4200], [9, "Lidl", "food", "karta", 15620], [8, "Zlecenie Framer, sklep", "in", "osobiste", 97500],
    [8, "GitHub Copilot", "fixed", "karta", 4000], [6, "Bilet miesięczny MPK", "trans", "osobiste", 9900], [5, "Skrypty na studia", "uni", "karta", 5800],
    [5, "Claude Pro", "fixed", "karta", 9900], [3, "Biedronka", "food", "karta", 12460], [2, "", "xfer", "osobiste", 120000, "karta"],
    [2, "Spotify", "fixed", "karta", 2399], [1, "Siłownia — karnet", "fixed", "karta", 12900],
  ],
};

const transakcje = (month: string): Tx[] =>
  WPISY[month].map(([dzien, description, kategoria, accountId, amount, to], i) => {
    const date = `${month}-${String(dzien).padStart(2, "0")}`;
    return {
      id: `${month}-${i + 1}`,
      kind: kategoria === "in" ? "income" : kategoria === "xfer" ? "transfer" : "expense",
      date,
      description,
      amount,
      categoryId: kategoria === "in" || kategoria === "xfer" ? null : kategoria,
      incomeOther: false,
      accountId,
      toAccountId: to ?? null,
      tripId: null,
      bookingId: null,
      renewal: kategoria === "fixed",
      imported: false,
      createdAt: `${date}T12:00:00+00:00`,
    };
  });

// Sumy miesiąca jak z money_months()
export const sumy = (txs: Tx[]): MonthTotal[] =>
  Object.values(
    txs.reduce<Record<string, MonthTotal>>((r, t) => {
      const month = t.date.slice(0, 7);
      const suma = (r[`${month} ${t.kind} ${t.categoryId}`] ??= { month, kind: t.kind, categoryId: t.categoryId, total: 0, n: 0 });
      suma.total += t.amount;
      suma.n += 1;
      return r;
    }, {}),
  );

// Wrzesień z makiety tylko w sumach
const WRZESIEN: MonthTotal[] = (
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

const LIMITY: LimitRow[] = (
  [
    ["2026-09", { food: 90000, trans: 25000, fun: 20000, sport: 17000, uni: 15000 }],
    ["2026-10", { food: 95000 }],
    ["2026-11", { food: 100000, fun: 15000 }],
  ] as [string, Record<string, number>][]
).flatMap(([month, kwoty]) => Object.entries(kwoty).map(([categoryId, amount]) => ({ categoryId, month, amount })));

export function moneyData(month: "2026-11" | "2026-10" = "2026-11", o: Partial<MoneyData> = {}): MoneyData {
  const listopad = month === "2026-11";
  const konto = { startDate: "2026-08-31", startSetAt: "2026-08-31T10:00:00+00:00", archived: false, hasTx: true };
  return {
    today: DZIS,
    month,
    firstMonth: "2026-09",
    weekStart: "mon",
    currency: "zł",
    showRenewals: true,
    todayRenewals: true,
    accounts: [
      { ...konto, id: "osobiste", name: "Konto osobiste", kind: "own", bank: "PKO", balance: listopad ? 348020 : 147920, balanceToday: 348020 },
      { ...konto, id: "karta", name: "Karta", kind: "card", bank: "Revolut", balance: listopad ? 41265 : 144152, balanceToday: 41265 },
      { ...konto, id: "oszczednosci", name: "Oszczędności", kind: "savings", bank: "cel: wyjazd w lato", balance: 620000, balanceToday: 620000 },
    ],
    defaultAccountId: "karta",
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
    limits: LIMITY,
    totals: [...WRZESIEN, ...sumy([...transakcje("2026-10"), ...transakcje("2026-11")])],
    txs: transakcje(month),
    trips: [],
    due: [],
    subs: { pageId: "strona", blockId: "blok", hidden: false, fields: POLA, rows: SUBS0, subs: readSubscriptions(POLA, SUBS0, DZIS, STREFA) },
    ...o,
  };
}

// Listopad i październik z wyjazdami z makiety CMMoney (14.12): Lizbona, Tatry i Gdańsk, zapłaty z karty i z oszczędności
const zaplata = (date: string, description: string, amount: number, accountId: string, tripId: string, bookingId: string | null): Tx => ({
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
const ZAPLATY: Tx[] = [
  zaplata("2026-11-16", "Karta SIM", 3900, "karta", "lis", null),
  zaplata("2026-11-14", "Lot WAW ⇄ LIS · TAP", 138000, "oszczednosci", "lis", "lot"),
  zaplata("2026-11-14", "Casa Alfama, zaliczka", 30000, "oszczednosci", "lis", "casa"),
  zaplata("2026-11-14", "Ubezpieczenie podróżne", 5000, "karta", "lis", null),
  zaplata("2026-10-11", "Gdańsk, jedzenie i wstępy", 24000, "oszczednosci", "gdn", null),
  zaplata("2026-10-05", "Pociąg i hostel, Gdańsk", 62000, "oszczednosci", "gdn", "hostel"),
];
export function tripMoneyData(month: "2026-11" | "2026-10" = "2026-11", o: Partial<MoneyData> = {}): MoneyData {
  const d = moneyData(month);
  return {
    ...d,
    accounts: d.accounts.map((a) =>
      a.id === "karta" ? { ...a, balance: month === "2026-11" ? 32365 : a.balance, balanceToday: 32365 } : a.id === "oszczednosci" ? { ...a, balance: month === "2026-11" ? 452000 : a.balance, balanceToday: 452000 } : a,
    ),
    totals: [...d.totals, ...sumy(ZAPLATY)],
    txs: [...d.txs, ...ZAPLATY.filter((t) => t.date.startsWith(month))].sort((a, b) => b.date.localeCompare(a.date)),
    trips: [
      { id: "gdn", title: "Gdańsk", start: "2026-10-10", end: "2026-10-12", budget: 90000, paid: 86000 },
      { id: "lis", title: "Lizbona", start: "2027-02-12", end: "2027-02-16", budget: 300000, paid: 176900 },
      { id: "tat", title: "Tatry", start: "2027-03-21", end: "2027-03-23", budget: 120000, paid: 0 },
    ],
    due: [{ id: "card", tripId: "lis", tripTitle: "Lizbona", name: "Lisboa Card", date: "2026-12-10", amount: 20000 }],
    ...o,
  };
}
