"use client";

import * as React from "react";
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "./button";
import { ActionPopover } from "./action-popover";
import {
  buildMonthGrid,
  formatDatePl,
  monthTitlePl,
  todayIso,
  type IsoDate,
} from "./calendar-math";

const WEEKDAYS_FROM_MONDAY = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"];
const WEEKDAYS_FROM_SUNDAY = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
// Index = getUTCDay (0 = Sunday)
const TRIGGER_WEEKDAYS = ["nd", "pn", "wt", "śr", "czw", "pt", "sob"];

export function DatePicker({
  value,
  onChange,
  weekStart = "mon",
  today,
  ariaLabel,
  placeholder = "Wybierz datę",
  min,
  max,
  variant = "box",
  size = "md",
  className,
}: {
  value: IsoDate | null;
  onChange: (v: IsoDate | null) => void;
  weekStart?: "mon" | "sun";
  today?: IsoDate;
  ariaLabel: string;
  placeholder?: string;
  // Earlier days are disabled, also "Dziś" when today < min
  min?: IsoDate;
  // Later days are disabled, also "Dziś" when today > max
  max?: IsoDate;
  variant?: "box" | "bare";
  size?: "md" | "sm";
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [view, setView] = React.useState({ year: 0, month: 0 });

  // Read the current date only after opening: `new Date()` in the render of a closed control breaks prerendering in
  // Next 16
  const currentDay = today ?? (open ? todayIso() : "");

  function changeOpen(next: boolean) {
    if (next) {
      const [y, m] = (value ?? today ?? todayIso()).split("-").map(Number);
      setView({ year: y, month: m - 1 });
    }
    setOpen(next);
  }

  function shift(o: number) {
    setView((current) => {
      const n = current.month + o;
      return { year: current.year + Math.floor(n / 12), month: ((n % 12) + 12) % 12 };
    });
  }

  function choose(d: IsoDate | null) {
    onChange(d);
    setOpen(false);
  }

  // Full weeks with days of this month; a week entirely in the next month is dropped
  const grid = open
    ? buildMonthGrid(view.year, view.month, weekStart).filter(
        (_, i, all) => all.slice(i - (i % 7), i - (i % 7) + 7).some((c) => c.inMonth),
      )
    : [];
  const todayOutOfRange =
    (min !== undefined && currentDay < min) || (max !== undefined && currentDay > max);

  return (
    <ActionPopover
      open={open}
      onOpenChange={changeOpen}
      width={256}
      trigger={
        <button
          type="button"
          aria-label={ariaLabel}
          aria-haspopup="dialog"
          className={cn(
            variant === "bare"
              ? "inline-flex min-h-5 cursor-pointer items-center rounded-sm border-0 bg-transparent p-0 font-[inherit] text-[13px] text-foreground outline-none focus-visible:shadow-focus"
              : cn(
                  "inline-flex min-w-0 cursor-pointer items-center rounded-md border border-field-border bg-white bg-clip-padding text-left text-foreground tabular-nums shadow-xs outline-none transition-[box-shadow,border-color] duration-150 focus-visible:shadow-focus aria-expanded:border-ring aria-expanded:shadow-halo",
                  size === "sm"
                    ? "h-7 gap-1.5 px-2 text-xs whitespace-nowrap"
                    : "h-8 gap-2 px-[11px] text-sm",
                ),
            className,
          )}
        >
          {variant === "box" && (
            <CalendarIcon
              aria-hidden="true"
              className={cn(
                "flex-none text-muted-foreground",
                size === "sm" ? "size-3.5" : "size-4",
              )}
            />
          )}
          {value ? (
            variant === "bare" ? (
              <span className="min-w-0 truncate tabular-nums">{formatDatePl(value)}</span>
            ) : (
              <span className="min-w-0 truncate">
                {`${TRIGGER_WEEKDAYS[new Date(`${value}T00:00:00Z`).getUTCDay()]} ${formatDatePl(value)}`}
              </span>
            )
          ) : (
            <span className={size === "sm" ? "text-muted-foreground" : "text-faint-foreground"}>{placeholder}</span>
          )}
        </button>
      }
    >
      <div className="flex items-center justify-between pb-2">
        <Button
          size="sm"
          icon
          aria-label="Poprzedni miesiąc"
          onClick={() => shift(-1)}
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
        </Button>
        <span className="text-sm font-semibold">
          {monthTitlePl(view.year, view.month)}
        </span>
        <Button
          size="sm"
          icon
          aria-label="Następny miesiąc"
          onClick={() => shift(1)}
        >
          <ChevronRight aria-hidden="true" className="size-4" />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 pb-1 text-center text-xs font-medium text-muted-foreground">
        {(weekStart === "mon" ? WEEKDAYS_FROM_MONDAY : WEEKDAYS_FROM_SUNDAY).map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {grid.map((c) =>
          !c.inMonth ? (
            <span key={c.date} aria-hidden="true" />
          ) : (
            <button
              key={c.date}
              type="button"
              aria-pressed={c.date === value}
              disabled={
                (min !== undefined && c.date < min) ||
                (max !== undefined && c.date > max)
              }
              onClick={() => choose(c.date)}
              className={cn(
                "disabled:cursor-default disabled:text-faint-foreground disabled:hover:bg-transparent",
                "h-[30px] cursor-pointer rounded-lg border-0 bg-transparent p-0 text-[13px] text-foreground tabular-nums hover:bg-muted",
                c.date === currentDay && "bg-black/5 font-semibold",
                c.date === value && "bg-primary font-semibold text-primary-foreground hover:bg-primary",
                c.date === value && c.date !== currentDay && "bg-[#e3ede5] text-brand-foreground hover:bg-[#e3ede5]",
                c.date === currentDay && "bg-brand text-white hover:bg-brand-foreground",
                c.date === currentDay && c.date === value && "shadow-[0_0_0_2px_#fff,0_0_0_4px_#a7c4ae]",
              )}
            >
              {Number(c.date.slice(8))}
            </button>
          ),
        )}
      </div>
      <div className="mt-2 flex justify-between border-t border-border pt-2">
        <Button
          variant="ghost"
          size="xs"
          disabled={todayOutOfRange}
          onClick={() => choose(today ?? todayIso())}
        >
          Dziś
        </Button>
        <Button variant="ghost" size="xs" className="text-muted-foreground" onClick={() => choose(null)}>
          Wyczyść
        </Button>
      </div>
    </ActionPopover>
  );
}
