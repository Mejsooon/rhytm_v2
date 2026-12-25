import { type IsoDate, MONTHS } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { type Account, type Category, categoryLimit, formatAmount, formatMoney, inDays, inMonth, type MoneyData, type MonthStats, previousMonth, type Tx, upcomingPayments } from "@/features/money/model";
import { renewalsBetween, type Subscription } from "@/features/money/subscriptions";
import { plPlural } from "@/features/sport/model";
import { monthBounds } from "@/features/today/model";
import { dm } from "@/features/travel/model";

import { colors } from "~/theme";
import { capital, joined } from "~/screens/today/words";

const WEEKDAYS = ["", "pn.", "wt.", "śr.", "czw.", "pt.", "sob.", "nd."];
const INCOME = "#15803d";
const GRAY = "#71717a";
const OVER = "#c8452f";
const NEAR = "#d08a2e";
const FINE = "#6b9a78";
export const TRIP = "#0e7490";

export const monthOf = (day: IsoDate) => day.slice(0, 7);
export const monthWord = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1];
export const nextMonth = (month: string) => monthOf(addDays(monthBounds(month).to, 1));
export const signed = (cents: number, currency: string) => `${cents > 0 ? "+" : ""}${formatMoney(cents, currency)}`;
export const countText = (n: number) => plPlural(n, "transakcja", "transakcje", "transakcji");
const isNeutral = ({ kind }: Tx) => kind === "transfer" || kind === "correction";
// How much it changes what one has
const effectOf = ({ kind, amount }: Tx) => (kind === "expense" ? -amount : amount);
export const isTravel = (d: MoneyData, categoryId: string | null) => categoryId !== null && d.categories.find(({ id }) => id === categoryId)?.system === "trip";

// "dziś", "wczoraj", "sob. 14.11", in another year "sob. 14.11.2025"
export function dayName(day: IsoDate, today: IsoDate): string {
  if (day === today) return "dziś";
  if (day === addDays(today, -1)) return "wczoraj";
  if (day === addDays(today, 1)) return "jutro";
  return `${WEEKDAYS[weekdayOf(day)]} ${dm(day)}${day.slice(0, 4) === today.slice(0, 4) ? "" : `.${day.slice(0, 4)}`}`;
}

export type IconName = "food" | "trans" | "fun" | "sport" | "uni" | "fixed" | "trip" | "other" | "tag" | "income" | "transfer" | "correction";
// The categories every account starts with; a renamed one gets the common icon
const NAMED: Record<string, IconName> = { "Jedzenie i zakupy": "food", Transport: "trans", Rozrywka: "fun", "Sport i zdrowie": "sport", Studia: "uni" };
export type Look = { icon: IconName; color: string };
export const lookOf = ({ name, system, color }: Category): Look => ({ icon: system ?? NAMED[name] ?? "tag", color });

export type TxRow = { id: string; title: string; detail: string; value: string; color: string; look: Look };
// `isShort`: on the main screen, with the day instead of the account
export function txRow(tx: Tx, d: MoneyData, isShort = false): TxRow {
  const nameOf = (id: string | null) => d.accounts.find((account) => account.id === id)?.name ?? "usunięte konto";
  const day = isShort && dayName(tx.date, d.today);
  if (tx.kind === "transfer") return { id: tx.id, title: `${nameOf(tx.accountId)} → ${nameOf(tx.toAccountId)}`, detail: joined("Przelew", day), value: formatMoney(tx.amount, d.currency), color: colors.secondary, look: { icon: "transfer", color: GRAY } };
  if (tx.kind === "correction") return { id: tx.id, title: "Korekta salda", detail: joined(nameOf(tx.accountId), day), value: signed(tx.amount, d.currency), color: colors.secondary, look: { icon: "correction", color: GRAY } };
  const category = d.categories.find(({ id }) => id === tx.categoryId);
  const kind = tx.kind === "income" ? (tx.incomeOther ? "Inny przychód" : "Przychód") : (category?.name ?? "Bez kategorii");
  const value = effectOf(tx);
  return {
    id: tx.id,
    title: tx.description,
    detail: joined(kind, d.trips.find(({ id }) => id === tx.tripId)?.title, tx.cancelled && "rezerwacja usunięta", !isShort && tx.tripId === null && tx.accountId !== d.defaultAccountId && nameOf(tx.accountId), day),
    value: signed(value, d.currency),
    color: value > 0 ? "#15713a" : colors.text,
    look: tx.kind === "income" ? { icon: "income", color: tx.incomeOther ? GRAY : INCOME } : category ? lookOf(category) : { icon: "tag", color: GRAY },
  };
}

