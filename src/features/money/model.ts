// Amounts are whole cents; zloty exist only in the database and in finished texts.
import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { addDays } from "@/features/calendar/view-range";
import { shortDate } from "@/features/habits/text";
import { plPlural } from "@/features/sport/model";
import type { Kpi } from "@/components/kpi-row";
import { locative, type Change } from "@/features/sport/stats-model";
import { monthBounds } from "@/features/today/model";
import { renewalsBetween, subscriptionFields, subsTotals, upcomingRenewals, type Subscription, type SubscriptionsData } from "./subscriptions";

export type Account = {
  id: string;
  name: string;
  kind: "own" | "card" | "cash" | "savings";
  bank: string;
  startDate: IsoDate | null;
  // the moment the opening balance was set, with the database's precision
  startSetAt: string | null;
  // at the end of the viewed month (in the current one = balanceToday); null = no balance or the account started later
  balance: number | null;
  balanceToday: number | null;
  archived: boolean;
  hasTx: boolean;
};
export type Category = { id: string; name: string; color: string; system: "fixed" | "trip" | "other" | null };
export type Tx = {
  id: string;
  kind: "expense" | "income" | "transfer" | "correction";
  date: IsoDate;
  description: string;
  // positive; only a correction and a trip refund (an expense) can be negative
  amount: number;
  categoryId: string | null;
  incomeOther: boolean;
  accountId: string;
  toAccountId: string | null;
  tripId: string | null;
  // a payment or refund of a live booking from Travel
  bookingId: string | null;
  // a payment left after a deleted booking: a regular trip expense with a note
  cancelled?: boolean;
  renewal: boolean;
  imported: boolean;
  createdAt: string;
};
export type LimitRow = { categoryId: string; month: string; amount: number | null };
export type MonthTotal = { month: string; kind: Tx["kind"]; categoryId: string | null; total: number; n: number };
// A trip outside the trash, counted in money; paid = all its payments minus refunds, also from other months
export type MoneyTrip = { id: string; title: string; start: IsoDate; end: IsoDate; budget: number; paid: number };
// An unpaid booking due within 30 days; amount = what is left to pay
export type DueBooking = { id: string; tripId: string; tripTitle: string; name: string; date: IsoDate; amount: number };
export type MoneyData = {
  today: IsoDate;
  month: string;
  firstMonth: string;
  weekStart: "mon" | "sun";
  // a symbol, such as "zł"
  currency: string;
  showRenewals: boolean;
  todayRenewals: boolean;
  accounts: Account[];
  defaultAccountId: string;
  categories: Category[];
  limits: LimitRow[];
  totals: MonthTotal[];
  // transactions of the viewed month, newest first
  txs: Tx[];
  trips: MoneyTrip[];
  due: DueBooking[];
  subs: SubscriptionsData;
};

export type MonthStats = {
  past: boolean;
  day: number;
  days: number;
  daysLeft: number;
  income: number;
  spent: number;
  left: number;
  fixedPaid: number;
  fixedLeft: number;
  // the "Podróże" category: in "Wydane", but outside the bars, the daily limit, the pace and comparisons
  trips: number;
  // expenses from savings accounts: they do not lower "Zostało do wydania"
  fromSavings: number;
  // the trip for the bar in budgets: the latest of those with transactions this month
  trip: MoneyTrip | null;
  limitSum: number;
  // spent in categories with a limit, and their plan for today
  paced: number;
  expected: number | null;
  // the margin to today's plan, in a closed month to the sum of limits (minus = too fast); null without limits
  pace: number | null;
  dayLimit: number | null;
  byCategory: { category: Category; spent: number; n: number; limit: number | null; auto: boolean }[];
  // txs include trips, the amounts do not
  perDay: { day: number; free: number; fixed: number; trips: number; noLimit: number; txs: Tx[] }[];
  over: { category: Category; by: number }[];
};

