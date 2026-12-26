import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { PhoneTravel } from "@/features/phone/contract";
import { isUnlimited, LIMIT_INFO } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";
import { nightsText, splitTrips, yearMonths } from "@/features/travel/list-model";
import {
  bookingLeft,
  bookingMoney,
  bookingName,
  type BookingKind,
  dayPoints,
  dayRoute,
  daysTo,
  dm,
  emptyDays,
  flightLegs,
  type FlightLeg,
  hoursText,
  kmText,
  legInstants,
  otherExpenses,
  paymentText,
  pointNumbers,
  rangeLong,
  rangeText,
  type RouteLeg,
  type StayRow,
  stayRows,
  timeText,
  type Trip,
  TRAVEL_NAME,
  tripCard,
  tripDays,
  tripEvents,
  tripMoney,
  tripSkips,
  type TripBooking,
  type TripPoint,
  type TripSummary,
  todayTrip,
  tzShift,
  unpaid,
  withStays,
} from "@/features/travel/model";
import { PACK_GROUPS, type PackGroup, type Template, TEMPLATES } from "@/features/travel/packing";

import { dayName } from "~/screens/money/model";
import { capital, joined, weekdayLower, weekdayShort } from "~/screens/today/words";

export const MODULE = "/moduly/podroze";
export const PLACES = `${MODULE}/wyjazd/[id]` as const;
const SOON_DAYS = 7;
export const PLAN = "#e0a05a";
export const OTHER = "#8b8b92";

// On the web parts of a name are separated by a dot
export const plain = (text: string) => text.replaceAll(" · ", ", ");
export const daysText = (n: number) => plPlural(n, "dzień", "dni", "dni");
export const tripsText = (n: number) => plPlural(n, "wyjazd", "wyjazdy", "wyjazdów");
export const pointsText = (n: number) => plPlural(n, "punkt", "punkty", "punktów");
export const thingsText = (n: number) => plPlural(n, "rzecz", "rzeczy", "rzeczy");
export const steadyText = (n: number) => plPlural(n, "stały blok", "stałe bloki", "stałych bloków");
const bookingsText = (n: number) => plPlural(n, "rezerwacja", "rezerwacje", "rezerwacji");
const peopleText = (n: number) => plPlural(n, "osoba", "osoby", "osób");
const wordOf = (text: string) => text.replace(/^\d+ /, "");
const sumOf = <Item>(list: Item[], valueOf: (item: Item) => number) => list.reduce((sum, item) => sum + valueOf(item), 0);

// "pt. 12.02": the year is known from the trip
export const shortDay = (day: IsoDate, today: IsoDate) => dayName(day, today).replace(/\.\d{4}$/, "");
export const kmRound = (km: number) => kmText(Math.max(10, Math.round(km / 10) * 10));
export const termText = ({ start, end }: Pick<Trip, "start" | "end">) => rangeLong(start, end);
export const subtitleOf = (trip: Pick<Trip, "title" | "start" | "end">) => `${trip.title}, ${termText(trip)}`;
const withYear = (day: IsoDate, today: IsoDate) => `${dm(day)}${day.slice(0, 4) === today.slice(0, 4) ? "" : `.${day.slice(0, 4)}`}`;

export const dueText = (dueDate: IsoDate | null, today: IsoDate) => (dueDate ? `termin ${withYear(dueDate, today)}` : "bez terminu");

export function whenText(trip: Pick<Trip, "start" | "end">, today: IsoDate): string {
  if (trip.end < today) return `${daysText(-daysTo({ start: trip.end }, today))} temu`;
  const left = daysTo(trip, today);
  return left > 0 ? `za ${daysText(left)}` : `dzień ${1 - left} z ${tripDays(trip).length}`;
}

export type TripRow = { trip: TripSummary; detail: string; value: string; about: string };
export function tripRow(trip: TripSummary, { today, currency }: PhoneTravel): TripRow {
  const { start, end, title } = trip.trip;
  const value = whenText(trip.trip, today);
  const due = trip.state !== "past" && trip.money.due > 0 && `do opłacenia ${tripMoney(trip.money.due, currency)}`;
  return { trip, detail: `${rangeText(start, end, end.slice(0, 4) !== today.slice(0, 4))}, ${nightsText(trip.nights)}`, value, about: joined(title, value, due) };
}