export type DayGroup = { day: IsoDate; title: string; sum: string; txs: Tx[] };
export function groupByDay(txs: Tx[], d: MoneyData): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const tx of txs) {
    if (groups.at(-1)?.day !== tx.date) groups.push({ day: tx.date, title: capital(dayName(tx.date, d.today)), sum: "", txs: [] });
    groups.at(-1)!.txs.push(tx);
  }
  return groups.map((group) => {
    const total = group.txs.filter((tx) => !isNeutral(tx)).reduce((sum, tx) => sum + effectOf(tx), 0);
    return { ...group, sum: group.txs.length > 1 && total !== 0 ? signed(total, d.currency) : "" };
  });
}

export type Filter = "all" | "expense" | "income";
export const fitsFilter = (kind: Tx["kind"], filter: Filter) => filter === "all" || kind === filter;
// Also of months that are not on the phone
export const countBetween = (d: MoneyData, from: string, to: string, filter: Filter) =>
  d.totals.filter(({ month, kind }) => month >= from && month <= to && fitsFilter(kind, filter)).reduce((sum, { n }) => sum + n, 0);

export const isEmpty = (d: MoneyData) => d.totals.length === 0 && d.txs.length === 0;
export const subtitle = (d: MoneyData, s: MonthStats) => (s.past ? `${monthWord(d.month)} ${d.month.slice(0, 4)}` : `${monthWord(d.month)}, dzień ${s.day} z ${s.days}`);

const LOWEST_TOP = 15_000;
// The gaps between the parts of a bar take the rest
const HIGHEST = 0.97;
// `isCut`: the trip is higher than the chart
export type ChartDay = { free: number; fixed: number; trips: number; isCut: boolean; isOver: boolean; isAhead: boolean };
// Parts of the height of the chart, from 0 to 1. Trips stay outside the limit of a day and make the chart at most twice as high.
export function chartOf(s: MonthStats): { days: ChartDay[]; limit: number | null; most: number; hasTrips: boolean } {
  const most = Math.max(0, ...s.perDay.map(({ free, fixed }) => free + fixed));
  const plain = Math.max(LOWEST_TOP, most);
  const top = Math.max(plain, Math.min(plain * 2, Math.max(0, ...s.perDay.map(({ free, fixed, trips }) => free + fixed + trips)))) * 1.04;
  return {
    days: s.perDay.map(({ day, free, fixed, trips, noLimit }) => {
      const below = (Math.max(0, free) + Math.max(0, fixed)) / top;
      const own = Math.max(0, trips) / top;
      return { free: Math.max(0, free) / top, fixed: Math.max(0, fixed) / top, trips: Math.min(HIGHEST - below, own), isCut: own > HIGHEST - below, isOver: s.dayLimit !== null && free - noLimit > s.dayLimit, isAhead: day > s.day };
    }),
    limit: s.dayLimit === null ? null : Math.min(1, s.dayLimit / top),
    most,
    hasTrips: s.perDay.some(({ trips }) => trips > 0),
  };
}