// The pastel palette of the mockup (21.12) in the order of the category dialog. The database keeps the older colors as
// keys (a check in money_categories), so a category is shown in the pastel that stands for its key.
export const CATEGORY_COLORS: { key: string; color: string; tile: string; name: string }[] = [
  { key: "#3f7350", color: "#9dbfa6", tile: "#ecf5ee", name: "zielony" },
  { key: "#6366f1", color: "#9fb1cb", tile: "#eff3f8", name: "niebieski" },
  { key: "#0e7490", color: "#7fb4c2", tile: "#e6f4f7", name: "morski" },
  { key: "#2643a8", color: "#b2aad3", tile: "#f3f1f9", name: "liliowy" },
  { key: "#7c3aed", color: "#cbb0dd", tile: "#f6f0fa", name: "fioletowy" },
  { key: "#be185d", color: "#dfa9c0", tile: "#fbf0f4", name: "różowy" },
  { key: "#c2410c", color: "#e5a57f", tile: "#fff1e8", name: "ceglany" },
  { key: "#b45309", color: "#edc39a", tile: "#fff4e5", name: "pomarańczowy" },
  { key: "#a16207", color: "#dcc68a", tile: "#fdf6dc", name: "złoty" },
  { key: "#4d7c0f", color: "#bccb95", tile: "#f4f7ec", name: "oliwkowy" },
  { key: "#475569", color: "#a3adba", tile: "#f1f3f5", name: "grafitowy" },
  { key: "#71717a", color: "#c4c4c8", tile: "#f4f4f5", name: "szary" },
];
const colorOf = (key: string) => CATEGORY_COLORS.find((c) => c.key === key);
export const categoryColor = (key: string) => colorOf(key)?.color ?? key;
export const categoryTile = (key: string) => colorOf(key)?.tile ?? "#f4f4f5";

export const CURRENCY_SYMBOLS: Record<string, string> = { PLN: "zł", EUR: "€", USD: "$", GBP: "£" };

export function toCents(v: number): number {
  return Math.round(v * 100);
}

// "−1 234,56" with a non-breaking space, without the currency
export function formatAmount(cents: number, decimals: 0 | 2 = 2): string {
  const n = Math.round(Math.abs(cents) / (decimals === 0 ? 100 : 1));
  const whole = String(decimals === 0 ? n : Math.floor(n / 100)).replace(/\B(?=(\d{3})+$)/g, " ");
  return `${cents < 0 && n > 0 ? "−" : ""}${whole}${decimals === 0 ? "" : `,${String(n % 100).padStart(2, "0")}`}`;
}

export function formatMoney(cents: number, currency: string, decimals: 0 | 2 = 2): string {
  return `${formatAmount(cents, decimals)} ${currency}`;
}

// null = not an amount with at most 2 decimal places
export function parseAmount(s: string): number | null {
  const m = /^([-−]?)(\d+)(?:[.,](\d{1,2}))?$/.exec(s.replace(/\s/g, ""));
  if (!m) return null;
  const cents = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return m[1] ? 0 - cents : cents;
}

// The latest entry not later than the month applies; its null amount = no limit
export function limitOn(limits: LimitRow[], categoryId: string, month: string): number | null {
  let entry: LimitRow | null = null;
  for (const l of limits) {
    if (l.categoryId === categoryId && l.month <= month && (entry === null || l.month > entry.month)) entry = l;
  }
  return entry?.amount ?? null;
}

// From tomorrow, because today's renewal is already a transaction
function renewalsLeft(d: MoneyData, month: string): number {
  if (month < d.today.slice(0, 7)) return 0;
  return renewalsBetween(d.subs.subs, addDays(d.today, 1), monthBounds(month).to).reduce((a, o) => a + (o.sub.price ?? 0), 0);
}

// Fixed payments without a manual amount: paid + renewals to the end of the month
export function categoryLimit(d: MoneyData, category: Category, month: string, spent: number): { limit: number | null; auto: boolean } {
  if (category.system === "trip") return { limit: null, auto: false };
  const manual = limitOn(d.limits, category.id, month);
  const auto = category.system === "fixed" && manual === null;
  return { limit: auto ? spent + renewalsLeft(d, month) || null : manual, auto };
}

const sum = (txs: Tx[]) => txs.reduce((a, t) => a + t.amount, 0);

