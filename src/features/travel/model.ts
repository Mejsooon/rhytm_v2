// The server and every screen count with the same functions. Amounts in cents, times in minutes from midnight (local to
// the place), dates YYYY-MM-DD, trip days from 1.
import type { IsoDate } from "@/components/controls/calendar-math";
import { expandOccurrences, type BlockRow, type ExceptionRow } from "@/features/calendar/occurrences";
import { WEEKDAYS_SHORT, MONTHS_GENITIVE } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatMoney, type Account } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cityCode, cityOfCode } from "./airports";
import type { PackGroup, Template } from "./packing";
import type { MapLine } from "./map-math";
import { decodeLine, routeKey, type SavedRoute, type Travel } from "./routes";

export type LatLon = { lat: number; lon: number };
export type Trip = {
  id: string;
  title: string;
  country: string;
  route: string;
  // null = the place is unknown, the trip is not on the map
  at: LatLon | null;
  tz: string | null;
  start: IsoDate;
  end: IsoDate;
  people: number;
  budget: number;
  stay: string;
  stayAddress: string;
  stayAt: LatLon | null;
  template: Template | null;
  color: string;
  inCalendar: boolean;
  inMoney: boolean;
  // names of the regular activities kept during the trip
  keep: string[];
  // restored one by one: "b:<block>:<date>" or "t:<template>:<date>"
  restored: string[];
  packingSeen: boolean;
  createdAt: string;
};
export type PointKind = "see" | "food" | "transit" | "air" | "bed";
export type TripPoint = {
  id: string;
  day: number;
  startMin: number | null;
  endMin: number | null;
  title: string;
  cost: number;
  inCalendar: boolean;
  place: string;
  address: string;
  at: LatLon | null;
  kind: PointKind;
  // a point at the stay: the position comes from the trip
  atStay: boolean;
  createdAt: string;
  // how to get here from the previous place of the day; none = default (up to 2 km on foot, then by car)
  travel?: Travel | null;
  // the fetched route; only on the trip page
  route?: SavedRoute | null;
};
export type BookingKind = "flight" | "stay" | "ticket" | "other";
export type TripBooking = {
  id: string;
  kind: BookingKind;
  title: string;
  details: string;
  code: string;
  price: number;
  per: "person" | "group";
  date: IsoDate | null;
  startMin: number | null;
  endMin: number | null;
  // the return flight, and for a stay the last day with the check-out time in end2
  date2: IsoDate | null;
  start2: number | null;
  end2: number | null;
  inCalendar: boolean;
  dueDate: IsoDate | null;
  createdAt: string;
};
export type TripItem = { id: string; grp: PackGroup; title: string; done: boolean; fromTemplate: boolean; position: number };
// Negative = a refund, bookingId null = another expense. cancelled: a payment left by a booking that is in the trash;
// it goes back to the booking when that is restored
export type TripPayment = { id: string; bookingId: string | null; cancelled?: boolean; amount: number; date: IsoDate; accountId: string; description: string; createdAt: string };
export type TripData = { trip: Trip; points: TripPoint[]; bookings: TripBooking[]; items: TripItem[]; payments: TripPayment[] };

export type Schedule = {
  blocks: BlockRow[];
  exceptions: ExceptionRow[];
  colors: Record<string, string>;
  templates: { id: string; name: string; weekdays: number[]; planSince: IsoDate; startMin: number; durationMin: number }[];
  skips: { templateId: string; date: IsoDate; tripId: string | null }[];
  // settled occurrences "<block>:<date>" and template days with a workout "<template>:<date>"
  settled: string[];
  trained: string[];
  // unfinished tasks of occurrences "<block>:<date>"
  todo?: Record<string, number>;
};
export type TripContext = { timezone: string; currency: string; clock: "12" | "24" };
export type TravelBase = TripContext & {
  today: IsoDate;
  nowMin: number;
  weekStart: "mon" | "sun";
  // accounts that can pay; empty until money is set up
  accounts: Pick<Account, "id" | "name" | "kind">[];
  defaultAccountId: string | null;
  schedule: Schedule;
};
export type TripSummary = TripData & {
  nights: number;
  daysTo: number;
  state: TripState;
  code: string;
  home: City;
  mode: "lot" | "pociąg / auto";
  km: number | null;
  money: TripBudget;
  packed: number;
};
export type TravelData = TravelBase & { home: City; trips: TripSummary[]; lastKeep: string[] };
export type TripPage = TravelBase & { data: TripData };

export type City = LatLon & { code: string; city: string };
export type TripState = "soon" | "now" | "past";

export const TRIP_COLORS = [
  { value: "#c2410c", label: "Pomarańczowy" },
  { value: "#3f7350", label: "Zielony" },
  { value: "#2f5fd0", label: "Niebieski" },
  { value: "#be185d", label: "Różowy" },
  { value: "#3f3f46", label: "Grafit" },
] as const;
export const DAY_COLORS = ["#c2410c", "#2f5fd0", "#3f7350", "#7c5cb8", "#a16207", "#0e7490", "#be185d"];
export const dayColor = (day: number) => DAY_COLORS[(day - 1) % DAY_COLORS.length];
const WORKOUT_COLOR = "#c2410c";
export const MAX_NIGHTS = 30;
export const WALK_KM = 2;


const twoDigits = (n: number) => String(n).padStart(2, "0");
export const dm = (d: IsoDate) => `${d.slice(8)}.${d.slice(5, 7)}`;
const dayNumber = (d: IsoDate) => String(Number(d.slice(8)));
const monthGenitive = (d: IsoDate) => MONTHS_GENITIVE[Number(d.slice(5, 7)) - 1];

export const tripMoney = (cents: number, currency: string) => formatMoney(cents, currency, cents % 100 ? 2 : 0);
export const kmText = (km: number) => `${km < 9.95 ? km.toFixed(1).replace(".", ",") : String(Math.round(km)).replace(/\B(?=(\d{3})+$)/g, "\u00a0")} km`;
export const timeText = (min: number, clock: "12" | "24" = "24") => formatClockTime(Math.floor(min / 60), min % 60, clock);
export const hoursText = (min: number) => [min >= 60 && `${Math.floor(min / 60)} h`, (min % 60 || !min) && `${min % 60} min`].filter(Boolean).join(" ");
export const dayText = (d: IsoDate) => `${WEEKDAYS_SHORT[weekdayOf(d)]} ${dm(d)}`;
export const rangeText = (from: IsoDate, to: IsoDate, withYear = false) =>
  `${from === to ? "" : from.slice(0, 7) === to.slice(0, 7) ? `${dayNumber(from)}–` : `${dm(from)}–`}${dm(to)}${withYear ? `.${to.slice(0, 4)}` : ""}`;
