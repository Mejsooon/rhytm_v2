"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { buildMonthGrid, monthTitlePl, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { addDays } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import { dayState } from "./habit-day-toggle";
import { DAY_STATE_LABELS } from "./habit-day-panel";
import type { HabitQty } from "./load-habits";
import { monthDayState, type Checks, type Habit, type MonthDayState } from "./model";
import { longDate, WEEKDAYS_SHORT } from "./text";

const SQUARE: Record<MonthDayState, string> = {
  done: "bg-[#3f7350] text-white",
  skip: "border-[1.5px] border-dashed border-[#b4472a] bg-white text-[#b4472a]",
  neutral: "border border-black/[.07] bg-white text-muted-foreground",
  future: "border border-dashed border-black/30 bg-white text-[#3f3f46]",
  off: "bg-black/[.035] text-muted-foreground",
};
const LEGEND = [
  ["zrobione", "size-2.5 bg-[#3f7350]"],
  ["pominięte", "size-2.5 border-[1.5px] border-dashed border-[#b4472a]"],
  ["przed Tobą", "size-2.5 border border-dashed border-black/35"],
  ["poza planem", "size-2.5 bg-[#f4f4f5]"],
  ["notatka", "size-1.5 bg-[#e2b53c]"],
];
const ARROW = "size-8 border-black/10 bg-white hover:bg-black/[.04] aria-disabled:cursor-not-allowed aria-disabled:opacity-35";

export function HabitMonth({
  habit,
  checks,
  progress,
  noteDays,
  today,
  weekStart,
  month,
  date,
  animate,
  onMonth,
  onDate,
  children,
}: {
  habit: Habit;
  checks: Checks;
  progress: HabitQty[];
  noteDays: Set<IsoDate>;
  today: IsoDate;
  weekStart: "mon" | "sun";
  // 'YYYY-MM'
  month: string;
  date: IsoDate;
  // The grid entrance after a month change (not when the screen opens)
  animate: boolean;
  onMonth: (month: string) => void;
  onDate: (date: IsoDate) => void;
  children: ReactNode;
}) {
  const [year, m] = month.split("-").map(Number);
  const grid = buildMonthGrid(year, m - 1, weekStart);
  // The grid always has 6 weeks; empty ones at the end are skipped
  const lastIndex = grid.findLastIndex((cell) => cell.inMonth);
  const cells = grid.slice(0, Math.ceil((lastIndex + 1) / 7) * 7);
  // From the month of the first schedule version to the current one
  const firstMonth = habit.schedules[0]?.validFrom.slice(0, 7) ?? month;
  const canGoBack = month > firstMonth;
  const canGoForward = month < today.slice(0, 7);

  return (
    <section aria-labelledby="mc-t" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <h2 id="mc-t" className="kk m-0 font-normal">
          :: 02 · <b>Historia</b> · odhaczanie dni
        </h2>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="icon"
            aria-label="Poprzedni miesiąc"
            aria-disabled={!canGoBack}
            onClick={() => canGoBack && onMonth(addDays(`${month}-01`, -1).slice(0, 7))}
            className={ARROW}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <b aria-live="polite" className="min-w-[116px] text-center font-mono text-xs leading-5 font-medium tracking-[.04em] uppercase">
            {monthTitlePl(year, m - 1)}
          </b>
          <Button
            variant="outline"
            size="icon"
            aria-label="Następny miesiąc"
            aria-disabled={!canGoForward}
            onClick={() => canGoForward && onMonth(addDays(`${month}-28`, 4).slice(0, 7))}
            className={ARROW}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_248px] gap-6 px-6 pt-4 pb-5">
        <div>
          <div aria-hidden="true" className="grid grid-cols-7 gap-1 text-center font-mono text-[11px] leading-5 tracking-[.07em] text-muted-foreground uppercase">
            {(weekStart === "mon" ? [0, 1, 2, 3, 4, 5, 6] : [6, 0, 1, 2, 3, 4, 5]).map((i) => (
              <span key={i} className="pb-1.5">
                {WEEKDAYS_SHORT[i]}
              </span>
            ))}
          </div>
          <div key={month} className={cn("grid grid-cols-7 gap-1", animate && "animate-[rh-rise_.35s_cubic-bezier(.16,1,.3,1)_both]")}>
            {cells.map((cell) => {
              if (!cell.inMonth) return <span key={cell.date} className="h-12" />;
              const state = monthDayState(habit, checks, cell.date, today);
              const day = dayState(habit, checks, progress, cell.date, today);
              const labelParts = [
                longDate(cell.date, today),
                DAY_STATE_LABELS[state],
                !day.done && day.qty ? day.text : null,
                cell.date === today && "dziś",
                noteDays.has(cell.date) && "ma notatkę",
              ];
              return (
                <button
                  key={cell.date}
                  type="button"
                  data-day={cell.date}
                  aria-pressed={cell.date === date}
                  aria-label={labelParts.filter(Boolean).join(", ")}
                  onClick={() => onDate(cell.date)}
                  className={cn(
                    "relative h-12 cursor-pointer rounded-[6px] p-0 font-mono text-[13px] font-medium tabular-nums [transition:translate_.12s,box-shadow_.15s,background-color_.25s] hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3f7350]",
                    SQUARE[state],
                    cell.date === date
                      ? "shadow-[0_0_0_2px_#fff,0_0_0_3.5px_#e2a23b]"
                      : cell.date === today && "shadow-[0_0_0_2px_#fff,0_0_0_3.5px_#18181b]",
                  )}
                >
                  {Number(cell.date.slice(8))}
                  {noteDays.has(cell.date) && (
                    <i aria-hidden="true" className="absolute top-[5px] right-[5px] size-1.5 rounded-[2px] bg-[#e2b53c] shadow-[0_0_0_1.5px_#fff]" />
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap gap-3.5 font-mono text-[11px] leading-5 tracking-[.04em] text-muted-foreground">
            {LEGEND.map(([label, className]) => (
              <span key={label} className="inline-flex items-center gap-1.5">
                <i aria-hidden="true" className={cn("rounded-[2px]", className)} />
                {label}
              </span>
            ))}
          </div>
        </div>
        {children}
      </div>
    </section>
  );
}