// What is on now, with the clock of the place
export type LiveRow = { key: string; time: string; title: string; detail: string; state: "past" | "now" | "next"; point: TripPoint | null; bookingId: string | null };
export type Live = { trip: TripSummary; day: number; days: number; today: IsoDate; rows: LiveRow[] };
export function liveOf(data: PhoneTravel, now: Date): Live | null {
  const found = todayTrip(data.trips, now, data.timezone);
  const trip = found?.mode === "on" && data.trips.find(({ trip }) => trip.id === found.data.trip.id);
  if (!found || !trip) return null;
  const card = tripCard(found, data.timezone);
  const current = card.rows.findLastIndex(({ past }) => past);
  return {
    trip,
    day: card.day ?? 1,
    days: card.days,
    today: found.today,
    rows: card.rows.map((row, i) => {
      // A flight can land on the next day and in another time zone
      const hasEnded = row.flight ? legInstants(row.flight).end <= now.getTime() / 60_000 : row.endMin !== null && row.endMin <= found.nowMin;
      const isOver = !row.guessedEnd && hasEnded;
      const state = i > current || row.startMin === null ? "next" : i < current || isOver ? "past" : "now";
      const place = row.point && (row.point.atStay ? trip.trip.stay : row.point.place);
      return {
        key: row.key,
        time: row.startMin === null ? "–" : timeText(row.startMin, data.clock),
        title: row.title,
        detail: state === "now" ? `teraz${row.guessedEnd || row.endMin === null ? "" : `, do ${timeText(row.endMin, data.clock)}`}` : place && place !== row.title ? place : "",
        state,
        point: row.point,
        bookingId: row.flight?.bookingId ?? null,
      };
    }),
  };
}

// The leg shown at the top: the flight home once the trip has started
export type Leg = { bookingId: string; about: string; day: string; from: string; to: string; start: string; end: string };
export function legOf(leg: FlightLeg, { today, clock }: Pick<PhoneTravel, "today" | "clock">): Leg {
  const start = timeText(leg.startMin, clock);
  const end = leg.endMin === null ? "–" : `${timeText(leg.endMin, clock)}${leg.endDate > leg.date ? " +1" : ""}`;
  return { bookingId: leg.bookingId, about: `${leg.from.city} ${start}, ${leg.to.city} ${end}`, day: joined(capital(shortDay(leg.date, today)), leg.number), from: leg.from.city, to: leg.to.city, start, end };
}
export const legsOf = (trip: TripSummary, data: PhoneTravel, bookingId?: string) => flightLegs(trip, data.timezone).filter((leg) => bookingId === undefined || leg.bookingId === bookingId);
export function mainLeg(trip: TripSummary, data: PhoneTravel): Leg | null {
  if (trip.state === "past") return null;
  const legs = legsOf(trip, data);
  const leg = (trip.state === "now" && legs.find(({ back }) => back)) || legs[0];
  return leg ? legOf(leg, data) : null;
}

export type TodoIcon = "pay" | "bed" | "days" | "pack";
export type TodoTarget = { kind: "pay"; booking: TripBooking } | { kind: "booking" } | { kind: "day"; day: number } | { kind: "pack" };
export type Todo = { key: string; trip: TripSummary; icon: TodoIcon; title: string; detail: string; value: string; isUrgent: boolean; target: TodoTarget };
// By the day each thing has to be done; a list to pack counts only in the last week
export function todoOf(trips: TripSummary[], { today, timezone, currency }: PhoneTravel, isOwn = false): Todo[] {
  const found: (Todo & { by: IsoDate })[] = [];
  for (const trip of trips) {
    const { id, title: name, start, end } = trip.trip;
    if (end < today) continue;
    const add = (icon: TodoIcon, by: IsoDate, title: string, detail: string, target: TodoTarget, value = "", isUrgent = false) => found.push({ key: `${id}:${icon}:${title}:${found.length}`, trip, icon, by, title, detail: isOwn ? detail : `${name}, ${detail}`, value, isUrgent, target });
    for (const { booking, left } of unpaid(trip)) {
      const { dueDate } = booking;
      add("pay", dueDate ?? "9999-12-31", `Zapłać: ${bookingName(booking.title)}`, dueDate ? `do ${dm(dueDate)}` : "bez terminu", { kind: "pay", booking }, tripMoney(left, currency), dueDate !== null && daysTo({ start: dueDate }, today) <= SOON_DAYS);
    }
    if (!trip.bookings.length) add("bed", addDays(start, -60), "Dodaj lot albo nocleg", "kod i godziny w jednym miejscu", { kind: "booking" });
    const isPlanEmpty = plannedDays(trip, timezone) === 0;
    const empty = emptyDays(trip, timezone).filter(({ date }) => date >= today);
    if (empty.length) {
      const [first] = empty;
      const title = isPlanEmpty ? "Zaplanuj pierwszy dzień" : empty.length === 1 ? `Zaplanuj dzień ${first.day}` : `Zaplanuj ${daysText(empty.length)}`;
      add("days", addDays(start, -14), title, isPlanEmpty ? "plan jest pusty" : `${shortDay(first.date, "")}${empty.length > 1 ? " i dalej" : ""}, nic w planie`, { kind: "day", day: first.day });
    }
    const left = trip.items.length - trip.packed;
    if (left > 0 && daysTo(trip.trip, today) <= SOON_DAYS) add("pack", start, "Spakuj się", `zostało ${thingsText(left)}`, { kind: "pack" });
  }
  return found.sort((a, b) => a.by.localeCompare(b.by));
}
export const plannedDays = (trip: TripSummary, timezone: string) => tripDays(trip.trip).length - emptyDays(trip, timezone).length;