export const rangeLong = (from: IsoDate, to: IsoDate) =>
  `${from === to ? "" : from.slice(0, 7) === to.slice(0, 7) ? `${dayNumber(from)}–` : `${dayNumber(from)} ${monthGenitive(from)} – `}${dayNumber(to)} ${monthGenitive(to)} ${to.slice(0, 4)}`;
// Typed by hand ("930", "9:30", "9"); empty = null, unreadable = undefined
export function parseTime(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const m = /^(\d{1,2})$/.exec(t) ?? /^(\d{1,2})[:.,\s](\d{2})$/.exec(t) ?? /^(\d{1,2})(\d{2})$/.exec(t);
  if (!m) return undefined;
  const [h, min] = [Number(m[1]), Number(m[2] ?? 0)];
  return h > 23 || min > 59 ? undefined : h * 60 + min;
}
// Typed by hand: "12.02.2027", with `trip` also "12.02" (the year comes from the trip term); empty = null, unreadable =
// undefined
export function parseDay(text: string, trip?: Pick<Trip, "start" | "end">): IsoDate | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const m = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{4})?)?$/.exec(t);
  if (!m || (!m[3] && !trip)) return undefined;
  const years = m[3] ? [m[3]] : [trip!.start.slice(0, 4), trip!.end.slice(0, 4)];
  const dates = years.map((year) => `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`).filter((d) => {
    const ms = Date.parse(`${d}T00:00:00Z`);
    return d >= "2000-01-01" && !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(d);
  });
  return dates.find((d) => trip && d >= trip.start && d <= trip.end) ?? dates[0];
}
export const bookingName = (title: string) => title.split(" · ")[0];
const nameId = (name: string) => name.trim().toLowerCase();


// Creating a format is expensive, and the trip page counts flights on every letter typed in the plan
const formats = new Map<string, Intl.DateTimeFormat>();
// Minutes by which the timezone is ahead of UTC at the moment (minutes since 1970)
function offset(tz: string, utc: number): number {
  // The names come from the users
  if (formats.size > 500) formats.clear();
  const format = formats.get(tz) ?? new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
  formats.set(tz, format);
  const parts = Object.fromEntries(
    format
      .formatToParts(new Date(utc * 60000))
      .map((c) => [c.type, Number(c.value)]),
  );
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) / 60000 - utc;
}
// A wall-clock date and time in the timezone as minutes since 1970 in UTC
function toUtc(date: IsoDate, min: number, tz: string): number {
  const wallClock = Date.parse(`${date}T00:00:00Z`) / 60000 + min;
  return wallClock - offset(tz, wallClock - offset(tz, wallClock));
}
export function localClock(tz: string, now: Date): { today: IsoDate; nowMin: number } {
  const utc = Math.floor(now.getTime() / 60000);
  const local = new Date((utc + offset(tz, utc)) * 60000);
  return { today: local.toISOString().slice(0, 10), nowMin: local.getUTCHours() * 60 + local.getUTCMinutes() };
}
// "−1 h", "+5:30 h", empty when there is no shift
export function tzShift(trip: Pick<Trip, "tz" | "start">, timezone: string): string {
  if (!trip.tz) return "";
  const utc = toUtc(trip.start, 720, timezone);
  const r = offset(trip.tz, utc) - offset(timezone, utc);
  const a = Math.abs(r);
  return r === 0 ? "" : `${r < 0 ? "−" : "+"}${Math.floor(a / 60)}${a % 60 ? `:${twoDigits(a % 60)}` : ""} h`;
}


const daysBetween = (a: IsoDate, b: IsoDate) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const nights = (t: Pick<Trip, "start" | "end">) => daysBetween(t.start, t.end);
export const tripDays = (t: Pick<Trip, "start" | "end">): { day: number; date: IsoDate }[] =>
  Array.from({ length: nights(t) + 1 }, (_, i) => ({ day: i + 1, date: addDays(t.start, i) }));
export const tripState = (t: Pick<Trip, "start" | "end">, today: IsoDate): TripState => (t.end < today ? "past" : t.start <= today ? "now" : "soon");
// Negative once the trip has started
export const daysTo = (t: Pick<Trip, "start">, today: IsoDate) => daysBetween(today, t.start);
export function whenText(t: Pick<Trip, "start" | "end">, today: IsoDate): string {
  const s = tripState(t, today);
  return s === "soon" ? `za ${plPlural(daysTo(t, today), "dzień", "dni", "dni")}` : s === "now" ? "trwa" : "minione";
}
export const nearestTrip = <T extends { trip: Trip }>(trips: T[], today: IsoDate): T | null =>
  trips.filter((t) => t.trip.end >= today).sort((a, b) => a.trip.start.localeCompare(b.trip.start) || a.trip.createdAt.localeCompare(b.trip.createdAt))[0] ?? null;
export const lostPoints = (points: TripPoint[], newNights: number) => points.filter((p) => p.day > newNights + 1);

// Dates come from tickets, so they do not move with the trip; the return date counts too
export const bookingsOutside = (bookings: TripBooking[], t: Pick<Trip, "start" | "end">) =>
  bookings.filter((b) => [b.date, b.date2].some((d) => d !== null && (d < t.start || d > t.end)));

