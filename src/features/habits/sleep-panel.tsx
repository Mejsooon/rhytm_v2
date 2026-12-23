"use client";

import { useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { SECTION_LOW_HEADING, SectionCard } from "@/components/section-card";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { plPlural } from "@/features/sport/model";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { TAG_LABELS } from "./schemas";
import {
  bedtimeOffset,
  nightDates,
  nightLog,
  sleepMinutes,
  sleepStats,
  sleepSummary,
  sleepTimeBars,
  sleepWindow,
  type HabitRange,
  type SleepLog,
} from "./sleep";
import { FEELINGS } from "./sleep-dialog";
import { formatDuration, goalLabel, shortDate } from "./text";

const RANGES: HabitRange[] = [7, 14, 30];
const SWITCH = cn(SEG_ITEM, "h-7 px-2.5 text-[13px]");
const GOOD = "bg-[#ecf5ee] text-[#2f5239]";
const GRAY = "bg-[#f4f4f5] text-[#52525b]";

// The left part of the section: the entry with today's wake-up date
function LastNight({
  log,
  today,
  bedtime,
  clock,
  onEdit,
  onNew,
}: {
  log: SleepLog | null;
  today: IsoDate;
  bedtime: string;
  clock: "24" | "12";
  onEdit: () => void;
  onNew: () => void;
}) {
  const minutes = log ? sleepMinutes(log.sleptAt, log.wokeAt) : null;
  const timeText = (t: string) => formatClockTime(Number(t.slice(0, 2)), Number(t.slice(3, 5)), clock);
  const minutesLate = log ? bedtimeOffset(log.sleptAt) - bedtimeOffset(bedtime) : 0;
  const pills: [string, string][] = [];
  if (log?.feeling)
    pills.push([log.feeling >= 4 ? GOOD : log.feeling === 3 ? GRAY : "bg-[#fdecec] text-[#b42318]", FEELINGS[log.feeling - 1].toLowerCase()]);
  if (log && log.wakeups !== null)
    pills.push([GRAY, log.wakeups === 0 ? "bez pobudek" : plPlural(log.wakeups, "pobudka", "pobudki", "pobudek")]);
  if (minutesLate > 10) pills.push(["bg-[#fdf4d7] text-[#7a5a06]", `${minutesLate} min po planie`]);
  if (log?.tags[0]) pills.push(["bg-[#eef2fd] text-[#2643a8]", TAG_LABELS[log.tags[0] as keyof typeof TAG_LABELS] ?? log.tags[0]]);

  return (
    <div role="group" aria-label="Ostatnia noc" className="border-r border-black/[.07] px-6 pt-5 pb-6">
      <span className="kk-12 flex justify-between gap-3">
        <b>Ostatnia noc</b>
        <span>{nightDates(today)}</span>
      </span>
      {log ? (
        <>
          <b className="mt-2 block font-mono text-[32px] leading-9 font-semibold tracking-[-.03em] tabular-nums">
            {minutes === null ? "—" : formatDuration(minutes)}
            {minutes !== null && <small className="ml-1 text-xs font-normal tracking-normal text-muted-foreground">h</small>}
          </b>
          <div className="grid grid-cols-[auto_1fr_auto] items-end gap-3 pt-[25px]">
            <div>
              <span className="block text-[13px] leading-5 text-[#52525b]">Zasnąłem</span>
              <b className="block font-mono text-base leading-5 font-semibold whitespace-nowrap tabular-nums">{timeText(log.sleptAt)}</b>
            </div>
            <i aria-hidden="true" className="mb-1.5 block h-2 rounded-full bg-[linear-gradient(90deg,#2f5239,#6b9a78,#f6e7a6)]" />
            <div className="text-right">
              <span className="block text-[13px] leading-5 text-[#52525b]">Wstałem</span>
              <b className="block font-mono text-base leading-5 font-semibold whitespace-nowrap tabular-nums">{timeText(log.wokeAt)}</b>
            </div>
          </div>
          {pills.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {pills.map(([className, label]) => (
                <span key={label} className={cn("inline-flex h-6 items-center gap-1.5 rounded-md px-[9px] text-xs font-medium whitespace-nowrap", className)}>
                  <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
                  {label}
                </span>
              ))}
            </div>
          )}
          <Button variant="outline" className="mt-[18px] h-8 border-black/10 bg-white px-3 text-[13.5px] hover:bg-[#f6f6f6]" onClick={onEdit}>
            Edytuj wpis
          </Button>
        </>
      ) : (
        <>
          <p className="m-0 mt-2 text-sm leading-5 text-[#52525b]">Brak wpisu z dzisiaj. Wystarczą godziny zaśnięcia i pobudki.</p>
          <Button className="mt-[18px] h-8 px-3 text-[13.5px] shadow-none" onClick={onNew}>
            Zapisz sen
          </Button>
        </>
      )}
    </div>
  );
}