export const leftText = ({ money, trip }: TripSummary, currency: string) => (money.left < 0 ? `${tripMoney(-money.left, currency)} ponad budżet ${tripMoney(trip.budget, currency)}` : `Zostaje ${tripMoney(money.left, currency)} z budżetu ${tripMoney(trip.budget, currency)}`);

export function overview(data: PhoneTravel, now: Date) {
  const { currency } = data;
  const split = splitTrips(data);
  const { up, past, nearest, year } = split;
  const live = liveOf(data, now);
  const thisYear = split.inYear(year);
  const money = (valueOf: (trip: TripSummary) => number) => tripMoney(sumOf(thisYear, valueOf), currency);
  const lead = !data.trips.length ? "dokąd teraz?" : live ? "w podróży" : !up.length ? "nic nie jest zaplanowane" : `${up.length} ${wordOf(plPlural(up.length, "nadchodzący", "nadchodzące", "nadchodzących"))}, razem ${nightsText(sumOf(up, ({ nights }) => nights))}`;
  const main = live?.trip ?? nearest;
  return {
    lead,
    live,
    nearest: main,
    todo: todoOf(up, data),
    others: up.filter((trip) => trip !== main).map((trip) => tripRow(trip, data)),
    past: past.toReversed().map((trip) => tripRow(trip, data)),
    year,
    numbers: thisYear.length
      ? [
          { label: "Noce", value: String(sumOf(thisYear, ({ nights }) => nights)), note: tripsText(thisYear.length) },
          { label: "Budżet", value: money(({ trip }) => trip.budget), note: `zaplanowane ${money((trip) => trip.money.total)}` },
          { label: "Rezerwacje", value: money((trip) => trip.money.bookings), note: bookingsText(sumOf(thisYear, ({ bookings }) => bookings.length)) },
          { label: "Do opłacenia", value: money((trip) => trip.money.due), note: `zapłacone ${money((trip) => trip.money.paid)}` },
        ]
      : [],
  };
}
export const isFull = ({ plan, trips }: PhoneTravel) => plan !== null && !isUnlimited(plan) && trips.filter(({ state }) => state !== "past").length >= LIMIT_INFO.trips.limit;

const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
export function allTrips(data: PhoneTravel) {
  const { up, past } = splitTrips(data);
  const known = data.trips.filter(({ km }) => km !== null).sort((a, b) => (b.km ?? 0) - (a.km ?? 0));
  const countries = [...new Set(data.trips.map(({ trip }) => trip.country).filter(Boolean))];
  const km = sumOf(known, (trip) => 2 * (trip.km ?? 0));
  const [year, month] = data.today.split("-").map(Number);
  return {
    lead: `${tripsText(data.trips.length)}${known.length ? `, ok. ${kmRound(km)} w linii prostej` : ""}`,
    up: up.map((trip) => tripRow(trip, data)),
    past: past.toReversed().map((trip) => tripRow(trip, data)),
    months: yearMonths(data.trips, data.today).map(({ state, trips }, i) => {
      const index = (month - 2 + i + 12) % 12;
      return { key: String(i), label: `${MONTHS[index]}${i === 0 || index === 0 ? ` ${year + Math.floor((month - 2 + i) / 12)}` : ""}`, isNow: state === "now", trips };
    }),
    numbers: [
      { label: "Najdalej", value: known[0]?.trip.title ?? "–", note: known[0] ? kmRound(known[0].km ?? 0) : "bez miejsca na mapie" },
      { label: "Kraje", value: String(countries.length), note: countries.join(", ") },
    ],
  };
}

