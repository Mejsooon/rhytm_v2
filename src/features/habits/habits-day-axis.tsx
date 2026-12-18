"use client";

import { Check, Moon } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { dayState, HabitDayToggle } from "./habit-day-toggle";
import type { HabitQty } from "./load-habits";
import type { Checks, Habit } from "./model";
import type { AxisHabit, dayAxis } from "./overview-model";
import { sleepMinutes, type SleepLog } from "./sleep";
import { formatDuration } from "./text";
import type { DayValue } from "./use-habits-store";

// The axis: from −120 min (22:00 yesterday) through 26 hours
const onAxis = (min: number) => `${(((min + 120) / 1560) * 100).toFixed(2)}%`;
const TICKS = [-120, 120, 360, 600, 840, 1080, 1320];
const STRIPS = "absolute inset-y-0 block";

export function HabitsDayAxis({
  axis,
  left,
  checks,
  progress,
  sleep,
  bedtime,
  today,
  nowMin,
  clock,
  onChange,
}: {
  axis: ReturnType<typeof dayAxis>;
  left: string;
  checks: Checks;
  progress: HabitQty[];
  sleep: SleepLog | null;
  bedtime: string;
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  onChange: (habit: Habit, value: DayValue) => void;
}) {
  const timeText = (min: number) => formatClockTime(Math.floor(((min + 1440) % 1440) / 60), (min + 1440) % 60, clock);
  const clockTimeText = (t: string) => formatClockTime(Number(t.slice(0, 2)), Number(t.slice(3, 5)), clock);

  const renderHabit = (a: AxisHabit) => {
    const state = dayState(a.habit, checks, progress, today, today);
    const timeLabel = a.min === null ? "" : timeText(a.min);
    const label = state.text
      ? `${a.habit.name}: ${state.text}`
      : `${a.done ? "Cofnij odhaczenie: " : "Odhacz dziś: "}${a.habit.name}`;
    return (
      <HabitDayToggle
        habit={a.habit}
        state={state}
        onChange={(v) => onChange(a.habit, v)}
        role="checkbox"
        aria-checked={a.done}
        aria-label={timeLabel ? `${label} (${timeLabel})` : label}
        className={cn(
          "pointer-events-auto inline-flex h-[30px] max-w-[300px] cursor-pointer items-center gap-[7px] rounded-md border bg-white pr-2.5 pl-[7px] text-sm whitespace-nowrap text-[#18181b] shadow-[0_1px_2px_rgba(0,0,0,.04)] transition-[background-color,border-color,color,translate] duration-150 outline-none hover:-translate-y-px hover:bg-[#fafafa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3f7350]",
          a.done
            ? "border-[#cfe3d5] bg-[#f1f6f2] text-[#2f5239] hover:bg-[#f1f6f2]"
            : a.late
              ? "border-[#f3c9a5]"
              : "border-[#e4e4e7]",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "grid size-4 flex-none place-items-center rounded-[5px] border-[1.5px] transition-colors duration-150",
            a.done ? "border-[#3f7350] bg-[#3f7350] text-white" : "border-[#8a8a86] text-transparent",
          )}
        >
          <Check size={10} strokeWidth={3.5} />
        </span>
        <span className={cn("truncate", a.min !== null && "font-medium")}>{a.habit.name}</span>
        {/* The amount shows until the goal is full */}
        {state.text && !a.done && <span className="font-mono text-xs text-[#52525b]">{state.text}</span>}
        {timeLabel && <em className={cn("font-mono not-italic", a.done ? "text-[#3f7350]" : "text-muted-foreground")}>{timeLabel}</em>}
      </HabitDayToggle>
    );
  };

  // Many habits around the same time: the field grows so that the highest level fits
  const height = Math.max(118, ...axis.timed.map((a) => 12 + a.lane * 36 + 34));
  const { sleepFrom, sleepTo } = axis;

  return (
    <section aria-labelledby="axis-t" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="axis-t" className="kk whitespace-nowrap">
          :: 02 · <b>Dziś</b> · oś dnia · {left}
        </span>
        <span aria-hidden="true" className="kk flex gap-3 whitespace-nowrap">
          {(
            [
              ["zrobione", "bg-[#3f7350]"],
              ["do zrobienia", "border border-[#a1a1aa] bg-white"],
              ["sen", "bg-[#dbe4f7]"],
            ] as const
          ).map(([label, className]) => (
            <span key={label} className="flex items-center gap-1.5">
              <i className={cn("size-2 rounded-[2px]", className)} />
              {label}
            </span>
          ))}
        </span>
      </div>
      <div className="px-6 pt-4 pb-5">
        {axis.allDay.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-xs leading-4 text-[#52525b]">Cały dzień</span>
            {axis.allDay.map((a) => (
              <span key={a.habit.id} className="flex">
                {renderHabit(a)}
              </span>
            ))}
          </div>
        )}
        <div className="relative" style={{ height }}>
          {sleep && sleepFrom !== null && sleepTo !== null && (
            <span
              className="absolute bottom-2.5 inline-flex items-center gap-1.5 text-xs leading-5 whitespace-nowrap text-[#1d3b8f]"
              style={{ left: `calc(${onAxis(sleepFrom)} + 4px)` }}
            >
              <Moon size={12} aria-hidden="true" />
              <b className="font-medium">{`Sen ${formatDuration(sleepMinutes(sleep.sleptAt, sleep.wokeAt) ?? 0)} h`}</b>
              <em className="text-[#5566a5] not-italic">{`${clockTimeText(sleep.sleptAt)}–${clockTimeText(sleep.wokeAt)}`}</em>
            </span>
          )}
          {axis.timed.map((a) => (
            <span
              key={a.habit.id}
              className={cn("pointer-events-none absolute bottom-0 flex flex-col", a.end ? "-translate-x-full items-end" : "items-start")}
              style={{ left: onAxis(a.min ?? 0) }}
            >
              {renderHabit(a)}
              <i
                aria-hidden="true"
                className={cn("block w-[1.5px] bg-[#d4d4d8]", a.end ? "-mr-[.75px]" : "-ml-[.75px]")}
                style={{ height: 12 + a.lane * 36 }}
              />
            </span>
          ))}
        </div>
        <div aria-hidden="true" className="relative h-3.5 rounded-full bg-[#f4f4f5]">
          <i
            className={cn(STRIPS, "left-0 rounded-l-full bg-[repeating-linear-gradient(135deg,#eceeec_0_4px,#f4f4f5_4px_8px)]")}
            style={{ width: onAxis(nowMin) }}
          />
          {sleepFrom !== null && sleepTo !== null && (
            <i
              className={cn(STRIPS, "origin-left rounded-full bg-[#e0e7fb] [animation:rh-sgin_.9s_cubic-bezier(.16,1,.3,1)_.15s_backwards]")}
              style={{ left: onAxis(sleepFrom), width: `${(((sleepTo - sleepFrom) / 1560) * 100).toFixed(2)}%` }}
            />
          )}
          {axis.planFrom < 1440 && (
            <i
              title={`Plan snu: w łóżku o ${clockTimeText(bedtime)}`}
              className={cn(
                STRIPS,
                "right-0 rounded-l-full bg-[repeating-linear-gradient(135deg,#e0e7fb_0_3px,transparent_3px_6px)] shadow-[inset_0_0_0_1px_#c7d2f5]",
              )}
              style={{ left: onAxis(axis.planFrom) }}
            />
          )}
          {axis.timed.map((a) => (
            <i
              key={a.habit.id}
              className={cn(
                "absolute top-[3px] -ml-1 block size-2 animate-in rounded-full duration-500 ease-[cubic-bezier(.16,1,.3,1)] zoom-in-0",
                a.done ? "bg-[#3f7350] shadow-[0_0_0_2px_#fff]" : "bg-white shadow-[0_0_0_1.5px_#a1a1aa]",
              )}
              style={{ left: onAxis(a.min ?? 0) }}
            />
          ))}
          <span
            className="absolute -inset-y-1.5 -ml-px w-0.5 rounded-[2px] bg-[#dc2626] before:absolute before:-top-[3px] before:-left-[3px] before:size-2 before:rounded-full before:bg-[#dc2626]"
            style={{ left: onAxis(nowMin) }}
          >
            <em className="absolute top-6 left-1/2 z-1 -translate-x-1/2 bg-white px-1 font-mono text-[11px] leading-5 font-semibold whitespace-nowrap text-[#dc2626] not-italic">
              {timeText(nowMin)}
            </em>
          </span>
        </div>
        <div aria-hidden="true" className="relative mt-1.5 h-[18px] font-mono text-[11px] leading-5 text-muted-foreground">
          {TICKS.map((m, i) => (
            <span key={m} className={cn("absolute whitespace-nowrap", i > 0 && "-translate-x-1/2")} style={{ left: onAxis(m) }}>
              {timeText(m)}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
