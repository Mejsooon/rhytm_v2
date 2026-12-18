// Lista wyjazdów (CMTravel): odczyt, oś roku, „co zostało do zrobienia” i budżet w Pieniądzach. Wszystko z TripSummary.
import type { IsoDate } from "@/components/controls/calendar-math";
import { DNI_SKROT } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { formatAmount } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { bookingName, dayPoints, dayText, nearestTrip, otherExpenses, rangeText, tripDays, tripZl, unpaid, whenText, type TravelData, type TripSummary } from "./model";
import { TEMPLATES } from "./packing";

export const MIESIACE = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
export const monthOf = (d: IsoDate) => MIESIACE[Number(d.slice(5, 7)) - 1];
const dm = (d: IsoDate) => dayText(d).split(" ")[1];
// „12.02–16.02” z miesiącem po obu stronach; jeden dzień „12.02”
const zakresDat = (t: { start: IsoDate; end: IsoDate }) => (t.start === t.end ? dm(t.start) : `${dm(t.start)}–${dm(t.end)}`);
const rok = (d: IsoDate) => Number(d.slice(0, 4));
// Sama odmieniona nazwa, bo liczba stoi obok większym drukiem
const slowo = (n: number, one: string, few: string, many: string) => plPlural(n, one, few, many).slice(String(n).length + 1);
export const nocy = (n: number) => plPlural(n, "noc", "noce", "nocy");
// Kwota bez waluty: „2 973”, a z groszami „12,50”
export const kwota = (gr: number) => formatAmount(gr, gr % 100 ? 2 : 0);
const suma = (t: TripSummary[], z: (t: TripSummary) => number) => t.reduce((a, x) => a + z(x), 0);

// Wyjazdy podzielone na nadchodzące (też trwające) i minione, najbliższy i rok, o którym mówi ekran (r. 2)
export function splitTrips({ trips, today }: Pick<TravelData, "trips" | "today">) {
  const all = [...trips].sort((a, b) => a.trip.start.localeCompare(b.trip.start) || a.trip.createdAt.localeCompare(b.trip.createdAt));
  const nearest = nearestTrip(all, today);
  const year = rok(nearest ? nearest.trip.start : today);
  const inYear = (y: number) => all.filter((t) => rok(t.trip.start) === y);
  return { all, up: all.filter((t) => t.state !== "past"), past: all.filter((t) => t.state === "past"), nearest, year, inYear };
}
export type SplitTrips = ReturnType<typeof splitTrips>;

// „za 87 dni” / „trwa” w zdaniu nad odczytem
export function travelLead(s: SplitTrips, today: IsoDate): string {
  if (!s.all.length) return "Nie masz jeszcze żadnego wyjazdu.";
  const minione = plPlural(s.past.length, "miniony", "minione", "minionych");
  if (!s.nearest) return `Brak nadchodzących wyjazdów · ${minione}`;
  return `${plPlural(s.up.length, "nadchodzący", "nadchodzące", "nadchodzących")} · najbliższy ${s.nearest.trip.title} ${whenText(s.nearest.trip, today)} · ${nocy(suma(s.inYear(s.year), (t) => t.nights))} w ${s.year}`;
}

// Dni do wyjazdu, a w trakcie numer dnia
export const countdown = (t: TripSummary) =>
  t.state === "now" ? { v: String(1 - t.daysTo), u: `dzień z ${t.nights + 1}`, sub: "trwa" } : { v: String(t.daysTo), u: slowo(t.daysTo, "dzień", "dni", "dni"), sub: "do wyjazdu" };

