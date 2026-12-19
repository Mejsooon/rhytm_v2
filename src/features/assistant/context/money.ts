import { formatMoney, inMonth, monthStats, previousMonth, type MoneyData } from "@/features/money/model";
import { subsTotals } from "@/features/money/subscriptions";
import { plPlural } from "@/features/sport/model";
import { clean, day, percent, sourceContext, type Budget, type SourceContext } from "./facts";

// Only sums: names of transactions, accounts and subscriptions, income and balances stay out. Always the current month,
// because the limits are monthly.
export function moneyContext(d: MoneyData, { deep, maxChars }: Budget): SourceContext {
  const s = monthStats(d);
  const money = (cents: number) => formatMoney(cents, d.currency, cents % 100 ? 2 : 0);
  const before = previousMonth(d.month);
  const spentBefore = d.totals.filter((t) => t.month === before && t.kind === "expense").reduce((a, t) => a + t.total, 0);
  const difference = spentBefore - s.spent;
  const subs = subsTotals(d.subs.subs);
  const rows = s.byCategory.filter((c) => c.n > 0 || c.limit !== null).sort((a, b) => b.spent - a.spent);
  // Expenses without a category, or with a deleted one
  const uncategorized = s.spent - s.byCategory.reduce((a, c) => a + c.spent, 0);

  return sourceContext("money", { today: d.today, deep, maxChars }, plPlural(rows.length, "kategoria", "kategorie", "kategorii"), [
    `Wydane ${inMonth(d.month)} (${day(`${d.month}-01`)}–${day(d.today)}): ${money(s.spent)}.`,
    before < d.firstMonth
      ? `Brak zapisanych wydatków ${inMonth(before)}.`
      : `Wydane ${inMonth(before)} (cały miesiąc): ${money(spentBefore)}, ${difference === 0 ? "tyle samo co" : `o ${money(Math.abs(difference))} ${difference > 0 ? "więcej" : "mniej"} niż`} dotąd ${inMonth(d.month)}.`,
    ...(s.expected !== null && s.pace !== null
      ? [`W kategoriach z limitem i stałych płatnościach wydane ${money(s.paced)} z ${money(s.limitSum)}. Równe tempo na dziś to ${money(s.expected)}, czyli ${s.pace >= 0 ? `zapas ${money(s.pace)}` : `przekroczenie o ${money(-s.pace)}`}.`]
      : []),
    `Subskrypcje: ${plPlural(subs.active, "aktywna", "aktywne", "aktywnych")}, razem ${money(subs.monthly)} miesięcznie (roczne rozłożone na 12 miesięcy).`,
    ...rows.map(({ category, spent, limit, auto }) => {
      const part = spent > 0 && s.spent > 0 ? ` (${percent(spent, s.spent)}% wydatków)` : "";
      const limitText =
        limit === null
          ? ", bez limitu"
          : auto
            ? `, razem z odnowieniami do końca miesiąca ${money(limit)}`
            : `, limit ${money(limit)}, ${spent > limit ? `przekroczony o ${money(spent - limit)}` : `zostało ${money(limit - spent)}`}`;
      return `Kategoria „${clean(category.name)}”: ${money(spent)}${part}${limitText}.`;
    }),
    ...(uncategorized !== 0 ? [`Bez kategorii: ${money(uncategorized)}.`] : []),
  ]);
}
