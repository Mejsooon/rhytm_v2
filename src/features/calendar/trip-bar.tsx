"use client";

// Rząd „wyjazd” nad siatką godzin wg CMCalendar.dc.html (.trrow, .trbar): jeden pasek na wyjazd, ucięty na granicy
// zakresu ze strzałką. Nachodzące wyjazdy stoją w kolejnych rzędach (tripBars).
import { Plane } from "lucide-react";

import type { TripEvent } from "@/features/travel/model";
import { terminDlugo, type TripBar } from "./trip-model";

export function TripBars({
  bars,
  columns,
  openKey,
  onClick,
}: {
  bars: TripBar[];
  // grid-template-columns siatki: kolumna godzin i dni
  columns: string;
  openKey: string | null;
  onClick?: (event: TripEvent, anchor: HTMLElement) => void;
}) {
  if (bars.length === 0) return null;
  return (
    <div className="grid items-center gap-y-0.5 pt-[5px] pb-0.5" style={{ gridTemplateColumns: columns }}>
      <span className="row-start-1 px-2 text-right font-mono text-[10.5px] tracking-[.06em] text-muted-foreground uppercase">wyjazd</span>
      {bars.map((p) => (
        <button
          key={p.event.key}
          type="button"
          data-trip-key={p.event.key}
          aria-haspopup="dialog"
          aria-expanded={openKey === p.event.key}
          title={`${p.event.title}: ${p.text}`}
          aria-label={`Wyjazd ${p.event.title}, ${terminDlugo(p.event)}, cały dzień`}
          onClick={(e) => onClick?.(p.event, e.currentTarget)}
          className={`flex h-[26px] min-w-0 cursor-pointer items-center gap-[7px] overflow-hidden border-0 bg-[#0e7490] px-2.5 text-left text-xs whitespace-nowrap text-white outline-none hover:bg-[#155e75] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-expanded:shadow-[0_0_0_2px_#18181b] ${p.cutStart ? "" : "ml-1 rounded-l-[4px]"} ${p.cutEnd ? "" : "mr-1 rounded-r-[4px]"}`}
          style={{ gridColumn: `${p.col + 2} / span ${p.span}`, gridRow: p.row + 1 }}
        >
          <Plane size={13} aria-hidden="true" className="flex-none" />
          <b className="font-semibold">{p.event.title}</b>
          <span className="truncate opacity-85">{p.text}</span>
        </button>
      ))}
    </div>
  );
}
