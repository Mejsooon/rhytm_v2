import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { formatAmount, formatMoney, inDays, inMonth, type MoneyData, parseAmount } from "@/features/money/model";
import type { SubInput } from "@/features/money/subscription-actions";
import { nextRenewal } from "@/features/pages/fields";
import { renewalsBetween, SUB_KINDS, type Subscription, subscriptionFields, subsTotals } from "@/features/money/subscriptions";
import { plPlural } from "@/features/sport/model";
import { monthBounds } from "@/features/today/model";
import { nameKey } from "@/features/travel/airports";
import { dm } from "@/features/travel/model";

import { capital, joined } from "~/screens/today/words";

import { dayName, monthOf, spentIn } from "./model";

// Yellow stronger than on the web, where it is not a bar on a gray background
const KINDS: typeof SUB_KINDS = { ...SUB_KINDS, Rozrywka: { ...SUB_KINDS.Rozrywka, dot: "#e9cf6a" } };
export const kindLook = (label: string) => KINDS[label] ?? KINDS.Inne;
export const kindsOf = (d: MoneyData) => subscriptionFields(d.subs.fields).categoryField?.config.options ?? [];

// The server counted these on the day of the saved copy
export function dueFrom(sub: Subscription, today: IsoDate): Subscription {
  const next = sub.anchor && nextRenewal(sub.anchor, sub.cycle, today);
  const days = next ? Math.round((Date.parse(next) - Date.parse(today)) / 86_400_000) : null;
  return { ...sub, next, days, soon: sub.active && days !== null && days <= 7 };
}

const perMonth = (sub: Subscription) => subsTotals([{ ...sub, active: true }]).monthly;
const priced = (sub: Subscription, d: MoneyData) => (sub.price === null ? "bez ceny" : formatMoney(sub.price, d.currency));

export type SubRow = { sub: Subscription; detail: string; isSoon: boolean; value: string; unit: string };
export type SubsPage = {
  lead: string;
  numbers: { label: string; value: string; note: string }[];
  kinds: { label: string; monthly: number; value: string; color: string }[];
  groups: { title: string; rows: SubRow[] }[];
  clouds: { title: string; text: string; cheapest: Subscription } | null;
};

// `kind`, `query`: only those of that kind and with that in the name are on the list. The numbers are always of the current month.
export function subsPageOf(d: MoneyData, kind: string | null, query = ""): SubsPage {
  const money = (cents: number, decimals?: 0 | 2) => formatMoney(cents, d.currency, decimals);
  const all = d.subs.subs;
  const active = all.filter((sub) => sub.active);
  const paused = all.length - active.length;
  const totals = subsTotals(all);
  const month = monthOf(d.today);
  const left = renewalsBetween(all, addDays(d.today, 1), monthBounds(month).to);
  const sumOf = (subs: Subscription[]) => subs.reduce((sum, { price }) => sum + (price ?? 0), 0);
  const fixed = d.categories.find(({ system }) => system === "fixed");
  const labels = [...new Set(active.map((sub) => sub.kind.label))];
  const rowOf = (sub: Subscription): SubRow => ({
    sub,
    detail: !sub.active ? "wstrzymana" : sub.next === null || sub.days === null ? "bez daty odnowienia" : joined(dayYear(sub.next, d.today), inDays(sub.days)),
    isSoon: sub.soon,
    value: priced(sub, d),
    unit: sub.cycle === "year" ? "rocznie" : "co miesiąc",
  });
  const wanted = nameKey(query);
  const listed = all.filter((sub) => (kind === null || sub.kind.label === kind) && nameKey(sub.name).includes(wanted)).sort((a, b) => (a.next ?? "9").localeCompare(b.next ?? "9"));
  const clouds = active.filter((sub) => sub.price !== null && sub.kind.label === "Chmura").sort((a, b) => perMonth(a) - perMonth(b));
  const [cheapest] = clouds;
  return {
    lead: joined(plPlural(active.length, "aktywna", "aktywne", "aktywnych"), paused > 0 && plPlural(paused, "wstrzymana", "wstrzymane", "wstrzymanych")),
    numbers: [
      { label: "Miesięcznie", value: money(totals.monthly), note: "roczne rozłożone na 12" },
      { label: "Rocznie", value: money(totals.yearly, 0), note: `roczne: ${money(sumOf(active.filter(({ cycle }) => cycle === "year")))}` },
      { label: "Do końca miesiąca", value: money(sumOf(left.map(({ sub }) => sub))), note: plPlural(left.length, "odnowienie", "odnowienia", "odnowień") },
      { label: "Zapłacone", value: money(fixed ? spentIn(d, fixed.id, month) : 0), note: inMonth(month) },
    ],
    kinds: labels
      .map((label) => ({ label, monthly: subsTotals(active.filter((sub) => sub.kind.label === label)).monthly, color: kindLook(label).dot }))
      .filter(({ monthly }) => monthly > 0)
      .sort((a, b) => b.monthly - a.monthly)
      .map((one) => ({ ...one, value: money(one.monthly, 0) })),
    groups: [
      { title: "Odnowienia w 7 dni", rows: listed.filter(({ soon }) => soon).map(rowOf) },
      { title: "Aktywne", rows: listed.filter((sub) => sub.active && !sub.soon).map(rowOf) },
      { title: "Wstrzymane", rows: listed.filter((sub) => !sub.active).map(rowOf) },
    ].filter(({ rows }) => rows.length > 0),
    clouds:
      kind !== null || wanted !== "" || clouds.length < 2
        ? null
        : {
            title: `${clouds.length === 2 ? "Dwie chmury" : plPlural(clouds.length, "chmura", "chmury", "chmur")}, ${money(subsTotals(clouds).monthly)} miesięcznie`,
            text: `${clouds.at(-1)!.name} pewnie wystarczy. ${cheapest.name} możesz wstrzymać${cheapest.next ? ` przed odnowieniem ${dm(cheapest.next)}` : ""}.`,
            cheapest,
          },
  };
}
const dayYear = (day: IsoDate, today: IsoDate) => `${dm(day)}${day.slice(0, 4) === today.slice(0, 4) ? "" : `.${day.slice(0, 4)}`}`;