// The big number over the chart: the whole month or the day under the finger
export function headline(d: MoneyData, s: MonthStats, picked: number | null): { label: string; value: string; note: string } {
  const money = (cents: number, decimals?: 0 | 2) => formatMoney(cents, d.currency, decimals);
  if (picked !== null) {
    const day = `${d.month}-${String(picked + 1).padStart(2, "0")}`;
    const label = capital(dayName(day, d.today));
    if (!s.past && picked + 1 > s.day) {
      const due = renewalsBetween(d.subs.subs, day, day);
      return { label, value: "przed Tobą", note: due.map(({ sub }) => `${sub.name} ${money(sub.price ?? 0)}`).join(", ") || "nic zaplanowanego" };
    }
    const { free, fixed, trips, txs } = s.perDay[picked];
    const own = txs.filter(({ categoryId }) => !isTravel(d, categoryId));
    const list = own.map(({ description, amount }) => (txs.length > 1 ? `${description} ${money(amount)}` : description)).join(", ");
    return { label, value: money(free + fixed), note: `${list || "bez wydatków"}${trips !== 0 ? `. Podróże poza limitem: ${money(trips)}` : ""}` };
  }
  const value = money(s.left);
  if (s.past) return { label: "Zostało na koniec miesiąca", value, note: s.income > 0 ? `z ${money(s.income, 0)} przychodów` : "bez przychodów" };
  const note = s.left < 0 ? "wydane więcej niż przychody" : s.left === 0 ? (s.income === 0 ? "jeszcze bez przychodów" : "wszystko już wydane") : s.daysLeft === 0 ? "ostatni dzień miesiąca" : `ok. ${money(s.left / s.daysLeft, 0)} dziennie przez ${plPlural(s.daysLeft, "dzień", "dni", "dni")}`;
  return { label: "Zostało do wydania", value, note };
}

export function paceText(d: MoneyData, s: MonthStats): { text: string; color: string } {
  if (s.pace === null) return { text: "Ustaw limity, a pokażemy tempo.", color: colors.secondary };
  const amount = formatMoney(Math.abs(s.pace), d.currency, 0);
  const isGood = s.pace >= 0;
  const text = s.past ? `${amount} ${isGood ? "poniżej limitów" : "ponad limity"}` : `${amount} ${isGood ? "mniej" : "więcej"}, niż zakłada plan`;
  return { text, color: isGood ? colors.greenDark : colors.danger };
}

// A closed month next to the one before it; null when there is nothing to compare
export function compareText(d: MoneyData, s: MonthStats): string | null {
  const before = previousMonth(d.month);
  const totalOf = (kind: Tx["kind"]) => d.totals.filter((t) => t.month === before && t.kind === kind && !isTravel(d, t.categoryId)).reduce((sum, { total }) => sum + total, 0);
  const against = (name: string, now: number, then: number, more: string, less: string) => {
    if (then <= 0) return null;
    const percent = Math.round((now / then - 1) * 100);
    return `${name} ${percent === 0 ? "bez zmian" : `o ${Math.abs(percent)}% ${percent > 0 ? more : less}`}`;
  };
  if (!s.past) return null;
  const parts = [against("przychody", s.income, totalOf("income"), "wyższe", "niższe"), against("wydatki bez podróży", s.spent - s.trips, totalOf("expense"), "wyższe", "niższe")].filter((part) => part !== null);
  return parts.length === 0 ? null : `${capital(parts.join(", "))} niż ${inMonth(before)}.`;
}

