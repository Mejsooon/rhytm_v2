"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { formatMoney } from "@/features/pages/fields";
import type { RenewalItem } from "./load-calendar";
import { addDays, weekdayOf } from "./view-range";

const WEEKDAYS = [
  "",
  "poniedziałek",
  "wtorek",
  "środa",
  "czwartek",
  "piątek",
  "sobota",
  "niedziela",
];
const WEEKDAYS_SHORT = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
const MONTHS = [
  "",
  "stycznia",
  "lutego",
  "marca",
  "kwietnia",
  "maja",
  "czerwca",
  "lipca",
  "sierpnia",
  "września",
  "października",
  "listopada",
  "grudnia",
];
export function popoverDay(date: IsoDate, today: IsoDate): string {
  const [, month, day] = date.split("-").map(Number);
  return date === addDays(today, 1)
    ? `jutro, ${WEEKDAYS_SHORT[weekdayOf(date)]} ${day} ${MONTHS[month]}`
    : `${WEEKDAYS[weekdayOf(date)]}, ${day} ${MONTHS[month]}`;
}
const BUTTON = "h-[30px] gap-1.5 rounded-[8px] px-2.5 text-[13px]";

export function RenewalPopover({
  item,
  anchor,
  today,
  currency,
  side = "bottom",
  align = "center",
  onClose,
  onHide,
}: {
  item: RenewalItem;
  // The clicked renewal entry; detached from the DOM (for example after a refresh) it closes the popover
  anchor: HTMLElement | null;
  today: IsoDate;
  currency: string;
  side?: "bottom" | "right";
  align?: "start" | "center" | "end";
  onClose: () => void;
  onHide?: () => void;
}) {
  const connectedAnchor = anchor?.isConnected ? anchor : null;
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!connectedAnchor) onClose();
  });
  if (!connectedAnchor) return null;

  const [, nextMonth, nextDay] = item.next.split("-").map(Number);
  const facts = [
    {
      k: "Kwota",
      v: item.amount !== null ? `${formatMoney(item.amount)} ${currency}` : "—",
      isNumber: true,
    },
    {
      k: "Cykl",
      v: item.cycle === "month" ? "co miesiąc" : "co rok",
      isNumber: false,
    },
    {
      k: "Następne odnowienie",
      v: `${nextDay} ${MONTHS[nextMonth]}`,
      isNumber: true,
    },
    { k: item.categoryName, v: item.categoryLabel ?? "—", isNumber: false },
  ];

  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={{ current: connectedAnchor }} />
      <PopoverContent
        ref={content}
        role="dialog"
        aria-label={`Odnowienie ${item.title}`}
        side={side}
        align={align}
        sideOffset={side === "bottom" ? 6 : 8}
        collisionPadding={12}
        onInteractOutside={(e) => {
          // A click on the same entry closes the popover (the parent toggles it) instead of opening it again
          if (e.target instanceof Node && connectedAnchor.contains(e.target))
            e.preventDefault();
        }}
        // Focus moved elsewhere (for example a block popover returning it to its block) does not close it; a click
        // outside, Esc and "Zamknij" do
        onFocusOutside={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // The focus returns to the entry when it was in the popover or nowhere (Esc, "Zamknij"); a click on another
          // block leaves it there
          const focused = document.activeElement;
          if (
            connectedAnchor.isConnected &&
            (focused === null ||
              focused === document.body ||
              content.current?.contains(focused))
          )
            connectedAnchor.focus();
        }}
        className="relative flex max-h-(--radix-popover-content-available-height) w-[340px] flex-col overflow-y-auto rounded-[8px] border-black/[.07] p-3.5 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)]"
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
        <Badge className="h-6 gap-1.5 bg-[#f4f4f5] px-[9px] text-[#3f3f46]">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-current"
          />
          Odnowienie
        </Badge>
        <h3 className="mt-1.5 mb-0.5 pr-7 text-base leading-[22px] font-semibold break-words">
          {item.title}
        </h3>
        <span className="text-[13px] leading-[18px] text-[#52525b] tabular-nums">
          {popoverDay(item.date, today)}
        </span>
        <dl className="mt-3 mb-0 grid grid-cols-2 gap-x-3.5 gap-y-2.5 border-t border-[#f0f0f2] pt-3">
          {facts.map((fact) => (
            <div key={fact.k}>
              <dt className="text-[11px] text-muted-foreground">{fact.k}</dt>
              <dd
                className={`m-0 mt-0.5 text-[13px] font-medium break-words ${fact.isNumber ? "tabular-nums" : ""}`}
              >
                {fact.v}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-2.5 mb-0 text-xs text-[#52525b]">
          Odnowienia pochodzą z modułu Pieniądze — w kalendarzu tylko je
          widać.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3">
          <Button variant="outline" size="sm" asChild className={BUTTON}>
            {/* A system page redirects to Money, a regular page made from the template opens on its own */}
            <Link href={`/strony/${item.pageId}`}>Otwórz w Subskrypcjach</Link>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onHide}
            className={`${BUTTON} hover:bg-[#f4f4f5]`}
          >
            Ukryj odnowienia
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
