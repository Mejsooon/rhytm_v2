import type { IsoDate } from "@/components/controls/calendar-math";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { formatAmount } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { bookingName, dayPoints, dayText, nearestTrip, otherExpenses, rangeText, tripDays, tripMoney, unpaid, whenText, type TravelData, type TripSummary } from "./model";
import { TEMPLATES } from "./packing";

export const MONTHS_SHORT = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
export const monthOf = (d: IsoDate) => MONTHS_SHORT[Number(d.slice(5, 7)) - 1];
const dm = (d: IsoDate) => dayText(d).split(" ")[1];
const dateRange = (t: { start: IsoDate; end: IsoDate }) => (t.start === t.end ? dm(t.start) : `${dm(t.start)}–${dm(t.end)}`);
const yearOf = (d: IsoDate) => Number(d.slice(0, 4));
// Only the inflected noun, because the number stands next to it in larger type
const wordOnly = (n: number, one: string, few: string, many: string) => plPlural(n, one, few, many).slice(String(n).length + 1);
export const nightsText = (n: number) => plPlural(n, "noc", "noce", "nocy");
export const amountText = (cents: number) => formatAmount(cents, cents % 100 ? 2 : 0);
const sumOf = (t: TripSummary[], valueOf: (t: TripSummary) => number) => t.reduce((a, x) => a + valueOf(x), 0);

export function splitTrips({ trips, today }: Pick<TravelData, "trips" | "today">) {
  const all = [...trips].sort((a, b) => a.trip.start.localeCompare(b.trip.start) || a.trip.createdAt.localeCompare(b.trip.createdAt));
  const nearest = nearestTrip(all, today);
  const year = yearOf(nearest ? nearest.trip.start : today);
  const inYear = (y: number) => all.filter((t) => yearOf(t.trip.start) === y);
  return { all, up: all.filter((t) => t.state !== "past"), past: all.filter((t) => t.state === "past"), nearest, year, inYear };
}
export type SplitTrips = ReturnType<typeof splitTrips>;

export function travelLead(s: SplitTrips, today: IsoDate): string {
  if (!s.all.length) return "Nie masz jeszcze żadnego wyjazdu.";
  const pastText = plPlural(s.past.length, "miniony", "minione", "minionych");
  if (!s.nearest) return `Brak nadchodzących wyjazdów · ${pastText}`;
  return `${plPlural(s.up.length, "nadchodzący", "nadchodzące", "nadchodzących")} · najbliższy ${s.nearest.trip.title} ${whenText(s.nearest.trip, today)} · ${nightsText(sumOf(s.inYear(s.year), (t) => t.nights))} w ${s.year}`;
}

// Days until the trip, and during it the number of the day
export const countdown = (t: TripSummary) =>
  t.state === "now" ? { v: String(1 - t.daysTo), u: `dzień z ${t.nights + 1}`, sub: "trwa" } : { v: String(t.daysTo), u: wordOnly(t.daysTo, "dzień", "dni", "dni"), sub: "do wyjazdu" };

