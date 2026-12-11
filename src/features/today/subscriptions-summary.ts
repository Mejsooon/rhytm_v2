// „Subskrypcje miesięcznie” na Dziś: sumy, podział na kategorie i najbliższe odnowienie
// z tabeli modułu Subskrypcje (tylko aktywne, nieusunięte wiersze).
import {
  isRecurringValue,
  monthlyAmount,
  nextRenewal,
  normalizeValue,
  rowActive,
  rowCycle,
  yearlyAmount,
  type PageField,
} from "@/features/pages/fields";
import type { PageRow } from "@/features/pages/table-model";

export type TodaySubscriptions = {
  // liczba aktywnych subskrypcji (Ctrl K: „N aktywnych”)
  active: number;
  monthly: number;
  yearly: number;
  byCategory: { name: string; amount: number }[];
  next: { title: string; amount: number | null; date: string } | null;
};

// null = brak pola kwoty albo żadnej aktywnej subskrypcji (karta się nie pokazuje)
export function summarizeSubscriptions(
  fields: PageField[],
  rows: PageRow[],
  today: string,
): TodaySubscriptions | null {
  const kwota = fields.find((f) => f.type === "recurring");
  if (!kwota) return null;
  const odnowienie = fields.find((f) => f.type === "renewal");
  const kategoria = fields.find((f) => f.type === "select" && f.name === "Kategoria");
  const tytul = fields.find((f) => f.isTitle);

  let monthly = 0;
  let yearly = 0;
  let ileAktywnych = 0;
  const kategorie = new Map<string, number>();
  let next: TodaySubscriptions["next"] = null;

  for (const r of rows) {
    if (r.deletedAt !== null) continue;
    if (odnowienie && !rowActive(odnowienie, fields, r.values)) continue;
    const cena = normalizeValue(kwota, r.values[kwota.id]);
    if (!isRecurringValue(cena)) continue;
    ileAktywnych++;
    monthly += monthlyAmount(cena);
    yearly += yearlyAmount(cena);

    const opcja = kategoria
      ? kategoria.config.options?.find((o) => o.id === r.values[kategoria.id])
      : undefined;
    const nazwaKategorii = opcja?.label ?? "Inne";
    kategorie.set(nazwaKategorii, (kategorie.get(nazwaKategorii) ?? 0) + monthlyAmount(cena));

    if (odnowienie) {
      const d = normalizeValue(odnowienie, r.values[odnowienie.id]);
      if (typeof d === "string") {
        const data = nextRenewal(d, rowCycle(odnowienie, fields, r.values), today);
        if (next === null || data < next.date) {
          const nazwa = tytul ? normalizeValue(tytul, r.values[tytul.id]) : null;
          next = { title: typeof nazwa === "string" ? nazwa : "", amount: cena.amount, date: data };
        }
      }
    }
  }

  if (ileAktywnych === 0) return null;
  return {
    active: ileAktywnych,
    monthly,
    yearly,
    byCategory: [...kategorie.entries()]
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount),
    next,
  };
}
