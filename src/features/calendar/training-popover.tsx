"use client";

import { useEffect } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import {
  SPORT_COLOR,
  SPORT_STATUS_LABEL,
  formatDuration,
  formatKm,
  formatMinutes,
  sportItemHref,
  type SportItem,
  type SportStatus,
} from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import { WEEKDAYS, MONTHS_GENITIVE } from "./pl";
import { weekdayOf } from "./view-range";

const STATUS_CLASS: Record<SportStatus, string> = {
  done: "bg-[#ecf5ee] text-[#2f5239]",
  live: "bg-[#ecf5ee] text-[#2f5239]",
  toConfirm: "bg-[#fdf4d7] text-[#7a5a06]",
  missed: "bg-[#fdecec] text-[#b42318]",
  planned: "bg-[#f4f4f5] text-[#52525b]",
};
const KIND = { run: "Bieg", gym: "Siłownia", other: "Inna aktywność" };
const BUTTON = "h-[30px] gap-1.5 rounded-[8px] px-2.5 text-[13px]";

export function TrainingPopover({
  item,
  status,
  anchor,
  onClose,
  onDuplicate,
  onMove,
  clock = "24",
  side = "right",
  align = "start",
}: {
  item: SportItem;
  status: SportStatus;
  // The clicked workout; detached from the DOM (for example after a refresh) it closes the popover
  anchor: HTMLElement | null;
  onClose: () => void;
  onDuplicate: () => void;
  onMove: () => void;
  clock?: "24" | "12";
  // Agenda rows take the full width, so there it opens below the row
  side?: "right" | "bottom";
  align?: "start" | "end";
}) {
  const connectedAnchor = anchor?.isConnected ? anchor : null;
  useEffect(() => {
    if (!connectedAnchor) onClose();
  });
  if (!connectedAnchor) return null;

  const duration = Math.min(item.durationMin, 1440 - item.startMin);
  const end = item.startMin + duration;
  const timeRange = `${formatClockTime(Math.floor(item.startMin / 60), item.startMin % 60, clock)}–${formatClockTime(Math.floor(end / 60), end % 60, clock)}`;
  const [, month, day] = item.date.split("-").map(Number);
  const whenText = `${WEEKDAYS[weekdayOf(item.date)]}, ${day} ${MONTHS_GENITIVE[month - 1]} · ${timeRange}`;

  // Only what the entry really has: no row without a distance or a duration
  const facts = [
    { k: "Rodzaj", v: KIND[item.kind] + (item.templateId !== null && item.sessionId === null ? " · z szablonu" : "") },
    ...(item.distanceKm !== null ? [{ k: item.planned ? "Plan" : "Dystans", v: `${formatKm(item.distanceKm)} km` }] : []),
    ...(item.durationS !== null
      ? [{ k: "Czas", v: formatDuration(item.durationS) }]
      : item.planned
        ? [{ k: "Czas", v: formatMinutes(duration) }]
        : []),
  ];

  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={{ current: connectedAnchor }} />
      <PopoverContent
        role="dialog"
        aria-label={`Trening ${item.title}`}
        side={side}
        align={align}
        sideOffset={8}
        collisionPadding={12}
        onInteractOutside={(e) => {
          // A click on the same entry closes the popover (the parent toggles it) instead of opening it again
          if (e.target instanceof Node && connectedAnchor.contains(e.target))
            e.preventDefault();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // A click on another entry has already opened the next popover: returning the focus would close it at once
          if (connectedAnchor.isConnected && !document.querySelector("[data-slot=popover-content]")) connectedAnchor.focus();
        }}
        className="relative flex max-h-(--radix-popover-content-available-height) w-[344px] flex-col overflow-y-auto rounded-[8px] border-black/[.07] p-3.5 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)]"
      >
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Zamknij"
          onClick={onClose}
          className="absolute top-2.5 right-2.5 size-[26px] rounded-[6px] text-[#52525b] hover:bg-[#f4f4f5]"
        >
          <X className="size-3.5" aria-hidden="true" />
        </Button>
        <Badge
          className="h-6 gap-1.5 px-[9px]"
          style={{ background: `${SPORT_COLOR}1a`, color: SPORT_COLOR }}
        >
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          Trening
        </Badge>
        <h3 className="mt-1.5 mb-0.5 pr-7 text-base leading-[22px] font-semibold break-words">
          {item.title}
        </h3>
        <span className="text-[13px] leading-[18px] text-[#52525b] tabular-nums">
          {whenText}
        </span>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge className={`h-6 gap-1.5 px-[9px] ${STATUS_CLASS[status]}`}>
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
            {SPORT_STATUS_LABEL[status]}
          </Badge>
        </div>
        <dl className="mt-3 mb-0 grid grid-cols-2 gap-x-3.5 gap-y-2.5 border-t border-[#f0f0f2] pt-3">
          {facts.map((f) => (
            <div key={f.k}>
              <dt className="text-xs text-muted-foreground">{f.k}</dt>
              <dd className="m-0 mt-0.5 text-[13px] font-medium break-words tabular-nums">
                {f.v}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-2.5 mb-0 text-[13px] leading-[18px] text-[#52525b]">
          Szczegóły treningu są w module Sport.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3">
          <Button variant="outline" size="sm" asChild className={BUTTON}>
            <Link href={sportItemHref(item)}>Otwórz trening</Link>
          </Button>
          <Button variant="outline" size="sm" onClick={onDuplicate} className={BUTTON}>
            Duplikuj
          </Button>
          {status !== "done" && (
            <Button variant="outline" size="sm" onClick={onMove} className={BUTTON}>
              Przenieś
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