// bar: a full bar (done) and a hatched one behind it (plan)
export type TravelReadout = { k: string; v: string; u: string; bar?: { done: number; plan: number; of: number }; d: string; sub: string; rows: { k: string; v: string }[]; note?: string };
export function travelReadout(s: SplitTrips, { today, currency }: Pick<TravelData, "today" | "currency">): TravelReadout[] {
  const money = (cents: number) => tripMoney(cents, currency);
  const { nearest: nx, year, up } = s;
  const thisYear = s.inYear(year);
  const nightsBefore = sumOf(s.inYear(year - 1), (t) => t.nights);
  const nightCount = sumOf(thisYear, (t) => t.nights);
  const [budget, bookingsCost, total] = [sumOf(thisYear, (t) => t.trip.budget), sumOf(thisYear, (t) => t.money.bookings), sumOf(thisYear, (t) => t.money.total)];
  const bookingCount = sumOf(up, (t) => t.bookings.length);
  const dueSum = sumOf(up, (t) => t.money.due);
  const pastCount = s.past.filter((t) => yearOf(t.trip.start) === yearOf(today)).length;
  const leftToPack = nx ? nx.items.length - nx.packed : 0;
  return [
    {
      k: "Nadchodzące", v: String(up.length), u: wordOnly(up.length, "wyjazd", "wyjazdy", "wyjazdów"), d: up.map((t) => t.trip.title).join(", ") || "brak",
      sub: `${plPlural(pastCount, "miniony", "minione", "minionych")} w ${yearOf(today)}`, rows: [], note: "Wyjazdy, które jeszcze się nie skończyły. Minione zostają w zakładce „Minione”.",
    },
    {
      k: "Najbliższy", ...(nx ? countdown(nx) : { v: "—", u: "", sub: "" }), d: nx ? `${nx.trip.title} · ${dateRange(nx.trip)}` : "nic w planie",
      rows: [{ k: "Dziś", v: `${dayText(today).replace(" ", ". ")}.${yearOf(today)}` }], note: "Liczone od dziś do dnia wyjazdu.",
    },
    {
      k: `Noce w ${year}`, v: String(nightCount), u: wordOnly(nightCount, "noc", "noce", "nocy"), d: thisYear.map((t) => `${t.trip.title} ${t.nights}`).join(" · ") || "—", sub: `w ${year - 1}: ${nightsText(nightsBefore)}`,
      rows: [], note: `Suma nocy wyjazdów zaczynających się w ${year}.`,
    },
    {
      k: `Budżet ${year}`, v: amountText(budget), u: currency, bar: { done: bookingsCost, plan: total - bookingsCost, of: budget }, d: `rezerwacje ${money(bookingsCost)}`, sub: `z planem dni ${money(total)}`,
      rows: [{ k: "Pełny pasek", v: "rezerwacje" }, { k: "Jaśniejszy", v: "z planem dni i innymi wydatkami" }, ...thisYear.filter((t) => t.money.plan + t.money.other).map((t) => ({ k: t.trip.title, v: `${amountText(t.money.plan)} + ${money(t.money.other)}` }))],
    },
    {
      k: "Rezerwacje", v: String(bookingCount), u: wordOnly(bookingCount, "rezerwacja", "rezerwacje", "rezerwacji"), d: dueSum ? `${money(dueSum)} do opłacenia` : bookingCount ? "wszystko opłacone" : "nic w planie",
      sub: up.filter((t) => t.bookings.length).map((t) => `${t.trip.title} ${t.bookings.length}`).join(" · "),
      rows: up.filter((t) => t.money.due).map((t) => ({ k: `${t.trip.title}, do opłacenia`, v: money(t.money.due) })), note: "Loty, noclegi i bilety nadchodzących wyjazdów.",
    },
    {
      k: "Spakowane", v: nx?.items.length ? `${nx.packed}/${nx.items.length}` : "—", u: nx?.trip.title ?? "", ...(nx?.items.length && { bar: { done: nx.packed, plan: 0, of: nx.items.length } }),
      d: nx?.items.length ? (leftToPack ? `${plPlural(leftToPack, "rzecz", "rzeczy", "rzeczy")} ${leftToPack === 1 ? "została" : leftToPack % 10 >= 2 && leftToPack % 10 <= 4 && (leftToPack % 100 < 10 || leftToPack % 100 >= 20) ? "zostały" : "zostało"}` : "wszystko spakowane") : "bez listy",
      sub: nx?.trip.template && nx.items.length ? `szablon ${TEMPLATES[nx.trip.template].label}` : "", rows: [], note: "Lista do spakowania najbliższego wyjazdu, z szablonu. Odhaczasz na stronie wyjazdu.",
    },
  ];
}


// to: the first day after the window, last: the start of the last month
export type YearAxis = { from: IsoDate; last: IsoDate; to: IsoDate; months: { label: string; january: boolean; left: number }[]; pct: (d: IsoDate) => number };
export function yearAxis(today: IsoDate): YearAxis {
  const monthStart = (i: number) => new Date(Date.UTC(yearOf(today), Number(today.slice(5, 7)) - 2 + i, 1)).toISOString().slice(0, 10);
  const [startMs, endMs] = [Date.parse(monthStart(0)), Date.parse(monthStart(12))];
  const pct = (d: IsoDate) => Math.max(0, Math.min(100, ((Date.parse(d) - startMs) / (endMs - startMs)) * 100));
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = monthStart(i);
    const january = d.slice(5, 7) === "01";
    return { label: `${monthOf(d)}${january ? ` ${d.slice(2, 4)}` : ""}`, january, left: pct(d) };
  });
  return { from: monthStart(0), last: monthStart(11), to: monthStart(12), months, pct };
}
export const onAxis = (trips: TripSummary[], axis: YearAxis) => trips.filter((t) => t.trip.end >= axis.from && t.trip.start < axis.to);


