"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { plPlural } from "@/features/sport/model";
import { calendarCount, hoursText, nights, timeText, tzShift, type TripContext, type TripData, type TripEvent } from "@/features/travel/model";
import { WEEKDAYS, UNCATEGORIZED_COLOR, MONTHS_GENITIVE } from "./pl";
import { tint } from "./time-grid";
import { TRIP_COLOR, tripWhen, type SkippedItem } from "./trip-model";
import { weekdayOf } from "./view-range";

const BUTTON = "h-[30px] gap-1.5 rounded-[8px] px-2.5 text-[13px]";
const longDay = (d: IsoDate) => `${WEEKDAYS[weekdayOf(d)]}, ${Number(d.slice(8))} ${MONTHS_GENITIVE[Number(d.slice(5, 7)) - 1]}`;

function footnote(e: TripEvent, trip: TripData["trip"]): string {
  if (e.kind === "bar") return `Stałe bloki i treningi pomijamy w dni wyjazdu.${trip.keep.length ? ` Zostaje to, co zabierasz: ${trip.keep.join(", ")}.` : ""}`;
  if (e.kind === "due") return "Przypomnienie dzień przed terminem rezerwacji. Nie zajmuje czasu.";
  if (e.kind !== "point") return "Z rezerwacji w Podróżach. Godziny zmienisz w rezerwacji.";
  const duration = (e.endMin ?? 0) - (e.startMin ?? 0);
  return `Z planu wyjazdu. Zmiana tutaj zmienia też plan.${e.guessedEnd ? ` Bez „do” przyjęliśmy ${duration === 60 ? "godzinę" : hoursText(duration)}.` : ""}`;
}

export function TripPopover({
  item,
  data,
  context,
  skippedCount,
  skippedShown,
  onToggleSkipped,
  onRemove,
  onRestore,
  anchor,
  side = "right",
  align = "start",
  onClose,
}: {
  item: { type: "entry"; event: TripEvent } | { type: "skipped"; skip: SkippedItem };
  data: TripData;
  context: TripContext;
  // how many items the trip skips and whether they are shown now (bar)
  skippedCount: number;
  skippedShown: boolean;
  onToggleSkipped: () => void;
  onRemove: (event: TripEvent) => void;
  onRestore: (skip: SkippedItem) => void;
  // The clicked entry; detached from the DOM it closes the popover
  anchor: HTMLElement | null;
  side?: "right" | "bottom";
  align?: "start" | "end";
  onClose: () => void;
}) {
  const connectedAnchor = anchor?.isConnected ? anchor : null;
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!connectedAnchor) onClose();
  });
  if (!connectedAnchor) return null;

  const { trip } = data;
  const offset = tzShift(trip, context.timezone);
  const e = item.type === "entry" ? item.event : null;
  const s = item.type === "skipped" ? item.skip : null;
  const title = e?.title ?? s?.title ?? "";
  const color = tint(s ? (s.color ?? UNCATEGORIZED_COLOR) : TRIP_COLOR);
  const badge = s ? (s.training ? "Trening" : (s.categoryName ?? "Bez kategorii")) : e?.kind === "due" ? "Płatność" : "Podróże";
  const whenText = e ? tripWhen(e, longDay) : s ? `${longDay(s.date)} · ${timeText(s.startMin, context.clock)}–${timeText(s.endMin, context.clock)}` : "";
  const rows =
    e?.kind === "bar"
      ? [
          { k: "Noce", v: String(nights(trip)) },
          { k: "Godziny", v: offset ? `lokalne, ${offset}` : "bez zmiany strefy" },
          { k: "Loty i plan", v: plPlural(calendarCount(data, context), "blok", "bloki", "bloków") },
          { k: "Pominięte", v: plPlural(skippedCount, "blok", "bloki", "bloków") },
        ]
      : (e?.rows ?? []);

  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={{ current: connectedAnchor }} />
      <PopoverContent
        ref={content}
        role="dialog"
        aria-label={title}
        side={side}
        align={align}
        sideOffset={side === "bottom" ? 6 : 8}
        collisionPadding={12}
        onInteractOutside={(ev) => {
          // A click on the same entry closes the popover (the parent toggles it) instead of opening it again
          if (ev.target instanceof Node && connectedAnchor.contains(ev.target)) ev.preventDefault();
        }}
        onFocusOutside={(ev) => ev.preventDefault()}
        onCloseAutoFocus={(ev) => {
          ev.preventDefault();
          const focused = document.activeElement;
          // An entry removed from the calendar took the focus with it: go back to the bar of its trip
          if (!connectedAnchor.isConnected) return document.querySelector<HTMLElement>(`[data-trip-key^="trip:${trip.id}"]`)?.focus();
          if ((focused === null || focused === document.body || content.current?.contains(focused))) connectedAnchor.focus();
        }}
        className="relative flex max-h-(--radix-popover-content-available-height) w-[300px] flex-col overflow-y-auto rounded-[8px] border-black/[.07] p-3.5 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)]"
      >
        <Button variant="ghost" size="icon-xs" aria-label="Zamknij" onClick={onClose} className="absolute top-2.5 right-2.5 size-[26px] rounded-[6px] text-[#52525b] hover:bg-[#f4f4f5]">
          <X className="size-3.5" aria-hidden="true" />
        </Button>
        <Badge className="h-6 gap-1.5 px-[9px]" style={{ background: color.background, color: color.text }}>
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {badge}
        </Badge>
        <h3 className="mt-1.5 mb-0.5 pr-7 text-base leading-[22px] font-semibold break-words">{title}</h3>
        <span className="text-[13px] leading-[18px] text-[#52525b] tabular-nums">{whenText}</span>
        {rows.length > 0 && (
          <dl className="mt-3 mb-0 grid grid-cols-2 gap-x-3.5 gap-y-2.5 border-t border-[#f0f0f2] pt-3">
            {rows.map((row) => (
              <div key={row.k}>
                <dt className="text-[11px] text-muted-foreground">{row.k}</dt>
                <dd className="m-0 mt-0.5 text-[13px] font-medium break-words tabular-nums">{row.v}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-2.5 mb-0 text-xs text-[#52525b]">
          {e ? footnote(e, trip) : "Pominięty, bo w tym czasie trwa wyjazd. Nie liczy się do statystyk."}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3">
          <Button variant="outline" size="sm" asChild className={BUTTON}>
            <Link href={`/podroze/${trip.id}`}>Otwórz wyjazd</Link>
          </Button>
          {e && e.startMin !== null && (
            <Button variant="ghost" size="sm" className={BUTTON} onClick={() => onRemove(e)}>
              Usuń z Kalendarza
            </Button>
          )}
          {e?.kind === "bar" && skippedCount > 0 && (
            <Button variant="ghost" size="sm" className={BUTTON} onClick={onToggleSkipped}>
              {skippedShown ? "Ukryj pominięte" : "Pokaż pominięte"}
            </Button>
          )}
          {s && (
            <Button variant="ghost" size="sm" className={BUTTON} onClick={() => onRestore(s)}>
              Przywróć
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
