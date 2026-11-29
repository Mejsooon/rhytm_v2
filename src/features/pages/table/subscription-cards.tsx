import Link from "next/link";

import { Card } from "@/components/controls";
import { formatMoney, isRecurringValue, normalizeValue, rowActive, type PageField } from "../fields";
import { computeCard, type PageRow } from "../table-model";

type Karta = { label: string; value: string; sub: string; href?: string };

const odmiana = (n: number) => {
  const d = n % 10;
  const s = n % 100;
  return n === 1 ? "aktywna" : d >= 2 && d <= 4 && (s < 12 || s > 14) ? "aktywne" : "aktywnych";
};

// 4 stałe karty modułu Subskrypcje (S2Table / CMSubs): zdefiniowane w kodzie, liczone ze wszystkich wierszy
// (filtry i szukanie ich nie zmieniają); sumy i najbliższe odnowienie biorą tylko aktywne.
export function subscriptionCards(fields: PageField[], rows: PageRow[], today: string, phone = false): Karta[] {
  const zywe = rows.filter((r) => r.deletedAt === null);
  const kwota = fields.find((f) => f.type === "recurring");
  const odnowienie = fields.find((f) => f.type === "renewal");
  const aktywne = zywe.filter((r) => (odnowienie ? rowActive(odnowienie, fields, r.values) : true)).length;
  const suma = (aggregation: "sum_month" | "sum_year") =>
    kwota
      ? `${computeCard({ label: "", field_id: kwota.id, aggregation }, fields, rows, today).value} zł`
      : "—";

  const nastepne = odnowienie
    ? computeCard({ label: "", field_id: odnowienie.id, aggregation: "next_renewal" }, fields, rows, today)
    : null;
  const wiersz = zywe.find((r) => r.id === nastepne?.rowId);
  const cena = kwota && wiersz ? normalizeValue(kwota, wiersz.values[kwota.id]) : null;
  const d = nastepne?.date;
  const podpisOdnowienia = d
    ? [
        phone ? null : `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`,
        nastepne.sub,
        isRecurringValue(cena) ? `${formatMoney(cena.amount)} zł` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "brak";

  return [
    {
      label: phone ? "Miesięcznie" : "Miesięcznie łącznie",
      value: suma("sum_month"),
      sub: `${aktywne} ${odmiana(aktywne)}`,
    },
    {
      label: phone ? "Rocznie" : "Rocznie łącznie",
      value: suma("sum_year"),
      sub: phone ? "miesięczne × 12" : "roczne liczone jako 1/12 na miesiąc",
    },
    {
      label: "Najbliższe odnowienie",
      value: d ? nastepne.value : "—",
      sub: podpisOdnowienia,
      href: d ? `/kalendarz?widok=tydzien&data=${d}` : undefined,
    },
    {
      label: "Aktywne",
      value: String(aktywne),
      sub: phone ? `z ${zywe.length} w tabeli` : `z ${zywe.length} subskrypcji w tabeli`,
    },
  ];
}

// Web: rząd 4 równych kolumn; telefon: siatka 2×2. Każdy tekst w jednej linii z wielokropkiem.
export function SubscriptionCards({
  fields,
  rows,
  today,
  phone = false,
}: {
  fields: PageField[];
  rows: PageRow[];
  today: string;
  phone?: boolean;
}) {
  return (
    <div data-testid="karty-subskrypcji" className={phone ? "grid grid-cols-2 gap-3" : "grid grid-cols-4 gap-3"}>
      {subscriptionCards(fields, rows, today, phone).map((k) => (
        <Card key={k.label} data-testid="karta" className={phone ? "min-w-0 px-4 py-3.5" : "min-w-0 px-[18px] py-4"}>
          <div className="truncate text-xs font-medium text-muted-foreground">{k.label}</div>
          <div
            className={
              phone
                ? "mt-1.5 truncate text-xl font-semibold tracking-[-0.02em] tabular-nums"
                : "mt-2 truncate text-[26px] font-semibold tracking-[-0.02em] tabular-nums"
            }
          >
            {k.href ? (
              <Link href={k.href} className="rounded-sm text-inherit no-underline outline-none focus-visible:shadow-focus">
                {k.value}
              </Link>
            ) : (
              k.value
            )}
          </div>
          <div className="mt-0.5 truncate text-xs text-muted-foreground tabular-nums">{k.sub}</div>
        </Card>
      ))}
    </div>
  );
}