const accountName = (d: MoneyData, id: string | null) => d.accounts.find((account) => account.id === (id ?? d.defaultAccountId))?.name ?? "usunięte konto";
export const subFacts = (sub: Subscription, d: MoneyData): [string, string][] => [
  ["Cena", sub.price === null ? "bez ceny" : `${priced(sub, d)} ${sub.cycle === "year" ? "rocznie" : "co miesiąc"}`],
  ...(sub.cycle === "year" && sub.price !== null ? [["Miesięcznie", `≈ ${formatMoney(perMonth(sub), d.currency)}`] as [string, string]] : []),
  [sub.active ? "Następne odnowienie" : "Wstrzymana, odnowienie", sub.next ? capital(dayName(sub.next, d.today)) : "bez daty"],
  // An archived one is not charged, the default one is
  ["Konto", accountName(d, d.accounts.find(({ id, archived }) => id === sub.accountId && !archived)?.id ?? null)],
];
export const remindText = (sub: Subscription, isOn: boolean, d: MoneyData) =>
  !sub.active ? "wróci po wznowieniu" : !d.showRenewals ? "odnowienia są teraz ukryte w Kalendarzu" : isOn && sub.next ? `${dayYear(sub.next, d.today)}, w dniu płatności` : "tylko na liście subskrypcji";

// `accountId`: null is the default one, also when it changes later
export type SubDraft = { edit: Subscription | null; amount: string; name: string; cycle: "month" | "year"; kindId: string | null; accountId: string | null; next: IsoDate | null; remind: boolean };

const DAYS_TO_FIRST = 30;
export const newSub = (d: MoneyData, over: Partial<SubDraft> = {}): SubDraft => ({
  edit: null,
  amount: "",
  name: "",
  cycle: "month",
  kindId: (kindsOf(d).find(({ label }) => label === "Rozrywka") ?? kindsOf(d)[0])?.id ?? null,
  accountId: null,
  next: addDays(d.today, DAYS_TO_FIRST),
  remind: true,
  ...over,
});
export const subDraftOf = (sub: Subscription, d: MoneyData): SubDraft => ({
  edit: sub,
  amount: sub.price === null ? "" : formatAmount(sub.price, sub.price % 100 === 0 ? 0 : 2),
  name: sub.name,
  cycle: sub.cycle,
  kindId: sub.kind.id,
  // Also an archived one: it can come back
  accountId: d.accounts.find(({ id }) => id === sub.accountId)?.id ?? null,
  next: sub.next,
  remind: sub.remind,
});

export function readSub(draft: SubDraft, d: MoneyData): { account: string; effect: string; missing: string | null; input: SubInput } {
  const { edit, cycle, next } = draft;
  const money = (cents: number) => formatMoney(cents, d.currency);
  const cents = parseAmount(draft.amount.replace(/,$/, "")) ?? 0;
  const name = draft.name.trim();
  const now = subsTotals(d.subs.subs).monthly;
  const yearly = subsTotals(d.subs.subs.filter(({ rowId }) => rowId !== edit?.rowId)).yearly + (edit && !edit.active ? 0 : cents * (cycle === "year" ? 1 : 12));
  const after = money(Math.round(yearly / 12));
  return {
    account: accountName(d, draft.accountId),
    effect: cents === 0 ? `Teraz płacisz ${money(now)} miesięcznie` : `Razem ${after} miesięcznie${edit ? "" : `, teraz ${money(now)}`}`,
    missing: cents === 0 ? "Wpisz kwotę" : name === "" ? "Wpisz nazwę" : next === null ? "Wybierz datę" : null,
    input: { name, price: cents, cycle, next: next ?? "", kindId: draft.kindId, remind: draft.remind, accountId: draft.accountId },
  };
}
