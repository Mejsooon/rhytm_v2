"use client";

// Karty boczne Dziś (CMToday / CMEmptyToday: .renew, „Wniosek tygodnia”, „Wskazówka”).
// Odnowienie z loadTodaySubscriptions, wniosek z weekInsight (insight-model.ts).
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { CreditCard } from "lucide-react";

import { Button } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { formatMoney } from "@/features/pages/fields";
import { cn } from "@/lib/utils";
import type { TodaySubscriptions } from "./subscriptions-summary";

const KARTA =
  "rounded-[14px] border border-[#ececef] bg-white shadow-[0_1px_2px_rgba(16,24,40,.04)] motion-safe:animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const H2 = "m-0 text-[15px] font-semibold";
const KLUCZ_UKRYTY = "rhytm:wniosek-ukryty";

export function RenewalCard({ summary, today }: { summary: TodaySubscriptions | "empty" | null; today: IsoDate }) {
  const id = useId();
  if (summary === null) return null;
  if (summary === "empty") {
    return (
      <section aria-labelledby={id} className={cn(KARTA, "p-4")} style={{ animationDelay: "160ms" }}>
        <h2 id={id} className={cn(H2, "mb-2.5")}>
          Odnowienia
        </h2>
        <div className="flex flex-col items-center gap-1 px-2 pt-2 pb-1 text-center">
          <span aria-hidden="true" className="grid size-10 place-items-center rounded-[10px] bg-[#f4f4f5] text-[#52525b]">
            <CreditCard size={18} />
          </span>
          <b className="mt-1.5 text-[15px] font-semibold">Brak subskrypcji</b>
          <span className="text-[13px] leading-[18px] text-[#52525b]">Przypomnimy dzień przed odnowieniem.</span>
          <Button asChild size="sm" className="mt-1.5 h-[30px] rounded-[8px] px-2.5 text-[13px]">
            <Link href="/subskrypcje">Dodaj subskrypcję</Link>
          </Button>
        </div>
      </section>
    );
  }
  const next = summary.next;
  if (!next) return null;
  // Dni kalendarzowe między datami ISO (bez stref)
  const ms = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  const dni = Math.round((ms(next.date) - ms(today)) / 86_400_000);
  const plakietka = dni === 0 ? "dziś" : dni === 1 ? "jutro" : dni <= 7 ? `za ${dni} dni` : `${next.date.slice(8, 10)}.${next.date.slice(5, 7)}`;
  return (
    <Link
      href="/subskrypcje"
      className={cn(KARTA, "flex items-center gap-3 px-4 py-3.5 text-inherit no-underline hover:border-[#d4d4d8] hover:text-inherit")}
      style={{ animationDelay: "160ms" }}
    >
      <span aria-hidden="true" className="grid size-[30px] flex-none place-items-center rounded-[8px] bg-[#f4f4f5] text-[#3f3f46]">
        <CreditCard size={15} />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block font-medium">{`${dni === 0 ? "Dziś" : dni === 1 ? "Jutro" : "Najbliższe"} odnowienie: ${next.title}`}</b>
        <span className="text-xs leading-4 text-[#52525b] tabular-nums">
          {next.amount !== null ? `${formatMoney(next.amount)} zł · Subskrypcje` : "Subskrypcje"}
        </span>
      </span>
      <span
        className={cn(
          "inline-flex h-6 items-center gap-1.5 rounded-full px-[9px] text-xs font-medium whitespace-nowrap",
          dni <= 1 ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#f4f4f5] text-[#52525b]",
        )}
      >
        <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />
        {plakietka}
      </span>
    </Link>
  );
}

export function InsightCard({
  insight,
  weekStartDate,
  onPropose,
}: {
  insight: { text: string; blockId: string | null } | null;
  weekStartDate: IsoDate;
  onPropose: (blockId: string) => void;
}) {
  const id = useId();
  // Serwer nie zna localStorage: do odczytu po montażu karta jest ukryta
  const [ukrytyDo, setUkrytyDo] = useState<string | null>(weekStartDate);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- odczyt zewnętrznego magazynu po montażu
      setUkrytyDo(localStorage.getItem(KLUCZ_UKRYTY));
    } catch {
      setUkrytyDo(null);
    }
  }, []);

  if (!insight || ukrytyDo === weekStartDate) return null;
  const blockId = insight.blockId;
  return (
    <section aria-labelledby={id} className={cn(KARTA, "p-4")} style={{ animationDelay: "200ms" }}>
      <h2 id={id} className={cn(H2, "mb-1.5")}>
        Wniosek tygodnia
      </h2>
      <p className="m-0 text-[13px] leading-[18px] text-[#52525b]">{insight.text}</p>
      <div className="mt-3.5 flex flex-wrap gap-2">
        {blockId && (
          <Button size="sm" className="h-[30px] rounded-[8px] px-2.5 text-[13px]" onClick={() => onPropose(blockId)}>
            Zaproponuj termin
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="h-[30px] rounded-[8px] px-2.5 text-[13px]"
          onClick={() => {
            setUkrytyDo(weekStartDate);
            try {
              localStorage.setItem(KLUCZ_UKRYTY, weekStartDate);
            } catch {
              // Bez magazynu karta znika tylko do przeładowania
            }
          }}
        >
          Ukryj
        </Button>
      </div>
    </section>
  );
}

export function TipCard() {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn(KARTA, "p-4")} style={{ animationDelay: "200ms" }}>
      <h2 id={id} className={cn(H2, "mb-1.5")}>
        Wskazówka
      </h2>
      <p className="m-0 text-[13px] leading-[18px] text-[#52525b]">
        Wciśnij{" "}
        <kbd className="rounded-[4px] border border-[#e4e4e7] bg-[#fafafa] px-[5px] font-sans text-[11px] leading-4 text-[#71717a]">
          Ctrl ⇧ K
        </kbd>{" "}
        i wpisz np. „bieg 10 km jutro 7:00”. Rozpoznamy typ, dzień i godzinę.
      </p>
    </section>
  );
}
