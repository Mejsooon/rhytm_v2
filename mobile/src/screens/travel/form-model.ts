import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { parseAmount } from "@/features/money/model";
import type { PhoneTravel } from "@/features/phone/contract";
import { citiesFrom, cityCode, isKnownCity, samePlaceName } from "@/features/travel/airports";
import { bookingProblem, stayEnd } from "@/features/travel/booking-check";
import type { FoundCity, Place } from "@/features/travel/geo";
import {
  bookingMoney,
  bookingsOutside,
  type BookingKind,
  type City,
  dayPoints,
  distanceKm,
  kmText,
  type LatLon,
  lostPoints,
  MAX_NIGHTS,
  nextPayments,
  nights,
  rangeText,
  samePlace,
  skipPreview,
  timeText,
  type Trip,
  TRIP_COLORS,
  type TripBooking,
  tripBudget,
  tripCode,
  tripHome,
  tripMoney,
  type TripPayment,
  type TripPoint,
  type TripSummary,
} from "@/features/travel/model";
import type { PackGroup } from "@/features/travel/packing";
import type { BookingInput, EditTripInput, ExpenseInput, NewTripInput, PointInput, RefundInput } from "@/features/travel/schemas";
import { nightsText } from "@/features/travel/list-model";

import { joined } from "~/screens/today/words";

import { daysText, detailsOf, kmRound, pointsText, steadyText } from "./model";

// Every form has one button, which says what is still missing
const TOO_MUCH = "Kwota jest za duża";
const MAX_CENTS = 999_999_999;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const amountText = (cents: number) => (cents % 100 ? (cents / 100).toFixed(2).replace(".", ",") : String(cents / 100));
// Empty is zero, null is not an amount
const amountOf = (text: string) => (text.trim() ? parseAmount(text) : 0);

export type Stay = { title: string; address: string; at: LatLon | null };
// `city`: undefined until it is looked up, null when nobody knows the place
export type TripDraft = Pick<Trip, "title" | "country" | "people" | "template" | "color" | "inCalendar" | "inMoney" | "keep"> & {
  edit: TripSummary | null;
  city: LatLon | null | undefined;
  code: string;
  start: IsoDate | null;
  end: IsoDate | null;
  budgetText: string;
  stay: Stay;
  canDrop: boolean;
  oneOff: Record<string, "move" | "delete">;
};
export const newTrip = ({ trips, lastKeep }: PhoneTravel): TripDraft => {
  const uses = (color: string) => trips.filter(({ trip }) => trip.color === color).length;
  const color = TRIP_COLORS.reduce((best, one) => (uses(one.value) < uses(best.value) ? one : best)).value;
  return { edit: null, title: "", country: "", city: undefined, code: "", start: null, end: null, people: 2, budgetText: "", template: "city", color, inCalendar: true, inMoney: true, keep: lastKeep, stay: { title: "", address: "", at: null }, canDrop: false, oneOff: {} };
};
export function tripDraft(summary: TripSummary): TripDraft {
  const { trip } = summary;
  const { title, country, people, template, color, inCalendar, inMoney, keep, start, end, at, stay, stayAddress, stayAt } = trip;
  return { edit: summary, title, country, city: at, code: tripCode(trip), start, end, people, budgetText: amountText(trip.budget), template, color, inCalendar, inMoney, keep, stay: { title: stay, address: stayAddress, at: stayAt }, canDrop: false, oneOff: {} };
}
// Another place: what was filled in from the old one goes with it
export const withTitle = ({ edit }: TripDraft, title: string): Partial<TripDraft> =>
  edit && title.trim() !== "" && samePlaceName(title, edit.trip.title) ? { title, city: edit.trip.at, country: edit.trip.country, code: tripCode(edit.trip) } : { title, city: undefined, country: "", code: "" };