export const TEMPLATE_NAMES = Object.keys(TEMPLATES) as Template[];
export const templateName = (template: Template) => plain(TEMPLATES[template].label);
export const templateGroups = (template: Template) =>
  PACK_GROUPS.flatMap((name) => {
    const items = TEMPLATES[template].groups[name];
    return items ? [{ name, items }] : [];
  });
export const templateSize = (template: Template) => sumOf(templateGroups(template), ({ items }) => items.length);

export function tripHead(trip: TripSummary, live: Live | null, { today, currency }: PhoneTravel) {
  const { money } = trip;
  const text = (cents: number) => tripMoney(cents, currency);
  if (trip.state === "past") {
    const isOver = money.left < 0;
    return { label: "Wyjazd skończony", value: isOver ? `${text(-money.left)} ponad budżet` : `Zostało ${text(money.left)}`, note: `wydane ${text(money.total)} z ${text(trip.trip.budget)}`, isBad: isOver };
  }
  if (live) return { label: `Dzień ${live.day} z ${live.days}`, value: capital(shortDay(live.today, "")), note: "", isBad: false };
  if (trip.state === "now") return { label: "Do wyjazdu", value: "Dziś", note: "", isBad: false };
  return { label: "Do wyjazdu", value: daysText(daysTo(trip.trip, today)), note: trip.bookings.length && !trip.bookings.some(({ kind }) => kind === "flight") ? `Dodaj ${trip.mode === "lot" ? "lot" : "przejazd"}, a pokażemy tu godziny.` : "", isBad: false };
}
export const tripLead = ({ trip, nights }: TripSummary) => `${termText(trip)}, ${nights ? nightsText(nights) : "jeden dzień"}, ${peopleText(trip.people)}`;

export const calendarEvents = (trip: TripSummary, data: PhoneTravel) => tripEvents(trip, "0000-01-01", "9999-12-31", data).filter(({ kind, part }) => kind !== "bar" && part !== "second");
export type CalendarRow = { key: string; day: IsoDate; title: string; detail: string; pointId?: string; bookingId?: string };
export function calendarOf(trip: TripSummary, data: PhoneTravel) {
  const events = calendarEvents(trip, data);
  const count = events.filter(({ startMin }) => startMin !== null).length;
  const skipped = tripSkips(data.schedule, trip.trip.id).length;
  const skipText = skipped ? `pomijamy ${steadyText(skipped)}` : "";
  return {
    count,
    note: (isOn: boolean) => (isOn ? joined(plPlural(count, "blok", "bloki", "bloków"), skipText) : joined("wyjazdu nie ma w Kalendarzu", skipText && `ale ${skipText}`)),
    rows: events.map(({ key, date, time, kind, title, pointId, bookingId }): CalendarRow => {
      const booking = kind === "due" && trip.bookings.find(({ id }) => id === bookingId);
      const detail = booking ? `przypomnienie, ${tripMoney(bookingLeft(booking, trip.trip.people, trip.payments), data.currency)}` : time;
      return { key, day: date, title: booking ? `Zapłać: ${bookingName(booking.title)}` : plain(title), detail: `${weekdayLower(date)}, ${detail}`, pointId, bookingId };
    }),
    clockNote: trip.trip.inCalendar ? clockNote(trip.trip, data.timezone) : "",
  };
}
// "Godziny są lokalne. Lizbona ma godzinę mniej niż Polska."
export function clockNote(trip: Pick<Trip, "title" | "tz" | "start">, timezone: string): string {
  const shift = /^([−+])(\d+)(?::(\d+))? h$/.exec(tzShift(trip, timezone));
  if (!shift) return "";
  const minutes = Number(shift[2]) * 60 + Number(shift[3] ?? 0);
  return `Godziny są lokalne. ${trip.title}: ${minutes === 60 ? "godzina" : hoursText(minutes)} ${shift[1] === "−" ? "mniej" : "więcej"} niż ${timezone === "Europe/Warsaw" ? "w\u00a0Polsce" : "w\u00a0domu"}.`;
}

