import type { IsoDate } from "@/components/controls/calendar-math";
import type { Kpi } from "@/components/kpi-row";
import { formatAmount } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { bookingName, dayPoints, dayText, nearestTrip, otherExpenses, rangeText, tripDays, tripMoney, unpaid, type TravelData, type TripSummary } from "./model";

export const MONTHS_SHORT = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
export const monthOf = (d: IsoDate) => MONTHS_SHORT[Number(d.slice(5, 7)) - 1];
const dm = (d: IsoDate) => dayText(d).split(" ")[1];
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

// Days until the trip, and during it the number of the day
export const countdown = (t: TripSummary) =>
  t.state === "now" ? { v: String(1 - t.daysTo), u: `dzień z ${t.nights + 1}` } : { v: String(t.daysTo), u: `${wordOnly(t.daysTo, "dzień", "dni", "dni")} do wyjazdu` };

// The four tiles above the map
export function travelKpis(s: SplitTrips, currency: string): Kpi[] {
  const money = (cents: number) => tripMoney(cents, currency);
  const { year, up } = s;
  const thisYear = s.inYear(year);
  const names = up.map((t) => t.trip.title);
  const upText = names.length > 1 ? `${names.slice(0, -1).join(", ")} i ${names.at(-1)}` : (names[0] ?? "Nic jeszcze nie zaplanowane");
  const dueText = up.filter((t) => t.money.due).map((t) => `${t.trip.title} ${money(t.money.due)}`).join(", ");
  const nightsText = thisYear.map((t) => `${t.trip.title} ${t.nights}`).join(", ");
  // A tile cuts a long list, so its tooltip repeats the whole
  const whole = (list: string) => (list.length > 24 ? `${list}. ` : "");
  const due = sumOf(up, (t) => t.money.due);
  const [budget, bookings, total] = [sumOf(thisYear, (t) => t.trip.budget), sumOf(thisYear, (t) => t.money.bookings), sumOf(thisYear, (t) => t.money.total)];
  const left = budget - total;
  const noTrips = `Brak wyjazdów w ${year}`;
  return [
    {
      name: "Nadchodzące wyjazdy", value: String(up.length), text: upText,
      tip: { rows: [], note: whole(names.length ? upText : "") + "Wyjazdy, które jeszcze się nie skończyły. Minione są w zakładce „Minione”." },
    },
    {
      name: "Do zapłaty za rezerwacje", value: money(due),
      text: due ? dueText : up.some((t) => t.bookings.length) ? "Wszystko opłacone" : "Brak rezerwacji",
      tip: { rows: [], note: whole(dueText) + "Loty, noclegi i bilety nadchodzących wyjazdów, za które jeszcze nie zapłacono." },
    },
    {
      name: `${left < 0 ? "Ponad budżet" : "Zostało z budżetu"} na ${year}`, value: thisYear.length ? money(Math.abs(left)) : "—", bad: left < 0,
      text: thisYear.length ? `z ${money(budget)} na ${plPlural(thisYear.length, "wyjazd", "wyjazdy", "wyjazdów")}` : noTrips,
      tip: { rows: thisYear.length ? [["Rezerwacje", money(bookings)], ["Plan dni i inne", money(total - bookings)]] : [], note: `Budżet wszystkich wyjazdów w ${year} minus rezerwacje, plan dni i inne wydatki.` },
    },
    {
      name: `Noce poza domem w ${year}`, value: String(sumOf(thisYear, (t) => t.nights)), text: nightsText || noTrips,
      tip: { rows: [[`W ${year - 1}`, String(sumOf(s.inYear(year - 1), (t) => t.nights))]], note: whole(nightsText) + "Suma nocy ze wszystkich wyjazdów w roku." },
    },
  ];
}

// 12 months from the one before the current. A trip stands in the month it starts in, and one that started before the
// first month and still reaches it stands in the first.
export type YearMonth = { label: string; state: "past" | "now" | "next"; trips: TripSummary[] };
export function yearMonths(trips: TripSummary[], today: IsoDate): YearMonth[] {
  const monthStart = (i: number) => new Date(Date.UTC(yearOf(today), Number(today.slice(5, 7)) - 2 + i, 1)).toISOString().slice(0, 10);
  return Array.from({ length: 12 }, (_, i) => {
    const [from, next] = [monthStart(i), monthStart(i + 1)];
    return {
      label: `${monthOf(from)}${i === 0 || from.slice(5, 7) === "01" ? ` ${from.slice(0, 4)}` : ""}`,
      state: i === 0 ? "past" : i === 1 ? "now" : "next",
      trips: trips.filter((t) => t.trip.start < next && (i === 0 ? t.trip.end : t.trip.start) >= from),
    };
  });
}
// On the tile of a month: "12–16", over two months "28.02–03.03"
export const tileDays = ({ trip: { start, end } }: TripSummary) => {
  const day = (d: IsoDate) => String(Number(d.slice(8)));
  return start === end ? day(start) : start.slice(0, 7) === end.slice(0, 7) ? `${day(start)}–${day(end)}` : `${dm(start)}–${dm(end)}`;
};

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

export const termText = (t: TripSummary) => rangeText(t.trip.start, t.trip.end, true);