export function distanceKm(a: LatLon, b: LatLon): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export const HOME: City = { code: "WAW", city: "Warszawa", lat: 52.2297, lon: 21.0122 };
const START_CITIES: Record<string, [number, number]> = {
  KRK: [50.06, 19.94],
  GDN: [54.35, 18.65],
  KTW: [50.26, 19.02],
  WRO: [51.11, 17.04],
  POZ: [52.41, 16.93],
  RZE: [50.04, 22.0],
  SZZ: [53.43, 14.55],
  BZG: [53.12, 18.01],
  LCJ: [51.76, 19.46],
  LUZ: [51.25, 22.57],
  BER: [52.52, 13.4],
};
// From "WAW → LIS" or "Lot WAW ⇄ LIS · TAP"; null = no codes there
export function routeCodes(text: string): [string, string] | null {
  const m = /(?<!\p{L})(\p{Lu}{3})\s*(?:→|⇄|->|–|-)\s*(\p{Lu}{3})(?!\p{L})/u.exec(text);
  return m && [m[1], m[2]];
}
export const tripCode = (t: Pick<Trip, "route" | "title">) => routeCodes(t.route)?.[1] ?? cityCode(t.title);
// An unknown code means Warsaw
export function tripHome(t: Pick<Trip, "route">): City {
  const code = routeCodes(t.route)?.[0] ?? "";
  const at = START_CITIES[code];
  return at ? { code, city: cityOfCode(code) ?? code, lat: at[0], lon: at[1] } : HOME;
}
export const tripKm = (t: Pick<Trip, "route" | "at">) => (t.at ? distanceKm(tripHome(t), t.at) : null);
// A flight when one is booked or the destination is over 600 km away
export const tripMode = (t: Pick<Trip, "route" | "at">, bookings: Pick<TripBooking, "kind">[]): TripSummary["mode"] =>
  bookings.some((b) => b.kind === "flight") || (tripKm(t) ?? 0) > 600 ? "lot" : "pociąg / auto";

export function tripSummary(d: TripData, today: IsoDate): TripSummary {
  return {
    ...d,
    nights: nights(d.trip),
    daysTo: daysTo(d.trip, today),
    state: tripState(d.trip, today),
    code: tripCode(d.trip),
    home: tripHome(d.trip),
    mode: tripMode(d.trip, d.bookings),
    km: tripKm(d.trip),
    money: tripBudget(d),
    packed: d.items.filter((i) => i.done).length,
  };
}


const byDate = (a: TripPayment, b: TripPayment) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);

export type BookingMoney = { gross: number; paidIn: number; refunded: number; net: number; cost: number; left: number; over: number; last: TripPayment | null };
// last = the latest payment, net = the largest possible refund
export function bookingMoney(b: TripBooking, people: number, payments: TripPayment[]): BookingMoney {
  const bookingPayments = payments.filter((p) => p.bookingId === b.id);
  const received = bookingPayments.filter((p) => p.amount > 0).sort(byDate);
  const gross = b.price * (b.per === "person" ? people : 1);
  const paidIn = received.reduce((a, p) => a + p.amount, 0);
  const refunded = bookingPayments.reduce((a, p) => a - Math.min(0, p.amount), 0);
  return {
    gross,
    paidIn,
    refunded,
    net: paidIn - refunded,
    // Refunding an overpayment does not lower the cost, only what was refunded beyond it
    cost: gross - Math.max(0, refunded - Math.max(0, paidIn - gross)),
    left: Math.max(0, gross - paidIn),
    over: Math.max(0, paidIn - refunded - gross),
    last: received.at(-1) ?? null,
  };
}
export const bookingCost = (b: TripBooking, people: number, payments: TripPayment[]) => bookingMoney(b, people, payments).cost;
export const bookingLeft = (b: TripBooking, people: number, payments: TripPayment[]) => bookingMoney(b, people, payments).left;
export const otherExpenses = (payments: TripPayment[]) => payments.filter((p) => p.bookingId === null);
// A payment of a deleted booking counts as another expense, with a note
export const paymentBooking = (bookingId: string | null, live: boolean): Pick<TripPayment, "bookingId" | "cancelled"> =>
  bookingId !== null && !live ? { bookingId: null, cancelled: true } : { bookingId };
export const paymentText = (p: { description: string; cancelled?: boolean }) => (p.cancelled ? `${p.description} (odwołane)` : p.description);

export type TripBudget = { bookings: number; plan: number; other: number; total: number; left: number; paidBookings: number; paid: number; due: number };
// paid = all payments together with other expenses, a negative left = over budget
export function tripBudget({ trip, points, bookings, payments }: TripData): TripBudget {
  const sums = bookings.map((b) => bookingMoney(b, trip.people, payments));
  const sumOf = (field: "cost" | "net" | "left") => sums.reduce((a, r) => a + r[field], 0);
  const plan = points.reduce((a, p) => a + p.cost, 0);
  const other = otherExpenses(payments).reduce((a, p) => a + p.amount, 0);
  const total = sumOf("cost") + plan + other;
  return { bookings: sumOf("cost"), plan, other, total, left: trip.budget - total, paidBookings: sumOf("net"), paid: sumOf("net") + other, due: sumOf("left") };
}

// deposit counts only in the deposit mode
export type PayForm = { mode: "paid" | "deposit" | "due"; date: IsoDate; accountId: string; deposit: number };
// Earlier payments stay, only the missing rest is added
export function nextPayments(b: Pick<TripBooking, "id" | "title">, old: TripPayment[], gross: number, pay: PayForm, newId: () => string, now: string): TripPayment[] {
  if (pay.mode === "due") return [];
  if (gross === 0) return old;
  const received = old.filter((p) => p.amount > 0).sort(byDate);
  const paidSum = received.reduce((a, p) => a + p.amount, 0);
  // Payments cannot be below the refunds; the dialog guards it earlier with a message (bookingProblem)
  const target = pay.mode === "paid" ? gross : Math.max(pay.deposit, old.reduce((a, p) => a - Math.min(0, p.amount), 0));
  const newPayment = (amount: number, note: string): TripPayment => ({
    id: newId(), bookingId: b.id, amount, date: pay.date, accountId: pay.accountId, description: note ? `${bookingName(b.title)}, ${note}` : b.title, createdAt: now,
  });
  if (paidSum < target) return [...old, newPayment(target - paidSum, pay.mode === "deposit" ? "zaliczka" : paidSum ? "reszta" : "")];
  // An overpayment stays; the same sum changes at most the date and account of the latest payment
  const last = received[received.length - 1];
  if (paidSum === target) return old.map((p) => (p === last ? { ...p, date: pay.date, accountId: pay.accountId } : p));
  if (pay.mode === "paid") return old;
  // A smaller deposit corrects the only payment or replaces several
  return received.length === 1
    ? old.map((p) => (p === last ? { ...p, amount: target, date: pay.date, accountId: pay.accountId } : p))
    : [...old.filter((p) => p.amount < 0), newPayment(target, "zaliczka")];
}


