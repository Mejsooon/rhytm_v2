"use client";

import { Plane } from "lucide-react";

import type { TripEvent } from "@/features/travel/model";
import { longDateRange, type TripBar } from "./trip-model";

export function TripBars({
  bars,
  columns,
  openKey,
  onClick,
}: {
  bars: TripBar[];
  // The grid-template-columns of the grid: the hour column and the days
  columns: string;
  openKey: string | null;
  onClick?: (event: TripEvent, anchor: HTMLElement) => void;
}) {
  if (bars.length === 0) return null;
  return (
    <div className="grid items-center gap-y-0.5 pt-[5px] pb-0.5" style={{ gridTemplateColumns: columns }}>
      <span className="row-start-1 px-2 text-right font-mono text-[11px] tracking-[.06em] text-muted-foreground uppercase">wyjazd</span>
      {bars.map((bar) => (
        <button
          key={bar.event.key}
          type="button"
          data-trip-key={bar.event.key}
          aria-haspopup="dialog"
          aria-expanded={openKey === bar.event.key}
          title={`${bar.event.title}: ${bar.text}`}
          aria-label={`Wyjazd ${bar.event.title}, ${longDateRange(bar.event)}, cały dzień`}
          onClick={(e) => onClick?.(bar.event, e.currentTarget)}
          className={`flex h-[26px] min-w-0 cursor-pointer items-center gap-[7px] overflow-hidden border-0 bg-[#0e7490] px-2.5 text-left text-xs whitespace-nowrap text-white outline-none hover:bg-[#155e75] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-expanded:shadow-[0_0_0_2px_#18181b] ${bar.cutStart ? "" : "ml-1 rounded-l-[4px]"} ${bar.cutEnd ? "" : "mr-1 rounded-r-[4px]"}`}
          style={{ gridColumn: `${bar.col + 2} / span ${bar.span}`, gridRow: bar.row + 1 }}
        >
          <Plane size={13} aria-hidden="true" className="flex-none" />
          <b className="font-semibold">{bar.event.title}</b>
          <span className="truncate">{bar.text}</span>
        </button>
      ))}
    </div>
  );
}