export const withCity = ({ country }: TripDraft, city: FoundCity | null): Partial<TripDraft> => ({ city: city && { lat: city.lat, lon: city.lon }, country: country || (city?.country ?? "") });
// The length stays when the first day moves
export function withStart({ start, end }: TripDraft, next: IsoDate): Partial<TripDraft> {
  return { start: next, end: start && end ? addDays(next, nights({ start, end })) : null };
}
export const lastEnd = (start: IsoDate) => addDays(start, MAX_NIGHTS);
export const suggestions = (title: string) => {
  const text = title.trim();
  return text.length < 2 || isKnownCity(text) ? [] : citiesFrom(text).slice(0, 4);
};
export const cityText = ({ country, city }: TripDraft, home: City) => (city ? joined(country, `ok. ${kmRound(distanceKm(home, city))} od Warszawy`) : "");

const termOf = ({ start, end }: Pick<TripDraft, "start" | "end">) => (start && end ? { start, end } : null);
export function termNote(draft: TripDraft): string {
  const term = termOf(draft);
  if (!term) return "";
  const outside = draft.edit && bookingsOutside(draft.edit.bookings, term).length > 0;
  return `${nights(term) ? `${nightsText(nights(term))}, ` : ""}${daysText(nights(term) + 1)}${outside ? ". Sprawdź rezerwacje, część wypada poza tymi dniami." : ""}`;
}
export const cutPoints = ({ edit, ...draft }: TripDraft) => {
  const term = termOf(draft);
  return edit && term ? lostPoints(edit.points, nights(term)) : [];
};
export function cutText(cut: TripPoint[]): string {
  const days = new Set(cut.map(({ day }) => day));
  return `Skracasz wyjazd, a ${days.size === 1 ? `dzień ${cut[0].day} ma` : "dalsze dni mają"} ${pointsText(cut.length)} planu.`;
}
export function skipsOf(draft: TripDraft, { schedule, today }: PhoneTravel) {
  const term = termOf(draft);
  if (!term) return null;
  const { edit, keep } = draft;
  const preview = skipPreview(schedule, { from: term.start, to: term.end, today, keep, ...(edit && { bookings: edit.bookings, tripId: edit.trip.id, restored: edit.trip.restored }) });
  const kept = preview.names.filter((one) => one.kept).map(({ name }) => name);
  return {
    ...preview,
    title: `Pomijamy ${steadyText(preview.items.length)}`,
    note: kept.length ? `zostaje ${kept.length > 2 ? kept.length : kept.join(", ")}` : "nic nie zostaje",
    // Only a new trip asks about them, as on the web
    oneOff: edit ? [] : preview.oneOff,
  };
}
export const toggleKeep = (keep: string[], name: string) => (keep.some((one) => same(one, name)) ? keep.filter((one) => !same(one, name)) : [...keep, name]);
export function perNight({ people, budgetText, ...draft }: TripDraft, currency: string): string {
  const term = termOf(draft);
  const budget = amountOf(budgetText);
  return term && budget && budget > 0 ? `${tripMoney(Math.round(budget / people / Math.max(1, nights(term)) / 100) * 100, currency)} na osobę za noc` : "";
}
export function moneyNote({ edit, inMoney }: TripDraft, currency: string): string {
  const paid = edit?.money.paid ?? 0;
  if (edit && paid > 0 && edit.trip.inMoney !== inMoney) return `zapłacone ${tripMoney(paid, currency)} ${inMoney ? "dojdzie do Pieniędzy i sald kont" : "zniknie z Pieniędzy i sald kont, tu zostanie"}`;
  return inMoney ? "zapłaty trafią do kategorii Podróże" : "zapłaty zostaną tylko w tym wyjeździe";
}
export const calendarNote = (draft: TripDraft) => {
  const term = termOf(draft);
  return `${term ? `pasek ${rangeText(term.start, term.end)}` : "pasek na cały dzień"}, loty jako bloki`;
};

