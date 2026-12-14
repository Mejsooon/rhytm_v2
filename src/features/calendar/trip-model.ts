// Wyjazdy w Kalendarzu: rzędy pasków, teksty paska i wpisy gotowe do siatki. Reguły wyjazdu są w features/travel/model.ts.
import type { IsoDate } from "@/components/controls/calendar-math";
import { dm, rangeLong, rangeText, tzShift, type SkipItem, type TripData, type TripEvent } from "@/features/travel/model";
import { addDays, weekdayOf } from "./view-range";

// Kolor wpisów wyjazdu (makieta TRC)
export const KOLOR_WYJAZDU = "#0e7490";
const DNI_KROTKO = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];

// Wpis z godziną w kształcie siatki (układ i przeciąganie liczą długością)
export type TripBlock = TripEvent & { startMin: number; endMin: number; durationMin: number };
export const tripBlocks = (events: TripEvent[]): TripBlock[] =>
  events.flatMap((e) => (e.startMin === null || e.endMin === null ? [] : { ...e, startMin: e.startMin, endMin: e.endMin, durationMin: e.endMin - e.startMin }));

// Zajęcie pominięte na czas wyjazdu; categoryName tylko dla bloków, tripId do „Przywróć”
export type SkippedItem = SkipItem & { tripId: string; durationMin: number; training: boolean; categoryName: string | null };

// Lot przez północ w miesiącu i agendzie to jeden wpis: druga część tylko wtedy, gdy pierwszej nie widać
export const bezDrugiejCzesci = <T extends TripEvent>(events: T[], pierwszyDzien: IsoDate): T[] =>
  events.filter((e) => e.part !== "second" || e.date === pierwszyDzien);

// „12–16.02” i „12–16 lutego”; jednodniowy bez zakresu
export const terminKrotko = (e: Pick<TripEvent, "date" | "endDate">) => (e.date === e.endDate ? dm(e.date) : rangeText(e.date, e.endDate));
export const terminDlugo = (e: Pick<TripEvent, "date" | "endDate">) => {
  const zakres = rangeLong(e.date, e.endDate).replace(/ \d{4}$/, "");
  return e.date === e.endDate ? zakres.slice(zakres.indexOf("–") + 1) : zakres;
};

export type TripBar = {
  event: TripEvent;
  // kolumna i rząd od zera
  col: number;
  span: number;
  row: number;
  // ucięty na granicy zakresu
  cutStart: boolean;
  cutEnd: boolean;
  text: string;
};
// Paski wyjazdów w widocznych dniach. Nachodzące na siebie, także wspólnym dniem, idą do kolejnych rzędów.
export function tripBars(events: TripEvent[], trips: TripData[], days: IsoDate[], timezone: string): TripBar[] {
  const [pierwszy, ostatni] = [days[0], days[days.length - 1]];
  const konceRzedow: IsoDate[] = [];
  return events
    .filter((e) => e.kind === "bar" && e.date <= ostatni && e.endDate >= pierwszy)
    .sort((a, b) => a.date.localeCompare(b.date) || b.endDate.localeCompare(a.endDate))
    .map((event) => {
      const cutStart = event.date < pierwszy;
      const cutEnd = event.endDate > ostatni;
      const od = cutStart ? pierwszy : event.date;
      const doo = cutEnd ? ostatni : event.endDate;
      const wolny = konceRzedow.findIndex((koniec) => koniec < od);
      const row = wolny === -1 ? konceRzedow.length : wolny;
      konceRzedow[row] = doo;
      const trip = trips.find((t) => t.trip.id === event.tripId)?.trip;
      const roznica = trip ? tzShift(trip, timezone) : "";
      const dzien = (d: IsoDate) => `${DNI_KROTKO[weekdayOf(d)]} ${dm(d)}`;
      const teksty = [
        ...(cutStart ? [`← od ${dzien(event.date)}`, roznica] : [roznica && `godziny lokalne, ${roznica}`]),
        cutEnd ? `do ${dzien(event.endDate)} →` : "",
      ].filter(Boolean);
      return {
        event,
        col: days.indexOf(od),
        span: days.indexOf(doo) - days.indexOf(od) + 1,
        row,
        cutStart,
        cutEnd,
        text: teksty.join(" · ") || terminKrotko(event),
      };
    });
}

// Dzień i godziny w dymku: „Piątek, 12 lutego · 06:35–10:20”, a lot przez północ „Wt. 16 lutego 19:40 – śr. 00:35”
export function tripWhen(e: TripEvent, dzienSlownie: (d: IsoDate) => string): string {
  if (e.kind === "bar") return `${terminDlugo(e)} · cały dzień`;
  if (e.kind === "due") return dzienSlownie(e.date).toLowerCase();
  if (!e.part) return `${dzienSlownie(e.date)} · ${e.time}`;
  // Obie części mają te same wiersze; pierwszy to „19:40, Lizbona”, drugi „00:35, Warszawa”
  const [start, koniec] = e.rows.map((r) => r.v.split(",")[0]);
  const wylot = e.part === "second" ? addDays(e.date, -1) : e.date;
  const skrot = DNI_KROTKO[weekdayOf(wylot)];
  return `${skrot[0].toUpperCase()}${skrot.slice(1)} ${dzienSlownie(wylot).split(", ")[1]} ${start} – ${DNI_KROTKO[weekdayOf(addDays(wylot, 1))]} ${koniec}`;
}
