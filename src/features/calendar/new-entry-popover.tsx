"use client";

import Link from "next/link";
import { X } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { formatClockTime } from "@/lib/time/timezones";
import { useHealthConsent } from "@/features/health/health-gate";
import { askSport } from "@/features/sport/link-request";
import { weekdayOf } from "./view-range";

const WEEKDAYS_SHORT = ["", "pn", "wt", "śr", "cz", "pt", "sb", "nd"];
const OPTION =
  "h-auto min-h-11 w-full justify-start gap-2 rounded-sm px-2 text-left font-normal text-foreground no-underline hover:bg-accent focus-visible:bg-accent [&_svg:not([class*='size-'])]:size-[15px]";
const TILE = "grid size-7 flex-none place-items-center rounded-[8px]";

export function NewEntryPopover({
  anchor,
  date,
  startMin,
  clock,
  align = "start",
  side = "right",
  onBlock,
  onClose,
}: {
  anchor: HTMLElement | null;
  date: IsoDate;
  startMin: number;
  clock: "24" | "12";
  // "end" opens the popover upwards (the bottom rows of the month)
  align?: "start" | "end";
  // Today: the slot takes the full width of the axis, so the popover goes below it
  side?: "right" | "bottom";
  onBlock: () => void;
  onClose: () => void;
}) {
  const health = useHealthConsent();
  if (!anchor) return null;

  const [, month, day] = date.split("-");
  const whenText = `${WEEKDAYS_SHORT[weekdayOf(date)]} ${Number(day)}.${month} · ${formatClockTime(Math.floor(startMin / 60), startMin % 60, clock)}`;
  // Sport addresses always use the 24 h time
  const time24 = `${String(Math.floor(startMin / 60)).padStart(2, "0")}:${String(startMin % 60).padStart(2, "0")}`;
  const params = `data=${date}&godzina=${time24}`;

  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={{ current: anchor }} />
      <PopoverContent
        role="dialog"
        aria-label="Nowy wpis"
        side={side}
        align={align}
        sideOffset={10}
        collisionPadding={12}
        // A click on the grid toggles the entry in the calendar (onSlotClick), so it is not closed here a second time
        onInteractOutside={(e) => {
          if (
            e.target instanceof Node &&
            anchor.parentElement?.contains(e.target)
          )
            e.preventDefault();
        }}
        className="flex w-[270px] flex-col gap-px rounded-lg border-border p-1 text-sm shadow-lg"
      >
        <div className="flex items-center gap-2 pt-1 pr-1 pb-2 pl-2">
          <span className="text-sm font-semibold">Nowy wpis</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {whenText}
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Zamknij"
            onClick={onClose}
            className="ml-auto"
          >
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
        <Button variant="ghost" onClick={onBlock} className={OPTION}>
          <span
            aria-hidden="true"
            className={`${TILE} bg-success-soft text-success`}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <rect x="3" y="5" width="18" height="16" rx="2" />
              <path d="M3 10h18" />
            </svg>
          </span>
          <span className="flex flex-col">
            <span className="font-medium">Blok</span>
            <span className="text-xs text-muted-foreground">
              czas na zadania, z kategorią
            </span>
          </span>
        </Button>
        {health && (
          <Button variant="ghost" asChild className={OPTION}>
            <Link href={`/sport?nowy=bieg&${params}`}>
              <span
                aria-hidden="true"
                className={`${TILE} bg-warning/10 text-warning-foreground`}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                </svg>
              </span>
              <span className="flex flex-col">
                <span className="font-medium">Bieg</span>
                <span className="text-xs text-muted-foreground">
                  dystans, czas, tempo
                </span>
              </span>
            </Link>
          </Button>
        )}
        {health && (
          <Button variant="ghost" asChild className={OPTION}>
            <Link href={`/sport?nowy=silownia&${params}`} onClick={() => askSport("silownia")}>
              <span
                aria-hidden="true"
                className={`${TILE} bg-black/5 text-soft-foreground`}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <path d="M6.5 6.5h11M6.5 17.5h11M4 9v6M20 9v6M2 11v2M22 11v2" />
                </svg>
              </span>
              <span className="flex flex-col">
                <span className="font-medium">Siłownia</span>
                <span className="text-xs text-muted-foreground">
                  trening siłowy
                </span>
              </span>
            </Link>
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
