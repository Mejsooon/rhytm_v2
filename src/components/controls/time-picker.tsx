"use client";

import * as React from "react";
import { ClockIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatClockTime } from "@/lib/time/timezones";
import { Button } from "./button";
import { ActionPopover } from "./action-popover";

const HOURS = Array.from({ length: 24 }, (_, i) =>
  String(i).padStart(2, "0"),
);
const HOURS_12 = Array.from({ length: 12 }, (_, i) => String(i + 1));

const CELL =
  "h-[30px] cursor-pointer rounded-md border border-transparent bg-transparent p-0 font-mono text-xs text-foreground hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground";

// The value is always 'HH:MM' in 24 h, also in 12 h mode. Clicking an hour keeps the popover open, clicking minutes
// closes it.
export function TimePicker({
  value,
  onChange,
  ariaLabel,
  clock = "24",
  allowEndOfDay = false,
  disabled = false,
  className,
  hours = [0, 23],
  minuteStep = 5,
  footer,
}: {
  value: string; // 'HH:MM'
  onChange: (v: string) => void;
  ariaLabel: string;
  clock?: "24" | "12";
  // Adds "24:00", only for the end of a block that finishes at midnight
  allowEndOfDay?: boolean;
  disabled?: boolean;
  className?: string;
  // Inclusive hour range of the 24 h grid, for example [6, 23]. shortcut: 12 h mode shows the full 1–12 grid, narrow it
  // when a range is needed there
  hours?: [number, number];
  minuteStep?: number;
  footer?: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [hourText, minute] = value.split(":");
  const hour = Number(hourText);
  const pm = hour >= 12;
  const is12h = clock === "12";
  const isEndOfDay = allowEndOfDay && value === "24:00";
  const shownHours = HOURS.slice(hours[0], hours[1] + 1);
  const minuteOptions = Array.from({ length: Math.ceil(60 / minuteStep) }, (_, i) =>
    String(i * minuteStep).padStart(2, "0"),
  );

  // '12 AM' = 00, '12 PM' = 12
  function from12h(hour12: number, afternoon: boolean): string {
    return String((hour12 % 12) + (afternoon ? 12 : 0)).padStart(2, "0");
  }

  return (
    <ActionPopover
      open={open}
      onOpenChange={setOpen}
      width={268}
      align="end"
      trigger={
        <button
          type="button"
          aria-label={ariaLabel}
          aria-haspopup="dialog"
          disabled={disabled}
          className={cn(
            "inline-flex h-8 min-w-0 cursor-pointer items-center gap-2 rounded-md border border-field-border bg-white bg-clip-padding px-[11px] text-left text-sm text-foreground tabular-nums shadow-xs outline-none transition-[box-shadow,border-color] duration-150 focus-visible:shadow-focus aria-expanded:border-ring aria-expanded:shadow-halo disabled:cursor-not-allowed disabled:opacity-[.64] disabled:shadow-none",
            className,
          )}
        >
          <ClockIcon
            aria-hidden="true"
            className="size-4 flex-none text-muted-foreground"
          />
          <span className="min-w-0 truncate">
            {is12h
              ? formatClockTime(hour, Number(minute), "12")
              : value}
          </span>
        </button>
      }
    >
      <div className="flex flex-col gap-2">
        <div className="font-mono text-[11px] uppercase tracking-[.06em] text-muted-foreground">
          Godzina
        </div>
        {is12h ? (
          <>
            <div className="grid grid-cols-6 gap-[3px]">
              {HOURS_12.map((g) => (
                <button
                  key={g}
                  type="button"
                  aria-pressed={Number(g) === (hour % 12 || 12)}
                  onClick={() =>
                    onChange(`${from12h(Number(g), pm)}:${minute}`)
                  }
                  className={CELL}
                >
                  {g}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-[3px]">
              {[false, true].map((afternoon) => (
                <button
                  key={afternoon ? "PM" : "AM"}
                  type="button"
                  aria-pressed={pm === afternoon}
                  // AM/PM moves the hour by 12, minutes stay
                  onClick={() =>
                    onChange(
                      `${from12h(hour % 12 || 12, afternoon)}:${minute}`,
                    )
                  }
                  className={CELL}
                >
                  {afternoon ? "PM" : "AM"}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="grid grid-cols-6 gap-[3px]">
            {shownHours.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={g === hourText}
                onClick={() => onChange(`${g}:${minute}`)}
                className={CELL}
              >
                {g}
              </button>
            ))}
          </div>
        )}
        {allowEndOfDay && (
          <button
            type="button"
            aria-pressed={isEndOfDay}
            onClick={() => {
              onChange("24:00");
              setOpen(false);
            }}
            className={CELL}
          >
            {formatClockTime(24, 0, clock)}
          </button>
        )}
        <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[.06em] text-muted-foreground">
          Minuty
        </div>
        <div className="grid grid-cols-6 gap-[3px]">
          {minuteOptions.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={!isEndOfDay && m === minute}
              disabled={isEndOfDay}
              onClick={() => {
                onChange(`${hourText}:${m}`);
                setOpen(false);
              }}
              className={CELL}
            >
              :{m}
            </button>
          ))}
        </div>
        {footer ? (
          <div className="border-t border-border pt-2">{footer(() => setOpen(false))}</div>
        ) : (
          <div className="flex justify-end border-t border-border pt-2">
            <Button size="sm" onClick={() => setOpen(false)}>
              Gotowe
            </Button>
          </div>
        )}
      </div>
    </ActionPopover>
  );
}