export function readTrip(draft: TripDraft, data: PhoneTravel): { problem: string; input: NewTripInput; edited: EditTripInput } {
  const { edit, title, country, start, end, budgetText, stay } = draft;
  const budget = amountOf(budgetText);
  const cut = cutPoints(draft).length;
  const problem = !title.trim()
    ? "Wpisz cel wyjazdu"
    : !start
      ? "Wybierz dzień wyjazdu"
      : !end
        ? "Wybierz dzień powrotu"
        : budget === 0
          ? "Wpisz budżet"
          : budget === null || budget < 100 || budget > 10_000_000
            ? "Budżet od 1 do 100 000 zł"
            : cut && !draft.canDrop
              ? `Potwierdź usunięcie ${cut === 1 ? "1 punktu" : `${cut} punktów`}`
              : "";
  const code = draft.code.trim().toUpperCase();
  const home = edit ? tripHome(edit.trip).code : data.home.code;
  const route = edit && code === tripCode(edit.trip) ? edit.trip.route : code ? `${home} → ${code}` : `${home} → ${cityCode(title)}`;
  const offered = new Set(skipsOf(draft, data)?.oneOff.map(({ id }) => id));
  const { people, template, color, inCalendar, inMoney, keep } = draft;
  const shape = { title: title.trim(), country: country.trim(), start: start ?? "", end: end ?? "", people, budget: budget ?? 0, template, color: color as EditTripInput["color"], inCalendar, inMoney, keep };
  // An unchanged place is left out: the server looks a changed address up then
  const isNewPlace = !samePlace({ at: stay.at, atStay: false }, { at: edit?.trip.stayAt ?? null, atStay: false });
  const lodging = { stay: stay.title.trim(), stayAddress: stay.address.trim(), ...(isNewPlace && { stayAt: stay.at }) };
  return {
    problem,
    input: { ...shape, oneOff: Object.entries(draft.oneOff).flatMap(([id, action]) => (offered.has(id) && inCalendar ? [{ id, action }] : [])), ...(code && { route }), ...lodging },
    edited: { ...shape, route, ...lodging, dropPoints: cut > 0 },
  };
}
export function createdText({ title, oneOff, inCalendar }: NewTripInput, draft: TripDraft, data: PhoneTravel): string {
  const skips = skipsOf(draft, data);
  const parts = inCalendar ? oneOff.map(({ id, action }) => `${skips?.oneOff.find((one) => one.id === id)?.title} ${action === "delete" ? "usunięty" : "przeniesiony"}`) : [];
  return joined(`Dodano wyjazd: ${title}`, skips && skips.items.length > 0 && `pomijamy ${steadyText(skips.items.length)}`, ...parts);
}

