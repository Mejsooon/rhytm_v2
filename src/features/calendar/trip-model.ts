// The trip rules are in features/travel/model.ts
import type { IsoDate } from "@/components/controls/calendar-math";
import { dm, rangeLong, rangeText, tzShift, type SkipItem, type TripData, type TripEvent } from "@/features/travel/model";
import { addDays, weekdayOf } from "./view-range";

export const TRIP_COLOR = "#0e7490";
const WEEKDAYS_SHORT = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];

// An entry with a time in the shape of the grid (layout and dragging use the duration)
export type TripBlock = TripEvent & { startMin: number; endMin: number; durationMin: number };
export const tripBlocks = (events: TripEvent[]): TripBlock[] =>
  events.flatMap((e) => (e.startMin === null || e.endMin === null ? [] : { ...e, startMin: e.startMin, endMin: e.endMin, durationMin: e.endMin - e.startMin }));

// An item skipped for the time of a trip; categoryName only for blocks, tripId for "Przywróć"
export type SkippedItem = SkipItem & { tripId: string; durationMin: number; training: boolean; categoryName: string | null };

// In the month and the agenda an overnight flight is one entry: the second part only when the first one is not visible
export const withoutSecondPart = <T extends TripEvent>(events: T[], firstDay: IsoDate): T[] =>
  events.filter((e) => e.part !== "second" || e.date === firstDay);

// "12–16 lutego", without the year
export const longDateRange = (e: Pick<TripEvent, "date" | "endDate">) => rangeLong(e.date, e.endDate).replace(/ \d{4}$/, "");

export type TripBar = {
  event: TripEvent;
  // from zero
  col: number;
  span: number;
  row: number;
  // cut at the edge of the range
  cutStart: boolean;
  cutEnd: boolean;
  text: string;
};
// Overlapping trips, also ones that share a single day, go to separate rows
export function tripBars(events: TripEvent[], trips: TripData[], days: IsoDate[], timezone: string): TripBar[] {
  const [firstDay, lastDay] = [days[0], days[days.length - 1]];
  const rowEnds: IsoDate[] = [];
  return events
    .filter((e) => e.kind === "bar" && e.date <= lastDay && e.endDate >= firstDay)
    .sort((a, b) => a.date.localeCompare(b.date) || b.endDate.localeCompare(a.endDate))
    .map((event) => {
      const cutStart = event.date < firstDay;
      const cutEnd = event.endDate > lastDay;
      const from = cutStart ? firstDay : event.date;
      const to = cutEnd ? lastDay : event.endDate;
      const freeRow = rowEnds.findIndex((end) => end < from);
      const row = freeRow === -1 ? rowEnds.length : freeRow;
      rowEnds[row] = to;
      const trip = trips.find((t) => t.trip.id === event.tripId)?.trip;
      const offset = trip ? tzShift(trip, timezone) : "";
      const dayText = (d: IsoDate) => `${WEEKDAYS_SHORT[weekdayOf(d)]} ${dm(d)}`;
      const texts = [
        ...(cutStart ? [`← od ${dayText(event.date)}`, offset] : [offset && `godziny lokalne, ${offset}`]),
        cutEnd ? `do ${dayText(event.endDate)} →` : "",
      ].filter(Boolean);
      return {
        event,
        col: days.indexOf(from),
        span: days.indexOf(to) - days.indexOf(from) + 1,
        row,
        cutStart,
        cutEnd,
        text: texts.join(" · ") || rangeText(event.date, event.endDate),
      };
    });
}

// "Piątek, 12 lutego · 06:35–10:20", and an overnight flight "Wt. 16 lutego 19:40 – śr. 00:35"
export function tripWhen(e: TripEvent, longDay: (d: IsoDate) => string): string {
  if (e.kind === "bar") return `${longDateRange(e)} · cały dzień`;
  if (e.kind === "due") return longDay(e.date).toLowerCase();
  if (!e.part) return `${longDay(e.date)} · ${e.time}`;
  // Both parts have the same rows; the first one is "19:40, Lizbona", the second "00:35, Warszawa"
  const [start, end] = e.rows.map((r) => r.v.split(",")[0]);
  const departure = e.part === "second" ? addDays(e.date, -1) : e.date;
  const weekdayShort = WEEKDAYS_SHORT[weekdayOf(departure)];
  return `${weekdayShort[0].toUpperCase()}${weekdayShort.slice(1)} ${longDay(departure).split(", ")[1]} ${start} – ${WEEKDAYS_SHORT[weekdayOf(addDays(departure, 1))]} ${end}`;
}