export type TodoRow = { key: string; title: string; sub: string; done: boolean; go?: string; value?: string; anchor: "tp-plan" | "tp-pack" | "tp-book" | "tp-budget" };
// "1–3 i 5"
const rangesText = (days: number[]) => {
  const groups: number[][] = [];
  for (const d of days) {
    const g = groups.at(-1);
    if (g && g[g.length - 1] === d - 1) g.push(d);
    else groups.push([d]);
  }
  const texts = groups.map((g) => (g.length > 1 ? `${g[0]}–${g[g.length - 1]}` : String(g[0])));
  return texts.length > 1 ? `${texts.slice(0, -1).join(", ")} i ${texts.at(-1)}` : texts.join("");
};
export function nearestTodo(t: TripSummary, { timezone, currency }: Pick<TravelData, "timezone" | "currency">): TodoRow[] {
  const days = tripDays(t.trip);
  const empty = days.filter((d) => !dayPoints(t, d.day, timezone).length);
  const planned = days.filter((d) => !empty.includes(d)).map((d) => d.day);
  const leftItems = t.items.length - t.packed;
  const largestExpense = otherExpenses(t.payments).filter((p) => p.amount > 0 && p.date < t.trip.start).sort((a, b) => b.amount - a.amount)[0];
  const nextPayment = unpaid(t)[0];
  return [
    !empty.length
      ? { key: "plan", title: "Plan dni", sub: "wszystkie dni zaplanowane", done: true, anchor: "tp-plan" }
      : !planned.length
        ? { key: "plan", title: "Plan dni", sub: "pusty", done: false, go: "Zaplanuj", anchor: "tp-plan" }
        : {
            key: "plan", done: false, go: "Uzupełnij", anchor: "tp-plan",
            title: empty.length === 1 ? `Plan dnia ${empty[0].day} · ${dayText(empty[0].date)}` : `Plan dni ${rangesText(empty.map((d) => d.day))}`,
            sub: `${empty.length === 1 ? "pusty" : "puste"}, ${planned.length === 1 ? "dzień" : "dni"} ${rangesText(planned)} ${planned.length === 1 ? "zaplanowany" : "zaplanowane"}`,
          },
    !t.items.length
      ? { key: "pack", title: "Lista do spakowania", sub: "bez listy", done: false, go: "Lista", anchor: "tp-pack" }
      : leftItems
        ? { key: "pack", title: `${plPlural(leftItems, "rzecz", "rzeczy", "rzeczy")} do spakowania`, sub: `spakowane ${t.packed} z ${t.items.length}`, done: false, go: "Lista", anchor: "tp-pack" }
        : { key: "pack", title: "Lista do spakowania", sub: `spakowane ${t.packed} z ${t.items.length}`, done: true, anchor: "tp-pack" },
    ...(largestExpense ? [{ key: "other", title: largestExpense.description, sub: "opłacone, w innych wydatkach", done: true, value: tripMoney(largestExpense.amount, currency), anchor: "tp-budget" as const }] : []),
    nextPayment
      ? { key: "pay", title: `${bookingName(nextPayment.booking.title)} do opłacenia`, sub: nextPayment.booking.dueDate ? `termin ${dm(nextPayment.booking.dueDate)}` : tripMoney(nextPayment.left, currency), done: false, go: "Opłać", anchor: "tp-book" }
      : t.bookings.length
        ? { key: "pay", title: "Rezerwacje", sub: "wszystkie opłacone", done: true, value: tripMoney(t.money.bookings, currency), anchor: "tp-book" }
        : { key: "pay", title: "Rezerwacje", sub: "jeszcze żadnej", done: false, go: "Dodaj", anchor: "tp-book" },
  ];
}


// Only trips counted in money
export function moneyPanel(s: SplitTrips) {
  const { year } = s;
  const counted = (t: TripSummary) => t.trip.inMoney;
  const thisYear = s.inYear(year).filter(counted);
  const next = s.up
    .filter(counted)
    .flatMap((t) => unpaid(t))
    .sort((a, b) => (a.booking.dueDate ?? "9999").localeCompare(b.booking.dueDate ?? "9999"))[0];
  return {
    budget: sumOf(thisYear, (t) => t.trip.budget),
    paid: sumOf(thisYear, (t) => t.money.paid),
    due: sumOf(thisYear, (t) => t.money.due),
    total: sumOf(thisYear, (t) => t.money.total),
    before: sumOf(s.inYear(year - 1).filter(counted), (t) => t.money.paid),
    rows: [...s.up.filter(counted), ...s.past.filter((t) => counted(t) && yearOf(t.trip.start) >= year - 1).reverse()],
    next: next ?? null,
  };
}

// "pt–wt · lut" or "pt–nd · kwi–maj", a single day "pt · lut"
export const weekdaysText = (start: IsoDate, end: IsoDate) =>
  `${WEEKDAYS_SHORT[weekdayOf(start)]}${start === end ? "" : `–${WEEKDAYS_SHORT[weekdayOf(end)]}`} · ${monthOf(start)}${start.slice(0, 7) === end.slice(0, 7) ? "" : `–${monthOf(end)}`}`;
export const laneText = (t: TripSummary) => `${t.trip.title} · ${dateRange(t.trip)} · ${nightsText(t.nights)}`;
export const termText = (t: TripSummary) => rangeText(t.trip.start, t.trip.end, true);
// For narrow places: a range over two months does not fit with the year, the full one is then in `title`
export const shortTerm = (t: TripSummary) => rangeText(t.trip.start, t.trip.end, t.trip.start.slice(0, 7) === t.trip.end.slice(0, 7));