// bar: pełny pasek (done) i kreskowany za nim (plan)
export type TravelReadout = { k: string; v: string; u: string; bar?: { done: number; plan: number; of: number }; d: string; sub: string; rows: { k: string; v: string }[]; note?: string };
export function travelReadout(s: SplitTrips, { today, currency }: Pick<TravelData, "today" | "currency">): TravelReadout[] {
  const zl = (gr: number) => tripZl(gr, currency);
  const { nearest: nx, year, up } = s;
  const wRoku = s.inYear(year);
  const przed = suma(s.inYear(year - 1), (t) => t.nights);
  const noce = suma(wRoku, (t) => t.nights);
  const [budzet, rezerwacje, razem] = [suma(wRoku, (t) => t.trip.budget), suma(wRoku, (t) => t.money.bookings), suma(wRoku, (t) => t.money.total)];
  const ile = suma(up, (t) => t.bookings.length);
  const doOplacenia = suma(up, (t) => t.money.due);
  const bylo = s.past.filter((t) => rok(t.trip.start) === rok(today)).length;
  const reszta = nx ? nx.items.length - nx.packed : 0;
  return [
    {
      k: "Nadchodzące", v: String(up.length), u: slowo(up.length, "wyjazd", "wyjazdy", "wyjazdów"), d: up.map((t) => t.trip.title).join(", ") || "brak",
      sub: `${plPlural(bylo, "miniony", "minione", "minionych")} w ${rok(today)}`, rows: [], note: "Wyjazdy, które jeszcze się nie skończyły. Minione zostają w zakładce „Minione”.",
    },
    {
      k: "Najbliższy", ...(nx ? countdown(nx) : { v: "—", u: "", sub: "" }), d: nx ? `${nx.trip.title} · ${zakresDat(nx.trip)}` : "nic w planie",
      rows: [{ k: "Dziś", v: `${dayText(today).replace(" ", ". ")}.${rok(today)}` }], note: "Liczone od dziś do dnia wyjazdu.",
    },
    {
      k: `Noce w ${year}`, v: String(noce), u: slowo(noce, "noc", "noce", "nocy"), d: wRoku.map((t) => `${t.trip.title} ${t.nights}`).join(" · ") || "—", sub: `w ${year - 1}: ${nocy(przed)}`,
      rows: [], note: `Suma nocy wyjazdów zaczynających się w ${year}.`,
    },
    {
      k: `Budżet ${year}`, v: kwota(budzet), u: currency, bar: { done: rezerwacje, plan: razem - rezerwacje, of: budzet }, d: `rezerwacje ${zl(rezerwacje)}`, sub: `z planem dni ${zl(razem)}`,
      rows: [{ k: "Pełny pasek", v: "rezerwacje" }, { k: "Jaśniejszy", v: "z planem dni i innymi wydatkami" }, ...wRoku.filter((t) => t.money.plan + t.money.other).map((t) => ({ k: t.trip.title, v: `${kwota(t.money.plan)} + ${zl(t.money.other)}` }))],
    },
    {
      k: "Rezerwacje", v: String(ile), u: slowo(ile, "rezerwacja", "rezerwacje", "rezerwacji"), d: doOplacenia ? `${zl(doOplacenia)} do opłacenia` : ile ? "wszystko opłacone" : "nic w planie",
      sub: up.filter((t) => t.bookings.length).map((t) => `${t.trip.title} ${t.bookings.length}`).join(" · "),
      rows: up.filter((t) => t.money.due).map((t) => ({ k: `${t.trip.title}, do opłacenia`, v: zl(t.money.due) })), note: "Loty, noclegi i bilety nadchodzących wyjazdów.",
    },
    {
      k: "Spakowane", v: nx?.items.length ? `${nx.packed}/${nx.items.length}` : "—", u: nx?.trip.title ?? "", ...(nx?.items.length && { bar: { done: nx.packed, plan: 0, of: nx.items.length } }),
      d: nx?.items.length ? (reszta ? `${plPlural(reszta, "rzecz", "rzeczy", "rzeczy")} ${reszta === 1 ? "została" : reszta % 10 >= 2 && reszta % 10 <= 4 && (reszta % 100 < 10 || reszta % 100 >= 20) ? "zostały" : "zostało"}` : "wszystko spakowane") : "bez listy",
      sub: nx?.trip.template && nx.items.length ? `szablon ${TEMPLATES[nx.trip.template].label}` : "", rows: [], note: "Lista do spakowania najbliższego wyjazdu, z szablonu. Odhaczasz na stronie wyjazdu.",
    },
  ];
}

// ---------- Oś roku ----------

// to: pierwszy dzień po oknie, last: początek ostatniego miesiąca
export type YearAxis = { from: IsoDate; last: IsoDate; to: IsoDate; months: { label: string; january: boolean; left: number }[]; pct: (d: IsoDate) => number };
// 12 miesięcy od miesiąca przed bieżącym
export function yearAxis(today: IsoDate): YearAxis {
  const miesiac = (i: number) => new Date(Date.UTC(rok(today), Number(today.slice(5, 7)) - 2 + i, 1)).toISOString().slice(0, 10);
  const [od, doo] = [Date.parse(miesiac(0)), Date.parse(miesiac(12))];
  const pct = (d: IsoDate) => Math.max(0, Math.min(100, ((Date.parse(d) - od) / (doo - od)) * 100));
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = miesiac(i);
    const january = d.slice(5, 7) === "01";
    return { label: `${monthOf(d)}${january ? ` ${d.slice(2, 4)}` : ""}`, january, left: pct(d) };
  });
  return { from: miesiac(0), last: miesiac(11), to: miesiac(12), months, pct };
}
// Wyjazdy, które mają pasek na osi
export const onAxis = (trips: TripSummary[], os: YearAxis) => trips.filter((t) => t.trip.end >= os.from && t.trip.start < os.to);

// ---------- Najbliższy wyjazd ----------

