"use client";

import { useState } from "react";

import { HeadingPanel, HeadingPanelButton } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { insightBars, MIN_NIGHTS, type SleepInsight } from "./insight";
import type { Habit } from "./model";
import { inText } from "./overview-model";
import { formatDuration } from "./text";

const BUTTON = "h-8 px-3 text-[13.5px]";
const nightsText = (n: number) => plPlural(n, "noc", "noce", "nocy");

export function InsightPanel({
  insight,
  goalMin,
  remindAt,
  clock,
  pending,
  onRemind,
}: {
  insight: SleepInsight;
  goalMin: number;
  // 30 minutes before bedtime
  remindAt: string;
  clock: "24" | "12";
  // The habit from the insight is planned today and still unchecked
  pending: boolean;
  onRemind: (habit: Habit) => void;
}) {
  if (insight.state !== "ready") {
    const reason =
      insight.state === "none"
        ? "Brak wyraźnego związku między nawykami a długością snu"
        : `Pojawi się po ${MIN_NIGHTS} nocach z wpisem snu${insight.nights > 0 ? `. Masz już ${insight.nights}` : ""}`;
    return (
      <HeadingPanel label="Wniosek" emptyReason={reason} title={<b>Wniosek</b>}>
        {null}
      </HeadingPanel>
    );
  }
  const { habit, nights, diffMin } = insight;
  const sentence = `W noce z odhaczonym „${habit.name}” śpisz średnio o ${inText(diffMin)} dłużej.${pending ? " Dziś jeszcze nieodhaczony." : ""}`;
  return (
    <HeadingPanel
      label="Wniosek"
      className="w-[400px]"
      title={
        <>
          <b>Wniosek</b> · {nightsText(nights)}
        </>
      }
      ask={{ detail: sentence }}
    >
      <InsightContent insight={insight} sentence={sentence} goalMin={goalMin} remindAt={remindAt} clock={clock} onRemind={onRemind} />
    </HeadingPanel>
  );
}

function InsightContent({
  insight,
  sentence,
  goalMin,
  remindAt,
  clock,
  onRemind,
}: Pick<Parameters<typeof InsightPanel>[0], "goalMin" | "remindAt" | "clock" | "onRemind"> & {
  insight: Extract<SleepInsight, { state: "ready" }>;
  sentence: string;
}) {
  const [isWhyOpen, setIsWhyOpen] = useState(false);
  const { habit, withMin, withoutMin, withN, withoutN } = insight;
  const widths = insightBars(goalMin, withMin, withoutMin);
  return (
    <div className="flex flex-col gap-3 px-5 pt-[18px] pb-5">
      {(
        [
          [`Z „${habit.name}”`, withMin, widths.with, "bg-[#3f7350]"],
          ["Bez tego nawyku", withoutMin, widths.without, "bg-[#c2410c]"],
        ] as const
      ).map(([label, min, width, color]) => (
        <div key={label} className="grid h-8 grid-cols-[120px_minmax(0,1fr)_60px] items-center gap-2 text-[13px] text-[#3f3f46]">
          <span className="truncate" title={label}>
            {label}
          </span>
          <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-[#e4ece6]">
            <i className={cn("block h-full rounded-full", color)} style={{ width: `${width}%` }} />
          </span>
          <b className="text-right font-mono text-[13px] font-medium whitespace-nowrap text-[#18181b] tabular-nums">{`${formatDuration(min)} h`}</b>
        </div>
      ))}
      <p className="m-0 text-sm leading-5 break-words text-[#3f3f46]">{sentence}</p>
      <div className="flex flex-wrap gap-1.5">
        {habit.remindAt !== remindAt && (
          <HeadingPanelButton className={cn(BUTTON, "shadow-none")} onClick={() => onRemind(habit)}>
            {`Przypomnij o ${formatClockTime(Number(remindAt.slice(0, 2)), Number(remindAt.slice(3, 5)), clock)}`}
          </HeadingPanelButton>
        )}
        <Button variant="ghost" aria-expanded={isWhyOpen} className={cn(BUTTON, "hover:bg-black/[.04]")} onClick={() => setIsWhyOpen(!isWhyOpen)}>
          Skąd to wiem?
        </Button>
      </div>
      {isWhyOpen && (
        <p className="m-0 border-t border-black/[.07] pt-3 text-sm leading-5 text-[#3f3f46]">
          {`${nightsText(withN + withoutN)} z ostatniego miesiąca: ${withN} z odhaczonym nawykiem (średnio ${formatDuration(withMin)} h) i ${withoutN} bez niego (${formatDuration(withoutMin)} h). Liczymy noce z wpisem snu, a nawyk liczy się, gdy był odhaczony tego wieczoru.`}
        </p>
      )}
    </div>
  );
}