export type DayTile = { day: number; weekday: string; number: string; isToday: boolean; hasPlan: boolean; about: string };
const planCount = (points: number, flights: number) => joined(points > 0 && pointsText(points), flights > 0 && (flights > 1 ? plPlural(flights, "lot", "loty", "lotów") : "lot"));
export const dayTiles = (trip: TripSummary, today: IsoDate, timezone: string): DayTile[] =>
  tripDays(trip.trip).map(({ day, date }) => {
    const rows = dayPoints(trip, day, timezone);
    const flights = rows.filter(({ flight }) => flight).length;
    return { day, weekday: weekdayShort(date), number: String(Number(date.slice(8))), isToday: date === today, hasPlan: rows.length > 0, about: `Dzień ${day}, ${shortDay(date, "")}, ${planCount(rows.length - flights, flights) || "pusty"}` };
  });

// "Pieszo 5 min, 0,4 km"; until the road is fetched "Pieszo, ok. 0,4 km"
export const roadText = (leg: RouteLeg) => `${TRAVEL_NAME[leg.travel]}${leg.min === null ? "" : ` ${hoursText(Math.max(1, leg.min))}`}, ${leg.line || leg.travel === "straight" ? "" : "ok. "}${kmText(leg.km)}`;
export type PlanItem = {
  key: string;
  time: string;
  title: string;
  detail: string;
  value: string;
  // null: a flight or the stay
  number: number | null;
  isNow: boolean;
  leg: { route: RouteLeg; text: string; isFromStay: boolean } | null;
  point: TripPoint | null;
  bookingId: string | null;
  // Checking in to a stay or out of it; `addressLabel`: "" when it is on the map
  stay: { name: string; addressLabel: string } | null;
};
function stayItem({ key, out, name, startMin, booking, isMain }: StayRow, { trip }: TripSummary, { clock }: PhoneTravel): PlanItem {
  const address = isMain ? trip.stayAddress : plain(booking?.details ?? "");
  const isMissing = isMain && trip.stayAt === null;
  const isInCalendar = trip.inCalendar && booking !== null && booking.inCalendar && startMin !== null;
  return {
    key,
    time: startMin === null ? "" : timeText(startMin, clock),
    title: `${out ? "Wymeldowanie" : "Zameldowanie"}: ${plain(name)}`,
    detail: joined(address, isMissing && (address ? "nie ma na mapie" : "bez adresu"), isInCalendar && "w\u00a0Kalendarzu"),
    value: "",
    number: null,
    isNow: false,
    leg: null,
    point: null,
    bookingId: booking?.id ?? null,
    stay: { name: plain(name), addressLabel: isMissing ? (address ? "Popraw adres" : "Dodaj adres") : "" },
  };
}
export function dayPlan(trip: TripSummary, day: number, data: PhoneTravel, live: Live | null) {
  const date = addDays(trip.trip.start, day - 1);
  const rows = dayPoints(trip, day, data.timezone);
  const numbers = pointNumbers(trip, day);
  const { legs, km } = dayRoute(trip, day);
  const points = rows.flatMap(({ point }) => point ?? []);
  const cost = sumOf(points, (point) => point.cost);
  const current = live?.trip.trip.id === trip.trip.id && live.day === day ? live.rows.find(({ state }) => state === "now")?.key : undefined;
  return {
    title: `Dzień ${day}`,
    note: rows.length ? joined(planCount(points.length, rows.length - points.length), cost > 0 && `ok. ${tripMoney(cost, data.currency)}`, km > 0.2 && `ok. ${kmText(km)}`) : shortDay(date, ""),
    items: withStays(rows, stayRows(trip, day)).map((row): PlanItem => {
      if ("out" in row) return stayItem(row, trip, data);
      const { key, title, startMin, point, flight } = row;
      const route = point && legs.find(({ pointId }) => pointId === point.id);
      const place = point && (point.atStay ? trip.trip.stay : point.place);
      return {
        key,
        time: startMin === null ? "" : timeText(startMin, data.clock),
        title: flight ? `${flight.from.city} → ${flight.to.city}` : title,
        detail: flight
          ? joined(`Lot${flight.number ? ` ${flight.number}` : ""}`, flight.endDate > flight.date && "ląduje następnego dnia", flight.inCalendar && trip.trip.inCalendar && "w\u00a0Kalendarzu")
          : joined(place !== title && place, point!.inCalendar && trip.trip.inCalendar && "w\u00a0Kalendarzu"),
        value: point?.cost ? tripMoney(point.cost, data.currency) : "",
        number: point ? (numbers.get(point.id) ?? null) : null,
        isNow: key === current,
        leg: route ? { route, text: roadText(route), isFromStay: route === legs[0] && day > 1 && trip.trip.stayAt !== null } : null,
        point,
        bookingId: flight?.bookingId ?? null,
        stay: null,
      };
    }),
  };
}

