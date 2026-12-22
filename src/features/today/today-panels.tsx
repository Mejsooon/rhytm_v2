"use client";

// The blocks under the buttons beside the title of Today: the coming trip, "Wniosek" and "Odnowienia"
import { useState, type ReactNode } from "react";
import Link from "next/link";

import type { IsoDate } from "@/components/controls/calendar-math";
import { HEADING_PANEL_LINK, HeadingPanel, HeadingPanelButton } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatMoney } from "@/features/pages/fields";
import { formatClockTime } from "@/lib/time/timezones";
import { MIN_DONE_BLOCKS, startInsight, type StartInsight } from "./insight-model";
import type { TodayData } from "./load-today";
import { bestSlot, DAYS_ACCUSATIVE, type Busy } from "./slots-model";
import type { TodayBlock } from "./status-model";
import { TripSoonPanel } from "./trip-card";

const ROW = "grid grid-cols-[92px_minmax(0,1fr)_44px] items-center gap-2 font-mono text-[13px] text-[#52525b]";
const GREEN = "bg-[rgba(63,115,80,.2)] *:data-[slot=progress-indicator]:bg-[#3f7350]";
const ORANGE = "bg-[rgba(208,138,42,.2)] *:data-[slot=progress-indicator]:bg-[#d08a2a]";

export function TodayPanels({
  data,
  blocks,
  nowMin,
  busy,
  onMove,
}: {
  data: TodayData;
  blocks: TodayBlock[];
  nowMin: number;
  busy: Busy[];
  onMove: (block: TodayBlock, own: { date: IsoDate; startMin: number }) => void;
}) {
  const { trip, renewals } = data;
  return (
    <>
      {trip?.trip.mode === "soon" && <TripSoonPanel trip={trip} nowMin={nowMin} />}
      <InsightPanel data={data} blocks={blocks} nowMin={nowMin} busy={busy} onMove={onMove} />
      {renewals && <RenewalsPanel renewals={renewals} currency={data.profile.currency} />}
    </>
  );
}

function InsightPanel({ data, blocks, nowMin, busy, onMove }: Parameters<typeof TodayPanels>[0]) {
  const { today, trip } = data;
  const time = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, data.profile.clock);
  const insight = startInsight(blocks, today);
  const { best, evening } = insight;

  // Today's block after 18:00 goes to the first free start in the best span. Nothing is suggested during a trip
  const candidate = best && trip?.trip.mode !== "on" ? insight.candidate : null;
  const block = candidate && blocks.find((b) => b.blockId === candidate.blockId && b.origDate === candidate.origDate);
  // The slot the block leaves is free for it
  const others = busy.filter((o) => !(o.day === today && o.startMin === candidate?.startMin));
  const target = best && candidate && bestSlot({ best, durationMin: candidate.durationMin, busy: others, today, nowMin });
  const targetDay =
    target && (target.date === today ? "dziś" : target.date === addDays(today, 1) ? "jutro" : DAYS_ACCUSATIVE[weekdayOf(target.date) - 1]);

  const targetDayText =
    target && (target.date === today ? "Dziś" : target.date === addDays(today, 1) ? "Jutro" : `${weekdayOf(target.date) === 2 ? "We" : "W"} ${targetDay}`);

  return (
    <HeadingPanel
      label="Wniosek"
      emptyReason={
        insight.ready
          ? undefined
          : `Pojawi się po ${MIN_DONE_BLOCKS} zrobionych blokach, zwykle po ok. 2 tygodniach${insight.doneCount ? `. Masz już ${insight.doneCount}` : ""}`
      }
      title={
        <>
          <b>Wniosek</b> · 4 tyg.
        </>
      }
      side={<span className="kk-12">n = {insight.n}</span>}
      ask={{ detail: [best && `start ${best.from}–${best.to}: ${best.rate}%`, evening && `po 18:00: ${evening.rate}%`].filter(Boolean).join(", ") }}
    >
      <div className="flex flex-col gap-3 px-5 pt-[18px] pb-5">
        {best && (
          <div className={ROW}>
            <span>{`start ${best.from}–${best.to}`}</span>
            <Progress value={best.rate} aria-label={`Start ${best.from}–${best.to}: ${best.rate} procent`} className={GREEN} />
            <b className="text-right font-semibold text-[#18181b]">{best.rate}%</b>
          </div>
        )}
        {evening && (
          <div className={ROW}>
            <span>po 18:00</span>
            <Progress value={evening.rate} aria-label={`Po 18:00: ${evening.rate} procent`} className={ORANGE} />
            <b className="text-right font-semibold text-[#b54708]">{evening.rate}%</b>
          </div>
        )}
        {candidate && (
          <p className="m-0 leading-5 text-[#3f3f46]">
            {`„${candidate.title}” stoi dziś na ${time(candidate.startMin)}${evening ? `, a o tej porze kończysz ${evening.rate}% bloków` : ""}.`}
            {target && ` ${targetDayText} ${time(target.startMin)}–${time(target.startMin + candidate.durationMin)} jest wolne.`}
          </p>
        )}
        <InsightActions insight={insight}>
          {block && target && (
            <HeadingPanelButton size="sm" className="h-8 px-3 shadow-none" onClick={() => onMove(block, target)}>
              {`Przenieś na ${targetDay}, ${time(target.startMin)}`}
            </HeadingPanelButton>
          )}
        </InsightActions>
      </div>
    </HeadingPanel>
  );
}

