import type { IsoDate } from "@/components/controls/calendar-math";
import type { TxInput } from "@/features/money/actions";
import { type Account, categoryLimit, formatAmount, formatMoney, type MoneyData, movesBalance, parseAmount, tripChoices, type Tx } from "@/features/money/model";
import { monthBounds } from "@/features/today/model";

import type { Key } from "~/components/keypad";

import { isTravel, monthOf, spentIn } from "./model";

export type EntryKind = "expense" | "income" | "transfer";
export type TxDraft = { edit: Tx | null; kind: EntryKind; incomeOther: boolean; amount: string; description: string; categoryId: string | null; accountId: string; toAccountId: string | null; tripId: string | null; day: IsoDate };

const nearestTrip = (d: MoneyData) => d.trips.find(({ end }) => end >= d.today)?.id ?? null;
const firstCategory = (d: MoneyData) => d.categories.find(({ system }) => system !== "fixed" && system !== "trip")?.id ?? null;

// `month`: the one on the screen. In a closed one the entry gets its last day.
export const newDraft = (d: MoneyData, month: string, categoryId: string | null = null): TxDraft => ({
  edit: null,
  kind: "expense",
  incomeOther: false,
  amount: "",
  description: "",
  categoryId: categoryId ?? firstCategory(d),
  accountId: d.defaultAccountId,
  toAccountId: null,
  tripId: nearestTrip(d),
  day: month < monthOf(d.today) ? monthBounds(month).to : d.today,
});

export const draftOf = (tx: Tx, d: MoneyData): TxDraft => ({
  edit: tx,
  kind: tx.kind === "correction" ? "expense" : tx.kind,
  incomeOther: tx.incomeOther,
  amount: formatAmount(Math.abs(tx.amount), tx.amount % 100 === 0 ? 0 : 2),
  description: tx.description,
  categoryId: tx.categoryId ?? firstCategory(d),
  accountId: tx.accountId,
  toAccountId: tx.toAccountId,
  tripId: isTravel(d, tx.categoryId) ? tx.tripId : nearestTrip(d),
  day: tx.date,
});

const MOST_DIGITS = 6;
export function typeAmount(text: string, key: Key): string {
  if (key === "<") return text.slice(0, -1);
  if (key === ",") return text.includes(",") ? text : `${text || "0"},`;
  const [whole, decimals] = text.split(",");
  if (decimals === undefined ? whole.replace(/\s/g, "").length >= MOST_DIGITS : decimals.length >= 2) return text;
  return (text === "0" ? "" : text) + key;
}

const isRefund = ({ edit }: TxDraft) => edit?.kind === "expense" && edit.amount < 0;
// A booking's payment and a refund stay in their category and trip
export const isLocked = (draft: TxDraft) => isRefund(draft) || (draft.edit !== null && draft.edit.bookingId !== null);

// Always another one than the source: the chosen one, then savings, then the first free one
function targetOf({ accountId, toAccountId }: TxDraft, d: MoneyData): string | null {
  if (toAccountId !== null && toAccountId !== accountId) return toAccountId;
  const free = d.accounts.filter(({ id, archived }) => !archived && id !== accountId);
  return (free.find(({ kind }) => kind === "savings") ?? free[0])?.id ?? null;
}

type Effect = { text: string; isBad: boolean };
function budgetEffect(draft: TxDraft, signed: number, d: MoneyData): Effect | null {
  const { edit, categoryId, day } = draft;
  const category = d.categories.find(({ id }) => id === categoryId);
  if (!category) return null;
  const money = (cents: number, decimals?: 0 | 2) => formatMoney(cents, d.currency, decimals);
  if (category.system === "trip") {
    const trip = d.trips.find(({ id }) => id === draft.tripId);
    if (!trip) return { text: "Bez wyjazdu i bez limitu miesiąca.", isBad: false };
    const left = trip.budget - (trip.paid - (edit?.tripId === trip.id ? edit.amount : 0) + signed);
    return { text: left < 0 ? `${trip.title}: ${money(-left, 0)} ponad budżet wyjazdu` : `${trip.title}: zostanie ${money(left, 0)} z ${money(trip.budget, 0)}`, isBad: left < 0 };
  }
  const month = monthOf(day);
  const old = edit?.kind === "expense" && edit.categoryId === category.id && monthOf(edit.date) === month ? edit.amount : 0;
  const spent = spentIn(d, category.id, month) - old + signed;
  const { limit, auto } = categoryLimit(d, category, month, spent);
  // The automatic limit of a closed month is what was paid, so it says nothing
  if (limit === null || (auto && month < monthOf(d.today))) return { text: `${category.name}: bez limitu`, isBad: false };
  return spent > limit ? { text: `${category.name}: ${money(spent - limit)} ponad limit`, isBad: true } : { text: `${category.name}: zostanie ${money(limit - spent)} z ${money(limit, 0)}`, isBad: false };
}