export const KIND_NAME: Record<BookingKind, string> = { flight: "Lot", stay: "Nocleg", ticket: "Bilet", other: "Inne" };
export function dueColor(dueDate: IsoDate | null, today: IsoDate): "danger" | "now" {
  return dueDate !== null && daysTo({ start: dueDate }, today) <= SOON_DAYS ? "danger" : "now";
}
const termOf = ({ date, date2 }: TripBooking) => (date === null ? "" : date2 === null || date2 === date ? dm(date) : rangeText(date, date2));
export function bookingRows(trip: TripSummary, { today, currency, clock }: PhoneTravel) {
  const at = ({ date, startMin }: TripBooking) => `${date ?? "9999"}${String(startMin ?? 9999).padStart(4, "0")}`;
  return trip.bookings
    .toSorted((a, b) => at(a).localeCompare(at(b)))
    .map((booking) => {
      const { cost, left } = bookingMoney(booking, trip.trip.people, trip.payments);
      const { dueDate, kind, startMin } = booking;
      const amount = tripMoney(cost, currency);
      const status = left > 0 ? `${tripMoney(left, currency)} ${dueDate ? `do ${dm(dueDate)}` : "do opłacenia"}` : cost > 0 ? "opłacone" : "";
      return { booking, title: plain(booking.title), detail: joined(termOf(booking), kind !== "stay" && startMin !== null && timeText(startMin, clock)) || KIND_NAME[kind].toLowerCase(), amount, status, tone: left > 0 ? dueColor(dueDate, today) : null };
    });
}
export function bookingsHead({ money, bookings }: TripSummary, currency: string) {
  const text = (cents: number) => tripMoney(cents, currency);
  return { label: money.due ? "Do opłacenia" : "Wszystko opłacone", value: text(money.due || money.bookings), part: money.bookings ? Math.max(0, money.paidBookings) / money.bookings : 0, note: money.due ? `opłacone ${text(money.paidBookings)} z ${text(money.bookings)}` : bookingsText(bookings.length) };
}

const NUMBER = /\b[A-Z0-9]{2}\s?\d{2,4}\b/g;
// The numbers of the flights stand in the details, between dots. Without a flight home a second one is a change.
export function detailsOf({ kind, details, date2 }: TripBooking): { numbers: string[]; details: string } {
  const numbers = kind === "flight" ? (details.match(NUMBER) ?? []).slice(0, date2 === null ? 1 : 2) : [];
  return { numbers, details: numbers.reduce((text, number) => text.replace(number, ""), details).replace(/^(\s·\s|[\s·,])+|(\s·\s|[\s·,])+$/g, "").replace(/ · (· )+/g, " · ") };
}
export function bookingView(trip: TripSummary, booking: TripBooking, data: PhoneTravel) {
  const { today, currency, clock, accounts } = data;
  const { title, people } = trip.trip;
  const { kind, date, date2, startMin, endMin, end2, dueDate, per, price } = booking;
  const { gross, left, net, cost } = bookingMoney(booking, people, trip.payments);
  const text = (cents: number) => tripMoney(cents, currency);
  const own = trip.payments.filter(({ bookingId }) => bookingId === booking.id).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const paidIn = own.filter(({ amount }) => amount > 0).length;
  const checkOut = date2 !== null ? end2 : endMin;
  const isStay = kind === "stay";
  const hasBlock = (date !== null && startMin !== null) || (isStay && date2 !== null && end2 !== null);
  return {
    lead: joined(KIND_NAME[kind], plain(detailsOf(booking).details), title),
    legs: legsOf(trip, data, booking.id).map((leg) => legOf(leg, data)),
    when: date === null ? "Bez daty" : isStay && date2 !== null ? rangeLong(date, date2) : capital(shortDay(date, "")),
    hours: isStay
      ? joined(date !== null && date2 !== null && nightsText(daysTo({ start: date2 }, date)), startMin !== null && `zameldowanie od ${timeText(startMin, clock)}`, checkOut !== null && `wymeldowanie do ${timeText(checkOut, clock)}`)
      : startMin === null
        ? "bez godziny"
        : `${timeText(startMin, clock)}${endMin === null ? "" : `–${timeText(endMin, clock)}`}`,
    pay: {
      label: left > 0 ? "Do opłacenia" : "Opłacone",
      value: text(left || cost),
      note: left > 0 ? joined(dueDate && `do ${withYear(dueDate, today)}`, net > 0 && `wpłacone ${text(net)} z ${text(gross)}`) : price === 0 ? "bez kosztu" : per === "person" && people > 1 ? `${text(price)} za osobę` : "cena za całość",
      tone: left > 0 ? dueColor(dueDate, today) : null,
      canPay: left > 0,
    },
    refundable: Math.max(0, net),
    history: own.map(({ id, amount, date: day, accountId }) => ({
      id,
      title: amount < 0 ? "Zwrot" : left > 0 || paidIn > 1 ? "Wpłata" : "Zapłata",
      detail: `${withYear(day, today)}, ${accountName(accounts, accountId)}`,
      value: `${amount < 0 ? "+" : "−"}${text(Math.abs(amount))}`,
      isRefund: amount < 0,
    })),
    calendar: hasBlock ? (isStay ? "zameldowanie i wymeldowanie" : kind === "flight" && date2 !== null ? "oba loty jako bloki" : "blok w godzinach rezerwacji") : null,
  };
}
export const accountName = (accounts: PhoneTravel["accounts"], id: string) => accounts.find((account) => account.id === id)?.name.toLowerCase() ?? "konto z archiwum";