export type FlightLeg = {
  bookingId: string;
  leg: 1 | 2;
  // "Lot WAW → LIS", or the booking title when it has no codes
  title: string;
  // from the details, for example "TP1245"
  number: string | null;
  code: string;
  inCalendar: boolean;
  // the flight home
  back: boolean;
  from: { city: string; timezone: string };
  to: { city: string; timezone: string };
  date: IsoDate;
  startMin: number;
  // landing, local time; null = not given
  endDate: IsoDate;
  endMin: number | null;
  durationMin: number | null;
};
// A landing earlier than the departure time is on the next day
export function flightLegs({ trip, bookings }: Pick<TripData, "trip" | "bookings">, timezone: string): FlightLeg[] {
  const home = tripHome(trip);
  const start = { code: home.code, city: home.city, timezone };
  const target = { code: tripCode(trip), city: trip.title, timezone: trip.tz ?? timezone };
  // A start from another city than in the route field is home too: it has the profile timezone
  const isHome = (code: string) => code === start.code || (code !== target.code && code in START_CITIES);
  const cityOf = (code: string) => (code === start.code ? start : code === target.code ? target : { city: cityOfCode(code) ?? code, timezone: isHome(code) ? timezone : target.timezone });
  const result: FlightLeg[] = [];
  for (const b of bookings) {
    if (b.kind !== "flight") continue;
    const codes = routeCodes(b.title);
    const numbers = b.details.match(/\b[A-Z0-9]{2}\s?\d{2,4}\b/g) ?? [];
    for (const leg of [1, 2] as const) {
      const [date, startMin, endMin] = leg === 1 ? [b.date, b.startMin, b.endMin] : [b.date2, b.start2, b.end2];
      if (date === null || startMin === null) continue;
      const legRoute = codes && (leg === 1 ? codes : [codes[1], codes[0]]);
      // Without codes: the second leg, or a separate flight closer to the end of the trip, returns home
      const back = leg === 2 || (legRoute ? isHome(legRoute[1]) : b.date2 === null && daysBetween(trip.start, date) > daysBetween(date, trip.end));
      const [from, to] = legRoute ? legRoute.map(cityOf) : back ? [target, start] : [start, target];
      const endDate = endMin !== null && endMin < startMin ? addDays(date, 1) : date;
      const minutes = endMin === null ? 0 : toUtc(endDate, endMin, to.timezone) - toUtc(date, startMin, from.timezone);
      result.push({
        bookingId: b.id,
        leg,
        title: legRoute ? `Lot ${legRoute[0]} → ${legRoute[1]}` : leg === 2 ? `${b.title} · powrót` : b.title,
        number: numbers[leg - 1] ?? null,
        code: b.code,
        inCalendar: b.inCalendar,
        back,
        from: { city: from.city, timezone: from.timezone },
        to: { city: to.city, timezone: to.timezone },
        date,
        startMin,
        endDate,
        endMin,
        durationMin: minutes > 0 ? minutes : null,
      });
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
}

// Minutes since 1970, each end in the timezone of its airport
export const legInstants = (l: FlightLeg) => ({
  start: toUtc(l.date, l.startMin, l.from.timezone),
  end: toUtc(l.endDate, l.endMin ?? blockEnd(l.startMin, null), l.to.timezone),
});
// In destination time, and before the first departure (such as the ride to the airport) in home time
export function planInstant(d: Pick<TripData, "trip" | "bookings">, date: IsoDate, min: number, timezone: string): number {
  const outbound = flightLegs(d, timezone).find((l) => !l.back);
  const atHome = outbound && (date < outbound.date || (date === outbound.date && min < outbound.startMin));
  return toUtc(date, min, atHome ? timezone : (d.trip.tz ?? timezone));
}
export const clockInstant = (t: Pick<TodayTrip, "today" | "nowMin" | "timezone">) => toUtc(t.today, t.nowMin, t.timezone);

// The destination from the landing of the first flight to the departure of the last one, otherwise the profile
export function awayTimezone(d: Pick<TripData, "trip" | "bookings">, now: Date, timezone: string): string {
  const { trip } = d;
  if (!trip.tz) return timezone;
  const flights = flightLegs(d, timezone);
  const outbound = flights.find((l) => !l.back);
  const inbound = flights.findLast((l) => l.back);
  const awayFrom = outbound ? legInstants(outbound).end : toUtc(trip.start, 0, trip.tz);
  const awayTo = inbound ? legInstants(inbound).start : toUtc(addDays(trip.end, 1), 0, trip.tz);
  const nowMinutes = now.getTime() / 60000;
  return nowMinutes >= awayFrom && nowMinutes < awayTo ? trip.tz : timezone;
}


// Without an end: an hour or until the next point, at least 15 minutes and not past midnight
export const blockEnd = (startMin: number, endMin: number | null, otherStarts: (number | null)[] = []): number =>
  endMin ?? Math.min(startMin + 60, 1440, ...otherStarts.filter((s) => s !== null).filter((s) => s >= startMin + 15));

// A flight row is read-only; endMin comes from blockEnd
export type PlanRow = { key: string; title: string; startMin: number | null; endMin: number | null; guessedEnd: boolean; point: TripPoint | null; flight: FlightLeg | null };
// Points without a time are last, in the order they were added
export function dayPoints(d: TripData, day: number, timezone: string): PlanRow[] {
  const date = addDays(d.trip.start, day - 1);
  const flights = flightLegs(d, timezone).filter((l) => l.date === date);
  const points = d.points.filter((p) => p.day === day).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const starts = [...flights, ...points].map((x) => x.startMin);
  return [
    ...flights.map((l): PlanRow => ({
      key: `f:${l.bookingId}:${l.leg}`,
      title: l.title,
      startMin: l.startMin,
      endMin: blockEnd(l.startMin, l.endMin),
      guessedEnd: l.endMin === null,
      point: null,
      flight: l,
    })),
    ...points.map((p): PlanRow => ({
      key: `p:${p.id}`,
      title: p.title,
      startMin: p.startMin,
      endMin: p.startMin === null ? null : blockEnd(p.startMin, p.endMin, starts),
      guessedEnd: p.startMin !== null && p.endMin === null,
      point: p,
      flight: null,
    })),
  ].sort((a, b) => (a.startMin ?? 9999) - (b.startMin ?? 9999));
}
// Checking in to a stay and out of it, taken from its booking or from the trip itself
export type StayRow = {
  key: string;
  out: boolean;
  name: string;
  startMin: number | null;
  booking: TripBooking | null;
  // the stay of the trip, the only one with an address and a place on the map
  isMain: boolean;
};
const isCheckOut = (p: TripPoint) => /wymeldowa|check.?out/i.test(p.title);
const isCheckIn = (p: TripPoint) => p.kind !== "air" && !isCheckOut(p) && (p.kind === "bed" || /zameldowa|meldunek|check.?in/i.test(p.title));
const isSameName = (a: string, b: string) => a !== "" && b !== "" && (a.includes(b) || b.includes(a));
export function stayRows(d: TripData, day: number): StayRow[] {
  const { trip } = d;
  const date = addDays(trip.start, day - 1);
  const points = d.points.filter((p) => p.day === day);
  const bookings = d.bookings.filter((b) => b.kind === "stay");
  const stays = bookings.map((b) => {
    // The web form does not ask for the last day, so the only stay from the first day lasts the whole trip
    const isWhole = bookings.length === 1 && (b.date === null || b.date === trip.start);
    const isMain = isWhole || isSameName(nameId(trip.stay), nameId(bookingName(b.title)));
    return { booking: b as TripBooking | null, isMain, name: (isMain && trip.stay) || bookingName(b.title), from: b.date ?? (isWhole ? trip.start : null), to: b.date2 ?? (isWhole ? trip.end : null) };
  });
  if (!stays.length && (trip.stay || trip.stayAddress)) stays.push({ booking: null, isMain: true, name: trip.stay || "Nocleg", from: trip.start, to: trip.end });
  // A point somebody wrote for the same thing is enough
  return stays.flatMap(({ booking, from, to, ...stay }): StayRow[] => {
    const id = booking?.id ?? "trip";
    if (from === date) return points.some(isCheckIn) ? [] : [{ ...stay, key: `s:${id}:in`, out: false, startMin: booking?.startMin ?? null, booking }];
    if (to === date && from !== null && to > from) return points.some(isCheckOut) ? [] : [{ ...stay, key: `s:${id}:out`, out: true, startMin: booking?.end2 ?? null, booking }];
    return [];
  });
}
// Without a time the check-out opens the day and the check-in ends it
export function withStays(rows: PlanRow[], stays: StayRow[]): (PlanRow | StayRow)[] {
  const order = (r: PlanRow | StayRow) => r.startMin ?? ("out" in r && r.out ? -1 : 9999);
  return [...stays.filter((s) => s.out), ...rows, ...stays.filter((s) => !s.out)].sort((a, b) => order(a) - order(b));
}
export const emptyDays = (d: TripData, timezone: string) => tripDays(d.trip).filter((x) => !dayPoints(d, x.day, timezone).length);

// null = no address
export const pointAt = (trip: Pick<Trip, "stayAt">, p: TripPoint): LatLon | null => (p.atStay ? trip.stayAt : p.at);
export const sameSpot = (a: LatLon | null, b: LatLon | null) => !!a && !!b && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lon - b.lon) < 1e-5;
// Points in the same place share it (selection on the map and in the plan): "bed" = the stay, a point without an
// address has its own
export const placeKey = (trip: Pick<Trip, "stayAt">, p: TripPoint): string =>
  p.atStay || sameSpot(p.at, trip.stayAt) ? "bed" : p.at ? `${p.at.lat.toFixed(5)},${p.at.lon.toFixed(5)}` : p.id;
// The timezone does not affect the order of points
const pointsOfDay = (d: TripData, day: number) => dayPoints(d, day, "UTC").flatMap((r) => r.point ?? []);

// The stay has no number, and the same place has one number
export function pointNumbers(d: TripData, day: number): Map<string, number> {
  const numbers = new Map<string, number>();
  const places: (LatLon | null)[] = [];
  for (const p of pointsOfDay(d, day)) {
    if (p.atStay || sameSpot(p.at, d.trip.stayAt)) continue;
    const known = places.findIndex((at) => sameSpot(at, p.at));
    numbers.set(p.id, known >= 0 ? known + 1 : places.push(p.at));
  }
  return numbers;
}

// pointId: the point the leg leads to. min and line come with the fetched route, before that km is a straight line.
export type RouteLeg = { pointId: string; from: LatLon; to: LatLon; travel: Travel; key: string; km: number; min: number | null; line: [lon: number, lat: number][] | null };
export type DayRoute = { legs: RouteLeg[]; km: number };
// From day 2 the route starts at the stay; it follows roads, and until they are fetched a straight line
export function dayRoute(d: TripData, day: number): DayRoute {
  const stops = pointsOfDay(d, day).flatMap((p) => {
    const at = pointAt(d.trip, p);
    return at ? [{ at, p }] : [];
  });
  let from = day > 1 ? d.trip.stayAt : null;
  const legs: RouteLeg[] = [];
  for (const { at: to, p } of stops) {
    if (from && !sameSpot(from, to)) {
      const straightKm = distanceKm(from, to);
      const travel = p.travel ?? (straightKm <= WALK_KM ? "walk" : "car");
      const key = routeKey(travel, from, to);
      const r = p.route?.key === key ? p.route : null;
      legs.push({ pointId: p.id, from, to, travel, key, km: r?.km ?? straightKm, min: r?.min ?? null, line: r && decodeLine(r.line) });
    }
    from = to;
  }
  return { legs, km: legs.reduce((a, l) => a + l.km, 0) };
}

export const samePlace = (a: Pick<TripPoint, "at" | "atStay">, b: Pick<TripPoint, "at" | "atStay">) => a.atStay === b.atStay && a.at?.lat === b.at?.lat && a.at?.lon === b.at?.lon;

export const missingRoutes = (d: TripData): Pick<RouteLeg, "pointId" | "key">[] =>
  tripDays(d.trip).flatMap(({ day }) => dayRoute(d, day).legs.filter((l) => l.travel !== "straight" && l.line === null));
export const TRAVEL_NAME: Record<Travel, string> = { walk: "Pieszo", car: "Samochodem", straight: "W linii prostej" };
// "Pieszo 12 min · 0,9 km"; without a fetched route "Pieszo · ≈ 0,9 km"
export const legText = (l: RouteLeg) => `${TRAVEL_NAME[l.travel]}${l.min === null ? "" : ` ${hoursText(Math.max(1, l.min))}`} · ${l.line ? "" : "≈ "}${kmText(l.km)}`;

// The stay is drawn separately from trip.stayAt
export type MapMark = { pointId: string; day: number; number: number; at: LatLon; title: string; noAddress: boolean };
// One mark per place; a point without an address stands at the stay, and without a stay it is left out
export function mapMarks(d: TripData, days: number[]): MapMark[] {
  const result: MapMark[] = [];
  const stayAt = d.trip.stayAt;
  let noAddressCount = 0;
  for (const day of days) {
    const numbers = pointNumbers(d, day);
    for (const p of pointsOfDay(d, day)) {
      const number = numbers.get(p.id);
      if (number === undefined) continue;
      const n = p.at ? 0 : ++noAddressCount;
      // Shifted as in the mockup, so that points without an address do not lie on each other
      const at = p.at ?? (stayAt && { lat: stayAt.lat + 0.0016 + 0.0012 * (n % 3), lon: stayAt.lon + 0.0042 + 0.0016 * n });
      if (!at || result.some((m) => sameSpot(m.at, at))) continue;
      result.push({ pointId: p.id, day, number, at, title: p.place || p.title, noAddress: p.at === null });
    }
  }
  return result;
}
// The same leg there and back is drawn once. A road route starts and ends at the markers, not at the nearest street.
export function routeLines(d: TripData, days: number[]): MapLine[] {
  const lines = new Map<string, MapLine>();
  for (const day of days) {
    for (const l of dayRoute(d, day).legs) {
      const id = `${day}:${[l.from, l.to].map((x) => `${x.lat},${x.lon}`).sort().join("|")}:${l.travel}`;
      lines.set(id, { id, coords: [[l.from.lon, l.from.lat], ...(l.line ?? []), [l.to.lon, l.to.lat]], color: dayColor(day), dashed: l.line === null, dotted: l.line !== null && l.travel === "walk" });
    }
  }
  return [...lines.values()];
}
export const hasMap = (d: TripData) => d.trip.stayAt !== null || d.points.some((p) => p.at !== null);


export type TripEvent = {
  key: string;
  tripId: string;
  kind: "bar" | "flight" | "booking" | "point" | "due";
  date: IsoDate;
  // bar: the last day of the trip; others: the same day
  endDate: IsoDate;
  startMin: number | null;
  endMin: number | null;
  title: string;
  // "06:35–10:20", for a flight over midnight "19:40–00:35" and "do 00:35"; empty without times
  time: string;
  part?: "first" | "second";
  pointId?: string;
  bookingId?: string;
  leg?: 1 | 2;
  rows: { k: string; v: string }[];
  guessedEnd: boolean;
};
// Both ends of the range are included
export function tripEvents(d: TripData, from: IsoDate, to: IsoDate, c: TripContext): TripEvent[] {
  const { trip } = d;
  if (!trip.inCalendar) return [];
  const clockText = (min: number) => timeText(min, c.clock);
  const result: TripEvent[] = [];
  const add = (e: Omit<TripEvent, "tripId" | "endDate" | "startMin" | "endMin" | "time" | "guessedEnd"> & Partial<TripEvent>) =>
    result.push({ tripId: trip.id, endDate: e.date, startMin: null, endMin: null, time: "", guessedEnd: false, ...e });

  add({ key: `trip:${trip.id}`, kind: "bar", date: trip.start, endDate: trip.end, title: trip.title, rows: [] });
  for (const l of flightLegs(d, c.timezone)) {
    if (!l.inCalendar) continue;
    const end = blockEnd(l.startMin, l.endMin);
    // A landing exactly at midnight ends on the first day
    const overnight = l.endDate > l.date && end > 0;
    const shared = {
      key: `flight:${l.bookingId}:${l.leg}`,
      kind: "flight" as const,
      title: l.title,
      bookingId: l.bookingId,
      leg: l.leg,
      guessedEnd: l.endMin === null,
      rows: [
        { k: "Wylot", v: `${clockText(l.startMin)}, ${l.from.city}` },
        ...(l.endMin === null ? [] : [{ k: "Lądowanie", v: `${clockText(l.endMin)}, ${l.to.city}` }]),
        ...(l.durationMin === null ? [] : [{ k: "Czas lotu", v: hoursText(l.durationMin) }]),
        ...(l.code ? [{ k: "Kod", v: l.code }] : []),
      ],
    };
    add({ ...shared, date: l.date, startMin: l.startMin, endMin: l.endDate > l.date ? 1440 : end, time: `${clockText(l.startMin)}–${clockText(end)}`, ...(overnight && { part: "first" }) });
    if (overnight) add({ ...shared, key: `${shared.key}:b`, date: l.endDate, startMin: 0, endMin: end, time: `do ${clockText(end)}`, part: "second" });
  }
  for (const b of d.bookings) {
    const isLongStay = b.kind === "stay" && b.date2 !== null;
    const addBooking = (key: string, title: string, date: IsoDate | null, startMin: number | null, until: number | null) => {
      if (b.kind === "flight" || !b.inCalendar || date === null || startMin === null) return;
      const endMin = blockEnd(startMin, until);
      add({
        key, kind: "booking", date, startMin, endMin, title, time: `${clockText(startMin)}–${clockText(endMin)}`, bookingId: b.id, guessedEnd: until === null,
        rows: [...(b.details ? [{ k: "Szczegóły", v: b.details }] : []), ...(b.code ? [{ k: "Kod", v: b.code }] : [])],
      });
    };
    addBooking(`booking:${b.id}`, isLongStay ? `Zameldowanie: ${bookingName(b.title)}` : b.title, b.date, b.startMin, b.endMin);
    if (isLongStay) addBooking(`booking:${b.id}:out`, `Wymeldowanie: ${bookingName(b.title)}`, b.date2, b.end2 === null ? null : Math.min(1439, b.end2), null);
    const { left } = bookingMoney(b, trip.people, d.payments);
    if (b.dueDate !== null && left > 0) {
      const amount = tripMoney(left, c.currency);
      add({
        key: `due:${b.id}`, kind: "due", date: addDays(b.dueDate, -1), title: `Zapłać: ${bookingName(b.title)}, ${amount}`, bookingId: b.id,
        rows: [{ k: "Kwota", v: amount }, { k: "Termin", v: `${dayNumber(b.dueDate)} ${monthGenitive(b.dueDate)}` }],
      });
    }
  }
  for (const { day, date } of tripDays(trip)) {
    for (const { point: p, startMin, endMin, guessedEnd } of dayPoints(d, day, c.timezone)) {
      if (!p?.inCalendar || startMin === null || endMin === null) continue;
      add({
        key: `point:${p.id}`, kind: "point", date, startMin, endMin, title: p.title, time: `${clockText(startMin)}–${clockText(endMin)}`, pointId: p.id, guessedEnd,
        rows: [
          { k: "Miejsce", v: (p.atStay ? trip.stay || "Nocleg" : p.place) || "bez adresu" },
          { k: "Koszt", v: p.cost ? tripMoney(p.cost, c.currency) : p.atStay ? "w rezerwacji" : "bez kosztu" },
        ],
      });
    }
  }
  return result.filter((e) => e.date <= to && e.endDate >= from).sort((a, b) => a.date.localeCompare(b.date) || (a.startMin ?? -1) - (b.startMin ?? -1));
}
// A flight over midnight counts once
export const calendarCount = (d: TripData, c: TripContext) =>
  tripEvents(d, "0000-01-01", "9999-12-31", c).filter((e) => e.startMin !== null && e.part !== "second").length;


// The key is the same as in trips.restored
export type SkipItem = { key: string; date: IsoDate; startMin: number; endMin: number; title: string; color: string | null };
const workoutItem = (t: Schedule["templates"][number], date: IsoDate): SkipItem => ({
  key: `t:${t.id}:${date}`, date, startMin: t.startMin, endMin: Math.min(1440, t.startMin + t.durationMin), title: t.name, color: WORKOUT_COLOR,
});
const byDay = (a: SkipItem, b: SkipItem) => a.date.localeCompare(b.date) || a.startMin - b.startMin;

// Editing an existing trip passes bookings, tripId and restored
export type SkipQuery = { from: IsoDate; to: IsoDate; today: IsoDate; keep: string[]; bookings?: TripBooking[]; tripId?: string; restored?: string[] };
export type SkipPreview = {
  // occurrences skipped after the choice in `keep`
  items: SkipItem[];
  // names to check, kept ones first; when is "pn 08:00, wt 10:00" or "4 razy", todo = unfinished tasks
  names: { name: string; color: string | null; when: string; kept: boolean; todo: number }[];
  // "zostaje Czytanie · pomijamy 12 stałych bloków, w tym 2 zadania do zrobienia"
  text: string;
  // one-off blocks on the trip days, which we ask about separately
  oneOff: { id: string; date: IsoDate; startMin: number; title: string }[];
};
// Mirrors sync_trip_skips in the database
export function skipPreview(s: Schedule, q: SkipQuery): SkipPreview {
  const first = q.from > q.today ? q.from : q.today;
  const fromOther = (tripId: string | null) => q.tripId === undefined || tripId !== q.tripId;

  // Activities 2 h before the first departure and after the last landing stay; without a time or past midnight the
  // whole day is skipped
  const flights = (q.bookings ?? [])
    .filter((b) => b.kind === "flight")
    .flatMap((b) => [{ date: b.date, start: b.startMin, end: b.endMin }, { date: b.date2, start: b.start2, end: b.end2 }])
    .flatMap((l) => (l.date === null ? [] : [{ ...l, date: l.date }]))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? -1) - (b.start ?? -1));
  const departure = flights.find((l) => l.date === q.from)?.start ?? null;
  const lastFlightDate = flights.at(-1)?.date;
  // The only flight of a one-day trip is the departure, not the return
  const inbound = q.from < q.to || flights.length > 1 ? flights.find((l) => l.date === lastFlightDate && l.start === null) ?? flights.at(-1) : undefined;
  const landing = inbound && (inbound.start !== null && inbound.end !== null && inbound.end < inbound.start ? addDays(inbound.date, 1) : inbound.date) === q.to ? inbound.end : null;
  const stays = (i: SkipItem) => (i.date === q.from && departure !== null && i.endMin <= departure - 120) || (i.date === q.to && landing !== null && i.startMin >= landing);

  const occurrences = expandOccurrences(s.blocks, s.exceptions.filter((x) => fromOther(x.trip_id)), first, q.to).filter((o) => !s.settled.includes(o.key));
  const colorOf = (categoryId: string | null) => (categoryId && s.colors[categoryId]) || null;
  const taken = new Set([...s.trained, ...s.skips.filter((x) => fromOther(x.tripId)).map((x) => `${x.templateId}:${x.date}`)]);
  const workouts: SkipItem[] = [];
  for (let d = first; d <= q.to; d = addDays(d, 1)) {
    for (const t of s.templates) if (d >= t.planSince && t.weekdays.includes(weekdayOf(d)) && !taken.has(`${t.id}:${d}`)) workouts.push(workoutItem(t, d));
  }
  const all = [
    ...occurrences
      .filter((o) => o.recurring && !o.modified)
      .map((o): SkipItem => ({ key: `b:${o.key}`, date: o.date, startMin: o.startMin, endMin: Math.min(1440, o.startMin + o.durationMin), title: o.title, color: colorOf(o.categoryId) })),
    ...workouts,
  ]
    .filter((i) => !q.restored?.includes(i.key) && !stays(i))
    .sort(byDay);

  const countTasks = (list: SkipItem[]) => list.reduce((a, i) => a + (s.todo?.[i.key.slice(2)] ?? 0), 0);
  const keptNames = new Set(q.keep.map(nameId));
  const groups = new Map<string, SkipItem[]>();
  for (const i of all) groups.set(nameId(i.title), [...(groups.get(nameId(i.title)) ?? []), i]);
  const names = [...groups]
    .map(([key, list]) => ({
      name: list[0].title.trim(),
      color: list[0].color,
      when: list.length > 2 ? `${list.length} razy` : list.map((i) => `${WEEKDAYS_SHORT[weekdayOf(i.date)]} ${timeText(i.startMin)}`).join(", "),
      kept: keptNames.has(key),
      todo: countTasks(list),
    }))
    .sort((a, b) => Number(b.kept) - Number(a.kept));
  const items = all.filter((i) => !keptNames.has(nameId(i.title)));
  const kept = names.filter((n) => n.kept).map((n) => n.name);
  const todoCount = countTasks(items);
  const todoNote = todoCount ? `, w tym ${plPlural(todoCount, "zadanie", "zadania", "zadań")} do zrobienia` : "";
  const keptNote = kept.length > 2 ? `zabierasz ${kept.length} · ` : kept.length ? `zostaje ${kept.join(", ")} · ` : "";
  return {
    items,
    names,
    text: names.length ? `${keptNote}pomijamy ${plPlural(items.length, "stały blok", "stałe bloki", "stałych bloków")}${todoNote}` : "brak stałych bloków w tych dniach",
    oneOff: occurrences.filter((o) => !o.recurring).map((o) => ({ id: o.blockId, date: o.date, startMin: o.startMin, title: o.title })),
  };
}