export type BookingDraft = Pick<TripBooking, "id" | "kind" | "title" | "details" | "code" | "per" | "date" | "startMin" | "endMin" | "date2" | "start2" | "end2" | "inCalendar" | "dueDate"> & {
  edit: TripBooking | null;
  tripId: string;
  number: string;
  number2: string;
  hasReturn: boolean;
  priceText: string;
  mode: "paid" | "deposit" | "due";
  depositText: string;
  // null: the suggestion from payOf, until someone changes it
  payDate: IsoDate | null;
  accountId: string | null;
};
export const accountFor = (data: PhoneTravel, last?: string) => [last, data.defaultAccountId, data.accounts[0]?.id].find((id) => data.accounts.some((account) => account.id === id)) ?? "";
const dueFor = ({ trip }: TripSummary, today: IsoDate) => (trip.start > today ? trip.start : today);
export const newBooking = (summary: TripSummary, id: string, data: PhoneTravel, kind: BookingKind = "flight"): BookingDraft => {
  const { trip } = summary;
  const hasEnd = kind === "flight" || kind === "stay";
  return { edit: null, id, tripId: trip.id, kind, title: "", details: "", number: "", number2: "", code: "", priceText: "", per: "group", date: trip.start, startMin: null, endMin: null, hasReturn: trip.end > trip.start, date2: hasEnd && trip.end > trip.start ? trip.end : null, start2: null, end2: null, inCalendar: true, mode: "paid", depositText: "", payDate: null, dueDate: dueFor(summary, data.today), accountId: null };
};
export function bookingDraft(booking: TripBooking, summary: TripSummary, data: PhoneTravel): BookingDraft {
  const { id, kind, title, code, per, date, startMin, endMin, date2, start2, end2, inCalendar, dueDate, price } = booking;
  const { left, paidIn } = bookingMoney(booking, summary.trip.people, summary.payments);
  const { numbers, details } = detailsOf(booking);
  // The web keeps the hours of a stay in one day
  const hasOneDay = kind === "stay" && date2 === null;
  return {
    edit: booking, id, tripId: summary.trip.id, kind, title, details, number: numbers[0] ?? "", number2: numbers[1] ?? "", code, per, date, startMin, inCalendar,
    endMin: hasOneDay ? null : endMin, date2, start2, end2: hasOneDay ? endMin : end2,
    hasReturn: kind === "flight" && date2 !== null,
    priceText: price ? amountText(price) : "",
    mode: left === 0 ? "paid" : paidIn > 0 ? "deposit" : "due",
    depositText: paidIn > 0 && left > 0 ? amountText(paidIn) : "",
    payDate: null,
    dueDate: dueDate ?? dueFor(summary, data.today),
    accountId: null,
  };
}
const grossOf = ({ priceText, per }: BookingDraft, { trip }: TripSummary) => (amountOf(priceText) ?? 0) * (per === "person" ? trip.people : 1);
// The saved payment keeps its date and account; one that is added now gets today and an active account
export function payOf(draft: BookingDraft, summary: TripSummary, data: PhoneTravel): { payDate: IsoDate; accountId: string; paidIn: number } {
  const { edit, mode, depositText } = draft;
  const saved = edit ? bookingMoney(edit, summary.trip.people, summary.payments) : null;
  const paidIn = saved?.paidIn ?? 0;
  const addsPayment = mode !== "due" && (mode === "paid" ? grossOf(draft, summary) : (amountOf(depositText) ?? 0)) > paidIn;
  const last = addsPayment ? null : (saved?.last ?? null);
  return { payDate: draft.payDate ?? last?.date ?? data.today, accountId: draft.accountId ?? last?.accountId ?? accountFor(data, saved?.last?.accountId), paidIn };
}
export const withKind = ({ date2 }: BookingDraft, kind: BookingKind, { trip }: TripSummary): Partial<BookingDraft> => {
  const hasEnd = (kind === "stay" || kind === "flight") && trip.end > trip.start;
  return { kind, endMin: null, start2: null, end2: null, date2: hasEnd ? (date2 ?? trip.end) : null, hasReturn: kind === "flight" && hasEnd };
};
export const withDate = ({ kind, date2 }: BookingDraft, date: IsoDate, { trip }: TripSummary): Partial<BookingDraft> => ({ date, ...(kind === "stay" && { date2: stayEnd(date, date2, trip) }) });
export const hasHours = ({ kind, date, startMin, date2, end2 }: BookingDraft) => (date !== null && startMin !== null) || (kind === "stay" && date2 !== null && end2 !== null);