// Inside the block, so the explanation is closed again when the block opens the next time
function InsightActions({ insight: { n, best, evening }, children }: { insight: StartInsight; children: ReactNode }) {
  const [isExplained, setIsExplained] = useState(false);
  return (
    <>
      <div className="flex items-center gap-1.5">
        {children}
        <Button variant="ghost" size="sm" className="h-8 px-3" aria-expanded={isExplained} onClick={() => setIsExplained(!isExplained)}>
          Skąd to wiem?
        </Button>
      </div>
      {isExplained && (
        <p className="m-0 border-t border-black/[.07] pt-3 leading-5 text-[#3f3f46]">
          {`Bloki z 4 tygodni: ${n}. `}
          {best && `Start ${best.from}–${best.to}: zrobione ${best.done} z ${best.n}${evening ? ", " : ". "}`}
          {evening && `${best ? "po" : "Po"} 18:00: ${evening.done} z ${evening.n}. `}
          Liczą się bloki zrobione i niezrobione, a pora to start bloku.
        </p>
      )}
    </>
  );
}

const RENEWALS_HREF = "/pieniadze/subskrypcje";
const dayName = (days: number | null) => (days === 0 ? "dziś" : "jutro");

function RenewalsPanel({ renewals: { due, hasAny }, currency }: { renewals: NonNullable<TodayData["renewals"]>; currency: string }) {
  return (
    <HeadingPanel
      label="Odnowienia"
      count={due.length}
      emptyReason={due.length ? undefined : hasAny ? "Brak odnowień z przypomnieniem dziś i jutro" : "Pojawią się, gdy dodasz subskrypcje w Pieniądzach"}
      title={
        <>
          <b>Odnowienia</b> · {[...new Set(due.map((s) => dayName(s.days)))].join(" i ")}
        </>
      }
      side={
        <Link href={RENEWALS_HREF} className={HEADING_PANEL_LINK}>
          Wszystkie →
        </Link>
      }
      ask={{ detail: due.map((s) => `${s.name} ${dayName(s.days)}`).join(", "), module: "money" }}
    >
      {due.map((s) => (
        <Link
          key={s.rowId}
          href={RENEWALS_HREF}
          className="flex items-center justify-between gap-4 border-t border-black/[.07] px-5 py-4 text-[#18181b] no-underline first-of-type:border-t-0 hover:bg-[#fafafa] hover:text-[#18181b]"
        >
          <span className="min-w-0">
            <b className="block truncate font-medium">{s.name}</b>
            <small className="block text-[13px] leading-[18px] text-muted-foreground">
              {`${dayName(s.days)}, ${WEEKDAYS_SHORT[weekdayOf(s.next!)]}. ${s.next!.slice(8)}.${s.next!.slice(5, 7)} · ${s.cycle === "year" ? "co rok" : "co miesiąc"}`}
            </small>
          </span>
          <span className="flex-none font-mono text-base font-semibold tabular-nums">{`${formatMoney((s.price ?? 0) / 100)} ${currency}`}</span>
        </Link>
      ))}
    </HeadingPanel>
  );
}
