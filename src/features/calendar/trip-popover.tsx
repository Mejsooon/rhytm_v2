"use client";

// Dymek wpisu wyjazdu i zajęcia pominiętego na czas wyjazdu wg CMCalendar.dc.html (open="trip", .popv): plakietka,
// tytuł, termin, wiersze, dopisek i przyciski. Kotwiczenie i fokus jak w TermPopover.
import { useEffect, useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { plPlural } from "@/features/sport/model";
import { calendarCount, hoursText, nights, timeText, tzShift, type TripContext, type TripData, type TripEvent } from "@/features/travel/model";
import { DNI_PELNE, KOLOR_BRAK, MIESIACE_DOP } from "./pl";
import { odcien } from "./time-grid";
import { KOLOR_WYJAZDU, tripWhen, type SkippedItem } from "./trip-model";
import { weekdayOf } from "./view-range";

// .btn.s z makiety: 30 px, promień 8 px, 13 px
const PRZYCISK = "h-[30px] gap-1.5 rounded-[8px] px-2.5 text-[13px]";
const dzienSlownie = (d: IsoDate) => `${DNI_PELNE[weekdayOf(d)]}, ${Number(d.slice(8))} ${MIESIACE_DOP[Number(d.slice(5, 7)) - 1]}`;

function dopisek(e: TripEvent, trip: TripData["trip"]): string {
  if (e.kind === "bar") return `Stałe bloki i treningi pomijamy w dni wyjazdu.${trip.keep.length ? ` Zostaje to, co zabierasz: ${trip.keep.join(", ")}.` : ""}`;
  if (e.kind === "due") return "Przypomnienie dzień przed terminem rezerwacji. Nie zajmuje czasu.";
  if (e.kind !== "point") return "Z rezerwacji w Podróżach. Godziny zmienisz w rezerwacji.";
  const czas = (e.endMin ?? 0) - (e.startMin ?? 0);
  return `Z planu wyjazdu. Zmiana tutaj zmienia też plan.${e.guessedEnd ? ` Bez „do” przyjęliśmy ${czas === 60 ? "godzinę" : hoursText(czas)}.` : ""}`;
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
  item: { typ: "wpis"; event: TripEvent } | { typ: "pominiety"; skip: SkippedItem };
  data: TripData;
  context: TripContext;
  // ile zajęć wyjazd pomija i czy są teraz odsłonięte (pasek)
  skippedCount: number;
  skippedShown: boolean;
  onToggleSkipped: () => void;
  onRemove: (event: TripEvent) => void;
  onRestore: (skip: SkippedItem) => void;
  // Kliknięty wpis; odłączony od DOM zamyka dymek
  anchor: HTMLElement | null;
  side?: "right" | "bottom";
  align?: "start" | "end";
  onClose: () => void;
}) {
  const kotwica = anchor?.isConnected ? anchor : null;
  const tresc = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!kotwica) onClose();
  });
  if (!kotwica) return null;

  const { trip } = data;
  const roznica = tzShift(trip, context.timezone);
  const e = item.typ === "wpis" ? item.event : null;
  const s = item.typ === "pominiety" ? item.skip : null;
  const tytul = e?.title ?? s?.title ?? "";
  const kolor = odcien(s ? (s.color ?? KOLOR_BRAK) : KOLOR_WYJAZDU);
  const plakietka = s ? (s.training ? "Trening" : (s.categoryName ?? "Bez kategorii")) : e?.kind === "due" ? "Płatność" : "Podróże";
  const kiedy = e ? tripWhen(e, dzienSlownie) : s ? `${dzienSlownie(s.date)} · ${timeText(s.startMin, context.clock)}–${timeText(s.endMin, context.clock)}` : "";
  const wiersze =
    e?.kind === "bar"
      ? [
          { k: "Noce", v: String(nights(trip)) },
          { k: "Godziny", v: roznica ? `lokalne, ${roznica}` : "bez zmiany strefy" },
          { k: "Loty i plan", v: plPlural(calendarCount(data, context), "blok", "bloki", "bloków") },
          { k: "Pominięte", v: plPlural(skippedCount, "blok", "bloki", "bloków") },
        ]
      : (e?.rows ?? []);

  return (
    <Popover open onOpenChange={(otwarty) => !otwarty && onClose()}>
      <PopoverAnchor virtualRef={{ current: kotwica }} />
      <PopoverContent
        ref={tresc}
        role="dialog"
        aria-label={tytul}
        side={side}
        align={align}
        sideOffset={side === "bottom" ? 6 : 8}
        collisionPadding={12}
        onInteractOutside={(ev) => {
          // Klik w ten sam wpis zamyka dymek (przełącza go rodzic), nie otwiera od nowa
          if (ev.target instanceof Node && kotwica.contains(ev.target)) ev.preventDefault();
        }}
        onFocusOutside={(ev) => ev.preventDefault()}
        onCloseAutoFocus={(ev) => {
          ev.preventDefault();
          const aktywny = document.activeElement;
          // Wpis usunięty z Kalendarza zniknął razem z fokusem: wracamy na pasek jego wyjazdu
          if (!kotwica.isConnected) return document.querySelector<HTMLElement>(`[data-trip-key^="trip:${trip.id}"]`)?.focus();
          if ((aktywny === null || aktywny === document.body || tresc.current?.contains(aktywny))) kotwica.focus();
        }}
        className="relative flex max-h-(--radix-popover-content-available-height) w-[300px] flex-col overflow-y-auto rounded-[8px] border-black/[.07] p-3.5 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)]"
      >
        <Button variant="ghost" size="icon-xs" aria-label="Zamknij" onClick={onClose} className="absolute top-2.5 right-2.5 size-[26px] rounded-[6px] text-[#52525b] hover:bg-[#f4f4f5]">
          <X className="size-3.5" aria-hidden="true" />
        </Button>
        <Badge className="h-6 gap-1.5 px-[9px]" style={{ background: kolor.tlo, color: kolor.tekst }}>
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {plakietka}
        </Badge>
        <h3 className="mt-1.5 mb-0.5 pr-7 text-base leading-[22px] font-semibold break-words">{tytul}</h3>
        <span className="text-[13px] leading-[18px] text-[#52525b] tabular-nums">{kiedy}</span>
        {wiersze.length > 0 && (
          <dl className="mt-3 mb-0 grid grid-cols-2 gap-x-3.5 gap-y-2.5 border-t border-[#f0f0f2] pt-3">
            {wiersze.map((w) => (
              <div key={w.k}>
                <dt className="text-[11px] text-muted-foreground">{w.k}</dt>
                <dd className="m-0 mt-0.5 text-[13px] font-medium break-words tabular-nums">{w.v}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-2.5 mb-0 text-xs text-[#52525b]">
          {e ? dopisek(e, trip) : "Pominięty, bo w tym czasie trwa wyjazd. Nie liczy się do statystyk."}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3">
          <Button variant="outline" size="sm" asChild className={PRZYCISK}>
            <Link href={`/podroze/${trip.id}`}>Otwórz wyjazd</Link>
          </Button>
          {e && e.startMin !== null && (
            <Button variant="ghost" size="sm" className={PRZYCISK} onClick={() => onRemove(e)}>
              Usuń z Kalendarza
            </Button>
          )}
          {e?.kind === "bar" && skippedCount > 0 && (
            <Button variant="ghost" size="sm" className={PRZYCISK} onClick={onToggleSkipped}>
              {skippedShown ? "Ukryj pominięte" : "Pokaż pominięte"}
            </Button>
          )}
          {s && (
            <Button variant="ghost" size="sm" className={PRZYCISK} onClick={() => onRestore(s)}>
              Przywróć
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