// Already skipped by the trip (saved in the database), also past ones
export function tripSkips(s: Pick<Schedule, "blocks" | "exceptions" | "colors" | "templates" | "skips">, tripId: string): SkipItem[] {
  // A cancellation hides the occurrence, so we expand the plan without the cancellations of this trip
  const ownExceptions = s.exceptions.filter((x) => x.trip_id === tripId);
  const blockById = new Map(s.blocks.map((b) => [b.id, b]));
  const blocks = ownExceptions.flatMap((x) => {
    const block = blockById.get(x.block_id);
    return block ? expandOccurrences([block], [], x.occurrence_date, x.occurrence_date) : [];
  });
  return [
    ...blocks.map((o): SkipItem => ({ key: `b:${o.key}`, date: o.date, startMin: o.startMin, endMin: Math.min(1440, o.startMin + o.durationMin), title: o.title, color: (o.categoryId && s.colors[o.categoryId]) || null })),
    ...s.templates.flatMap((t) => s.skips.filter((x) => x.tripId === tripId && x.templateId === t.id).map((x) => workoutItem(t, x.date))),
  ].sort(byDay);
}


// today and nowMin are in `timezone`: the destination when away, otherwise the profile
export type TodayTrip = { data: TripData; mode: "soon" | "on"; today: IsoDate; nowMin: number; timezone: string; away: boolean };
// An ongoing trip, then the nearest one within 7 days; null = no card
export function todayTrip(trips: TripData[], now: Date, timezone: string): TodayTrip | null {
  const candidates = trips.map((data) => {
    const zone = awayTimezone(data, now, timezone);
    return { data, ...localClock(zone, now), timezone: zone, away: zone !== timezone };
  });
  const ongoing = candidates.filter((c) => tripState(c.data.trip, c.today) === "now");
  const soon = candidates.filter((c) => tripState(c.data.trip, c.today) === "soon" && daysTo(c.data.trip, c.today) <= 7);
  const selected = nearestTrip((ongoing.length ? ongoing : soon).map((c) => c.data), "0000-01-01");
  const found = candidates.find((x) => x.data === selected);
  return found ? { ...found, mode: ongoing.length ? "on" : "soon" } : null;
}