export function monthStats(d: MoneyData): MonthStats {
  const past = d.month < d.today.slice(0, 7);
  const end = monthBounds(d.month).to;
  const days = Number(end.slice(8));
  const day = past ? days : Number(d.today.slice(8));

  const expenses = d.txs.filter((t) => t.kind === "expense");
  const income = sum(d.txs.filter((t) => t.kind === "income"));
  const spent = sum(expenses);
  const fixedId = d.categories.find((c) => c.system === "fixed")?.id;
  const fixedPaid = sum(expenses.filter((t) => t.categoryId === fixedId));
  const fixedLeft = renewalsLeft(d, d.month);
  const travelId = d.categories.find((c) => c.system === "trip")?.id;
  const trips = sum(expenses.filter((t) => t.categoryId === travelId));
  const savingsIds = new Set(d.accounts.filter((a) => a.kind === "savings").map((a) => a.id));
  const fromSavings = sum(expenses.filter((t) => savingsIds.has(t.accountId)));

  const byCategory = d.categories.map((category) => {
    const own = expenses.filter((t) => t.categoryId === category.id);
    const categorySpent = sum(own);
    return { category, spent: categorySpent, n: own.length, ...categoryLimit(d, category, d.month, categorySpent) };
  });
  const withLimit = byCategory.filter((c) => c.limit !== null);
  const variable = withLimit.filter((c) => c.category.system !== "fixed");
  const limitSum = withLimit.reduce((a, c) => a + (c.limit ?? 0), 0);
  const paced = withLimit.reduce((a, c) => a + c.spent, 0);
  const expected = variable.length > 0 ? Math.round((limitSum * day) / days) : null;
  const unlimited = new Set(byCategory.filter((c) => c.limit === null).map((c) => c.category.id));

  return {
    past,
    day,
    days,
    daysLeft: days - day,
    income,
    spent,
    left: income - spent + fromSavings,
    fixedPaid,
    fixedLeft,
    trips,
    fromSavings,
    trip: d.trips.findLast((trip) => expenses.some((t) => t.tripId === trip.id)) ?? null,
    limitSum,
    paced,
    expected,
    pace: expected === null ? null : expected - paced,
    dayLimit: variable.length > 0 ? Math.round(variable.reduce((a, c) => a + (c.limit ?? 0), 0) / days) : null,
    byCategory,
    perDay: Array.from({ length: days }, (_, i) => {
      const txs = expenses.filter((t) => Number(t.date.slice(8)) === i + 1);
      const free = txs.filter((t) => t.categoryId !== fixedId && t.categoryId !== travelId);
      return {
        day: i + 1,
        free: sum(free),
        fixed: sum(txs.filter((t) => t.categoryId === fixedId)),
        trips: sum(txs.filter((t) => t.categoryId === travelId)),
        noLimit: sum(free.filter((t) => unlimited.has(t.categoryId ?? ""))),
        txs,
      };
    }),
    over: withLimit.flatMap((c) => (c.spent > (c.limit ?? 0) ? [{ category: c.category, by: c.spent - (c.limit ?? 0) }] : [])),
  };
}

export const dayMonth = (date: IsoDate) => formatDatePl(date).slice(0, 5);
export const inDays = (days: number) => (days === 0 ? "dziś" : days === 1 ? "jutro" : `za ${days} dni`);
export const reminderText = (s: Subscription) =>
  !s.remind || s.next === null ? "bez przypomnienia" : `przypomnienie ${s.days === 1 ? "dziś" : dayMonth(addDays(s.next, -1))}`;
const percent = (a: number, b: number) => Math.round((a / b) * 100);
export const inMonth = (month: string) => `${month.endsWith("-09") ? "we" : "w"} ${locative(month)}`;
export const previousMonth = (month: string) => addDays(`${month}-01`, -1).slice(0, 7);
const shortName = (t: Tx) => t.description.split(",")[0];
// The same definition as on Today and in Ctrl K, but not further than 30 days
const soonestRenewal = (d: MoneyData) => {
  const next = subsTotals(d.subs.subs).next;
  return next !== null && next.next !== null && next.days !== null && next.days <= 30 ? { ...next, next: next.next, days: next.days } : null;
};

// An entry before the account's start day does not move its balance, and on the start day only one added by hand after
// the balance was set does, as in money_balances. Moments are compared as texts from the database, because Date loses
// microseconds. `edit`: the entry that already exists.
export const movesBalance = (a: Account, date: IsoDate, edit?: Tx | null) =>
  a.startDate !== null && (date > a.startDate || (date === a.startDate && (!edit || (!edit.imported && a.startSetAt !== null && edit.createdAt > a.startSetAt))));

// Upcoming and ongoing from the nearest, then past ones from the last year, newest first; an entry keeps its own trip
export const tripChoices = (d: MoneyData, tripId?: string | null): MoneyTrip[] => [
  ...d.trips.filter((t) => t.end >= d.today),
  ...d.trips.filter((t) => t.end < d.today && (t.end >= addDays(d.today, -365) || t.id === tripId)).reverse(),
];

