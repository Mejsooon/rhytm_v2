"use client";

import Link from "next/link";

import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { calendarCount, dayText, flightLegs, tripEvents, tzShift, type TripEvent } from "./model";
import type { TripSideProps } from "./trip-side";
import { LINK, SidePanel } from "./trip-ui";

const MONTHS = ["STY", "LUT", "MAR", "KWI", "MAJ", "CZE", "LIP", "SIE", "WRZ", "PAŹ", "LIS", "GRU"];
const SOURCE: Record<TripEvent["kind"], string> = { bar: "pasek", flight: "rezerwacja", booking: "rezerwacja", point: "plan", due: "płatność" };

export function TripCalendarPanel({ page, onEdit }: Pick<TripSideProps, "page" | "onEdit">) {
  const { trip } = page.data;
  const flightNumbers = new Map(flightLegs(page.data, page.timezone).map((l) => [`${l.bookingId}:${l.leg}`, l.number]));
  const shift = tzShift(trip, page.timezone);
  // A flight over midnight has two parts in the calendar, here one row
  const entries = tripEvents(page.data, "0000-01-01", "9999-12-31", page).filter((e) => e.part !== "second");
  return (
    <SidePanel
      id="tp-cal"
      number="07"
      title="W Kalendarzu"
      delay={210}
      right={<span className="kk">{trip.inCalendar ? plPlural(calendarCount(page.data, page), "blok", "bloki", "bloków") : "wyłączone"}</span>}
      footer={
        <>
          <span>{`godziny lokalne${shift ? `, ${trip.title} ${shift}` : ""}`}</span>
          <Link href={`/kalendarz?widok=tydzien&data=${trip.start}`} className={LINK}>
            Kalendarz →
          </Link>
        </>
      }
    >
      {trip.inCalendar ? (
        <ul className="m-0 list-none px-6 pt-1 pb-2">
          {entries.map((e) => {
            const flightNumber = e.kind === "flight" && flightNumbers.get(`${e.bookingId}:${e.leg}`);
            const title = `${e.title}${flightNumber ? ` · ${flightNumber}` : ""}`;
            const when = e.kind === "bar" ? `do ${dayText(e.endDate)}` : e.kind === "due" ? "przypomnienie" : `${e.time}${e.part ? " (+1)" : ""}`;
            return (
              <li key={e.key} className="grid h-12 grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 border-t border-black/[.07] first:border-t-0">
                <span className="flex size-9 flex-col items-center justify-center rounded-[4px] border border-black/[.07] bg-[#fafafa]">
                  <small className="font-mono text-[11px] leading-[10px] tracking-[.06em] text-[#c2410c]">{MONTHS[Number(e.date.slice(5, 7)) - 1]}</small>
                  <b className="text-sm leading-4 font-semibold">{Number(e.date.slice(8))}</b>
                </span>
                <span className="flex min-w-0 flex-col">
                  <b title={title} className="truncate text-sm leading-5 font-medium">
                    {title}
                  </b>
                  <small className="truncate font-mono text-[11.5px] leading-5 text-muted-foreground">{`${dayText(e.date)} · ${when}`}</small>
                </span>
                <span className="font-mono text-[11px] whitespace-nowrap text-muted-foreground">{SOURCE[e.kind]}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mx-6 my-3 rounded-[6px] border border-dashed border-black/[.14] px-3 py-2.5 text-[13px] leading-5 text-muted-foreground">
          Wyjazd nie trafia do Kalendarza. Włączysz w oknie{" "}
          <button type="button" className={cn(LINK, "ml-0")} onClick={onEdit}>
            Edytuj wyjazd
          </button>
          .
        </p>
      )}
    </SidePanel>
  );
}
