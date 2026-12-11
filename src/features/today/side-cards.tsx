"use client";

// Prawa kolumna Dziś (CMTodayFlow / CMEmptyToday; spec makiety §6): „05 · Wniosek” (najlepsza pora startu
// kontra bloki po 18:00, z „Skąd to wiem?”), karta odnowienia subskrypcji i „Wskazówka” nowego konta.
import Link from "next/link";
import { Popover as PopoverPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatMoney } from "@/features/pages/fields";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import type { StartInsight } from "./insight-model";
import type { TodaySubscriptions } from "./subscriptions-summary";

const KARTA = "min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const NAGLOWEK = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const WIERSZ = "grid grid-cols-[84px_minmax(0,1fr)_40px] items-center gap-2 font-mono text-[11px] text-[#52525b]";
const ZIELONY = "bg-[rgba(63,115,80,.2)] *:data-[slot=progress-indicator]:bg-[#3f7350]";
const POMARANCZ = "bg-[rgba(208,138,42,.2)] *:data-[slot=progress-indicator]:bg-[#d08a2a]";

export function InsightCard({
  insight,
  num = "05",
  clock,
  // Termin dla przycisku „Przenieś…” (dziś albo jutro o początku najlepszego okna); null = bez przycisku
  target,
  onMove,
}: {
  insight: StartInsight;
  num?: string;
  clock: "24" | "12";
  target: { date: IsoDate; startMin: number; label: string; free: boolean } | null;
  onMove: () => void;
}) {
  const { best, evening, candidate } = insight;
  const godz = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  const jak = (
    <Popover>
      <PopoverPrimitive.Trigger asChild>
        <Button variant="ghost" size="sm" aria-haspopup="dialog" className="h-8 px-3">
          {insight.ready ? "Skąd to wiem?" : "Jak to liczymy?"}
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverContent align="end" aria-label="Skąd ten wniosek" className="flex w-72 flex-col gap-0.5 text-[13px] leading-[19px] text-[#52525b]">
        <b className="text-[#18181b]">{`${insight.n} bloków · 4 tygodnie`}</b>
        {best && <span>{`start ${best.from}–${best.to}: ${best.done}/${best.n} zrobione`}</span>}
        {evening && <span>{`po 18:00: ${evening.done}/${evening.n} zrobione`}</span>}
        <span>liczą się bloki zrobione i niezrobione; pora = start bloku</span>
      </PopoverContent>
    </Popover>
  );

  if (!insight.ready) {
    return (
      <section aria-labelledby="wn-t" className={KARTA}>
        <div className={NAGLOWEK}>
          <span className="kk whitespace-nowrap" id="wn-t">
            :: {num} · <b>Wniosek</b> · zbieramy dane
          </span>
          <span className="kk">n = {insight.doneCount}</span>
        </div>
        <div className="flex flex-col gap-2.5 px-6 py-4">
          <div className={WIERSZ}>
            <span>bloki</span>
            <Progress value={(100 * Math.min(20, insight.doneCount)) / 20} aria-label="Zrobione bloki" className={ZIELONY} />
            <b className="text-right font-semibold text-[#18181b]">{insight.doneCount}/20</b>
          </div>
          <p className="m-0 text-[13px] text-[#71717a]">
            Po 20 zrobionych blokach (zwykle ok. 2 tygodni) pokażemy, o jakiej porze kończysz je najczęściej i co warto
            przesunąć.
          </p>
          <div>{jak}</div>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="wn-t" className={KARTA}>
      <div className={NAGLOWEK}>
        <span className="kk whitespace-nowrap" id="wn-t">
          :: {num} · <b>Wniosek</b> · 4 tyg.
        </span>
        <span className="kk">n = {insight.n}</span>
      </div>
      <div className="flex flex-col gap-2.5 px-6 py-4">
        {best && (
          <div className={WIERSZ}>
            <span>{`start ${best.from}–${best.to}`}</span>
            <Progress value={best.rate} aria-label={`Start ${best.from}–${best.to}: ${best.rate} procent`} className={ZIELONY} />
            <b className="text-right font-semibold text-[#18181b]">{best.rate}%</b>
          </div>
        )}
        {evening && (
          <div className={WIERSZ}>
            <span>po 18:00</span>
            <Progress value={evening.rate} aria-label={`Po 18:00: ${evening.rate} procent`} className={POMARANCZ} />
            <b className="text-right font-semibold text-[#d0682a]">{evening.rate}%</b>
          </div>
        )}
        <div className="flex items-center gap-1.5">
          {target && candidate && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button size="sm" className="h-8 px-3 shadow-none" onClick={onMove}>
                    {`Przenieś na ${target.label}`}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" align="start" className="flex max-w-65 flex-col gap-0.5 text-xs leading-4">
                  <b className="font-mono text-[10.5px] font-medium tracking-[.06em] text-[#a1a1aa] uppercase">Sugestia</b>
                  {`„${candidate.title}” stoi dziś na ${godz(candidate.startMin)}${evening ? ` — w porze, w której kończysz ${evening.rate}% bloków` : ""}.`}
                  {target.free && ` ${target.label.charAt(0).toUpperCase() + target.label.slice(1)}–${godz(target.startMin + candidate.durationMin)} jest wolne.`}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          {jak}
        </div>
      </div>
    </section>
  );
}

// Karta-link odnowienia subskrypcji (.rn); bez najbliższego odnowienia nic
export function RenewalCard({ summary, today }: { summary: TodaySubscriptions | "empty" | null; today: IsoDate }) {
  const next = summary && summary !== "empty" ? summary.next : null;
  if (!next) return null;
  // Dni kalendarzowe między datami ISO (bez stref)
  const ms = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  const dni = Math.round((ms(next.date) - ms(today)) / 86_400_000);
  const kiedy = dni === 0 ? "Dziś" : dni === 1 ? "Jutro" : dni <= 7 ? `Za ${dni} dni` : `${next.date.slice(8, 10)}.${next.date.slice(5, 7)}`;
  return (
    <Link
      href="/subskrypcje"
      className={cn(KARTA, "flex items-center justify-between gap-2 px-4 py-3 text-[13px] text-inherit no-underline hover:border-black/[.14] hover:text-inherit")}
    >
      <span>
        <span className="kk">{kiedy} · odnowienie</span>
        <br />
        <b className="font-medium">{next.title}</b>
      </span>
      {next.amount !== null && <span className="font-mono text-[15px] font-semibold tabular-nums">{formatMoney(next.amount)} zł</span>}
    </Link>
  );
}

export function TipCard() {
  return (
    <div role="note" aria-label="Wskazówka" className={cn(KARTA, "block px-6 py-4")}>
      <span className="kk">Wskazówka</span>
      <p className="m-0 mt-1.5 text-[13px]">
        Wciśnij{" "}
        <kbd className="rounded-[4px] border border-black/10 bg-white px-1 font-mono text-[10.5px] text-[#52525b]">Ctrl ⇧ K</kbd> i
        wpisz np. „bieg 10 km jutro 7:00”. Rozpoznamy typ, dzień i godzinę.
      </p>
    </div>
  );
}
