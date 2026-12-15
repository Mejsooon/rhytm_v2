"use client";

// Dymek treningu wg CMCalendar.dc.html (.popv, wariant „wo”): plakietka „Trening”, tytuł, termin, plakietka stanu,
// krótkie fakty z wpisu i „Przejdź do treningu”. Tylko podgląd: trening zmienia się w module Sport.
// Kotwiczenie i fokus jak w BlockPopover (Radix Popover przy klikniętym wpisie); Esc, „Zamknij” i klik obok zamykają.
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
import { DNI_PELNE, MIESIACE_DOP } from "./pl";
import { weekdayOf } from "./view-range";

// Plakietka stanu: kolory jak przy blokach (zrobione i trwa zielone, do potwierdzenia żółte, niezrobione czerwone)
const STAN: Record<SportStatus, string> = {
  done: "bg-[#ecf5ee] text-[#2f5239]",
  live: "bg-[#ecf5ee] text-[#2f5239]",
  toConfirm: "bg-[#fdf4d7] text-[#7a5a06]",
  missed: "bg-[#fdecec] text-[#b42318]",
  planned: "bg-[#f4f4f5] text-[#52525b]",
};
const RODZAJ = { run: "Bieg", gym: "Siłownia", other: "Inna aktywność" };
// .btn.s z makiety: 30 px, promień 8 px, 13 px
const PRZYCISK = "h-[30px] gap-1.5 rounded-[8px] px-2.5 text-[13px]";

export function TrainingPopover({
  item,
  status,
  anchor,
  onClose,
  clock = "24",
  side = "right",
  align = "start",
}: {
  item: SportItem;
  status: SportStatus;
  // Kliknięty trening; odłączony od DOM (np. po odświeżeniu) zamyka dymek
  anchor: HTMLElement | null;
  onClose: () => void;
  clock?: "24" | "12";
  // Tydzień i miesiąc: obok wpisu; agenda ma wiersze na całą szerokość, więc otwiera pod wierszem
  side?: "right" | "bottom";
  align?: "start" | "end";
}) {
  const kotwica = anchor?.isConnected ? anchor : null;
  useEffect(() => {
    if (!kotwica) onClose();
  });
  if (!kotwica) return null;

  const czas = Math.min(item.durationMin, 1440 - item.startMin);
  const koniec = item.startMin + czas;
  const godziny = `${formatClockTime(Math.floor(item.startMin / 60), item.startMin % 60, clock)}–${formatClockTime(Math.floor(koniec / 60), koniec % 60, clock)}`;
  const [, miesiac, dzien] = item.date.split("-").map(Number);
  const kiedy = `${DNI_PELNE[weekdayOf(item.date)]}, ${dzien} ${MIESIACE_DOP[miesiac - 1]} · ${godziny}`;

  // Tylko to, co wpis naprawdę ma: bez dystansu i czasu brak wiersza
  const fakty = [
    { k: "Rodzaj", v: RODZAJ[item.kind] + (item.templateId !== null && item.sessionId === null ? " · z szablonu" : "") },
    ...(item.distanceKm !== null ? [{ k: item.planned ? "Plan" : "Dystans", v: `${formatKm(item.distanceKm)} km` }] : []),
    ...(item.durationS !== null
      ? [{ k: "Czas", v: formatDuration(item.durationS) }]
      : item.planned
        ? [{ k: "Czas", v: formatMinutes(czas) }]
        : []),
  ];

  return (
    <Popover open onOpenChange={(otwarty) => !otwarty && onClose()}>
      <PopoverAnchor virtualRef={{ current: kotwica }} />
      <PopoverContent
        role="dialog"
        aria-label={`Trening ${item.title}`}
        side={side}
        align={align}
        sideOffset={8}
        collisionPadding={12}
        onInteractOutside={(e) => {
          // Klik w ten sam wpis zamyka dymek (przełącza go rodzic), nie otwiera od nowa
          if (e.target instanceof Node && kotwica.contains(e.target))
            e.preventDefault();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // Klik w inny wpis otworzył już następny dymek: oddanie fokusu zamknęłoby go od razu
          if (kotwica.isConnected && !document.querySelector("[data-slot=popover-content]")) kotwica.focus();
        }}
        // .popv: 300 px, padding 14 px, promień 8 px, ramka czarna 7%, cień shadow-lg
        className="relative flex max-h-(--radix-popover-content-available-height) w-[300px] flex-col overflow-y-auto rounded-[8px] border-black/[.07] p-3.5 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)]"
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
        {/* .pill w kolorze Sportu z kropką */}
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
          {kiedy}
        </span>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge className={`h-6 gap-1.5 px-[9px] ${STAN[status]}`}>
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
            {SPORT_STATUS_LABEL[status]}
          </Badge>
        </div>
        <dl className="mt-3 mb-0 grid grid-cols-2 gap-x-3.5 gap-y-2.5 border-t border-[#f0f0f2] pt-3">
          {fakty.map((f) => (
            <div key={f.k}>
              <dt className="text-[11px] text-muted-foreground">{f.k}</dt>
              <dd className="m-0 mt-0.5 text-[13px] font-medium break-words tabular-nums">
                {f.v}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-2.5 mb-0 text-[13px] leading-[18px] text-[#52525b]">
          Szczegóły treningu są w module Sport.
        </p>
        {/* .pf: kreska #f0f0f2, odstęp 6 px */}
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3">
          <Button variant="outline" size="sm" asChild className={PRZYCISK}>
            <Link href={sportItemHref(item)}>Przejdź do treningu</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