export type TripTodo =
  | { kind: "pay"; booking: TripBooking; left: number }
  | { kind: "pack"; left: number; done: number; all: number }
  | { kind: "days"; days: { day: number; date: IsoDate }[] }
  | { kind: "item"; item: TripItem };
export const unpaid = (d: TripData): Extract<TripTodo, { kind: "pay" }>[] =>
  d.bookings
    .map((booking) => ({ kind: "pay" as const, booking, left: bookingLeft(booking, d.trip.people, d.payments) }))
    .filter((x) => x.left > 0)
    .sort((a, b) => (a.booking.dueDate ?? "9999").localeCompare(b.booking.dueDate ?? "9999"));
export function tripTodo(d: TripData, timezone: string): TripTodo[] {
  const all = d.items.length;
  const done = d.items.filter((i) => i.done).length;
  const days = emptyDays(d, timezone);
  return [...unpaid(d), ...(done < all ? [{ kind: "pack" as const, left: all - done, done, all }] : []), ...(days.length ? [{ kind: "days" as const, days }] : [])];
}

export type TripCard = {
  // fly: day 1 until the first departure, and without a flight the whole day 1
  phase: "soon" | "fly" | "on";
  // null before the trip
  day: number | null;
  days: number;
  daysTo: number;
  // also points outside the calendar
  rows: (PlanRow & { past: boolean })[];
  next: PlanRow | null;
  // minutes left to `next`, also when the clock and the point are in different timezones
  nextIn: number;
  todo: TripTodo[];
  spentToday: number;
  money: TripBudget;
};
// Spent today: paid today and the costs of plan points that have already started
export function tripCard(t: TodayTrip, timezone: string): TripCard {
  const { data: d, mode, today } = t;
  const day = mode === "on" ? daysBetween(d.trip.start, today) + 1 : null;
  // Before the landing the clock is still in home time, while the plan is in destination time
  const nowMinutes = clockInstant(t);
  const minutesTo = (r: PlanRow) => (r.flight ? legInstants(r.flight).start : planInstant(d, today, r.startMin ?? 0, timezone)) - nowMinutes;
  const rows = day === null ? [] : dayPoints(d, day, timezone).map((r) => ({ ...r, past: r.startMin !== null && minutesTo(r) <= 0 }));
  const next = rows.find((r) => r.startMin !== null && !r.past) ?? null;
  const departure = rows.find((r) => r.flight);
  const phase = mode === "soon" ? "soon" : day === 1 && (!departure || !departure.past) ? "fly" : "on";
  const dueToday = unpaid(d).filter((x) => x.booking.dueDate !== null && x.booking.dueDate <= today);
  return {
    phase,
    day,
    days: nights(d.trip) + 1,
    daysTo: daysTo(d.trip, today),
    rows,
    next,
    nextIn: next ? minutesTo(next) : 0,
    todo: phase === "soon" ? tripTodo(d, timezone) : phase === "fly" ? [...dueToday, ...d.items.filter((i) => !i.done).map((item) => ({ kind: "item" as const, item }))] : [],
    spentToday: d.payments.filter((p) => p.date === today).reduce((a, p) => a + p.amount, 0) + rows.filter((r) => r.past).reduce((a, r) => a + (r.point?.cost ?? 0), 0),
    money: tripBudget(d),
  };
}
