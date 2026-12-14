"use client";

// Dolne sekcje Dziś (CMTodayFlow .cols / CMEmptyToday .g2; spec makiety §6): „Tydzień” i „Nawyki” w lewej
// kolumnie, „Wniosek”, „Sen”, odnowienie (i „Wskazówka” nowego konta) w prawej. Nowe konto przesuwa numery o 1.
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
  // Nowe konto: dwie równe kolumny, numeracja od 04, „Wskazówka”
  fresh: boolean;
  onToggleHabit: (habitId: string, qty?: number) => void;
  onCreateHabit: () => void;
  onSleep: () => void;
  // „Przenieś na …” z „Wniosku”: okno „Zostaw albo przenieś” z własnym terminem
  onMove: (block: TodayBlock, own: { date: IsoDate; startMin: number }) => void;
}) {
  const { profile, today, trip } = data;
  const nr = (n: number) => `0${n + (fresh ? 1 : 0)}`;
  const godz = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, profile.clock);
  const koniec = addDays(data.weekStartDate, 6);
  const tydzien = weekTable(blocks, data.categories, data.weekStartDate, today);

  // „Przenieś na …” = dzisiejszy blok po 18:00 na start najlepszego okna: dziś, jeśli jeszcze zdąży, inaczej jutro.
  // W trakcie wyjazdu nic nie sugerujemy
  const wniosek = startInsight(blocks, today);
  const kandydat = wniosek.candidate && wniosek.best && trip?.trip.mode !== "on" ? wniosek.candidate : null;
  const cel = kandydat
    ? (() => {
        const startMin = wniosek.best!.from * 60;
        const date = !evening && startMin >= nowMin + 15 ? today : addDays(today, 1);
        const free = !busy.some(
          (z) =>
            z.day === date &&
            z.startMin < startMin + kandydat.durationMin &&
            z.endMin > startMin &&
            !(z.day === today && z.startMin === kandydat.startMin),
        );
        return { date, startMin, free, label: date === today ? godz(startMin) : `jutro ${godz(startMin)}` };
      })()
    : null;

  return (
    <div className={`grid items-start gap-4 max-[1180px]:grid-cols-1 ${fresh ? "grid-cols-2" : "grid-cols-[minmax(0,1fr)_340px]"}`}>
      <div className="flex min-w-0 flex-col gap-4">
        <WeekTable
          table={tydzien}
          empty={tydzien.rows.length === 0}
          range={`${Number(data.weekStartDate.slice(8))}–${Number(koniec.slice(8))}.${koniec.slice(5, 7)}`}
          num={nr(3)}
        />
        <TodayHabits
          habits={todayHabits({ today, weekStart: profile.weekStart, habits: data.habits, checks: data.checks })}
          allHabits={data.habits}
          checks={data.checks}
          onToggle={onToggleHabit}
          onCreate={onCreateHabit}
          today={today}
          clock={profile.clock}
          num={nr(4)}
          progress={data.progress}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {trip?.trip.mode === "soon" && <TripSoonCard trip={trip} nowMin={nowMin} />}
        <InsightCard
          insight={wniosek}
          num={nr(5)}
          clock={profile.clock}
          target={cel}
          onMove={() => {
            const b = kandydat && blocks.find((x) => x.blockId === kandydat.blockId && x.origDate === kandydat.origDate);
            if (b && cel) onMove(b, { date: cel.date, startMin: cel.startMin });
          }}
        />
        <SleepChart logs={data.sleepLogs} goalMin={profile.sleepGoalMin} today={today} num={nr(6)} onAdd={onSleep} />
        {!trip && <RenewalCard renewal={data.renewal} currency={profile.currency} />}
        {fresh && <TipCard />}
      </div>
    </div>
  );
}
