"use client";

import { useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { bedtimeOffset, sleepStats, sleepSummary, sleepTimeBars, sleepWindow, type HabitRange, type SleepLog } from "./sleep";
import { formatDuration, goalLabel, shortDate } from "./text";

export function SleepPanel({
  logs,
  today,
  range,
  goalMin,
  bedtime,
  clock,
  onNight,
}: {
  logs: SleepLog[];
  today: IsoDate;
  range: HabitRange;
  goalMin: number;
  bedtime: string;
  clock: "24" | "12";
  onNight: (date: IsoDate) => void;
}) {
  const [view, setView] = useState<"dur" | "time">("dur");
  const [hovered, setHovered] = useState<IsoDate | null>(null);

  // Minutes from noon → a time on the clock
  const timeText = (sinceNoon: number) => {
    const min = (sinceNoon + 720) % 1440;
    return formatClockTime(Math.floor(min / 60), min % 60, clock);
  };
  // `sleep` = null: a night without an entry
  const bars = sleepTimeBars(logs, today, range);
  const nightBars = bars.map(({ date, startMin, minutes }) => ({
    date,
    sleep:
      startMin === null || minutes === null
        ? null
        : { start: startMin, min: minutes, duration: `${formatDuration(minutes)} h snu`, timeRange: `${timeText(startMin)} – ${timeText(startMin + minutes)}` },
  }));
  const { avg, metGoal, nights, regularity, avgSleptAt } = sleepSummary(logs, today, range, goalMin);
  const previous = sleepStats(logs, addDays(today, -range), range, goalMin).avg;
  const diff = avg === null || previous === null ? 0 : avg - previous;

  // The full height is 10 h or the longest night
  const peak = Math.max(600, goalMin, ...nightBars.map((n) => n.sleep?.min ?? 0));
  const plan = bedtimeOffset(bedtime);
  const { from: top, to: bottom } = sleepWindow(bedtime, bars);
  const percentOf = (min: number) => `${((min / (bottom - top)) * 100).toFixed(2)}%`;

  const CHANGE = diff > 0 ? "bg-[#ecf5ee] text-[#2f5239]" : "bg-[#fdecec] text-[#b42318]";
  const YELLOW = "bg-[#fdf6dc] text-[#7a5a06]";
  const numbers = [
    { k: "Średnio", v: avg === null ? "—" : `${formatDuration(avg)} h`, d: diff !== 0 && `${diff > 0 ? "+" : "−"}${Math.abs(diff)} min`, className: CHANGE },
    // Regularity of a single night says nothing
    { k: "Zasypianie", v: avgSleptAt === null ? "—" : timeText(avgSleptAt + 720), d: nights > 1 && `±${regularity} min`, className: YELLOW },
    { k: `Cel ${goalLabel(goalMin)}`, v: nights === 0 ? "—" : `${metGoal}/${nights}`, d: nights > 0 && "nocy", className: YELLOW },
  ];
  const index = nightBars.findIndex((n) => n.date === hovered);
  const tooltip = nightBars.at(index);

  return (
    <section aria-labelledby="sen-t" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="sen-t" className="kk whitespace-nowrap">
          {`:: 07 · `}
          <b>Sen</b>
          {` · ${range} n.`}
        </span>
        <ToggleGroup type="single" aria-label="Widok snu" value={view} onValueChange={(v) => v && setView(v as "dur" | "time")} className={SEG}>
          <ToggleGroupItem value="dur" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
            Długość
          </ToggleGroupItem>
          <ToggleGroupItem value="time" className={cn(SEG_ITEM, "h-7 px-2.5 text-[13px]")}>
            Pora
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="mx-6 mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-[12px] border border-[#f0f0f2] bg-[#f0f0f2]">
        {numbers.map((x) => (
          <div key={x.k} className="flex min-w-0 flex-col gap-0.5 bg-[#fafafa] px-2.5 py-2">
            <span className="truncate text-xs leading-4 text-[#52525b]">{x.k}</span>
            <b className={cn("font-mono font-semibold whitespace-nowrap tabular-nums", clock === "12" ? "text-[13px]/5" : "text-base/5")}>{x.v}</b>
            {x.d && (
              <span className={cn("inline-flex h-[18px] items-center self-start rounded-md px-1.5 text-[11px] font-medium whitespace-nowrap", x.className)}>{x.d}</span>
            )}
          </div>
        ))}
      </div>
      <div className="relative mx-6 mt-4 h-[150px]" onMouseLeave={() => setHovered(null)}>
        <span
          className="pointer-events-none absolute inset-x-0 z-1 border-t-[1.5px] border-dashed border-[#a1a1aa]"
          style={view === "dur" ? { bottom: `${(goalMin / peak) * 100}%` } : { top: percentOf(plan - top) }}
        >
          <em className="absolute -top-[18px] right-0 bg-white px-1 text-xs leading-4 text-muted-foreground not-italic">
            {view === "dur" ? `cel ${goalLabel(goalMin)}` : `plan: zasypiam ${timeText(plan)}`}
          </em>
        </span>
        {/* The key replays the bar entrance after a change of view or range */}
        <div
          key={`${view}-${range}`}
          className={cn("absolute inset-0 grid", range === 30 ? "gap-0.5" : "gap-1")}
          style={{ gridTemplateColumns: `repeat(${range}, minmax(0, 1fr))` }}
        >
          {nightBars.map(({ date, sleep }, i) => (
            <button
              key={date}
              type="button"
              aria-label={`Noc na ${shortDate(date)}: ${sleep ? `${sleep.duration}, ${sleep.timeRange}` : "brak wpisu"}`}
              onClick={() => onNight(date)}
              onMouseEnter={() => setHovered(date)}
              // After closing the dialog with the mouse the focus returns to the bar, but the tooltip does not
              onFocus={(e) => e.currentTarget.matches(":focus-visible") && setHovered(date)}
              onBlur={() => setHovered(null)}
              className="relative h-full cursor-pointer rounded-[3px] border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3f7350]"
            >
              <i
                className={cn(
                  "absolute inset-x-0 block origin-bottom rounded-t-[3px] transition-colors duration-150 motion-reduce:[animation:none]!",
                  view === "dur" ? "[animation:rh-grow_.8s_cubic-bezier(.16,1,.3,1)_both]" : "animate-in duration-[800ms] fade-in-0 fill-mode-both",
                  !sleep
                    ? hovered === date
                      ? "bg-[#d4d4d8]"
                      : "bg-[#f0f0f2]"
                    : hovered === date
                      ? "bg-[#2f5239]"
                      : date === today
                        ? "bg-[#3f7350]"
                        : view === "dur" && sleep.min < goalMin - 30
                          ? "bg-[#e2c98a]"
                          : "bg-[#93bb9e]",
                )}
                style={{
                  animationDelay: `${150 + i * 30}ms`,
                  ...(!sleep
                    ? { bottom: 0, height: "10%" }
                    : view === "dur"
                      ? { bottom: 0, height: `${(sleep.min / peak) * 100}%` }
                      : { top: percentOf(sleep.start - top), height: percentOf(sleep.min) }),
                }}
              />
            </button>
          ))}
        </div>
        {index >= 0 && tooltip && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 z-3 w-[190px] -translate-x-1/2 rounded-[10px] border border-[#ececef] bg-white px-3 py-2.5 text-xs leading-5 text-[#3f3f46] shadow-[0_10px_30px_rgba(16,24,40,.16)]"
            style={{ left: `clamp(95px, ${((index + 0.5) / range) * 100}%, calc(100% - 95px))` }}
          >
            <b className="mb-1.5 block font-mono text-[13px] font-semibold text-[#18181b]">{`Noc na ${shortDate(tooltip.date)}`}</b>
            {tooltip.sleep ? (
              <>
                <span className="flex items-center gap-2">
                  <i className="size-2 rounded-[2px] bg-[#3f7350]" />
                  {tooltip.sleep.duration}
                </span>
                <span className="block font-mono text-[#52525b] tabular-nums">{tooltip.sleep.timeRange}</span>
              </>
            ) : (
              "Brak wpisu. Kliknij, żeby zapisać sen."
            )}
          </div>
        )}
      </div>
      <div aria-hidden="true" className="flex justify-between px-6 pt-1.5 pb-2 font-mono text-[11px] leading-4 text-[#52525b] tabular-nums">
        <span>{shortDate(nightBars[0].date)}</span>
        <span>{shortDate(today)}</span>
      </div>
      <p className="m-0 px-6 pt-2 pb-4 text-xs leading-4 text-[#52525b]">
        {nights === 0
          ? "Brak wpisów w tym okresie. Kliknij słupek, żeby zapisać noc."
          : view === "dur"
            ? `Żółte słupki: noce krótsze niż ${((goalMin - 30) / 60).toLocaleString("pl-PL", { maximumFractionDigits: 2 })} h.${nightBars.at(-1)?.sleep ? " Ciemny: ostatnia noc." : ""}`
            : `Słupek pokazuje, od której do której spałeś (${timeText(top).replace(/^0/, "")} u góry, ${timeText(bottom).replace(/^0/, "")} na dole).`}
      </p>
    </section>
  );
}