export function readBooking(draft: BookingDraft, summary: TripSummary, data: PhoneTravel): { problem: string; input: BookingInput; gross: number } {
  const { edit, id, kind, title, code, per, date, startMin, inCalendar, mode, hasReturn } = draft;
  const { payDate, accountId } = payOf(draft, summary, data);
  const { trip, payments } = summary;
  const isFlight = kind === "flight";
  const isStay = kind === "stay";
  const price = amountOf(draft.priceText);
  const deposit = amountOf(draft.depositText);
  const gross = grossOf(draft, summary);
  const back = isFlight && hasReturn;
  const stayDay = isStay ? draft.date2 : null;
  const input: BookingInput = {
    id, kind, title: title.trim(), per, date, inCalendar, dueDate: gross && mode !== "paid" ? draft.dueDate : null,
    details: (isFlight ? [draft.number.trim().toUpperCase(), back && draft.number2.trim().toUpperCase(), draft.details.trim()] : [draft.details.trim()]).filter(Boolean).join(" · "),
    code: code.trim().toUpperCase(),
    price: price ?? 0,
    startMin,
    // The web keeps the hours of a stay in one day
    endMin: startMin === null ? null : isStay ? (stayDay ? null : draft.end2) : draft.endMin,
    date2: back ? draft.date2 : stayDay,
    start2: back ? draft.start2 : null,
    end2: back ? draft.end2 : stayDay ? draft.end2 : null,
    pay: gross ? { mode, date: payDate, accountId, deposit: mode === "deposit" ? (deposit ?? 0) : 0 } : { mode: "paid", date: data.today, accountId: accountId || (data.defaultAccountId ?? ""), deposit: 0 },
  };
  const refunded = edit ? bookingMoney(edit, trip.people, payments).refunded : 0;
  const isSame = (from: number | null, to: number | null) => from !== null && from === to;
  const own = (): string => {
    if (!title.trim()) return "Wpisz nazwę";
    // An older one can have no days: it stays as it is
    const isUndated = edit?.kind === kind && edit.date === null && date === null;
    if (date === null && (isFlight || isStay) && !isUndated) return isStay ? "Wybierz pierwszy dzień" : "Wybierz dzień wylotu";
    if (isStay && trip.end > trip.start && draft.date2 === null && !isUndated && !(edit?.kind === kind && edit.date2 === null)) return "Wybierz ostatni dzień";
    if (back && draft.date2 === null) return "Wybierz dzień powrotu";
    if (isFlight && (isSame(startMin, input.endMin) || isSame(input.start2, input.end2))) return "Lądowanie o innej godzinie niż wylot";
    if (back && input.start2 === null) return "Wybierz godzinę wylotu powrotnego";
    if (price === null) return "Popraw cenę";
    if (gross > MAX_CENTS) return TOO_MUCH;
    if (gross && mode === "deposit" && !(deposit && deposit > 0 && deposit < gross)) return "Zaliczka musi być mniejsza niż cena";
    if (gross && !accountId) return "Najpierw dodaj konto w Pieniądzach";
    return "";
  };
  const fromServer = () => {
    const found = bookingProblem(input, trip, data.today, edit?.dueDate, refunded);
    if (!found) return "";
    if (found.field === "back" && isFlight) return "Powrót musi być po wylocie";
    if (found.field === "when" && input.endMin !== null && input.startMin !== null && input.endMin <= input.startMin) return "Koniec jest przed początkiem";
    if (found.field === "pay" && mode === "deposit" && (deposit ?? 0) < refunded) return "Zaliczka mniejsza niż zwroty";
    return found.field === "when" ? "Wybierz dzień z wyjazdu" : found.field === "back" ? "Popraw dzień końca" : mode === "paid" ? "Popraw datę zapłaty" : "Popraw termin płatności";
  };
  return { problem: own() || fromServer(), input, gross };
}
// "Razem 80 zł. W budżecie zostanie 27 zł."
export function budgetNote({ input, gross }: ReturnType<typeof readBooking>, summary: TripSummary, currency: string): { text: string; isOver: boolean } | null {
  if (!gross) return null;
  const old = summary.payments.filter(({ bookingId }) => bookingId === input.id);
  let next = 0;
  const { left } = tripBudget({
    ...summary,
    bookings: [...summary.bookings.filter(({ id }) => id !== input.id), { ...input, createdAt: "" }],
    payments: [...summary.payments.filter(({ bookingId }) => bookingId !== input.id), ...nextPayments(input, old, gross, input.pay, () => `new-${next++}`, "")],
  });
  const total = input.per === "person" && summary.trip.people > 1 ? `Razem ${tripMoney(gross, currency)}. ` : "";
  return { text: `${total}${left < 0 ? `Budżet przekroczony o ${tripMoney(-left, currency)}.` : `W budżecie zostanie ${tripMoney(left, currency)}.`}`, isOver: left < 0 };
}
export function payNote({ mode, depositText }: BookingDraft, gross: number, paidIn: number, { inMoney, inCalendar }: Trip, currency: string): string {
  if (mode === "paid") return inMoney ? "Zapłata trafi do Pieniędzy, do kategorii Podróże." : "Zapłata zostanie tylko w tym wyjeździe.";
  const deposit = amountOf(depositText) ?? 0;
  const money = mode === "deposit" ? (deposit > 0 && deposit < gross ? `Teraz ${tripMoney(deposit, currency)}, zostanie ${tripMoney(gross - deposit, currency)}. ` : "") : `${paidIn > 0 ? `Usunie zapisane zapłaty (${tripMoney(paidIn, currency)})${inMoney ? ", także z Pieniędzy" : ""}. ` : ""}${inMoney ? "W Pieniądzach pojawi się po zapłacie. " : ""}`;
  return `${money}${inCalendar ? "Przypomnimy w Kalendarzu dzień przed terminem." : "Ten wyjazd nie ma przypomnień w Kalendarzu."}`;
}

