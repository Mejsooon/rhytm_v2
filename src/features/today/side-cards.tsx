"use client";

// Karty boczne Dziś (CMToday / CMEmptyToday: .renew, „Wniosek tygodnia”, „Wskazówka”).
// Odnowienie z loadTodaySubscriptions, wniosek z weekInsight (insight-model.ts).
// shadcn Card, Badge (plakietka terminu), Button i Empty („Brak subskrypcji”).
import { useEffect, useId, useState } from "react";
import { motion } from "motion/react";
import Link from "next/link";
import { CreditCard } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { IsoDate } from "@/components/controls/calendar-math";
import { formatMoney } from "@/features/pages/fields";
import { cn } from "@/lib/utils";
import type { TodaySubscriptions } from "./subscriptions-summary";

// Card z wejściem przez motion (makieta CMToday: .rise .6s, opóźnienia kolejnych kart)
const RuchomaKarta = motion.create(Card);

const KARTA =
  "gap-0 rounded-[14px] border-[#ececef] bg-white py-0 shadow-[0_1px_2px_rgba(16,24,40,.04)]";
const H2 = "m-0 text-[15px] leading-5 font-semibold";
// .btn.s z makiety na przycisku shadcn
const BTN_S =
  "h-[30px] rounded-[8px] px-2.5 text-[13px] shadow-none has-[>svg]:px-2.5 hover:bg-[#f4f4f5] hover:text-[#18181b] text-[#18181b]";
const KLUCZ_UKRYTY = "rhytm:wniosek-ukryty";

export function RenewalCard({ summary, today }: { summary: TodaySubscriptions | "empty" | null; today: IsoDate }) {
  const id = useId();
  if (summary === null) return null;
  if (summary === "empty") {
    return (
      <RuchomaKarta role="region" aria-labelledby={id} className={cn(KARTA, "p-4")} data-wejscie="" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.16 }}>
        <CardHeader className="mb-2.5 gap-0 px-0">
          <CardTitle id={id} role="heading" aria-level={2} className={H2}>
            Odnowienia
          </CardTitle>
        </CardHeader>
        <Empty className="gap-1 rounded-none p-[8px_8px_4px] md:p-[8px_8px_4px]">
          <EmptyMedia
            variant="icon"
            aria-hidden="true"
            className="mb-0 size-10 rounded-[10px] bg-[#f4f4f5] text-[#52525b] [&_svg:not([class*='size-'])]:size-[18px]"
          >
            <CreditCard />
          </EmptyMedia>
          <EmptyTitle className="mt-1.5 text-[15px] font-semibold tracking-normal">Brak subskrypcji</EmptyTitle>
          <EmptyDescription className="text-[13px] leading-[18px] text-[#52525b]">
            Przypomnimy dzień przed odnowieniem.
          </EmptyDescription>
          <Button asChild variant="outline" size="sm" className={cn(BTN_S, "mt-1.5 border-[#e4e4e7] bg-white")}>
            <Link href="/subskrypcje">Dodaj subskrypcję</Link>
          </Button>
        </Empty>
      </RuchomaKarta>
    );
  }
  const next = summary.next;
  if (!next) return null;
  // Dni kalendarzowe między datami ISO (bez stref)
  const ms = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  const dni = Math.round((ms(next.date) - ms(today)) / 86_400_000);
  const plakietka = dni === 0 ? "dziś" : dni === 1 ? "jutro" : dni <= 7 ? `za ${dni} dni` : `${next.date.slice(8, 10)}.${next.date.slice(5, 7)}`;
  return (
    <RuchomaKarta className={cn(KARTA, "has-[a:hover]:border-[#d4d4d8]")} data-wejscie="" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.16 }}>
      <Link
        href="/subskrypcje"
        className="flex items-center gap-3 rounded-[13px] px-4 py-3.5 text-inherit no-underline hover:text-inherit"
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
        <Badge className={cn("h-6 gap-1.5 px-[9px] py-0", dni <= 1 ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#f4f4f5] text-[#52525b]")}>
          <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {plakietka}
        </Badge>
      </Link>
    </RuchomaKarta>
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
    <RuchomaKarta role="region" aria-labelledby={id} className={cn(KARTA, "p-4")} data-wejscie="" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}>
      <CardHeader className="mb-1.5 gap-0 px-0">
        <CardTitle id={id} role="heading" aria-level={2} className={H2}>
          Wniosek tygodnia
        </CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        <p className="m-0 text-[13px] leading-[18px] text-[#52525b]">{insight.text}</p>
        <div className="mt-3.5 flex flex-wrap gap-2">
          {blockId && (
            <Button variant="outline" size="sm" className={cn(BTN_S, "border-[#e4e4e7] bg-white")} onClick={() => onPropose(blockId)}>
              Zaproponuj termin
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className={BTN_S}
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
      </CardContent>
    </RuchomaKarta>
  );
}

export function TipCard() {
  const id = useId();
  return (
    <RuchomaKarta role="region" aria-labelledby={id} className={cn(KARTA, "p-4")} data-wejscie="" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}>
      <CardHeader className="mb-1.5 gap-0 px-0">
        <CardTitle id={id} role="heading" aria-level={2} className={H2}>
          Wskazówka
        </CardTitle>
      </CardHeader>
      <CardContent className="px-0 text-[13px] leading-[18px] text-[#52525b]">
        Wciśnij{" "}
        <kbd className="rounded-[4px] border border-[#e4e4e7] bg-[#fafafa] px-[5px] font-sans text-[11px] leading-4 text-[#71717a]">
          Ctrl ⇧ K
        </kbd>{" "}
        i wpisz np. „bieg 10 km jutro 7:00”. Rozpoznamy typ, dzień i godzinę.
      </CardContent>
    </RuchomaKarta>
  );
}
