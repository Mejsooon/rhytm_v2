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
import type { PageDate } from "./load-calendar";
import { popoverDay } from "./renewal-popover";

const BUTTON = "h-[30px] gap-1.5 rounded-[8px] px-2.5 text-[13px]";

export function PageDatePopover({
  item,
  anchor,
  today,
  side = "bottom",
  align = "center",
  onClose,
  onHide,
}: {
  item: PageDate;
  // The clicked entry; detached from the DOM it closes the popover
  anchor: HTMLElement | null;
  today: IsoDate;
  side?: "bottom" | "right";
  align?: "start" | "center" | "end";
  onClose: () => void;
  onHide: () => void;
}) {
  const connectedAnchor = anchor?.isConnected ? anchor : null;
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!connectedAnchor) onClose();
  });
  if (!connectedAnchor) return null;

  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={{ current: connectedAnchor }} />
      <PopoverContent
        ref={content}
        role="dialog"
        aria-label={`Data ze Stron ${item.title}`}
        side={side}
        align={align}
        sideOffset={side === "bottom" ? 6 : 8}
        collisionPadding={12}
        onInteractOutside={(e) => {
          // A click on the same entry closes the popover (the parent toggles it) instead of opening it again
          if (e.target instanceof Node && connectedAnchor.contains(e.target))
            e.preventDefault();
        }}
        onFocusOutside={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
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
        <Badge className="h-6 gap-1.5 bg-[#eef2fd] px-[9px] text-[#2643a8]">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          Data ze Stron
        </Badge>
        <h3 className="mt-1.5 mb-0.5 pr-7 text-base leading-[22px] font-semibold break-words">
          {item.title}
        </h3>
        <span className="text-[13px] leading-[18px] text-[#52525b] tabular-nums">
          {popoverDay(item.date, today)}
        </span>
        <dl className="mt-3 mb-0 grid grid-cols-2 gap-x-3.5 gap-y-2.5 border-t border-[#f0f0f2] pt-3">
          <div>
            <dt className="text-[11px] text-[#6b6b73]">Strona</dt>
            <dd className="m-0 mt-0.5 text-[13px] font-medium break-words">
              {item.pageTitle}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-[#6b6b73]">Kolumna</dt>
            <dd className="m-0 mt-0.5 text-[13px] font-medium break-words">
              {item.fieldName}
            </dd>
          </div>
        </dl>
        <p className="mt-2.5 mb-0 text-xs text-[#52525b]">
          Datę zmienisz w tabeli — w kalendarzu tylko ją widać i nie zajmuje
          czasu.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3">
          <Button variant="outline" size="sm" asChild className={BUTTON}>
            <Link href={`/strony/${item.pageId}?wiersz=${item.rowId}`}>Otwórz w Stronach</Link>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onHide}
            className={`${BUTTON} hover:bg-[#f4f4f5]`}
          >
            Ukryj daty ze Stron
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
