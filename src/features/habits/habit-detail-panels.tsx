"use client";

import { useState } from "react";
import Link from "next/link";

import { MONTHS, type IsoDate } from "@/components/controls/calendar-math";
import { HEADING_PANEL_LINK, HeadingPanel } from "@/components/page-heading";
import { SectionCard } from "@/components/section-card";
import { WEEKDAYS } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import type { BlockSeries } from "./block-items";
import { archivedSince, isPlanned, linkOn, scheduleOn, weeklyRates, weekProgress, type Checks, type Habit } from "./model";
import { describeSchedule, longDate, longRange } from "./text";

const SMALL = "block text-[13px] leading-[19px] text-[#52525b]";

type Clock = "24" | "12";
const timeText = (min: number, clock: Clock) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);

type SchedulePanelProps = {
  habit: Habit;
  checks: Checks;
  series: BlockSeries[];
  // In the profile clock format
  remindAt: string | null;
  today: IsoDate;
  weekStart: "mon" | "sun";
  clock: Clock;
};

// The button "Harmonogram" beside the title: the next planned day and the history of schedules under it
export function SchedulePanel(props: SchedulePanelProps) {
  const { habit, today } = props;
  const version = scheduleOn(habit, today) ?? habit.schedules[0];
  return (
    <HeadingPanel
      label="Harmonogram"
      title={<b>Następny raz i harmonogram</b>}
      className="w-[400px]"
      ask={{ detail: version ? describeSchedule(version) : "" }}
      side={
        <Link href="/kalendarz" className={HEADING_PANEL_LINK}>
          Kalendarz →
        </Link>
      }
    >
      <NextTime {...props} />
      <ScheduleTimeline {...props} />
    </HeadingPanel>
  );
}

function NextTime({ habit, checks, series, remindAt, today, weekStart, clock }: SchedulePanelProps) {
  const isArchived = archivedSince(habit, today) !== null;
  const weekly = weekProgress(habit, checks, today, weekStart);
  // The nearest planned day from today; today no longer counts once checked
  const day = Array.from({ length: 15 }, (_, i) => addDays(today, i)).find(
    (d) => isPlanned(habit, d) && !checks.get(habit.id)?.has(d),
  );
  // A block has only its own days and may end; outside them the habit is separate on the list
  const block = series.find((s) => s.id === linkOn(habit, day ?? today)?.blockId);
  const inBlock = block && (weekly || (day && block.weekdays.includes(weekdayOf(day)) && (!block.until || day <= block.until)));

  const title = isArchived
    ? "W archiwum"
    : weekly
      ? "Dowolny dzień"
      : day
        ? `${WEEKDAYS[weekdayOf(day)]}, ${longDate(day, today)}`
        : "Brak dni w planie";
  const hint = isArchived
    ? "Przywróć nawyk z menu, żeby wrócił do planu."
    : weekly
      ? `W tym tygodniu ${weekly.done} z ${weekly.target}.`
      : day === today
        ? "To dziś, jeszcze nieodhaczony."
        : isPlanned(habit, today)
          ? "Dziś już odhaczony."
          : `Dziś (${WEEKDAYS[weekdayOf(today)].toLowerCase()}) nie ma go w planie, więc seria się nie psuje.`;

  return (
    <div role="group" aria-label="Następny raz" className="flex gap-3.5 border-b border-black/[.07] px-5 py-4">
      {!isArchived && !weekly && day && (
        <div
          aria-hidden="true"
          className="flex h-[52px] w-12 flex-none flex-col items-center overflow-hidden rounded-[6px] border border-black/[.07] bg-white font-mono"
        >
          <span className="w-full bg-[#3f7350] text-center text-xs leading-4 font-semibold tracking-[.06em] text-white uppercase">
            {MONTHS[Number(day.slice(5, 7)) - 1].slice(0, 3)}
          </span>
          <b className="text-xl leading-[34px] font-semibold tabular-nums">{Number(day.slice(8))}</b>
        </div>
      )}
      <div className="min-w-0">
        <b className="block text-base leading-[22px] font-semibold">{title}</b>
        {!isArchived && (
          <>
            {inBlock && <span className={cn(SMALL, "font-mono break-words")}>{`${block.title} · ${timeText(block.startMin, clock)}`}</span>}
            {remindAt && <span className={cn(SMALL, "font-mono")}>{`przypomnienie ${remindAt}`}</span>}
          </>
        )}
        <p className="m-0 mt-2 text-[13px] leading-[19px] text-[#2f5239]">{hint}</p>
      </div>
  </div>
  );
}

