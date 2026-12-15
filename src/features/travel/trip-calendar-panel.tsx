"use client";

// Panel „W Kalendarzu” (CMTrip 07): pasek wyjazdu, bloki z rezerwacji i planu, przypomnienia o płatnościach
import Link from "next/link";

import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { calendarCount, dayText, flightLegs, tripEvents, tzShift, type TripEvent } from "./model";
import type { TripSideProps } from "./trip-side";
import { LINK, SidePanel } from "./trip-ui";

const MIES = ["STY", "LUT", "MAR", "KWI", "MAJ", "CZE", "LIP", "SIE", "WRZ", "PAŹ", "LIS", "GRU"];
const ZRODLO: Record<TripEvent["kind"], string> = { bar: "pasek", flight: "rezerwacja", booking: "rezerwacja", point: "plan", due: "płatność" };

export function TripCalendarPanel({ page, onEdit }: Pick<TripSideProps, "page" | "onEdit">) {
  const { trip } = page.data;
  const numery = new Map(flightLegs(page.data, page.timezone).map((l) => [`${l.bookingId}:${l.leg}`, l.number]));
  const roznica = tzShift(trip, page.timezone);
  // Lot przez północ ma w Kalendarzu dwie części, tu jeden wiersz
  const wpisy = tripEvents(page.data, "0000-01-01", "9999-12-31", page).filter((e) => e.part !== "second");
  return (
    <SidePanel
      id="tp-cal"
      nr="07"
      title="W Kalendarzu"
      delay={210}
      right={<span className="kk">{trip.inCalendar ? plPlural(calendarCount(page.data, page), "blok", "bloki", "bloków") : "wyłączone"}</span>}
      footer={
        <>
          <span>{`godziny lokalne${roznica ? `, ${trip.title} ${roznica}` : ""}`}</span>
          <Link href={`/kalendarz?widok=tydzien&data=${trip.start}`} className={LINK}>
            Kalendarz →
          </Link>
        </>
      }
    >
      {trip.inCalendar ? (
        <ul className="m-0 list-none px-6 pt-1 pb-2">
          {wpisy.map((e) => {
            const numer = e.kind === "flight" && numery.get(`${e.bookingId}:${e.leg}`);
            const tytul = `${e.title}${numer ? ` · ${numer}` : ""}`;
            const kiedy = e.kind === "bar" ? `do ${dayText(e.endDate)}` : e.kind === "due" ? "przypomnienie" : `${e.time}${e.part ? " (+1)" : ""}`;
            return (
              <li key={e.key} className="grid h-12 grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 border-t border-black/[.07] first:border-t-0">
                <span className="flex size-9 flex-col items-center justify-center rounded-[4px] border border-black/[.07] bg-[#fafafa]">
                  <small className="font-mono text-[11px] leading-[10px] tracking-[.06em] text-[#c2410c]">{MIES[Number(e.date.slice(5, 7)) - 1]}</small>
                  <b className="text-sm leading-4 font-semibold">{Number(e.date.slice(8))}</b>
                </span>
                <span className="flex min-w-0 flex-col">
                  <b title={tytul} className="truncate text-sm leading-5 font-medium">
                    {tytul}
                  </b>
                  <small className="truncate font-mono text-[11.5px] leading-5 text-muted-foreground">{`${dayText(e.date)} · ${kiedy}`}</small>
                </span>
                <span className="font-mono text-[11px] whitespace-nowrap text-muted-foreground">{ZRODLO[e.kind]}</span>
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