export function SleepPanel({
  logs,
  today,
  range,
  goalMin,
  bedtime,
  clock,
  onRange,
  onNight,
}: {
  logs: SleepLog[];
  today: IsoDate;
  range: HabitRange;
  goalMin: number;
  bedtime: string;
  clock: "24" | "12";
  // The range also changes the average sleep at the top of the screen
  onRange: (range: HabitRange) => void;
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
    <SectionCard
      num="04"
      name="Sen"
      meta={`${range} nocy`}
      className={SECTION_LOW_HEADING}
      side={
        <div className="flex flex-none items-center gap-2">
          <ToggleGroup type="single" aria-label="Zakres" value={String(range)} onValueChange={(v) => v && onRange(Number(v) as HabitRange)} className={SEG}>
            {RANGES.map((n) => (
              <ToggleGroupItem key={n} value={String(n)} className={SWITCH}>
                {`${n} dni`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <ToggleGroup type="single" aria-label="Widok snu" value={view} onValueChange={(v) => v && setView(v as "dur" | "time")} className={SEG}>
            <ToggleGroupItem value="dur" className={SWITCH}>
              Długość
            </ToggleGroupItem>
            <ToggleGroupItem value="time" className={SWITCH}>
              Pora
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      }
    >
      <div className="grid grid-cols-[320px_minmax(0,1fr)]">
        <LastNight log={nightLog(logs, today)} today={today} bedtime={bedtime} clock={clock} onEdit={() => onNight(today)} onNew={() => onNight(today)} />
        <div className="min-w-0">
          <div className="mx-6 mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-[12px] border border-[#f0f0f2] bg-[#f0f0f2]">
            {numbers.map((x) => (
              <div key={x.k} className="flex min-w-0 flex-col gap-0.5 bg-[#fafafa] px-3.5 py-2.5">
                <span className="truncate text-[13px] leading-4 text-[#52525b]">{x.k}</span>
                <b className="font-mono text-base/5 font-semibold whitespace-nowrap tabular-nums">{x.v}</b>
                {x.d && (
                  <span className={cn("inline-flex h-[18px] items-center self-start rounded-md px-1.5 text-xs font-medium whitespace-nowrap", x.className)}>{x.d}</span>
                )}
              </div>
            ))}
          </div>
          <div className="relative mx-6 mt-7 h-[170px]" onMouseLeave={() => setHovered(null)}>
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
          <div aria-hidden="true" className="flex justify-between px-6 pt-1.5 pb-2 font-mono text-xs leading-4 text-[#52525b] tabular-nums">
            <span>{shortDate(nightBars[0].date)}</span>
            <span>{shortDate(today)}</span>
          </div>
          <p className="m-0 px-6 pt-2 pb-4 text-xs leading-4 text-[#52525b]">
            {nights === 0
              ? "Brak wpisów w tym okresie. Kliknij słupek, żeby zapisać noc."
              : view === "dur"
                ? `Żółte słupki: noce krótsze niż ${((goalMin - 30) / 60).toLocaleString("pl-PL", { maximumFractionDigits: 2 })} h.${nightBars.at(-1)?.sleep ? " Ciemny: ostatnia noc." : ""}`
                : `Słupek pokazuje sen od zaśnięcia do pobudki (${timeText(top).replace(/^0/, "")} u góry, ${timeText(bottom).replace(/^0/, "")} na dole).`}
          </p>
        </div>
      </div>
    </SectionCard>
  );
}