export type PointDraft = Omit<PointInput, "cost"> & { edit: TripPoint | null; tripId: string; costText: string };
export function newPoint(summary: TripSummary, day: number, id: string, timezone: string): PointDraft {
  const last = dayPoints(summary, day, timezone).findLast(({ point, startMin }) => point && startMin !== null)?.startMin ?? null;
  return { edit: null, id, tripId: summary.trip.id, day, startMin: last === null ? 600 : Math.min(1380, last + 120), endMin: null, title: "", costText: "", inCalendar: false, place: "", address: "", at: null, kind: "see", atStay: false };
}
export function pointDraft(point: TripPoint, tripId: string): PointDraft {
  const { id, day, startMin, endMin, title, cost, inCalendar, place, address, at, kind, atStay } = point;
  return { edit: point, id, tripId, day, startMin, endMin, title, costText: cost ? amountText(cost) : "", inCalendar, place, address, at, kind, atStay };
}
export function readPoint({ edit, tripId: _, costText, ...draft }: PointDraft): { problem: string; input: PointInput } {
  const cost = amountOf(costText);
  const endMin = draft.startMin === null ? null : draft.endMin;
  const problem = !draft.title.trim() ? "Wpisz, co planujesz" : endMin !== null && endMin <= draft.startMin! ? "Koniec jest przed początkiem" : cost === null || cost < 0 ? "Popraw koszt" : cost > MAX_CENTS ? TOO_MUCH : "";
  return { problem, input: { ...draft, title: draft.title.trim(), endMin, cost: cost ?? 0, inCalendar: draft.inCalendar && draft.startMin !== null } };
}
export const pointText = ({ edit }: PointDraft, { day, title }: PointInput) => (!edit ? `Dodano do planu: ${title}` : edit.day !== day ? `Przeniesiono na dzień ${day}: ${title}` : `Zapisano: ${title}`);
export function pointClash({ id, day, startMin, endMin }: PointDraft, summary: TripSummary, timezone: string): string {
  if (startMin === null) return "";
  const end = endMin ?? startMin + 60;
  const other = dayPoints(summary, day, timezone).find((row) => row.point?.id !== id && row.startMin !== null && row.startMin < end && (row.endMin ?? row.startMin + 60) > startMin);
  return other ? `O tej porze jest już „${other.title}”. Możesz zapisać mimo to.` : "";
}
export function pointCalendarNote({ day, startMin, endMin }: PointDraft, { start }: Pick<Trip, "start">, clock: "12" | "24"): string {
  if (startMin === null) return "potrzebna godzina startu";
  const date = addDays(start, day - 1);
  return `${endMin === null ? "bez „do” trwa godzinę, " : ""}blok ${date.slice(8)}.${date.slice(5, 7)}, ${timeText(startMin, clock)}–${timeText(endMin ?? Math.min(1439, startMin + 60), clock)}`;
}
const fromStay = (at: LatLon | null, stayAt: LatLon | null) => (at && stayAt ? kmText(distanceKm(stayAt, at)) : "");
export function placeNote({ place, address, at, atStay }: Pick<PointDraft, "place" | "address" | "at" | "atStay">, { stay, stayAddress, stayAt }: Trip): { title: string; note: string } {
  if (atStay) return { title: stay || "Nocleg", note: stayAddress || "nocleg" };
  if (!place && !at) return { title: "Dodaj miejsce", note: "pokażemy je na mapie dnia" };
  const far = fromStay(at, stayAt);
  return { title: place || "Punkt na mapie", note: joined(address, far && `${far} od noclegu`) || "bez adresu" };
}