export type TodoRow = { key: string; title: string; sub: string; done: boolean; go?: string; value?: string; anchor: "tp-plan" | "tp-pack" | "tp-book" | "tp-budget" };
// „1–3 i 5”
const zakresy = (dni: number[]) => {
  const grupy: number[][] = [];
  for (const d of dni) {
    const g = grupy.at(-1);
    if (g && g[g.length - 1] === d - 1) g.push(d);
    else grupy.push([d]);
  }
  const teksty = grupy.map((g) => (g.length > 1 ? `${g[0]}–${g[g.length - 1]}` : String(g[0])));
  return teksty.length > 1 ? `${teksty.slice(0, -1).join(", ")} i ${teksty.at(-1)}` : teksty.join("");
};
// Co zostało do zrobienia przed najbliższym wyjazdem: plan dni, pakowanie, największy z opłaconych innych wydatków, płatności
export function nearestTodo(t: TripSummary, { timezone, currency }: Pick<TravelData, "timezone" | "currency">): TodoRow[] {
  const dni = tripDays(t.trip);
  const puste = dni.filter((d) => !dayPoints(t, d.day, timezone).length);
  const pelne = dni.filter((d) => !puste.includes(d)).map((d) => d.day);
  const zostalo = t.items.length - t.packed;
  const inne = otherExpenses(t.payments).filter((p) => p.amount > 0 && p.date < t.trip.start).sort((a, b) => b.amount - a.amount)[0];
  const platnosc = unpaid(t)[0];
  return [
    !puste.length
      ? { key: "plan", title: "Plan dni", sub: "wszystkie dni zaplanowane", done: true, anchor: "tp-plan" }
      : !pelne.length
        ? { key: "plan", title: "Plan dni", sub: "pusty", done: false, go: "Zaplanuj", anchor: "tp-plan" }
        : {
            key: "plan", done: false, go: "Uzupełnij", anchor: "tp-plan",
            title: puste.length === 1 ? `Plan dnia ${puste[0].day} · ${dayText(puste[0].date)}` : `Plan dni ${zakresy(puste.map((d) => d.day))}`,
            sub: `${puste.length === 1 ? "pusty" : "puste"}, ${pelne.length === 1 ? "dzień" : "dni"} ${zakresy(pelne)} ${pelne.length === 1 ? "zaplanowany" : "zaplanowane"}`,
          },
    !t.items.length
      ? { key: "pack", title: "Lista do spakowania", sub: "bez listy", done: false, go: "Lista", anchor: "tp-pack" }
      : zostalo
        ? { key: "pack", title: `${plPlural(zostalo, "rzecz", "rzeczy", "rzeczy")} do spakowania`, sub: `spakowane ${t.packed} z ${t.items.length}`, done: false, go: "Lista", anchor: "tp-pack" }
        : { key: "pack", title: "Lista do spakowania", sub: `spakowane ${t.packed} z ${t.items.length}`, done: true, anchor: "tp-pack" },
    ...(inne ? [{ key: "other", title: inne.description, sub: "opłacone, w innych wydatkach", done: true, value: tripZl(inne.amount, currency), anchor: "tp-budget" as const }] : []),
    platnosc
      ? { key: "pay", title: `${bookingName(platnosc.booking.title)} do opłacenia`, sub: platnosc.booking.dueDate ? `termin ${dm(platnosc.booking.dueDate)}` : tripZl(platnosc.left, currency), done: false, go: "Opłać", anchor: "tp-book" }
      : t.bookings.length
        ? { key: "pay", title: "Rezerwacje", sub: "wszystkie opłacone", done: true, value: tripZl(t.money.bookings, currency), anchor: "tp-book" }
        : { key: "pay", title: "Rezerwacje", sub: "jeszcze żadnej", done: false, go: "Dodaj", anchor: "tp-book" },
  ];
}

// ---------- Budżet w Pieniądzach ----------

// Wyjazdy z kategorią „Podróże”: plan roku, opłacone, do opłacenia i najbliższa płatność
export function moneyPanel(s: SplitTrips) {
  const { year } = s;
  const liczone = (t: TripSummary) => t.trip.inMoney;
  const wRoku = s.inYear(year).filter(liczone);
  const next = s.up
    .filter(liczone)
    .flatMap((t) => unpaid(t))
    .sort((a, b) => (a.booking.dueDate ?? "9999").localeCompare(b.booking.dueDate ?? "9999"))[0];
  return {
    budget: suma(wRoku, (t) => t.trip.budget),
    paid: suma(wRoku, (t) => t.money.paid),
    due: suma(wRoku, (t) => t.money.due),
    total: suma(wRoku, (t) => t.money.total),
    before: suma(s.inYear(year - 1).filter(liczone), (t) => t.money.paid),
    rows: [...s.up.filter(liczone), ...s.past.filter((t) => liczone(t) && rok(t.trip.start) >= year - 1).reverse()],
    next: next ?? null,
  };
}

// „pt–wt · lut” albo „pt–nd · kwi–maj”, jeden dzień „pt · lut”
export const weekdaysText = (start: IsoDate, end: IsoDate) =>
  `${DNI_SKROT[weekdayOf(start)]}${start === end ? "" : `–${DNI_SKROT[weekdayOf(end)]}`} · ${monthOf(start)}${start.slice(0, 7) === end.slice(0, 7) ? "" : `–${monthOf(end)}`}`;
export const laneText = (t: TripSummary) => `${t.trip.title} · ${zakresDat(t.trip)} · ${nocy(t.nights)}`;
export const termText = (t: TripSummary) => rangeText(t.trip.start, t.trip.end, true);
// W wąskich miejscach: zakres przez dwa miesiące nie mieści się z rokiem, pełny jest wtedy w `title`
export const shortTerm = (t: TripSummary) => rangeText(t.trip.start, t.trip.end, t.trip.start.slice(0, 7) === t.trip.end.slice(0, 7));
