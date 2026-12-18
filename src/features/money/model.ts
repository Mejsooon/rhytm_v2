// Amounts are whole cents; zloty exist only in the database and in finished texts.
import { formatDatePl, MONTHS, type IsoDate } from "@/components/controls/calendar-math";
import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { addDays } from "@/features/calendar/view-range";
import { shortDate } from "@/features/habits/text";
import { plPlural } from "@/features/sport/model";
import { locative, type Readout } from "@/features/sport/stats-model";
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
export type MoneyReadout = {
  k: string;
  v: string;
  u: string;
  // v is a name, not a number: text typeface, a long one ends with an ellipsis
  isName?: boolean;
  // v is "3:20" and a change should count up
  isTime?: boolean;
  note?: string;
  noteTone?: "up" | "down";
  sub?: string;
  bar?: number;
  tri?: Readout["tri"];
  tip: { rows: { k: string; v: string }[]; note?: string };
};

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
function trend(d: MoneyData, kind: "income" | "expense", current: number, moreIsGood: boolean): Readout["tri"] {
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

export function monthReadout(d: MoneyData, s: MonthStats): MoneyReadout[] {
  const money = (cents: number, dec?: 0 | 2) => formatMoney(cents, d.currency, dec);
  const u = d.currency;
  const monthText = inMonth(d.month);
  const endLabel = dayMonth(monthBounds(d.month).to);
  const incomes = d.txs.filter((t) => t.kind === "income");
  const expenseCount = String(d.txs.filter((t) => t.kind === "expense").length);
  const fixedCount = s.byCategory.find((c) => c.category.system === "fixed")?.n ?? 0;
  const afterRenewals = s.left - s.fixedLeft;

  const incomeReadout: MoneyReadout = {
    k: "Przychody",
    v: formatAmount(s.income, 0),
    u,
    sub: `${plPlural(incomes.length, "wpływ", "wpływy", "wpływów")}${s.past ? "" : ` ${monthText}`}`,
    tri: trend(d, "income", s.income, true),
    tip: { rows: incomes.map((t) => ({ k: `${shortName(t)} (${shortDate(t.date)})`, v: money(t.amount, 0) })) },
  };
  const share = Math.max(0, percent(s.left, s.income));
  const leftReadout: MoneyReadout =
    s.income === 0
      ? { k: "Zostaje z przychodów", v: "—", u: "", note: "brak przychodów", tip: { rows: [{ k: "Zostało", v: money(s.left) }] } }
      : {
          k: "Zostaje z przychodów",
          v: String(share),
          u: "%",
          bar: Math.min(100, share),
          note: `${money(s.left, 0)} z ${money(s.income, 0)}`,
          tip: {
            rows: [
              { k: "Zostało", v: money(s.left) },
              { k: "Z przychodów", v: money(s.income) },
              ...(s.past ? [] : [{ k: `Po odnowieniach do ${endLabel}`, v: `${Math.max(0, percent(afterRenewals, s.income))}%` }]),
            ],
          },
        };
  const balanceRows = [
    { k: "Przychody", v: money(s.income) },
    { k: "Minus wydane", v: money(s.spent) },
    ...(s.fromSavings !== 0 ? [{ k: "Opłacone z oszczędności", v: `${s.fromSavings > 0 ? "+" : ""}${money(s.fromSavings)}` }] : []),
  ];
  const withoutTrips = s.spent - s.trips;
  const tripRows = s.trips !== 0 ? [{ k: "W tym podróże", v: money(s.trips) }] : [];

  if (s.past) {
    const withinLimits = s.pace !== null && s.pace >= 0;
    const skippedIds = d.categories.filter((c) => c.system === "fixed" || c.system === "trip").map((c) => c.id);
    const largest = d.txs
      .filter((t) => t.kind === "expense" && !skippedIds.includes(t.categoryId ?? ""))
      .reduce<Tx | null>((a, t) => (a === null || t.amount > a.amount ? t : a), null);
    const category = d.categories.find((c) => c.id === largest?.categoryId);
    return [
      {
        k: "Zostało",
        v: formatAmount(s.left),
        u,
        note: "na koniec miesiąca",
        noteTone: s.left < 0 ? "down" : undefined,
        tip: { rows: balanceRows, note: "Nie przechodzi na kolejny miesiąc." },
      },
      incomeReadout,
      {
        k: "Wydane",
        v: formatAmount(s.spent, 0),
        u,
        ...(s.pace !== null && { note: withinLimits ? "w limitach" : "ponad limity", noteTone: withinLimits ? ("up" as const) : ("down" as const) }),
        sub: `${money(withoutTrips / s.days, 0)}/dz. bez podróży`,
        tri: trend(d, "expense", withoutTrips, false),
        tip: {
          rows: [
            { k: "Dokładnie", v: money(s.spent) },
            ...tripRows,
            { k: "Wydatków", v: expenseCount },
            ...(s.expected !== null ? [{ k: "Suma limitów", v: money(s.limitSum, 0) }] : []),
          ],
        },
      },
      {
        k: "Stałe płatności",
        v: formatAmount(s.fixedPaid),
        u,
        note: plPlural(fixedCount, "odnowienie", "odnowienia", "odnowień"),
        sub: withoutTrips > 0 ? `${percent(s.fixedPaid, withoutTrips)}% wydatków bez podróży` : undefined,
        tip: {
          rows: [
            { k: "Zapłacone", v: money(s.fixedPaid) },
            // The card's caption is cut off at 1440 px
            ...(withoutTrips > 0 ? [{ k: "Wydatki bez podróży", v: money(withoutTrips) }] : []),
          ],
        },
      },
      {
        k: "Największy wydatek",
        v: largest ? formatAmount(largest.amount) : "—",
        u: largest ? u : "",
        note: largest ? shortName(largest) : "brak",
        sub: largest ? [dayMonth(largest.date), category?.name.toLowerCase()].filter(Boolean).join(" · ") : undefined,
        tip: { rows: [], note: "Bez stałych płatności i podróży." },
      },
      leftReadout,
    ];
  }

  const totals = subsTotals(d.subs.subs);
  const nx = upcomingPayments(d)[0];
  const account = d.accounts.find((a) => a.id === nx?.sub?.accountId && !a.archived) ?? d.accounts.find((a) => a.id === d.defaultAccountId);
  const dueRenewals = renewalsBetween(d.subs.subs, addDays(d.today, 1), monthBounds(d.month).to).map((o) => o.sub.name);
  const tooFast = s.pace !== null && s.pace < 0;
  const daysText = plPlural(s.day, "dzień", "dni", "dni");
  return [
    {
      k: "Zostało do wydania",
      v: formatAmount(s.left),
      u,
      note: s.daysLeft === 0 ? "ostatni dzień miesiąca" : `ok. ${money(Math.max(0, s.left) / s.daysLeft, 0)} dziennie`,
      noteTone: s.left < 0 ? "down" : undefined,
      sub: s.daysLeft === 0 ? undefined : `do końca ${plPlural(s.daysLeft, "dzień", "dni", "dni")}`,
      tip: { rows: [...balanceRows, { k: `Odnowienia do ${endLabel}`, v: money(s.fixedLeft) }, { k: "Po odnowieniach zostaje", v: money(afterRenewals) }] },
    },
    incomeReadout,
    {
      k: "Wydane",
      v: formatAmount(s.spent, 0),
      u,
      ...(s.expected !== null && !tooFast && { note: "w planie", noteTone: "up" as const }),
      sub: `${money(withoutTrips / s.day, 0)}/dz. bez podróży`,
      tri:
        s.expected !== null && tooFast
          ? {
              dir: "dn",
              h: `Tempo o ${money(Math.abs(s.pace ?? 0), 0)} szybsze niż plan`,
              d: `W kategoriach z limitem wydane ${money(s.paced, 0)}, plan na ${daysText} to ${money(s.expected, 0)}.`,
            }
          : undefined,
      tip: {
        rows: [
          { k: "Dokładnie", v: money(s.spent) },
          { k: "Wydatków", v: expenseCount },
          { k: "W tym stałe płatności", v: money(s.fixedPaid) },
          ...tripRows,
          ...(s.expected !== null ? [{ k: `Plan na ${daysText}`, v: money(s.expected, 0) }] : []),
        ],
      },
    },
    {
      k: "Stałe płatności",
      v: formatAmount(totals.monthly),
      u,
      note: plPlural(totals.active, "aktywna", "aktywne", "aktywnych"),
      sub: `${money(s.fixedLeft)} do ${endLabel}`,
      tip: {
        rows: [
          { k: "Miesięcznie", v: money(totals.monthly) },
          { k: `Jeszcze ${monthText}`, v: money(s.fixedLeft) },
          { k: `Zapłacone ${monthText}`, v: money(s.fixedPaid) },
          { k: "Odnowień zapłaconych", v: String(fixedCount) },
          ...(dueRenewals.length > 0 ? [{ k: `Do ${endLabel}`, v: new Intl.ListFormat("pl").format(dueRenewals) }] : []),
        ],
        note: "Roczne płatności są rozłożone na 12 miesięcy.",
      },
    },
    nx
      ? {
          k: "Następna płatność",
          v: formatAmount(nx.amount),
          u,
          note: `${nx.name} · ${inDays(nx.days)}`,
          sub: [dayMonth(nx.date), nx.booking?.tripTitle ?? account?.name.toLowerCase()].filter(Boolean).join(" · "),
          tip: {
            rows: [{ k: "Płatność", v: nx.name }, { k: "Termin", v: dayMonth(nx.date) }],
            note: nx.booking
              ? "Trafi do Podróży, gdy oznaczysz rezerwację jako opłaconą."
              : nx.days === 0
                ? "Jest już w Stałych płatnościach."
                : `Trafi do Stałych płatności.${nx.sub?.remind ? " Przypomnienie przyjdzie dzień wcześniej." : ""}`,
          },
        }
      : {
          k: "Następna płatność",
          v: "—",
          u: "",
          note: "brak w 30 dniach",
          tip: { rows: [], note: "W najbliższych 30 dniach nie ma odnowień ani płatności za wyjazdy." },
        },
    leftReadout,
  ];
}

export function subsReadout(d: MoneyData, s: MonthStats): MoneyReadout[] {
  const money = (cents: number, dec?: 0 | 2) => formatMoney(cents, d.currency, dec);
  const u = d.currency;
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
  return [
    {
      k: "Miesięcznie",
      v: formatAmount(totals.monthly),
      u,
      ...(added.length > 0 && {
        note: `+${money(added.reduce((a, x) => a + perMonth(x), 0), 0)} od ${MONTHS_GENITIVE[(monthIndex + 11) % 12]}`,
        sub: added[0].name,
      }),
      tip: { rows: [{ k: "Aktywne miesięczne", v: money(monthlySum) }, { k: "Roczne rozłożone na 12", v: money(yearlySum / 12) }], note: "Wstrzymane się nie liczą." },
    },
    {
      k: "Rocznie",
      v: formatAmount(totals.yearly, 0),
      u,
      note: "szacunkowo",
      sub: `roczne ${money(yearlySum)}`,
      tip: { rows: [], note: "Miesięczne razy 12 plus pełne ceny rocznych subskrypcji, przy obecnych cenach." },
    },
    {
      k: `Jeszcze ${monthText}`,
      v: formatAmount(s.fixedLeft),
      u,
      note: `${dueRenewals.length > 0 ? plPlural(dueRenewals.length, "odnowienie", "odnowienia", "odnowień") : "nic więcej"} do ${dayMonth(end)}`,
      sub: `zapłacone ${money(s.fixedPaid)}`,
      tip: {
        rows: [...dueRenewals.map((o) => ({ k: o.sub.name, v: dayMonth(o.date) })), { k: `Razem ${monthText}`, v: money(s.fixedPaid + s.fixedLeft) }],
        // With a manual limit the category's plan is different
        note: s.byCategory.some((c) => c.auto)
          ? `${dueRenewals.length > 0 ? "" : `Bez odnowień do ${dayMonth(end)}. `}Razem tyle, ile ma plan kategorii Stałe płatności w budżecie.`
          : undefined,
      },
    },
    {
      k: "Następne odnowienie",
      v: nx?.name ?? "—",
      u: "",
      isName: nx !== null,
      noteTone: nx ? "up" : undefined,
      note: nx ? `${inDays(nx.days)} · ${money(nx.price ?? 0)}` : "brak w 30 dniach",
      sub: nx ? `${dayMonth(nx.next)} · ${noReminders ? "bez przypomnienia" : reminderText(nx)}` : undefined,
      tip: {
        // The full name, because the card may shorten it
        rows: nx ? [{ k: "Subskrypcja", v: nx.name }] : [],
        note:
          nx && !nx.remind
            ? "Ta subskrypcja jest ukryta w Kalendarzu, więc nie ma też przypomnienia ani kartki na Dziś."
            : noReminders
              ? `Odnowienia są ukryte w Kalendarzu i nie mają przypomnień.${d.todayRenewals ? " Kartka na Dziś pojawia się dzień wcześniej." : ""}`
              : `${d.showRenewals ? "W Kalendarzu widać je w dniu płatności." : "Odnowienia są ukryte w Kalendarzu."} ${
                  d.todayRenewals ? "Przypomnienie i kartka na Dziś pojawiają się dzień wcześniej." : "Przypomnienie pojawia się dzień wcześniej."
                }`,
      },
    },
    {
      k: "Aktywne",
      v: String(active.length),
      u: `z ${d.subs.subs.length}`,
      note:
        paused.length > 0
          ? plPlural(paused.length, "wstrzymana", "wstrzymane", "wstrzymanych")
          : active.length > 0
            ? "wszystkie aktywne"
            : undefined,
      sub: paused.map((x) => x.name).join(", ") || undefined,
      tip: { rows: [], note: "Wstrzymane zostają na liście, ale nie liczą się do sum, budżetu ani kalendarza." },
    },
    {
      k: "Udział w wydatkach",
      ...(s.spent - s.trips > 0
        ? { v: ((s.fixedPaid / (s.spent - s.trips)) * 100).toFixed(1).replace(".", ","), u: "%", note: `${formatAmount(s.fixedPaid)} z ${money(s.spent - s.trips)}` }
        : { v: "—", u: "", note: "brak wydatków" }),
      sub: "wydatków bez podróży",
      tip: {
        rows: [],
        note: `Stałe płatności zapłacone ${monthText} podzielone przez wydatki ${MONTHS_GENITIVE[monthIndex]} bez podróży z pulpitu Pieniądze / ${MONTHS[monthIndex]}.`,
      },
    },
  ];
}

// Without limits it says nothing about the pace or limits
export function monthLead(d: MoneyData, s: MonthStats): string {
  const money = (cents: number, dec?: 0 | 2) => formatMoney(cents, d.currency, dec);
  if (s.past) {
    return [
      `Zostało ${money(s.left)} z ${money(s.income, 0)} przychodów`,
      `wydane ${money(s.spent, 0)}`,
      s.over.length > 0 ? `ponad limit: ${s.over.map((o) => o.category.name).join(", ")}` : s.expected !== null ? "wszystkie kategorie w limicie" : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  const nx = upcomingPayments(d)[0];
  return [
    `Zostało ${money(s.left)} do wydania`,
    s.pace === null
      ? null
      : s.pace >= 0
        ? `tempo w planie, ${money(s.pace, 0)} zapasu`
        : `tempo o ${money(-s.pace, 0)} szybsze niż plan`,
    `następna płatność: ${nx ? `${nx.name} ${inDays(nx.days)}` : "brak"}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function subsLead(d: MoneyData): string {
  const totals = subsTotals(d.subs.subs);
  return `${formatMoney(totals.monthly, d.currency)} miesięcznie · ${plPlural(totals.active, "aktywna", "aktywne", "aktywnych")} · przypomnienie dzień wcześniej`;
}