export function monthNumbers(d: MoneyData, s: MonthStats): { label: string; value: string; note: string }[] {
  const money = (cents: number, decimals?: 0 | 2) => formatMoney(cents, d.currency, decimals);
  const incomes = d.txs.filter(({ kind }) => kind === "income").length;
  const savings = new Set(d.accounts.filter(({ kind }) => kind === "savings").map(({ id }) => id));
  const saved = d.txs.filter(({ kind, accountId }) => kind === "expense" && savings.has(accountId));
  const skipped = new Set(d.categories.filter(({ system }) => system === "fixed" || system === "trip").map(({ id }) => id));
  const [biggest] = d.txs.filter(({ kind, categoryId }) => kind === "expense" && !skipped.has(categoryId ?? "")).sort((a, b) => b.amount - a.amount);
  return [
    { label: "Przychody", value: money(s.income, 0), note: plPlural(incomes, "wpływ", "wpływy", "wpływów") },
    { label: "Wydane", value: money(s.spent, 0), note: `${money((s.spent - s.trips) / s.day, 0)} dziennie${s.trips === 0 ? "" : " bez podróży"}` },
    { label: "Z oszczędności", value: money(s.fromSavings, 0), note: saved.length === 0 ? "nic nie poszło" : saved.every(({ categoryId }) => isTravel(d, categoryId)) ? "podróże" : plPlural(saved.length, "wydatek", "wydatki", "wydatków") },
    s.past
      ? { label: "Największy wydatek", value: biggest ? money(biggest.amount) : "–", note: `${biggest ? `${biggest.description}, ${dm(biggest.date)}, ` : ""}bez stałych i podróży` }
      : { label: "Po odnowieniach", value: money(s.left - s.fixedLeft), note: `zostanie do ${dm(monthBounds(d.month).to)}` },
  ];
}

export type Budget = { id: string; name: string; look: Look; value: string; limit: string; fill: { part: number; color: string } | null; pace: number | null; note: string; tone: "bad" | "link" | null };
export function budgetOf({ category, spent, limit, auto }: MonthStats["byCategory"][number], d: MoneyData, s: MonthStats): Budget {
  const isFixed = category.system === "fixed";
  const decimals = isFixed ? 2 : 0;
  const money = (cents: number, digits: 0 | 2 = decimals) => formatMoney(cents, d.currency, digits);
  const base = { id: category.id, name: category.name, look: lookOf(category), value: money(spent), limit: limit === null ? "" : ` z ${money(limit)}`, fill: null, pace: null, tone: null };
  if (category.system === "trip") {
    const { trip } = s;
    if (!trip) return { ...base, note: "budżet ma każdy wyjazd" };
    return { ...base, note: `${trip.title}, ${formatAmount(trip.paid, 0)} z ${money(trip.budget, 0)}`, fill: { part: trip.budget > 0 ? trip.paid / trip.budget : 1, color: trip.paid > trip.budget ? OVER : TRIP } };
  }
  if (limit === null) return isFixed ? { ...base, note: "liczy się z odnowień" } : s.past || (category.system === "other" && spent === 0) ? { ...base, note: "bez limitu" } : { ...base, note: "ustaw limit", tone: "link" };
  const isOver = spent > limit;
  const isNear = !isFixed && !s.past && spent / limit > 0.85;
  return {
    ...base,
    fill: { part: spent / limit, color: isOver ? OVER : isNear ? NEAR : FINE },
    pace: s.past ? null : s.day / s.days,
    note: isOver ? `${money(spent - limit, 0)} ponad limit` : !isFixed ? `zostało ${money(limit - spent)}` : s.past ? "opłacone" : auto ? `${money(limit - spent)} do odnowień` : `zostało ${money(limit - spent)}`,
    tone: isOver ? "bad" : null,
  };
}

export function budgetsOf(d: MoneyData, s: MonthStats): { rows: Budget[]; note: string; parts: { id: string; color: string; spent: number }[]; about: string } {
  const limited = s.byCategory.filter(({ limit }) => limit !== null);
  const parts = s.byCategory.filter(({ spent }) => spent > 0).sort((a, b) => b.spent - a.spent);
  return {
    rows: s.byCategory.filter(({ spent, limit }) => !s.past || limit !== null || spent > 0).map((one) => budgetOf(one, d, s)),
    note: limited.length > 0 ? `${limited.length - s.over.length} z ${limited.length} w limicie` : "",
    parts: parts.map(({ category, spent }) => ({ id: category.id, color: category.color, spent })),
    about: `Na co poszło: ${parts.map(({ category, spent }) => `${category.name} ${formatMoney(spent, d.currency, 0)}`).join(", ")}`,
  };
}

