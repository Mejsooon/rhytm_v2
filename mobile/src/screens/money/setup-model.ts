import type { IsoDate } from "@/components/controls/calendar-math";
import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { type Account, type Category, formatAmount, limitOn, type MoneyData, parseAmount } from "@/features/money/model";

import { monthOf, signed } from "./model";

// The order and the names of the mockup, which differ from those of the web
const PALETTE = [
  ["#3f7350", "zielony"],
  ["#2643a8", "granatowy"],
  ["#0e7490", "morski"],
  ["#6366f1", "niebieski"],
  ["#7c3aed", "fioletowy"],
  ["#be185d", "malinowy"],
  ["#c2410c", "ceglany"],
  ["#b45309", "pomarańczowy"],
  ["#a16207", "złoty"],
  ["#4d7c0f", "oliwkowy"],
  ["#475569", "grafitowy"],
  ["#71717a", "szary"],
] as const;
const isTaken = (d: MoneyData, name: string, own: string | undefined, list: { id: string; name: string }[]) => list.some((one) => one.id !== own && one.name.trim().toLowerCase() === name.toLowerCase());

// `to`: where the transactions go when the category is being deleted; null: it is not
export type CategoryDraft = { edit: Category | null; name: string; color: string; limit: string; to: string | null };
export function categoryDraft(edit: Category | null, d: MoneyData): CategoryDraft {
  const limit = edit && limitOn(d.limits, edit.id, monthOf(d.today));
  return {
    edit,
    name: edit?.name ?? "",
    color: edit?.color ?? (PALETTE.find(([color]) => d.categories.every((category) => category.color !== color)) ?? PALETTE.at(-1)!)[0],
    limit: limit ? formatAmount(limit, limit % 100 === 0 ? 0 : 2) : "",
    to: null,
  };
}

const LOWEST_LIMIT = 1000;
export type ReadCategory = ReturnType<typeof readCategory>;
// `month`: the one on the screen
export function readCategory({ edit, name: typed, color, limit: text }: CategoryDraft, d: MoneyData, month: string) {
  const name = typed.trim();
  const system = edit?.system ?? null;
  const hasLimit = system !== "trip";
  const cents = parseAmount(text);
  const limit = !hasLimit || text.trim() === "" ? null : cents === null ? NaN : Math.round(cents / 100) * 100;
  const isWrong = limit !== null && !(limit >= LOWEST_LIMIT);
  const taken = isTaken(d, name, edit?.id, d.categories);
  const now = monthOf(d.today);
  return {
    hasLimit,
    placeholder: system === "fixed" ? "liczony z odnowień" : "bez limitu",
    isWrong,
    error: taken ? "Taka kategoria już jest." : isWrong ? `Podaj kwotę od 10 ${d.currency} albo zostaw puste.` : null,
    hint:
      system === "trip"
        ? "Tę kategorię zasilają wyjazdy. Każdy ma własny budżet."
        : system === "fixed"
          ? "Puste pole: limit liczy się sam z odnowień w miesiącu."
          : `${text.trim() === "" ? "Bez limitu zobaczysz tylko wydaną kwotę." : "Limit wchodzi do planu miesiąca i limitu dziennego."}${month < now ? ` Zmiana działa od ${MONTHS_GENITIVE[Number(now.slice(5)) - 1]}.` : ""}`,
    canSave: name !== "" && !taken && !isWrong,
    count: d.totals.filter(({ kind, categoryId }) => kind === "expense" && categoryId === edit?.id).reduce((sum, { n }) => sum + n, 0),
    colors: PALETTE.map(([value, word]) => {
      const isUsed = d.categories.some((category) => category.color === value && category.id !== edit?.id);
      return { value, isUsed, label: `Kolor ${word}${isUsed ? ", już używany" : ""}` };
    }),
    input: { ...(edit && { id: edit.id }), name, color, limit },
  };
}
export const moveTargets = (d: MoneyData, id: string) => d.categories.filter((category) => category.id !== id && category.system !== "fixed" && category.system !== "trip");
export const otherId = (d: MoneyData) => d.categories.find(({ system }) => system === "other")!.id;

export const ACCOUNT_KINDS: { value: Account["kind"]; label: string }[] = [
  { value: "own", label: "Osobiste" },
  { value: "card", label: "Karta" },
  { value: "cash", label: "Gotówka" },
  { value: "savings", label: "Oszczędności" },
];
export type AccountDraft = { edit: Account | null; name: string; kind: Account["kind"]; bank: string; balance: string; day: IsoDate; isDefault: boolean };
export const accountDraft = (edit: Account | null, d: MoneyData): AccountDraft => ({
  edit,
  name: edit?.name ?? "",
  kind: edit?.kind ?? "own",
  bank: edit?.bank ?? "",
  balance: edit === null || edit.balanceToday === null ? "" : formatAmount(edit.balanceToday),
  day: d.today,
  isDefault: edit?.id === d.defaultAccountId,
});

export type ReadAccount = ReturnType<typeof readAccount>;
export function readAccount({ edit, name: typed, kind, bank, balance: text, day, isDefault }: AccountDraft, d: MoneyData) {
  const name = typed.trim();
  const before = edit?.balanceToday ?? null;
  const isBlank = text.trim() === "";
  const balance = parseAmount(text);
  const isWrong = balance === null && (!isBlank || before !== null);
  const taken = isTaken(d, name, edit?.id, d.accounts);
  const difference = before !== null && balance !== null ? balance - before : 0;
  return {
    label: `${before === null ? "Saldo" : "Saldo dziś"}, ${d.currency}`,
    // The day of the first balance; later ones are corrections of today
    hasDay: before === null,
    isWrong,
    isBad: taken || isWrong,
    hint: taken
      ? "Masz już konto o tej nazwie."
      : isWrong
        ? "Wpisz kwotę, np. 1 250,50."
        : difference !== 0
          ? `Różnica ${signed(difference, d.currency)} zapisze się dziś jako korekta. Nie liczy się do wydatków.`
          : before !== null
            ? "Gdy w banku masz inną kwotę, wpisz ją tutaj. Zapiszemy korektę."
            : isBlank
              ? "Możesz pominąć saldo i ustawić je później."
              : "Od tego dnia saldo zmieniają transakcje, odnowienia i przelewy.",
    canSave: name !== "" && !taken && !isWrong,
    isOwnDefault: edit !== null && edit.id === d.defaultAccountId,
    canRemove: edit !== null && d.accounts.filter(({ archived }) => !archived).length > 1,
    difference: difference === 0 ? null : signed(difference, d.currency),
    input: {
      ...(edit && { id: edit.id }),
      name,
      kind,
      bank: bank.trim(),
      isDefault,
      // An unchanged balance stays out: a transaction added in the meantime would make a needless correction
      balance: before !== null && difference === 0 ? null : balance,
      startDate: before === null && balance !== null ? day : null,
    },
  };
}