export function budgetOf(trip: TripSummary, { today, currency, accounts }: PhoneTravel) {
  const { money, points } = trip;
  const { budget, people, inMoney, color } = trip.trip;
  const text = (cents: number) => tripMoney(cents, currency);
  const days = tripDays(trip.trip);
  const isOver = money.left < 0;
  const most = Math.max(money.total, budget, 1);
  const parts = [
    { label: "Rezerwacje", cents: money.bookings, color },
    { label: "Plan dni, szacunek", cents: money.plan, color: PLAN },
    { label: "Inne wydatki", cents: money.other, color: OTHER },
  ];
  const owed = trip.bookings.filter((booking) => bookingLeft(booking, people, trip.payments) > 0).length;
  return {
    label: isOver ? "Ponad budżet" : "Zostaje",
    value: text(Math.abs(money.left)),
    isOver,
    note: `${text(money.total)} z ${text(budget)}`,
    parts: parts.map(({ cents, ...part }) => ({ ...part, value: text(cents), part: Math.max(0, cents) / most })),
    numbers: [
      { label: "Na osobę", value: text(Math.round(money.total / people / 100) * 100), note: `budżet ${text(Math.round(budget / people / 100) * 100)}` },
      { label: "Na dzień", value: text(Math.round(money.total / days.length / 100) * 100), note: `${daysText(days.length)} wyjazdu` },
      { label: inMoney ? "W Pieniądzach" : "Zapłacone", value: text(money.paid), note: inMoney ? "kategoria Podróże" : "tylko w tym wyjeździe" },
      { label: "Do opłacenia", value: text(money.due), note: money.due ? bookingsText(owed) : "wszystko opłacone" },
    ],
    expenses: otherExpenses(trip.payments)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .map((payment) => ({ payment, title: plain(paymentText(payment)), detail: `${shortDay(payment.date, today)}, ${accountName(accounts, payment.accountId)}`, value: `${payment.amount < 0 ? "+" : "−"}${text(Math.abs(payment.amount))}` })),
    planned: points
      .filter(({ cost }) => cost > 0)
      .sort((a, b) => a.day - b.day || (a.startMin ?? 9999) - (b.startMin ?? 9999))
      .map((point) => ({ point, detail: `dzień ${point.day}, ${shortDay(addDays(trip.trip.start, point.day - 1), "")}`, value: text(point.cost) })),
  };
}

export const packGroups = ({ items }: TripSummary) =>
  PACK_GROUPS.flatMap((name: PackGroup) => {
    const own = items.filter(({ grp }) => grp === name).sort((a, b) => a.position - b.position);
    return own.length ? [{ name, items: own, done: own.filter(({ done }) => done).length }] : [];
  });

