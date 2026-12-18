"use client";

// The lower sections of Today. A new account shifts the section numbers by 1.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { startInsight } from "./insight-model";
import type { TodayData } from "./load-today";
import { todayHabits } from "./model";
import { InsightCard, RenewalCard, TipCard } from "./side-cards";
import { SleepChart } from "./sleep-chart";
import { TripSoonCard } from "./trip-card";
import type { Busy } from "./slots-model";
import type { TodayBlock } from "./status-model";
import { TodayHabits } from "./today-habits";
import { weekTable } from "./today-stats";
import { WeekTable } from "./week-table";

export function TodayLower({
  data,
  blocks,
  nowMin,
  evening,
  busy,
  fresh,
  onToggleHabit,
  onCreateHabit,
  onSleep,
  onMove,
}: {
  data: TodayData;
  blocks: TodayBlock[];
  nowMin: number;
  evening: boolean;
  busy: Busy[];
  fresh: boolean;
  onToggleHabit: (habitId: string, qty?: number) => void;
  onCreateHabit: () => void;
  onSleep: () => void;
  onMove: (block: TodayBlock, own: { date: IsoDate; startMin: number }) => void;
}) {
  const { profile, today, trip } = data;
  const sectionNo = (n: number) => `0${n + (fresh ? 1 : 0)}`;
  const time = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, profile.clock);
  const weekEnd = addDays(data.weekStartDate, 6);
  const week = weekTable(blocks, data.categories, data.weekStartDate, today);

  // Today's block after 18:00 goes to the start of the best span: today if there is still time, otherwise tomorrow.
  // Nothing is suggested during a trip
  const insight = startInsight(blocks, today);
  const candidate = insight.candidate && insight.best && trip?.trip.mode !== "on" ? insight.candidate : null;
  const target = candidate
    ? (() => {
        const startMin = insight.best!.from * 60;
        const date = !evening && startMin >= nowMin + 15 ? today : addDays(today, 1);
        const free = !busy.some(
          (other) =>
            other.day === date &&
            other.startMin < startMin + candidate.durationMin &&
            other.endMin > startMin &&
            !(other.day === today && other.startMin === candidate.startMin),
        );
        return { date, startMin, free, label: date === today ? time(startMin) : `jutro ${time(startMin)}` };
      })()
    : null;

  return (
    <div className={`grid items-start gap-4 max-[1180px]:grid-cols-1 ${fresh ? "grid-cols-2" : "grid-cols-[minmax(0,1fr)_340px]"}`}>
      <div className="flex min-w-0 flex-col gap-4">
        <WeekTable
          table={week}
          empty={week.rows.length === 0}
          range={`${Number(data.weekStartDate.slice(8))}–${Number(weekEnd.slice(8))}.${weekEnd.slice(5, 7)}`}
          num={sectionNo(3)}
        />
        <TodayHabits
          habits={todayHabits({ today, weekStart: profile.weekStart, habits: data.habits, checks: data.checks })}
          allHabits={data.habits}
          checks={data.checks}
          onToggle={onToggleHabit}
          onCreate={onCreateHabit}
          today={today}
          clock={profile.clock}
          num={sectionNo(4)}
          progress={data.progress}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {trip?.trip.mode === "soon" && <TripSoonCard trip={trip} nowMin={nowMin} />}
        <InsightCard
          insight={insight}
          num={sectionNo(5)}
          clock={profile.clock}
          target={target}
          onMove={() => {
            const b = candidate && blocks.find((x) => x.blockId === candidate.blockId && x.origDate === candidate.origDate);
            if (b && target) onMove(b, { date: target.date, startMin: target.startMin });
          }}
        />
        <SleepChart logs={data.sleepLogs} goalMin={profile.sleepGoalMin} today={today} num={sectionNo(6)} onAdd={onSleep} />
        {!trip && <RenewalCard renewal={data.renewal} currency={profile.currency} />}
        {fresh && <TipCard />}
      </div>
    </div>
  );
}
