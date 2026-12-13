"use client";

// Dymek terminu kursu wg CMCalendar.dc.html (open="term", dymek .rnp): plakietka „Termin kursu” w żółtym,
// nazwa, dzień, lista Kurs / Godzina, dopisek o Nauce i „Otwórz kurs”. Tylko podgląd.
// Kotwiczenie i zamykanie jak w RenewalPopover.
import { useEffect, useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { formatClockTime } from "@/lib/time/timezones";
import type { TermItem } from "./load-calendar";
import { DNI, MIESIACE } from "./renewal-popover";
import { weekdayOf } from "./view-range";

// .btn.s z makiety: 30 px, promień 8 px, 13 px
const PRZYCISK = "h-[30px] gap-1.5 rounded-[8px] px-2.5 text-[13px]";

export function TermPopover({
  item,
  anchor,
  clock,
  side = "bottom",
  align = "center",
  onClose,
}: {
  item: TermItem;
  // Kliknięty znacznik terminu; odłączony od DOM zamyka dymek
  anchor: HTMLElement | null;
  clock: "24" | "12";
  side?: "bottom" | "right";
  align?: "start" | "center" | "end";
  onClose: () => void;
}) {
  const kotwica = anchor?.isConnected ? anchor : null;
  const tresc = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!kotwica) onClose();
  });
  if (!kotwica) return null;

  const [, miesiac, dzien] = item.date.split("-").map(Number);
  const kiedy = `${DNI[weekdayOf(item.date)]}, ${dzien} ${MIESIACE[miesiac]}`;
  const godzina =
    item.startMin === null
      ? "cały dzień"
      : formatClockTime(Math.floor(item.startMin / 60), item.startMin % 60, clock);

  return (
    <Popover open onOpenChange={(otwarty) => !otwarty && onClose()}>
      <PopoverAnchor virtualRef={{ current: kotwica }} />
      <PopoverContent
        ref={tresc}
        role="dialog"
        aria-label={`Termin kursu ${item.name}`}
        side={side}
        align={align}
        sideOffset={side === "bottom" ? 6 : 8}
        collisionPadding={12}
        onInteractOutside={(e) => {
          // Klik w ten sam znacznik zamyka dymek (przełącza go rodzic), nie otwiera od nowa
          if (e.target instanceof Node && kotwica.contains(e.target))
            e.preventDefault();
        }}
        onFocusOutside={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          const aktywny = document.activeElement;
          if (
            kotwica.isConnected &&
            (aktywny === null ||
              aktywny === document.body ||
              tresc.current?.contains(aktywny))
          )
            kotwica.focus();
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
        {/* .pill TMS: żółta z kropką */}
        <Badge className="h-6 gap-1.5 bg-[#fdf6dc] px-[9px] text-[#7a5a06]">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          Termin kursu
        </Badge>
        <h3 className="mt-1.5 mb-0.5 pr-7 text-base leading-[22px] font-semibold break-words">
          {item.name}
        </h3>
        <span className="text-[13px] leading-[18px] text-[#52525b] tabular-nums">
          {kiedy}
        </span>
        <dl className="mt-3 mb-0 grid grid-cols-2 gap-x-3.5 gap-y-2.5 border-t border-[#f0f0f2] pt-3">
          <div>
            <dt className="text-[11px] text-[#71717a]">Kurs</dt>
            <dd className="m-0 mt-0.5 text-[13px] font-medium break-words">
              {item.courseTitle}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-[#71717a]">Godzina</dt>
            <dd className="m-0 mt-0.5 text-[13px] font-medium tabular-nums">
              {godzina}
            </dd>
          </div>
        </dl>
        <p className="mt-2.5 mb-0 text-xs text-[#52525b]">
          Terminy pochodzą z kursów w Nauce — w kalendarzu tylko je widać i nie
          zajmują czasu.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3">
          <Button variant="outline" size="sm" asChild className={PRZYCISK}>
            <Link href={`/nauka/kursy?kurs=${item.courseId}`}>Otwórz kurs</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