export function LastWeeks({ habit, checks, today, weekStart }: { habit: Habit; checks: Checks; today: IsoDate; weekStart: "mon" | "sun" }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const weeks = weeklyRates(habit, checks, today, weekStart, 8).map((week, i) => ({
    ...week,
    fromLabel: `${week.from.slice(8)}.${week.from.slice(5, 7)}`,
    summary: week.target ? `${week.done} z ${week.target}${i === 7 ? " · w toku" : week.done >= week.target ? " · komplet" : ""}` : "bez planu",
  }));
  const goal = weeks[7].target;
  // After a plan change the weeks have different goals, so the caption gives no single number
  const sameGoal = weeks.every((week) => week.target === 0 || week.target === goal);
  // The goal in the header only when the whole current week has the same schedule
  const sameSchedule = scheduleOn(habit, weeks[7].from) === scheduleOn(habit, addDays(weeks[7].from, 6));
  const tooltip = hovered === null ? null : weeks[hovered];

  return (
    <SectionCard
      num="04"
      name="Ostatnie 8 tygodni"
      side={goal > 0 && sameSchedule && <span className="kk-13 flex-none">{`cel ${goal} z ${goal}`}</span>}
      className="h-full"
    >
      <div className="relative grid h-44 grid-cols-8 gap-1 px-5 pt-4 pb-2" onMouseLeave={() => setHovered(null)}>
        {weeks.map((week, i) => (
          <div
            key={week.from}
            role="img"
            tabIndex={0}
            aria-label={`Tydzień od ${week.fromLabel}: ${week.summary}`}
            onMouseEnter={() => setHovered(i)}
            onFocus={() => setHovered(i)}
            onBlur={() => setHovered(null)}
            onKeyDown={(e) => e.key === "Escape" && setHovered(null)}
            className="flex min-w-0 cursor-crosshair flex-col items-center gap-1 rounded-[4px] outline-none focus-visible:shadow-[0_0_0_2px_#3f7350]"
          >
            <span className="font-mono text-xs leading-5 font-medium text-[#52525b] tabular-nums">{week.target ? `${week.done}/${week.target}` : "—"}</span>
            <span className="flex w-full max-w-6 flex-1 items-end rounded-[3px] bg-black/[.05]">
              {week.target > 0 && (
                <i
                  className={cn(
                    "block w-full origin-bottom animate-[rh-grow_.8s_cubic-bezier(.16,1,.3,1)_both] rounded-[3px] transition-[height] duration-[600ms]",
                    i === 7
                      ? "bg-[repeating-linear-gradient(45deg,#3f7350_0_3px,#93bb9e_3px_6px)]"
                      : week.done >= week.target
                        ? "bg-[#3f7350]"
                        : "bg-[#93bb9e]",
                  )}
                  style={{ height: `${Math.min(100, Math.max(6, (week.done / week.target) * 100))}%`, animationDelay: `${150 + i * 50}ms` }}
                />
              )}
            </span>
            <span className="font-mono text-xs leading-4 tracking-[-.01em] whitespace-nowrap text-muted-foreground tabular-nums">{week.fromLabel}</span>
          </div>
        ))}
        {tooltip && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-1.5 z-3 w-[170px] -translate-x-1/2 rounded-lg border border-black/[.07] bg-white px-3 py-2.5 shadow-[0_10px_30px_rgba(16,24,40,.16)]"
            style={{ left: `clamp(85px, ${((hovered! + 0.5) / 8) * 100}%, calc(100% - 85px))` }}
          >
            <b className="mb-1.5 block font-mono text-[13px] leading-5 font-semibold">{`Tydzień od ${tooltip.fromLabel}`}</b>
            <span className="flex items-center gap-2 text-xs leading-5 text-[#3f3f46]">
              <i className="size-2 rounded-[2px] bg-[#3f7350]" />
              {tooltip.summary}
            </span>
          </div>
        )}
      </div>
      <p className="m-0 px-6 pt-1 pb-4 text-xs leading-4 text-[#52525b]">
        {goal > 0
          ? `Pełne słupki to tygodnie z kompletem${sameGoal ? ` ${goal} z ${goal}` : ""}. Kreskowany: bieżący tydzień.`
          : "Ciemne słupki to tygodnie z kompletem. W bieżącym nie ma dni z planu."}
      </p>
    </SectionCard>
  );
}

function ScheduleTimeline({ habit, series, today, clock }: SchedulePanelProps) {
  const current = scheduleOn(habit, today);
  // Newest first; a version ends the day before the next one
  const versions = habit.schedules
    .map((v, i) => {
      const nextVersion = habit.schedules[i + 1];
      const to = nextVersion ? addDays(nextVersion.validFrom, -1) : null;
      // A version may have had several blocks: the one that applies today or the last one of its days
      const link =
        v === current
          ? linkOn(habit, today)
          : habit.links.findLast((l) => (to === null || l.from <= to) && (l.to === null || l.to >= v.validFrom));
      const block = v.type === "paused" ? undefined : series.find((s) => s.id === link?.blockId);
      return {
        ...v,
        current: v === current,
        details: [
          to ? longRange(v.validFrom, to, today) : `od ${longDate(v.validFrom, today)}`,
          v !== current && v.type !== "paused" && (v.validFrom > today ? "następny harmonogram" : "poprzedni harmonogram"),
          block && `zadanie w bloku ${block.title} ${timeText(block.startMin, clock)}–${timeText(block.startMin + block.durationMin, clock)}`,
        ],
      };
    })
    .reverse();

  return (
    <>
      <ol className="m-0 flex list-none flex-col gap-3.5 px-5 pt-4 pb-3">
        {versions.map((v) => (
          <li
            key={v.validFrom}
            aria-current={v.current || undefined}
            className="relative flex gap-3 not-last:after:absolute not-last:after:top-[18px] not-last:after:-bottom-3 not-last:after:left-[4.5px] not-last:after:w-px not-last:after:bg-[#e4e4e7] not-last:after:content-['']"
          >
            <i
              aria-hidden="true"
              className={cn("mt-[5px] size-2.5 flex-none rounded-[2px]", v.current ? "bg-[#3f7350] shadow-[0_0_0_3px_#e3ede5]" : "bg-[#d4d4d8]")}
            />
            <div className="min-w-0">
              <b className="block text-sm leading-5 font-semibold">{describeSchedule(v).replaceAll(", ", " · ")}</b>
              <span className={cn(SMALL, "break-words")}>{v.details.filter(Boolean).join(" · ")}</span>
            </div>
          </li>
        ))}
      </ol>
      <p className={cn(SMALL, "m-0 px-5 pb-4")}>Zmiana harmonogramu nie przelicza przeszłych dni.</p>
    </>
  );
}