export type TransferSide = { name: string; before: number | null; after: number | null };
// Today's balances without the edited entry, and after saving
function sidesOf({ edit, accountId, day }: TxDraft, toId: string | null, cents: number, d: MoneyData): TransferSide[] {
  const side = (account: Account | undefined, sign: 1 | -1): TransferSide => {
    if (!account || account.startDate === null || account.balanceToday === null) return { name: account?.name ?? "", before: null, after: null };
    const old = !edit || !movesBalance(account, edit.date, edit) ? 0 : edit.accountId === account.id ? -edit.amount : edit.toAccountId === account.id ? edit.amount : 0;
    const before = account.balanceToday - old;
    return { name: account.name, before, after: before + (movesBalance(account, day, edit) ? sign * cents : 0) };
  };
  return [side(d.accounts.find(({ id }) => id === accountId), -1), side(d.accounts.find(({ id }) => id === toId), 1)];
}

export type ReadTx = { cents: number; toId: string | null; sides: TransferSide[]; effect: Effect | null; hints: string[]; input: TxInput };
export function readDraft(draft: TxDraft, d: MoneyData): ReadTx {
  const { edit, kind, categoryId, accountId, day } = draft;
  // A comma left at the end is still an amount
  const cents = parseAmount(draft.amount.replace(/,$/, "")) ?? 0;
  const signed = isRefund(draft) ? -cents : cents;
  const toId = targetOf(draft, d);
  const isTransfer = kind === "transfer";
  const sides = isTransfer ? sidesOf(draft, toId, cents, d) : [];
  const [from] = sides;
  const isBelowZero = isTransfer && from.before !== null && from.after !== null && from.after < 0 && from.after < from.before;
  const category = d.categories.find(({ id }) => id === categoryId);
  const untouched = d.accounts.filter((account) => (account.id === accountId || (isTransfer && account.id === toId)) && account.startDate !== null && !movesBalance(account, day, edit));
  return {
    cents,
    toId,
    sides,
    effect: isTransfer ? { text: isBelowZero ? `Na koncie „${from.name}” zejdziesz poniżej zera.` : "Budżety się nie zmienią.", isBad: isBelowZero } : kind === "expense" ? budgetEffect(draft, signed, d) : null,
    hints: untouched.map(({ name }) => `Sprzed salda startowego konta „${name}”, więc nie zmieni jego stanu.`),
    input: {
      kind,
      amount: signed,
      date: day,
      // Without one the entry is called like its category
      description: isTransfer ? draft.description : draft.description.trim() || (kind === "expense" ? (category?.name ?? "Wydatek") : "Przychód"),
      categoryId: kind === "expense" ? categoryId : null,
      incomeOther: kind === "income" && draft.incomeOther,
      accountId,
      toAccountId: isTransfer ? toId : null,
      tripId: kind === "expense" && isTravel(d, categoryId) ? draft.tripId : null,
    },
  };
}

// Also those of the edited entry, even when they are archived
export const accountsFor = ({ edit }: TxDraft, d: MoneyData) => d.accounts.filter(({ id, archived }) => !archived || id === edit?.accountId || id === edit?.toAccountId);
export const tripsFor = ({ edit }: TxDraft, d: MoneyData) => tripChoices(d, edit?.tripId);