export type Payment = { id: string; day: IsoDate; name: string; detail: string; amount: number; isSoon: boolean; sub: Subscription | null; tripId: string | null };
export function paymentsOf(d: MoneyData, s: MonthStats): Payment[] {
  if (s.past) {
    const fixedId = d.categories.find(({ system }) => system === "fixed")?.id;
    const accountOf = (id: string) => d.accounts.find((account) => account.id === id)?.name ?? "usuniętego";
    return d.txs
      .filter(({ kind, categoryId }) => kind === "expense" && categoryId === fixedId)
      .reverse()
      .map((tx) => ({ id: tx.id, day: tx.date, name: tx.description, detail: `z konta ${accountOf(tx.accountId)}`, amount: tx.amount, isSoon: false, sub: d.subs.subs.find(({ name }) => name === tx.description) ?? null, tripId: null }));
  }
  return upcomingPayments(d)
    // Today's renewal is a transaction already
    .filter(({ sub, days }) => !sub || days > 0)
    .map(({ id, date, days, name, amount, sub, booking }) => ({ id, day: date, name, detail: joined(inDays(days), !sub ? "podróż" : sub.cycle === "year" ? "rocznie" : "co miesiąc"), amount, isSoon: days <= 1, sub, tripId: booking?.tripId ?? null }));
}

const KINDS: Record<Account["kind"], string> = { own: "Osobiste", card: "Karta", cash: "Gotówka", savings: "Oszczędności" };
export function accountsOf(d: MoneyData): { total: string; rows: { id: string; name: string; detail: string; letters: string; balance: string | null }[] } {
  const isPast = d.month < monthOf(d.today);
  const { to } = monthBounds(d.month);
  // A closed month shows only accounts that had a balance then
  const rows = d.accounts.filter(({ archived, balance }) => !archived && (!isPast || balance !== null));
  return {
    total: `${formatMoney(rows.reduce((sum, { balance }) => sum + (balance ?? 0), 0), d.currency, 0)}${isPast ? ` na ${dm(to)}` : ""}`,
    rows: rows.map(({ id, name, kind, bank, balance }) => ({
      id,
      name,
      detail: joined(bank || KINDS[kind], id === d.defaultAccountId && "domyślne"),
      letters: (kind !== "savings" && bank ? (bank.length <= 4 ? bank : bank[0]) : name[0]).toUpperCase(),
      balance: balance === null ? null : formatMoney(balance, d.currency),
    })),
  };
}

export const spentIn = (d: MoneyData, categoryId: string, month: string) => d.totals.filter((t) => t.month === month && t.kind === "expense" && t.categoryId === categoryId).reduce((sum, { total }) => sum + total, 0);

const HISTORY = 3;
export type HistoryBar = { month: string; name: string; value: string; height: number; limit: number | null; isOver: boolean; isShown: boolean };
// The last three months, or the three that end with the one being viewed
export function historyOf(d: MoneyData, category: Category): HistoryBar[] {
  const now = monthOf(d.today);
  const recent = [previousMonth(previousMonth(now)), previousMonth(now), now];
  const months = recent.includes(d.month) ? recent : Array.from({ length: HISTORY - 1 }).reduce<string[]>((list) => [previousMonth(list[0]), ...list], [d.month]);
  const values = months.map((month) => {
    const spent = month === d.month ? d.txs.filter(({ kind, categoryId }) => kind === "expense" && categoryId === category.id).reduce((sum, { amount }) => sum + amount, 0) : spentIn(d, category.id, month);
    const { limit, auto } = categoryLimit(d, category, month, spent);
    // The automatic limit of a closed month is what was paid, so it says nothing
    return { month, spent, limit: auto && month < now ? null : limit };
  });
  if (values.every(({ spent }) => spent === 0)) return [];
  const most = Math.max(1, ...values.map(({ spent, limit }) => Math.max(spent, limit ?? 0)));
  return values.map(({ month, spent, limit }) => ({
    month,
    name: monthWord(month),
    value: formatMoney(spent, d.currency, 0),
    height: Math.max(0.02, spent / most),
    limit: limit === null ? null : limit / most,
    isOver: limit !== null && spent > limit,
    isShown: month === d.month,
  }));
}