export function upcomingPayments(d: MoneyData): { id: string; date: IsoDate; days: number; name: string; amount: number; sub: Subscription | null; booking: DueBooking | null }[] {
  return [
    ...upcomingRenewals(d.subs.subs, d.today).map(({ sub, date, days }) => ({ id: `${sub.rowId} ${date}`, date, days, name: sub.name, amount: sub.price ?? 0, sub, booking: null })),
    ...d.due.map((booking) => ({
      id: booking.id,
      date: booking.date,
      days: Math.round((Date.parse(booking.date) - Date.parse(d.today)) / 86_400_000),
      name: booking.name,
      amount: booking.amount,
      sub: null,
      booking,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));
}

// Expenses without trips; "=" when the difference rounds to 0%, no badge without data
function trend(d: MoneyData, kind: "income" | "expense", current: number, moreIsGood: boolean): Change | undefined {
  const prevMonth = previousMonth(d.month);
  const travelId = d.categories.find((c) => c.system === "trip")?.id;
  const before = d.totals
    .filter((t) => t.month === prevMonth && t.kind === kind && (travelId === undefined || t.categoryId !== travelId))
    .reduce((a, t) => a + t.total, 0);
  if (before <= 0) return undefined;
  const pct = Math.abs(percent(current - before, before));
  const more = current > before;
  const monthText = inMonth(d.month);
  return {
    dir: pct === 0 ? "eq" : more === moreIsGood ? "up" : "dn",
    h: pct === 0 ? `Tyle samo co ${inMonth(prevMonth)}` : `${more ? "+" : "−"}${pct}% ${more ? "więcej" : "mniej"} niż ${inMonth(prevMonth)}`,
    d: `W${monthText.slice(1)} ${formatMoney(current, d.currency, 0)}, ${inMonth(prevMonth)} ${formatMoney(before, d.currency, 0)}.`,
  };
}

export function monthKpis(d: MoneyData, s: MonthStats): Kpi[] {
  const money = (cents: number, dec?: 0 | 2) => formatMoney(cents, d.currency, dec);
  const monthText = inMonth(d.month);
  const endLabel = dayMonth(monthBounds(d.month).to);
  const incomes = d.txs.filter((t) => t.kind === "income");
  const expenseCount = String(d.txs.filter((t) => t.kind === "expense").length);
  const afterRenewals = s.left - s.fixedLeft;
  const withoutTrips = s.spent - s.trips;
  const tripRows: [string, string][] = s.trips !== 0 ? [["W tym podróże", money(s.trips)]] : [];
  const balanceRows: [string, string][] = [
    ["Przychody", money(s.income)],
    ["Minus wydane", money(s.spent)],
    ...(s.fromSavings !== 0 ? [["Opłacone z oszczędności", `${s.fromSavings > 0 ? "+" : ""}${money(s.fromSavings)}`] as [string, string]] : []),
    // The former tile "Zostaje z przychodów"
    ...(s.income > 0 ? [["Zostaje z przychodów", `${Math.max(0, percent(s.left, s.income))}%`] as [string, string]] : []),
  ];
  const income: Kpi = {
    name: `Przychody ${monthText}`,
    value: money(s.income, 0),
    text: plPlural(incomes.length, "wpływ", "wpływy", "wpływów"),
    tri: trend(d, "income", s.income, true),
    tip: { rows: incomes.map((t) => [`${shortName(t)} (${shortDate(t.date)})`, money(t.amount, 0)]) },
  };
  const perDay = (days: number) => `${money(withoutTrips / days, 0)} dziennie bez podróży`;

  if (s.past) {
    const skippedIds = d.categories.filter((c) => c.system === "fixed" || c.system === "trip").map((c) => c.id);
    const largest = d.txs
      .filter((t) => t.kind === "expense" && !skippedIds.includes(t.categoryId ?? ""))
      .reduce<Tx | null>((a, t) => (a === null || t.amount > a.amount ? t : a), null);
    const category = d.categories.find((c) => c.id === largest?.categoryId);
    return [
      {
        name: "Zostało na koniec miesiąca",
        value: money(s.left),
        bad: s.left < 0,
        text: s.income > 0 ? `z ${money(s.income, 0)} przychodów` : "brak przychodów",
        tip: { rows: balanceRows, note: "Nie przechodzi na kolejny miesiąc." },
      },
      income,
      {
        name: `Wydatki ${monthText}`,
        value: money(s.spent, 0),
        text: s.pace === null ? perDay(s.days) : s.pace >= 0 ? "w limitach" : "ponad limity",
        tri: trend(d, "expense", withoutTrips, false),
        tip: {
          rows: [
            ["Dokładnie", money(s.spent)],
            ["Dziennie bez podróży", money(withoutTrips / s.days, 0)],
            ["Wydatków", expenseCount],
            ["W tym stałe płatności", money(s.fixedPaid)],
            ...tripRows,
            ...(s.expected !== null ? [["Suma limitów", money(s.limitSum, 0)] as [string, string]] : []),
          ],
        },
      },
      {
        name: "Największy wydatek",
        value: largest ? money(largest.amount) : "—",
        text: largest ? `${shortName(largest)}, ${dayMonth(largest.date)}` : "brak",
        tip: { rows: category ? [["Kategoria", category.name]] : [], note: "Bez stałych płatności i podróży." },
      },
    ];
  }

  const nx = upcomingPayments(d)[0];
  const account = d.accounts.find((a) => a.id === nx?.sub?.accountId && !a.archived) ?? d.accounts.find((a) => a.id === d.defaultAccountId);
  const tooFast = s.pace !== null && s.pace < 0;
  const daysText = plPlural(s.day, "dzień", "dni", "dni");
  return [
    {
      name: "Zostało do wydania",
      value: money(s.left),
      bad: s.left < 0,
      text:
        s.daysLeft === 0
          ? "ostatni dzień miesiąca"
          : `ok. ${money(Math.max(0, s.left) / s.daysLeft, 0)} dziennie przez ${plPlural(s.daysLeft, "dzień", "dni", "dni")}`,
      tip: { rows: [...balanceRows, [`Odnowienia do ${endLabel}`, money(s.fixedLeft)], ["Po odnowieniach zostaje", money(afterRenewals)]] },
    },
    income,
    {
      name: `Wydatki ${monthText}`,
      value: money(s.spent, 0),
      text: s.expected === null ? perDay(s.day) : tooFast ? "szybciej niż w planie" : "zgodnie z planem",
      tri: tooFast
        ? {
            dir: "dn",
            h: `Tempo o ${money(Math.abs(s.pace ?? 0), 0)} szybsze niż plan`,
            d: `W kategoriach z limitem wydane ${money(s.paced, 0)}, plan na ${daysText} to ${money(s.expected ?? 0, 0)}.`,
          }
        : undefined,
      tip: {
        rows: [
          ["Dokładnie", money(s.spent)],
          ["Dziennie bez podróży", money(withoutTrips / s.day, 0)],
          ["Wydatków", expenseCount],
          ["W tym stałe płatności", money(s.fixedPaid)],
          ...tripRows,
          ...(s.expected !== null ? [[`Plan na ${daysText}`, money(s.expected, 0)] as [string, string]] : []),
          // The former badge under "Wydane z przychodów"
          ...(s.pace !== null ? [[s.pace >= 0 ? "Zapas do planu" : "Ponad plan", money(Math.abs(s.pace), 0)] as [string, string]] : []),
        ],
      },
    },
    nx
      ? {
          name: "Następna płatność",
          value: money(nx.amount),
          text: `${nx.name}, ${inDays(nx.days)}`,
          tip: {
            rows: [
              ["Płatność", nx.name],
              ["Termin", dayMonth(nx.date)],
              nx.booking ? ["Wyjazd", nx.booking.tripTitle] : ["Z konta", account?.name ?? "—"],
            ],
            note: nx.booking
              ? "Trafi do Podróży, gdy oznaczysz rezerwację jako opłaconą."
              : nx.days === 0
                ? "Jest już w Stałych płatnościach."
                : `Trafi do Stałych płatności.${nx.sub?.remind ? " Przypomnienie przyjdzie dzień wcześniej." : ""}`,
          },
        }
      : {
          name: "Następna płatność",
          value: "—",
          text: "brak w 30 dniach",
          tip: { rows: [], note: "W najbliższych 30 dniach nie ma odnowień ani płatności za wyjazdy." },
        },
  ];
}

export function subsKpis(d: MoneyData, s: MonthStats): Kpi[] {
  const money = (cents: number, dec?: 0 | 2) => formatMoney(cents, d.currency, dec);
  const monthText = inMonth(d.month);
  const monthIndex = Number(d.month.slice(5)) - 1;
  const end = monthBounds(d.month).to;
  const totals = subsTotals(d.subs.subs);
  const active = d.subs.subs.filter((x) => x.active);
  const paused = d.subs.subs.filter((x) => !x.active);
  const monthlySum = active.filter((x) => x.cycle === "month").reduce((a, x) => a + (x.price ?? 0), 0);
  const yearlySum = active.filter((x) => x.cycle === "year").reduce((a, x) => a + (x.price ?? 0), 0);
  // Added this month; price changes and pauses are not tracked
  const perMonth = (x: (typeof active)[number]) => (x.price ?? 0) / (x.cycle === "year" ? 12 : 1);
  const added = active.filter((x) => x.price !== null && x.createdOn.startsWith(d.month)).sort((a, b) => perMonth(b) - perMonth(a));
  const dueRenewals = renewalsBetween(d.subs.subs, addDays(d.today, 1), end);
  const nx = soonestRenewal(d);
  // The profile setting alone hides renewals only in the calendar, and a switched-off field switches off notifications
  // too
  const noReminders = subscriptionFields(d.subs.fields).renewalField?.config.show_in_calendar === false;
  const today = d.todayRenewals ? " Na ekranie Dziś są w przycisku „Odnowienia” dzień przed płatnością i w jej dniu." : "";
  const withoutTrips = s.spent - s.trips;
  return [
    {
      name: "Koszt miesięczny",
      value: money(totals.monthly),
      text: plPlural(active.length, "aktywna subskrypcja", "aktywne subskrypcje", "aktywnych subskrypcji"),
      tip: {
        rows: [
          ["Aktywne miesięczne", money(monthlySum)],
          ["Roczne rozłożone na 12", money(yearlySum / 12)],
          ...(added.length > 0
            ? [[`Od ${MONTHS_GENITIVE[(monthIndex + 11) % 12]}`, `+${money(added.reduce((a, x) => a + perMonth(x), 0), 0)} · ${added[0].name}`] as [string, string]]
            : []),
          ...(paused.length > 0 ? [["Wstrzymane", paused.map((x) => x.name).join(", ")] as [string, string]] : []),
        ],
        note: "Wstrzymane się nie liczą.",
      },
    },
    {
      name: "Koszt roczny",
      value: money(totals.yearly, 0),
      text: "przy obecnych cenach",
      tip: { rows: [["W tym płatne raz w roku", money(yearlySum)]], note: "Miesięczne razy 12 plus pełne ceny rocznych subskrypcji." },
    },
    {
      name: `Do zapłaty ${monthText}`,
      value: money(s.fixedLeft),
      text: `${dueRenewals.length > 0 ? plPlural(dueRenewals.length, "odnowienie", "odnowienia", "odnowień") : "nic więcej"} do ${dayMonth(end)}`,
      tip: {
        rows: [
          ...dueRenewals.map((o): [string, string] => [o.sub.name, dayMonth(o.date)]),
          ["Już zapłacone", money(s.fixedPaid)],
          [`Razem ${monthText}`, money(s.fixedPaid + s.fixedLeft)],
          // The former tile "Udział w wydatkach"
          ...(withoutTrips > 0 ? [["Udział w wydatkach bez podróży", `${((s.fixedPaid / withoutTrips) * 100).toFixed(1).replace(".", ",")}%`] as [string, string]] : []),
        ],
        // With a manual limit the category's plan is different
        note: s.byCategory.some((c) => c.auto) ? "Razem tyle, ile ma plan kategorii Stałe płatności w budżecie." : undefined,
      },
    },
    {
      name: "Następne odnowienie",
      value: nx?.name ?? "—",
      text: nx ? `${inDays(nx.days)}, ${money(nx.price ?? 0)}` : "brak w 30 dniach",
      tip: {
        // The full name, because the tile may shorten it
        rows: nx ? [["Subskrypcja", nx.name], ["Termin", dayMonth(nx.next)], ["Kalendarz", noReminders ? "bez przypomnienia" : reminderText(nx)]] : [],
        note:
          nx && !nx.remind
            ? "Ta subskrypcja jest ukryta w Kalendarzu, więc nie ma też przypomnienia ani miejsca w „Odnowieniach” na Dziś."
            : noReminders
              ? `Odnowienia są ukryte w Kalendarzu i nie mają przypomnień.${today}`
              : `${d.showRenewals ? "W Kalendarzu widać je w dniu płatności." : "Odnowienia są ukryte w Kalendarzu."} Przypomnienie pojawia się dzień wcześniej.${today}`,
      },
    },
  ];
}
