// „Subskrypcje miesięcznie” na Dziś (NWToday): suma, przybliżony koszt roczny, pasek udziałów
// największych kategorii i baner z najbliższym odnowieniem (tylko do 7 dni). Dane: summarizeSubscriptions.
import Link from "next/link";
import { Clock } from "lucide-react";

import { Button } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { formatMoney } from "@/features/pages/fields";
import type { TodaySubscriptions } from "./subscriptions-summary";

const KOLORY = ["#18181b", "#6b9a78", "#a7c4ae", "#facc15"];

function dniDo(od: IsoDate, doo: string): number {
  const ms = (s: string) => {
    const [r, m, d] = s.split("-").map(Number);
    return Date.UTC(r, m - 1, d);
  };
  return Math.round((ms(doo) - ms(od)) / 86_400_000);
}

export function SubscriptionsCard({
  summary,
  today,
}: {
  summary: TodaySubscriptions | "empty";
  today: IsoDate;
}) {
  if (summary === "empty") {
    return (
      <section aria-labelledby="subskrypcje" className="min-w-0 rounded-lg border border-border bg-white">
        <div className="flex items-center justify-between gap-3 px-5 pt-4">
          <h2 id="subskrypcje" className="m-0 text-[15px] font-semibold">Subskrypcje miesięcznie</h2>
        </div>
        <div className="flex flex-col items-start gap-2.5 px-5 pt-3.5 pb-5">
          <b className="text-[26px] font-semibold tracking-[-0.02em] tabular-nums">0,00 zł</b>
          <p className="m-0 text-muted-foreground">Dodaj subskrypcje, a przypomnimy o odnowieniach.</p>
          <Button asChild variant="secondary">
            <Link href="/subskrypcje">Dodaj subskrypcję</Link>
          </Button>
        </div>
      </section>
    );
  }
  // Trzy największe kategorie, reszta w „pozostałe”
  const glowne = summary.byCategory.slice(0, 3);
  const reszta = summary.byCategory.slice(3).reduce((s, k) => s + k.amount, 0);
  const segmenty = reszta > 0 ? [...glowne, { name: "pozostałe", amount: reszta }] : glowne;
  const opis = segmenty.map((k) => `${k.name} ${formatMoney(k.amount)} zł`).join(", ");
  const dni = summary.next ? dniDo(today, summary.next.date) : null;
  const przypomnienie =
    summary.next && dni !== null && dni >= 0 && dni <= 7
      ? `${dni === 0 ? "Dziś" : dni === 1 ? "Jutro" : `Za ${dni} dni`} odnowienie: ${summary.next.title}${summary.next.amount !== null ? ` · ${formatMoney(summary.next.amount)} zł` : ""}`
      : null;

  return (
    <section aria-labelledby="subskrypcje" className="min-w-0 rounded-lg border border-border bg-white">
      <div className="flex items-center justify-between gap-3 px-5 pt-4">
        <h2 id="subskrypcje" className="m-0 text-[15px] font-semibold">Subskrypcje miesięcznie</h2>
        <Link href="/subskrypcje" className="text-sm text-[#52525b] no-underline hover:text-foreground hover:underline">
          Szczegóły
        </Link>
      </div>
      <div className="flex items-baseline gap-2 px-5 pt-3.5">
        <b className="text-[26px] font-semibold tracking-[-0.02em] tabular-nums">{`${formatMoney(summary.monthly)} zł`}</b>
        <span className="text-xs text-muted-foreground">{`≈ ${formatMoney(Math.round(summary.yearly)).replace(",00", "")} zł rocznie`}</span>
      </div>
      <div role="img" aria-label={opis} className="mx-5 mt-3.5 mb-1.5 flex h-2 gap-[3px]">
        {segmenty.map((k, i) => (
          <span key={k.name} className="rounded-sm" style={{ flex: k.amount, background: KOLORY[i] }} />
        ))}
      </div>
      {glowne.map((k, i) => (
        <div key={k.name} className="flex items-center justify-between px-5 py-[7px] text-sm">
          <span className="flex items-center gap-2 text-[#3f3f46]">
            <i className="size-2 rounded-sm" style={{ background: KOLORY[i] }} aria-hidden="true" />
            {k.name}
          </span>
          <b className="font-medium tabular-nums">{`${formatMoney(k.amount)} zł`}</b>
        </div>
      ))}
      <div className="px-5 pt-2.5 pb-[18px]">
        {przypomnienie && (
          <div className="flex items-center gap-2 rounded-lg bg-warning-soft px-3 py-2.5 text-[13px] text-warning-foreground">
            <Clock size={16} aria-hidden="true" />
            {przypomnienie}
          </div>
        )}
      </div>
    </section>
  );
}