export type PlaceChoice = Place & { atStay: boolean };
export type PlaceRow = { key: string; choice: PlaceChoice; title: string; detail: string };
const placeRow = (choice: PlaceChoice, stayAt: LatLon | null): PlaceRow => ({ key: `${choice.title}:${choice.lat}:${choice.lon}`, choice, title: choice.title, detail: choice.atStay ? joined("nocleg", choice.address) : joined(choice.address, fromStay(choice, stayAt)) });
// What the trip already knows, before anything is typed
export function knownPlaces({ trip, points }: TripSummary): PlaceRow[] {
  const { stay, stayAddress, stayAt } = trip;
  const used = new Map<string, PlaceChoice>();
  for (const { place, address, at, kind, atStay } of points) if (at && !atStay && place && !used.has(place.toLowerCase())) used.set(place.toLowerCase(), { ...at, title: place, address, kind, atStay: false });
  return [...(stayAt ? [{ ...stayAt, title: stay || "Nocleg", address: stayAddress, kind: "bed" as const, atStay: true }] : []), ...used.values()].map((choice) => placeRow(choice, stayAt));
}
export const tappedRow = (at: LatLon, name: string, stayAt: LatLon | null): PlaceRow => ({ ...placeRow({ ...at, title: name.trim() || "Punkt na mapie", address: "", kind: "see", atStay: false }, stayAt), key: "tapped" });
// "Wskazane na mapie, 1,2 km od noclegu."
export const tappedText = (at: LatLon, stayAt: LatLon | null) => `${joined("Wskazane na mapie", stayAt && `${fromStay(at, stayAt)} od noclegu`)}.`;
export const foundRows = (places: Place[], stayAt: LatLon | null) => places.map((place) => placeRow({ ...place, atStay: false }, stayAt));

export type ExpenseDraft = { edit: TripPayment | null; id: string; tripId: string; text: string; description: string; accountId: string };
export const newExpense = (tripId: string, id: string, data: PhoneTravel): ExpenseDraft => ({ edit: null, id, tripId, text: "", description: "", accountId: accountFor(data) });
export const expenseDraft = (payment: TripPayment, tripId: string, data: PhoneTravel): ExpenseDraft => ({ edit: payment, id: payment.id, tripId, text: amountText(Math.abs(payment.amount)), description: payment.description, accountId: payment.accountId || accountFor(data) });
export function readExpense({ edit, id, text, description, accountId }: ExpenseDraft): { problem: string; input: ExpenseInput } {
  const amount = amountOf(text);
  const problem = !amount || amount < 0 ? "Wpisz kwotę" : amount > MAX_CENTS ? TOO_MUCH : !description.trim() ? "Wpisz, na co" : !accountId ? "Najpierw dodaj konto w Pieniądzach" : "";
  return { problem, input: { id, description: description.trim(), amount: amount ?? 0, accountId, ...(edit && { date: edit.date }) } };
}

export type RefundDraft = { id: string; tripId: string; bookingId: string; text: string; accountId: string };
export function readRefund({ id, text, accountId }: RefundDraft, most: number, currency: string): { problem: string; input: RefundInput } {
  const amount = amountOf(text);
  const problem = !amount || amount < 0 ? "Wpisz kwotę zwrotu" : amount > most ? `Najwyżej ${tripMoney(most, currency)}` : !accountId ? "Najpierw dodaj konto w Pieniądzach" : "";
  return { problem, input: { id, amount: amount ?? 0, accountId } };
}

export type ItemDraft = { id: string; tripId: string; title: string; grp: PackGroup };
export const itemProblem = ({ title }: ItemDraft, { items }: TripSummary) => (!title.trim() ? "Wpisz nazwę" : items.some((item) => same(item.title, title)) ? "To już jest na liście" : "");

export const hasOtherTemplate = ({ edit, template }: TripDraft) => edit !== null && template !== edit.trip.template && edit.items.length > 0;
