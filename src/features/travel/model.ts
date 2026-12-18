// Podróże: typy i reguły (numery r. N ze specu 2026-12-14). Serwer i wszystkie ekrany liczą tymi samymi funkcjami.
// Kwoty w groszach, godziny w minutach od północy (lokalnie dla miejsca), daty RRRR-MM-DD, dni wyjazdu od 1.
import type { IsoDate } from "@/components/controls/calendar-math";
import { expandOccurrences, type BlockRow, type ExceptionRow } from "@/features/calendar/occurrences";
import { DNI_SKROT, MIESIACE_DOP } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatMoney, type Account } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cityCode, cityOfCode } from "./airports";
import type { PackGroup, Template } from "./packing";
import { decodeLine, routeKey, type SavedRoute, type Travel } from "./routes";

export type LatLon = { lat: number; lon: number };
export type Trip = {
  id: string;
  title: string;
  country: string;
  // np. „WAW → LIS”
  route: string;
  // null = miejsca nie znamy, wyjazdu nie ma na mapie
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
  // nazwy zabranych stałych zajęć
  keep: string[];
  // pojedynczo przywrócone: „b:<blok>:<data>” albo „t:<szablon>:<data>”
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
  // punkt przy noclegu: położenie bierze z wyjazdu
  atStay: boolean;
  createdAt: string;
  // jak dojechać z poprzedniego miejsca dnia; brak = domyślnie (do 2 km pieszo, dalej samochodem)
  travel?: Travel | null;
  // pobrana trasa po drogach; tylko na stronie wyjazdu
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
  // lot powrotny
  date2: IsoDate | null;
  start2: number | null;
  end2: number | null;
  inCalendar: boolean;
  dueDate: IsoDate | null;
  createdAt: string;
};
export type TripItem = { id: string; grp: PackGroup; title: string; done: boolean; fromTemplate: boolean; position: number };
// Wydatek z Pieniędzy przypisany do wyjazdu; ujemny = zwrot, bookingId null = „inny wydatek” (r. 16).
// cancelled: zapłata zostawiona po rezerwacji, która leży w Koszu; wraca do niej po przywróceniu (r. 15)
export type TripPayment = { id: string; bookingId: string | null; cancelled?: boolean; amount: number; date: IsoDate; accountId: string; description: string; createdAt: string };
export type TripData = { trip: Trip; points: TripPoint[]; bookings: TripBooking[]; items: TripItem[]; payments: TripPayment[] };

// Plan tygodnia do okna „Zabierz na wyjazd” i listy pominiętych
export type Schedule = {
  blocks: BlockRow[];
  exceptions: ExceptionRow[];
  // kolory kategorii bloków
  colors: Record<string, string>;
  templates: { id: string; name: string; weekdays: number[]; planSince: IsoDate; startMin: number; durationMin: number }[];
  skips: { templateId: string; date: IsoDate; tripId: string | null }[];
  // rozliczone wystąpienia „<blok>:<data>” i dni szablonów z treningiem „<szablon>:<data>”
  settled: string[];
  trained: string[];
  // niezrobione zadania wystąpień „<blok>:<data>”
  todo?: Record<string, number>;
};
// Profil potrzebny do tekstów i godzin
export type TripContext = { timezone: string; currency: string; clock: "12" | "24" };
// Wspólne dla listy i strony wyjazdu
export type TravelBase = TripContext & {
  today: IsoDate;
  nowMin: number;
  weekStart: "mon" | "sun";
  // konta, z których można płacić; puste, gdy Pieniądze jeszcze nie są założone
  accounts: Pick<Account, "id" | "name" | "kind">[];
  defaultAccountId: string | null;
  schedule: Schedule;
};
// Wyjazd razem z policzonymi liczbami do tabeli, mapy i karty „Najbliższy”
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
// Kolory dni na mapie i w planie, dalej w kółko
export const DAY_COLORS = ["#c2410c", "#2f5fd0", "#3f7350", "#7c5cb8", "#a16207", "#0e7490", "#be185d"];
const KOLOR_TRENINGU = "#c2410c";
export const MAX_NIGHTS = 30;
export const WALK_KM = 2;

// ---------- Teksty ----------

const dwie = (n: number) => String(n).padStart(2, "0");
export const dm = (d: IsoDate) => `${d.slice(8)}.${d.slice(5, 7)}`;
const cyfra = (d: IsoDate) => String(Number(d.slice(8)));
const miesiac = (d: IsoDate) => MIESIACE_DOP[Number(d.slice(5, 7)) - 1];

// „820 zł”, a z groszami „12,50 zł”
export const tripZl = (gr: number, currency: string) => formatMoney(gr, currency, gr % 100 ? 2 : 0);
// „0,8 km”, „23 km”
export const kmText = (km: number) => `${km < 9.95 ? km.toFixed(1).replace(".", ",") : String(Math.round(km)).replace(/\B(?=(\d{3})+$)/g, "\u00a0")} km`;
// „06:35” w formacie zegara z profilu
export const timeText = (min: number, clock: "12" | "24" = "24") => formatClockTime(Math.floor(min / 60), min % 60, clock);
// „4 h 45 min”
export const hoursText = (min: number) => [min >= 60 && `${Math.floor(min / 60)} h`, (min % 60 || !min) && `${min % 60} min`].filter(Boolean).join(" ");
// „pt 12.02”
export const dayText = (d: IsoDate) => `${DNI_SKROT[weekdayOf(d)]} ${dm(d)}`;
// „12–16.02” albo „30.04–02.05”, jeden dzień „12.02”; withYear dopisuje „.2027”
export const rangeText = (from: IsoDate, to: IsoDate, withYear = false) =>
  `${from === to ? "" : from.slice(0, 7) === to.slice(0, 7) ? `${cyfra(from)}–` : `${dm(from)}–`}${dm(to)}${withYear ? `.${to.slice(0, 4)}` : ""}`;
// „12–16 lutego 2027” albo „30 kwietnia – 2 maja 2027”, jeden dzień „12 lutego 2027”
export const rangeLong = (from: IsoDate, to: IsoDate) =>
  `${from === to ? "" : from.slice(0, 7) === to.slice(0, 7) ? `${cyfra(from)}–` : `${cyfra(from)} ${miesiac(from)} – `}${cyfra(to)} ${miesiac(to)} ${to.slice(0, 4)}`;
// Godzina wpisana ręcznie („930”, „9:30”, „9”); puste = null, zły zapis = undefined
export function parseTime(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const m = /^(\d{1,2})$/.exec(t) ?? /^(\d{1,2})[:.,\s](\d{2})$/.exec(t) ?? /^(\d{1,2})(\d{2})$/.exec(t);
  if (!m) return undefined;
  const [h, min] = [Number(m[1]), Number(m[2] ?? 0)];
  return h > 23 || min > 59 ? undefined : h * 60 + min;
}
// Data wpisana ręcznie: „12.02.2027”, a z `trip` także „12.02” (rok z terminu wyjazdu); puste = null, zły zapis = undefined
export function parseDay(text: string, trip?: Pick<Trip, "start" | "end">): IsoDate | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const m = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{4})?)?$/.exec(t);
  if (!m || (!m[3] && !trip)) return undefined;
  const lata = m[3] ? [m[3]] : [trip!.start.slice(0, 4), trip!.end.slice(0, 4)];
  const daty = lata.map((rok) => `${rok}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`).filter((d) => {
    const ms = Date.parse(`${d}T00:00:00Z`);
    return d >= "2000-01-01" && !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(d);
  });
  return daty.find((d) => trip && d >= trip.start && d <= trip.end) ?? daty[0];
}
// „Casa Alfama · 4 noce” → „Casa Alfama”
export const bookingName = (title: string) => title.split(" · ")[0];
const klucz = (nazwa: string) => nazwa.trim().toLowerCase();

// ---------- Czas lokalny (r. 28–30) ----------

// Tworzenie formatu jest drogie, a strona wyjazdu liczy loty przy każdej literze wpisanej w planie
const formaty = new Map<string, Intl.DateTimeFormat>();
// Ile minut strefa wyprzedza UTC w danej chwili (minuty od 1970)
function przesuniecie(tz: string, utc: number): number {
  const format = formaty.get(tz) ?? new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
  formaty.set(tz, format);
  const cz = Object.fromEntries(
    format
      .formatToParts(new Date(utc * 60000))
      .map((c) => [c.type, Number(c.value)]),
  );
  return Date.UTC(cz.year, cz.month - 1, cz.day, cz.hour, cz.minute) / 60000 - utc;
}
// Data i godzina ścienna w strefie jako minuty od 1970 w UTC
function naUtc(date: IsoDate, min: number, tz: string): number {
  const scienna = Date.parse(`${date}T00:00:00Z`) / 60000 + min;
  return scienna - przesuniecie(tz, scienna - przesuniecie(tz, scienna));
}
// Data i minuty od północy w strefie
export function localClock(tz: string, now: Date): { today: IsoDate; nowMin: number } {
  const utc = Math.floor(now.getTime() / 60000);
  const lokalnie = new Date((utc + przesuniecie(tz, utc)) * 60000);
  return { today: lokalnie.toISOString().slice(0, 10), nowMin: lokalnie.getUTCHours() * 60 + lokalnie.getUTCMinutes() };
}
// Różnica do strefy profilu w dniu wyjazdu: „−1 h”, „+5:30 h”, a bez różnicy pusty tekst (r. 28)
export function tzShift(trip: Pick<Trip, "tz" | "start">, timezone: string): string {
  if (!trip.tz) return "";
  const utc = naUtc(trip.start, 720, timezone);
  const r = przesuniecie(trip.tz, utc) - przesuniecie(timezone, utc);
  const a = Math.abs(r);
  return r === 0 ? "" : `${r < 0 ? "−" : "+"}${Math.floor(a / 60)}${a % 60 ? `:${dwie(a % 60)}` : ""} h`;
}

// ---------- Wyjazd (r. 1–4) ----------

const dniMiedzy = (a: IsoDate, b: IsoDate) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const nights = (t: Pick<Trip, "start" | "end">) => dniMiedzy(t.start, t.end);
// Dni wyjazdu z numerami od 1
export const tripDays = (t: Pick<Trip, "start" | "end">): { day: number; date: IsoDate }[] =>
  Array.from({ length: nights(t) + 1 }, (_, i) => ({ day: i + 1, date: addDays(t.start, i) }));
export const tripState = (t: Pick<Trip, "start" | "end">, today: IsoDate): TripState => (t.end < today ? "past" : t.start <= today ? "now" : "soon");
// Dni do początku wyjazdu; ujemne, gdy już się zaczął
export const daysTo = (t: Pick<Trip, "start">, today: IsoDate) => dniMiedzy(today, t.start);
// „za 87 dni”, „trwa”, „minione” (r. 2)
export function whenText(t: Pick<Trip, "start" | "end">, today: IsoDate): string {
  const s = tripState(t, today);
  return s === "soon" ? `za ${plPlural(daysTo(t, today), "dzień", "dni", "dni")}` : s === "now" ? "trwa" : "minione";
}
// Najbliższy nadchodzący albo trwający wyjazd (r. 2)
export const nearestTrip = <T extends { trip: Trip }>(trips: T[], today: IsoDate): T | null =>
  trips.filter((t) => t.trip.end >= today).sort((a, b) => a.trip.start.localeCompare(b.trip.start) || a.trip.createdAt.localeCompare(b.trip.createdAt))[0] ?? null;
// Punkty, które wypadną po skróceniu wyjazdu do podanej liczby nocy (r. 1)
export const lostPoints = (points: TripPoint[], newNights: number) => points.filter((p) => p.day > newNights + 1);

// Rezerwacje z datą (także powrotu) poza podanym terminem: daty są z biletów, więc nie przesuwają się z wyjazdem
export const bookingsOutside = (bookings: TripBooking[], t: Pick<Trip, "start" | "end">) =>
  bookings.filter((b) => [b.date, b.date2].some((d) => d !== null && (d < t.start || d > t.end)));

// Odległość w linii prostej w km
export function distanceKm(a: LatLon, b: LatLon): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export const HOME: City = { code: "WAW", city: "Warszawa", lat: 52.2297, lon: 21.0122 };
// Inne miasta startu, które umiemy postawić na mapie
const STARTY: Record<string, [number, number]> = {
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
// Dwa kody z tekstu „WAW → LIS” albo „Lot WAW ⇄ LIS · TAP”; null = nie ma ich tam
export function routeCodes(text: string): [string, string] | null {
  const m = /(?<!\p{L})(\p{Lu}{3})\s*(?:→|⇄|->|–|-)\s*(\p{Lu}{3})(?!\p{L})/u.exec(text);
  return m && [m[1], m[2]];
}
export const tripCode = (t: Pick<Trip, "route" | "title">) => routeCodes(t.route)?.[1] ?? cityCode(t.title);
// Miasto startu z pola „Trasa”; nieznany kod = Warszawa (r. 4)
export function tripHome(t: Pick<Trip, "route">): City {
  const code = routeCodes(t.route)?.[0] ?? "";
  const at = STARTY[code];
  return at ? { code, city: cityOfCode(code) ?? code, lat: at[0], lon: at[1] } : HOME;
}
export const tripKm = (t: Pick<Trip, "route" | "at">) => (t.at ? distanceKm(tripHome(t), t.at) : null);
// Środek transportu: lot, gdy jest rezerwacja lotu albo cel jest dalej niż 600 km (r. 3)
export const tripMode = (t: Pick<Trip, "route" | "at">, bookings: Pick<TripBooking, "kind">[]): TripSummary["mode"] =>
  bookings.some((b) => b.kind === "flight") || (tripKm(t) ?? 0) > 600 ? "lot" : "pociąg / auto";

// Wyjazd z liczbami do listy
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

// ---------- Rezerwacje i pieniądze (r. 10–18) ----------

const poKolei = (a: TripPayment, b: TripPayment) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);

export type BookingMoney = { gross: number; paidIn: number; refunded: number; net: number; cost: number; left: number; over: number; last: TripPayment | null };
// Cena, wpłaty, zwroty, koszt, reszta i nadpłata jednej rezerwacji; last = ostatnia wpłata, net = najwyższy możliwy zwrot
export function bookingMoney(b: TripBooking, people: number, payments: TripPayment[]): BookingMoney {
  const jej = payments.filter((p) => p.bookingId === b.id);
  const wplaty = jej.filter((p) => p.amount > 0).sort(poKolei);
  const gross = b.price * (b.per === "person" ? people : 1);
  const paidIn = wplaty.reduce((a, p) => a + p.amount, 0);
  const refunded = jej.reduce((a, p) => a - Math.min(0, p.amount), 0);
  return {
    gross,
    paidIn,
    refunded,
    net: paidIn - refunded,
    // Zwrot nadpłaty nie obniża kosztu, dopiero to, co zwrócono ponad nią
    cost: gross - Math.max(0, refunded - Math.max(0, paidIn - gross)),
    left: Math.max(0, gross - paidIn),
    over: Math.max(0, paidIn - refunded - gross),
    last: wplaty.at(-1) ?? null,
  };
}
export const bookingCost = (b: TripBooking, people: number, payments: TripPayment[]) => bookingMoney(b, people, payments).cost;
export const bookingLeft = (b: TripBooking, people: number, payments: TripPayment[]) => bookingMoney(b, people, payments).left;
// „Inne wydatki” wyjazdu: transakcje bez żywej rezerwacji
export const otherExpenses = (payments: TripPayment[]) => payments.filter((p) => p.bookingId === null);
// Rezerwacja zapłaty z bazy, o ile żyje; inaczej to inny wydatek, po usuniętej rezerwacji z dopiskiem (r. 15)
export const paymentBooking = (bookingId: string | null, live: boolean): Pick<TripPayment, "bookingId" | "cancelled"> =>
  bookingId !== null && !live ? { bookingId: null, cancelled: true } : { bookingId };
export const paymentText = (p: { description: string; cancelled?: boolean }) => (p.cancelled ? `${p.description} (odwołane)` : p.description);

export type TripBudget = { bookings: number; plan: number; other: number; total: number; left: number; paidBookings: number; paid: number; due: number };
// Budżet wyjazdu: rezerwacje + plan dni + inne; paid = zapłacone razem z innymi, left ujemne = ponad budżet (r. 11)
export function tripBudget({ trip, points, bookings, payments }: TripData): TripBudget {
  const rezerwacje = bookings.map((b) => bookingMoney(b, trip.people, payments));
  const suma = (k: "cost" | "net" | "left") => rezerwacje.reduce((a, r) => a + r[k], 0);
  const plan = points.reduce((a, p) => a + p.cost, 0);
  const other = otherExpenses(payments).reduce((a, p) => a + p.amount, 0);
  const total = suma("cost") + plan + other;
  return { bookings: suma("cost"), plan, other, total, left: trip.budget - total, paidBookings: suma("net"), paid: suma("net") + other, due: suma("left") };
}

// Płatność z okna rezerwacji; deposit liczy się tylko przy zaliczce
export type PayForm = { mode: "paid" | "deposit" | "due"; date: IsoDate; accountId: string; deposit: number };
// Wpłaty rezerwacji po zapisie okna: wcześniejsze zostają, dochodzi tylko brakująca reszta (r. 12–13)
export function nextPayments(b: Pick<TripBooking, "id" | "title">, old: TripPayment[], gross: number, pay: PayForm, newId: () => string, now: string): TripPayment[] {
  if (pay.mode === "due") return [];
  if (gross === 0) return old;
  const wplaty = old.filter((p) => p.amount > 0).sort(poKolei);
  const mam = wplaty.reduce((a, p) => a + p.amount, 0);
  // Wpłat nie może być mniej niż zwrotów; okno pilnuje tego wcześniej komunikatem (bookingProblem)
  const cel = pay.mode === "paid" ? gross : Math.max(pay.deposit, old.reduce((a, p) => a - Math.min(0, p.amount), 0));
  const nowa = (amount: number, dopisek: string): TripPayment => ({
    id: newId(), bookingId: b.id, amount, date: pay.date, accountId: pay.accountId, description: dopisek ? `${bookingName(b.title)}, ${dopisek}` : b.title, createdAt: now,
  });
  if (mam < cel) return [...old, nowa(cel - mam, pay.mode === "deposit" ? "zaliczka" : mam ? "reszta" : "")];
  // Nadpłata zostaje; ta sama suma zmienia najwyżej datę i konto ostatniej wpłaty
  const ostatnia = wplaty[wplaty.length - 1];
  if (mam === cel) return old.map((p) => (p === ostatnia ? { ...p, date: pay.date, accountId: pay.accountId } : p));
  if (pay.mode === "paid") return old;
  // Mniejsza zaliczka poprawia jedyną wpłatę albo zastępuje kilka
  return wplaty.length === 1
    ? old.map((p) => (p === ostatnia ? { ...p, amount: cel, date: pay.date, accountId: pay.accountId } : p))
    : [...old.filter((p) => p.amount < 0), nowa(cel, "zaliczka")];
}

// ---------- Loty (r. 21, 28) ----------

export type FlightLeg = {
  bookingId: string;
  leg: 1 | 2;
  // „Lot WAW → LIS”, a gdy w nazwie nie ma kodów, nazwa rezerwacji
  title: string;
  // numer lotu ze szczegółów, np. „TP1245”
  number: string | null;
  code: string;
  inCalendar: boolean;
  // lot do domu
  back: boolean;
  from: { city: string; timezone: string };
  to: { city: string; timezone: string };
  date: IsoDate;
  startMin: number;
  // lądowanie, lokalnie; null = nie wpisano
  endDate: IsoDate;
  endMin: number | null;
  durationMin: number | null;
};
// Odcinki lotów z rezerwacji od najwcześniejszego; lądowanie o wcześniejszej godzinie niż wylot jest następnego dnia
export function flightLegs({ trip, bookings }: Pick<TripData, "trip" | "bookings">, timezone: string): FlightLeg[] {
  const dom = tripHome(trip);
  const start = { code: dom.code, city: dom.city, timezone };
  const cel = { code: tripCode(trip), city: trip.title, timezone: trip.tz ?? timezone };
  // Także start z innego miasta niż w polu „Trasa” jest w domu: ma strefę profilu
  const zDomu = (code: string) => code === start.code || (code !== cel.code && code in STARTY);
  const miasto = (code: string) => (code === start.code ? start : code === cel.code ? cel : { city: cityOfCode(code) ?? code, timezone: zDomu(code) ? timezone : cel.timezone });
  const wynik: FlightLeg[] = [];
  for (const b of bookings) {
    if (b.kind !== "flight") continue;
    const kody = routeCodes(b.title);
    const numery = b.details.match(/\b[A-Z0-9]{2}\s?\d{2,4}\b/g) ?? [];
    for (const leg of [1, 2] as const) {
      const [date, startMin, endMin] = leg === 1 ? [b.date, b.startMin, b.endMin] : [b.date2, b.start2, b.end2];
      if (date === null || startMin === null) continue;
      const trasa = kody && (leg === 1 ? kody : [kody[1], kody[0]]);
      // Bez kodów: drugi odcinek albo osobny lot bliżej końca wyjazdu wraca do domu
      const back = leg === 2 || (trasa ? zDomu(trasa[1]) : b.date2 === null && dniMiedzy(trip.start, date) > dniMiedzy(date, trip.end));
      const [from, to] = trasa ? trasa.map(miasto) : back ? [cel, start] : [start, cel];
      const endDate = endMin !== null && endMin < startMin ? addDays(date, 1) : date;
      const trwa = endMin === null ? 0 : naUtc(endDate, endMin, to.timezone) - naUtc(date, startMin, from.timezone);
      wynik.push({
        bookingId: b.id,
        leg,
        title: trasa ? `Lot ${trasa[0]} → ${trasa[1]}` : leg === 2 ? `${b.title} · powrót` : b.title,
        number: numery[leg - 1] ?? null,
        code: b.code,
        inCalendar: b.inCalendar,
        back,
        from: { city: from.city, timezone: from.timezone },
        to: { city: to.city, timezone: to.timezone },
        date,
        startMin,
        endDate,
        endMin,
        durationMin: trwa > 0 ? trwa : null,
      });
    }
  }
  return wynik.sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
}

// Wylot i lądowanie jako chwile (minuty od 1970), każde w strefie swojego lotniska
export const legInstants = (l: FlightLeg) => ({
  start: naUtc(l.date, l.startMin, l.from.timezone),
  end: naUtc(l.endDate, l.endMin ?? blockEnd(l.startMin, null), l.to.timezone),
});
// Chwila punktu planu albo biletu: w czasie celu, a sprzed pierwszego wylotu (np. dojazd na lotnisko) w domowym
export function planInstant(d: Pick<TripData, "trip" | "bookings">, date: IsoDate, min: number, timezone: string): number {
  const tam = flightLegs(d, timezone).find((l) => !l.back);
  const wDomu = tam && (date < tam.date || (date === tam.date && min < tam.startMin));
  return naUtc(date, min, wDomu ? timezone : (d.trip.tz ?? timezone));
}
// Chwila, którą pokazuje zegar ekranu Dziś
export const clockInstant = (t: Pick<TodayTrip, "today" | "nowMin" | "timezone">) => naUtc(t.today, t.nowMin, t.timezone);

// Strefa ekranu Dziś: cel od lądowania pierwszego lotu do wylotu ostatniego, poza tym profil (r. 30)
export function awayTimezone(d: Pick<TripData, "trip" | "bookings">, now: Date, timezone: string): string {
  const { trip } = d;
  if (!trip.tz) return timezone;
  const loty = flightLegs(d, timezone);
  const tam = loty.find((l) => !l.back);
  const powrot = loty.findLast((l) => l.back);
  const od = tam ? legInstants(tam).end : naUtc(trip.start, 0, trip.tz);
  const doo = powrot ? legInstants(powrot).start : naUtc(addDays(trip.end, 1), 0, trip.tz);
  const teraz = now.getTime() / 60000;
  return teraz >= od && teraz < doo ? trip.tz : timezone;
}

// ---------- Plan dni i mapa (r. 20–25) ----------

// Koniec bloku: pole „do”, a bez niego godzina albo do następnego punktu, najkrócej 15 min i nie po północy (r. 22)
export const blockEnd = (startMin: number, endMin: number | null, otherStarts: (number | null)[] = []): number =>
  endMin ?? Math.min(startMin + 60, 1440, ...otherStarts.filter((s) => s !== null).filter((s) => s >= startMin + 15));

// Wiersz planu: punkt albo lot z rezerwacji (tylko do odczytu, r. 21); endMin policzone przez blockEnd
export type PlanRow = { key: string; title: string; startMin: number | null; endMin: number | null; guessedEnd: boolean; point: TripPoint | null; flight: FlightLeg | null };
// Wiersze dnia po godzinie startu; bez godziny na końcu, w kolejności dodania (r. 20)
export function dayPoints(d: TripData, day: number, timezone: string): PlanRow[] {
  const date = addDays(d.trip.start, day - 1);
  const loty = flightLegs(d, timezone).filter((l) => l.date === date);
  const punkty = d.points.filter((p) => p.day === day).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const starty = [...loty, ...punkty].map((x) => x.startMin);
  return [
    ...loty.map((l): PlanRow => ({
      key: `f:${l.bookingId}:${l.leg}`,
      title: l.title,
      startMin: l.startMin,
      endMin: blockEnd(l.startMin, l.endMin),
      guessedEnd: l.endMin === null,
      point: null,
      flight: l,
    })),
    ...punkty.map((p): PlanRow => ({
      key: `p:${p.id}`,
      title: p.title,
      startMin: p.startMin,
      endMin: p.startMin === null ? null : blockEnd(p.startMin, p.endMin, starty),
      guessedEnd: p.startMin !== null && p.endMin === null,
      point: p,
      flight: null,
    })),
  ].sort((a, b) => (a.startMin ?? 9999) - (b.startMin ?? 9999));
}
// Dni bez punktu i bez lotu
export const emptyDays = (d: TripData, timezone: string) => tripDays(d.trip).filter((x) => !dayPoints(d, x.day, timezone).length);

// Położenie punktu; null = „bez adresu”
export const pointAt = (trip: Pick<Trip, "stayAt">, p: TripPoint): LatLon | null => (p.atStay ? trip.stayAt : p.at);
const toSamo = (a: LatLon | null, b: LatLon | null) => !!a && !!b && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lon - b.lon) < 1e-5;
// Wspólny klucz punktów w tym samym miejscu (zaznaczanie na mapie i w planie): „bed” = nocleg, punkt bez adresu ma własny
export const placeKey = (trip: Pick<Trip, "stayAt">, p: TripPoint): string =>
  p.atStay || toSamo(p.at, trip.stayAt) ? "bed" : p.at ? `${p.at.lat.toFixed(5)},${p.at.lon.toFixed(5)}` : p.id;
// Same punkty dnia po kolei; strefa nie wpływa na kolejność
const punktyDnia = (d: TripData, day: number) => dayPoints(d, day, "UTC").flatMap((r) => r.point ?? []);

// Numery punktów dnia na mapie i w planie: bez noclegu, to samo miejsce ma jeden numer (r. 20)
export function pointNumbers(d: TripData, day: number): Map<string, number> {
  const numery = new Map<string, number>();
  const miejsca: (LatLon | null)[] = [];
  for (const p of punktyDnia(d, day)) {
    if (p.atStay || toSamo(p.at, d.trip.stayAt)) continue;
    const jest = miejsca.findIndex((at) => toSamo(at, p.at));
    numery.set(p.id, jest >= 0 ? jest + 1 : miejsca.push(p.at));
  }
  return numery;
}

// pointId: punkt, do którego prowadzi odcinek. min i line są po pobraniu trasy, wcześniej km to linia prosta.
export type RouteLeg = { pointId: string; from: LatLon; to: LatLon; travel: Travel; key: string; km: number; min: number | null; line: [lon: number, lat: number][] | null };
export type DayRoute = { legs: RouteLeg[]; km: number };
// Trasa dnia: od dnia 2 zaczyna się przy noclegu; idzie po drogach, a dopóki ich nie ma, w linii prostej (r. 23–24)
export function dayRoute(d: TripData, day: number): DayRoute {
  const przystanki = punktyDnia(d, day).flatMap((p) => {
    const at = pointAt(d.trip, p);
    return at ? [{ at, p }] : [];
  });
  let from = day > 1 ? d.trip.stayAt : null;
  const legs: RouteLeg[] = [];
  for (const { at: to, p } of przystanki) {
    if (from && !toSamo(from, to)) {
      const prosta = distanceKm(from, to);
      const travel = p.travel ?? (prosta <= WALK_KM ? "walk" : "car");
      const key = routeKey(travel, from, to);
      const r = p.route?.key === key ? p.route : null;
      legs.push({ pointId: p.id, from, to, travel, key, km: r?.km ?? prosta, min: r?.min ?? null, line: r && decodeLine(r.line) });
    }
    from = to;
  }
  return { legs, km: legs.reduce((a, l) => a + l.km, 0) };
}

// To samo położenie punktu przed zmianą i po niej
export const samePlace = (a: Pick<TripPoint, "at" | "atStay">, b: Pick<TripPoint, "at" | "atStay">) => a.atStay === b.atStay && a.at?.lat === b.at?.lat && a.at?.lon === b.at?.lon;

// Odcinki po drogach, których trasy jeszcze nie ma
export const missingRoutes = (d: TripData): Pick<RouteLeg, "pointId" | "key">[] =>
  tripDays(d.trip).flatMap(({ day }) => dayRoute(d, day).legs.filter((l) => l.travel !== "straight" && l.line === null));
export const TRAVEL_NAME: Record<Travel, string> = { walk: "Pieszo", car: "Samochodem", straight: "W linii prostej" };
// „Pieszo 12 min · 0,9 km”; bez pobranej trasy „Pieszo · ≈ 0,9 km”
export const legText = (l: RouteLeg) => `${TRAVEL_NAME[l.travel]}${l.min === null ? "" : ` ${hoursText(Math.max(1, l.min))}`} · ${l.line ? "" : "≈ "}${kmText(l.km)}`;

// Znacznik punktu na mapie trasy; nocleg rysuje się osobno z trip.stayAt
export type MapMark = { pointId: string; day: number; number: number; at: LatLon; title: string; noAddress: boolean };
// Znaczniki wybranych dni, jedno miejsce raz; punkt bez adresu stoi przy noclegu, a bez noclegu go nie ma (r. 24)
export function mapMarks(d: TripData, days: number[]): MapMark[] {
  const wynik: MapMark[] = [];
  const nocleg = d.trip.stayAt;
  let bezAdresu = 0;
  for (const day of days) {
    const numery = pointNumbers(d, day);
    for (const p of punktyDnia(d, day)) {
      const number = numery.get(p.id);
      if (number === undefined) continue;
      const n = p.at ? 0 : ++bezAdresu;
      // Odsunięcie jak w makiecie, żeby kilka punktów bez adresu nie leżało na sobie
      const at = p.at ?? (nocleg && { lat: nocleg.lat + 0.0016 + 0.0012 * (n % 3), lon: nocleg.lon + 0.0042 + 0.0016 * n });
      if (!at || wynik.some((m) => toSamo(m.at, at))) continue;
      wynik.push({ pointId: p.id, day, number, at, title: p.place || p.title, noAddress: p.at === null });
    }
  }
  return wynik;
}
// Mapa trasy ma co pokazać (r. 25)
export const hasMap = (d: TripData) => d.trip.stayAt !== null || d.points.some((p) => p.at !== null);

// ---------- Kalendarz (r. 19, 29) ----------

export type TripEvent = {
  key: string;
  tripId: string;
  kind: "bar" | "flight" | "booking" | "point" | "due";
  date: IsoDate;
  // pasek: ostatni dzień wyjazdu; pozostałe: ten sam dzień
  endDate: IsoDate;
  startMin: number | null;
  endMin: number | null;
  title: string;
  // „06:35–10:20”, przy locie przez północ „19:40–00:35” i „do 00:35”; pusty bez godzin
  time: string;
  part?: "first" | "second";
  pointId?: string;
  bookingId?: string;
  leg?: 1 | 2;
  rows: { k: string; v: string }[];
  guessedEnd: boolean;
};
// Wpisy Kalendarza z wyjazdu w zakresie dat, oba końce włącznie
export function tripEvents(d: TripData, from: IsoDate, to: IsoDate, c: TripContext): TripEvent[] {
  const { trip } = d;
  if (!trip.inCalendar) return [];
  const g = (min: number) => timeText(min, c.clock);
  const wynik: TripEvent[] = [];
  const dodaj = (e: Omit<TripEvent, "tripId" | "endDate" | "startMin" | "endMin" | "time" | "guessedEnd"> & Partial<TripEvent>) =>
    wynik.push({ tripId: trip.id, endDate: e.date, startMin: null, endMin: null, time: "", guessedEnd: false, ...e });

  dodaj({ key: `trip:${trip.id}`, kind: "bar", date: trip.start, endDate: trip.end, title: trip.title, rows: [] });
  for (const l of flightLegs(d, c.timezone)) {
    if (!l.inCalendar) continue;
    const koniec = blockEnd(l.startMin, l.endMin);
    // Lądowanie równo o północy kończy się na pierwszym dniu
    const noc = l.endDate > l.date && koniec > 0;
    const wspolne = {
      key: `flight:${l.bookingId}:${l.leg}`,
      kind: "flight" as const,
      title: l.title,
      bookingId: l.bookingId,
      leg: l.leg,
      guessedEnd: l.endMin === null,
      rows: [
        { k: "Wylot", v: `${g(l.startMin)}, ${l.from.city}` },
        ...(l.endMin === null ? [] : [{ k: "Lądowanie", v: `${g(l.endMin)}, ${l.to.city}` }]),
        ...(l.durationMin === null ? [] : [{ k: "Czas lotu", v: hoursText(l.durationMin) }]),
        ...(l.code ? [{ k: "Kod", v: l.code }] : []),
      ],
    };
    dodaj({ ...wspolne, date: l.date, startMin: l.startMin, endMin: l.endDate > l.date ? 1440 : koniec, time: `${g(l.startMin)}–${g(koniec)}`, ...(noc && { part: "first" }) });
    if (noc) dodaj({ ...wspolne, key: `${wspolne.key}:b`, date: l.endDate, startMin: 0, endMin: koniec, time: `do ${g(koniec)}`, part: "second" });
  }
  for (const b of d.bookings) {
    if (b.kind !== "flight" && b.inCalendar && b.date !== null && b.startMin !== null) {
      const endMin = blockEnd(b.startMin, b.endMin);
      dodaj({
        key: `booking:${b.id}`, kind: "booking", date: b.date, startMin: b.startMin, endMin, title: b.title, time: `${g(b.startMin)}–${g(endMin)}`, bookingId: b.id, guessedEnd: b.endMin === null,
        rows: [...(b.details ? [{ k: "Szczegóły", v: b.details }] : []), ...(b.code ? [{ k: "Kod", v: b.code }] : [])],
      });
    }
    const { left } = bookingMoney(b, trip.people, d.payments);
    if (b.dueDate !== null && left > 0) {
      const kwota = tripZl(left, c.currency);
      dodaj({
        key: `due:${b.id}`, kind: "due", date: addDays(b.dueDate, -1), title: `Zapłać: ${bookingName(b.title)}, ${kwota}`, bookingId: b.id,
        rows: [{ k: "Kwota", v: kwota }, { k: "Termin", v: `${cyfra(b.dueDate)} ${miesiac(b.dueDate)}` }],
      });
    }
  }
  for (const { day, date } of tripDays(trip)) {
    for (const { point: p, startMin, endMin, guessedEnd } of dayPoints(d, day, c.timezone)) {
      if (!p?.inCalendar || startMin === null || endMin === null) continue;
      dodaj({
        key: `point:${p.id}`, kind: "point", date, startMin, endMin, title: p.title, time: `${g(startMin)}–${g(endMin)}`, pointId: p.id, guessedEnd,
        rows: [
          { k: "Miejsce", v: (p.atStay ? trip.stay || "Nocleg" : p.place) || "bez adresu" },
          { k: "Koszt", v: p.cost ? tripZl(p.cost, c.currency) : p.atStay ? "w rezerwacji" : "bez kosztu" },
        ],
      });
    }
  }
  return wynik.filter((e) => e.date <= to && e.endDate >= from).sort((a, b) => a.date.localeCompare(b.date) || (a.startMin ?? -1) - (b.startMin ?? -1));
}
// Ile bloków wyjazd ma w Kalendarzu: loty, rezerwacje i punkty; lot przez północ liczy się raz
export const calendarCount = (d: TripData, c: TripContext) =>
  tripEvents(d, "0000-01-01", "9999-12-31", c).filter((e) => e.startMin !== null && e.part !== "second").length;

// ---------- Stałe zajęcia na czas wyjazdu (r. 5–9) ----------

// Wystąpienie stałego bloku albo treningu; klucz jak w trips.restored
export type SkipItem = { key: string; date: IsoDate; startMin: number; endMin: number; title: string; color: string | null };
const trening = (t: Schedule["templates"][number], date: IsoDate): SkipItem => ({
  key: `t:${t.id}:${date}`, date, startMin: t.startMin, endMin: Math.min(1440, t.startMin + t.durationMin), title: t.name, color: KOLOR_TRENINGU,
});
const poDacie = (a: SkipItem, b: SkipItem) => a.date.localeCompare(b.date) || a.startMin - b.startMin;

// bookings, tripId i restored podaje edycja istniejącego wyjazdu
export type SkipQuery = { from: IsoDate; to: IsoDate; today: IsoDate; keep: string[]; bookings?: TripBooking[]; tripId?: string; restored?: string[] };
export type SkipPreview = {
  // pomijane wystąpienia po wyborze `keep`
  items: SkipItem[];
  // nazwy do zaznaczania, zabrane na początku; when np. „pn 08:00, wt 10:00” albo „4 razy”, todo = niezrobione zadania
  names: { name: string; color: string | null; when: string; kept: boolean; todo: number }[];
  // „zostaje Czytanie · pomijamy 12 stałych bloków, w tym 2 zadania do zrobienia”
  text: string;
  // bloki jednorazowe w dniach wyjazdu, o które pytamy osobno (r. 9)
  oneOff: { id: string; date: IsoDate; startMin: number; title: string }[];
};
// Co wypadnie w dni wyjazdu (lustro sync_trip_skips z bazy)
export function skipPreview(s: Schedule, q: SkipQuery): SkipPreview {
  const pierwszy = q.from > q.today ? q.from : q.today;
  const obcy = (tripId: string | null) => q.tripId === undefined || tripId !== q.tripId;

  // Zajęcia 2 h przed pierwszym wylotem i po ostatnim lądowaniu zostają; bez godziny albo po północy cały dzień jest pomijany (r. 6)
  const loty = (q.bookings ?? [])
    .filter((b) => b.kind === "flight")
    .flatMap((b) => [{ date: b.date, start: b.startMin, end: b.endMin }, { date: b.date2, start: b.start2, end: b.end2 }])
    .flatMap((l) => (l.date === null ? [] : [{ ...l, date: l.date }]))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? -1) - (b.start ?? -1));
  const wylot = loty.find((l) => l.date === q.from)?.start ?? null;
  const ostatniDzien = loty.at(-1)?.date;
  // Jedyny lot jednodniowego wyjazdu to wylot, nie powrót
  const powrot = q.from < q.to || loty.length > 1 ? loty.find((l) => l.date === ostatniDzien && l.start === null) ?? loty.at(-1) : undefined;
  const ladowanie = powrot && (powrot.start !== null && powrot.end !== null && powrot.end < powrot.start ? addDays(powrot.date, 1) : powrot.date) === q.to ? powrot.end : null;
  const zostaje = (i: SkipItem) => (i.date === q.from && wylot !== null && i.endMin <= wylot - 120) || (i.date === q.to && ladowanie !== null && i.startMin >= ladowanie);

  const wystapienia = expandOccurrences(s.blocks, s.exceptions.filter((w) => obcy(w.trip_id)), pierwszy, q.to).filter((o) => !s.settled.includes(o.key));
  const kolor = (categoryId: string | null) => (categoryId && s.colors[categoryId]) || null;
  const zajete = new Set([...s.trained, ...s.skips.filter((w) => obcy(w.tripId)).map((w) => `${w.templateId}:${w.date}`)]);
  const treningi: SkipItem[] = [];
  for (let d = pierwszy; d <= q.to; d = addDays(d, 1)) {
    for (const t of s.templates) if (d >= t.planSince && t.weekdays.includes(weekdayOf(d)) && !zajete.has(`${t.id}:${d}`)) treningi.push(trening(t, d));
  }
  const wszystkie = [
    ...wystapienia
      .filter((o) => o.recurring && !o.modified)
      .map((o): SkipItem => ({ key: `b:${o.key}`, date: o.date, startMin: o.startMin, endMin: Math.min(1440, o.startMin + o.durationMin), title: o.title, color: kolor(o.categoryId) })),
    ...treningi,
  ]
    .filter((i) => !q.restored?.includes(i.key) && !zostaje(i))
    .sort(poDacie);

  const zadania = (w: SkipItem[]) => w.reduce((a, i) => a + (s.todo?.[i.key.slice(2)] ?? 0), 0);
  const zabrane = new Set(q.keep.map(klucz));
  const grupy = new Map<string, SkipItem[]>();
  for (const i of wszystkie) grupy.set(klucz(i.title), [...(grupy.get(klucz(i.title)) ?? []), i]);
  const names = [...grupy]
    .map(([k, w]) => ({
      name: w[0].title.trim(),
      color: w[0].color,
      when: w.length > 2 ? `${w.length} razy` : w.map((i) => `${DNI_SKROT[weekdayOf(i.date)]} ${timeText(i.startMin)}`).join(", "),
      kept: zabrane.has(k),
      todo: zadania(w),
    }))
    .sort((a, b) => Number(b.kept) - Number(a.kept));
  const items = wszystkie.filter((i) => !zabrane.has(klucz(i.title)));
  const zostaja = names.filter((n) => n.kept).map((n) => n.name);
  const doZrobienia = zadania(items);
  const wTym = doZrobienia ? `, w tym ${plPlural(doZrobienia, "zadanie", "zadania", "zadań")} do zrobienia` : "";
  const wybor = zostaja.length > 2 ? `zabierasz ${zostaja.length} · ` : zostaja.length ? `zostaje ${zostaja.join(", ")} · ` : "";
  return {
    items,
    names,
    text: names.length ? `${wybor}pomijamy ${plPlural(items.length, "stały blok", "stałe bloki", "stałych bloków")}${wTym}` : "brak stałych bloków w tych dniach",
    oneOff: wystapienia.filter((o) => !o.recurring).map((o) => ({ id: o.blockId, date: o.date, startMin: o.startMin, title: o.title })),
  };
}

// Wystąpienia już pominięte przez wyjazd (zapisane w bazie), także minione
export function tripSkips(s: Pick<Schedule, "blocks" | "exceptions" | "colors" | "templates" | "skips">, tripId: string): SkipItem[] {
  // Odwołanie zasłania wystąpienie, więc liczymy je z planu bez odwołań tego wyjazdu
  const moje = s.exceptions.filter((w) => w.trip_id === tripId);
  const daty = moje.map((w) => w.occurrence_date).sort();
  const klucze = new Set(moje.map((w) => `${w.block_id}:${w.occurrence_date}`));
  const bloki = daty.length
    ? expandOccurrences(s.blocks.filter((b) => moje.some((w) => w.block_id === b.id)), [], daty[0], daty[daty.length - 1]).filter((o) => klucze.has(o.key))
    : [];
  return [
    ...bloki.map((o): SkipItem => ({ key: `b:${o.key}`, date: o.date, startMin: o.startMin, endMin: Math.min(1440, o.startMin + o.durationMin), title: o.title, color: (o.categoryId && s.colors[o.categoryId]) || null })),
    ...s.templates.flatMap((t) => s.skips.filter((w) => w.tripId === tripId && w.templateId === t.id).map((w) => trening(t, w.date))),
  ].sort(poDacie);
}

// ---------- Karta na Dziś (r. 30–33) ----------

// today i nowMin są w strefie `timezone`: celu, gdy away, inaczej profilu
export type TodayTrip = { data: TripData; mode: "soon" | "on"; today: IsoDate; nowMin: number; timezone: string; away: boolean };
// Wyjazd do karty na Dziś: trwający, potem najbliższy z najbliższych 7 dni; null = bez karty (r. 31)
export function todayTrip(trips: TripData[], now: Date, timezone: string): TodayTrip | null {
  const kandydaci = trips.map((data) => {
    const strefa = awayTimezone(data, now, timezone);
    return { data, ...localClock(strefa, now), timezone: strefa, away: strefa !== timezone };
  });
  const trwa = kandydaci.filter((k) => tripState(k.data.trip, k.today) === "now");
  const blisko = kandydaci.filter((k) => tripState(k.data.trip, k.today) === "soon" && daysTo(k.data.trip, k.today) <= 7);
  const wybrany = nearestTrip((trwa.length ? trwa : blisko).map((k) => k.data), "0000-01-01");
  const k = kandydaci.find((x) => x.data === wybrany);
  return k ? { ...k, mode: trwa.length ? "on" : "soon" } : null;
}

export type TripTodo =
  | { kind: "pay"; booking: TripBooking; left: number }
  | { kind: "pack"; left: number; done: number; all: number }
  | { kind: "days"; days: { day: number; date: IsoDate }[] }
  | { kind: "item"; item: TripItem };
// Rezerwacje z resztą do zapłaty od najbliższego terminu
export const unpaid = (d: TripData): Extract<TripTodo, { kind: "pay" }>[] =>
  d.bookings
    .map((booking) => ({ kind: "pay" as const, booking, left: bookingLeft(booking, d.trip.people, d.payments) }))
    .filter((x) => x.left > 0)
    .sort((a, b) => (a.booking.dueDate ?? "9999").localeCompare(b.booking.dueDate ?? "9999"));
// Co zostało przed wyjazdem: płatności, pakowanie i dni bez planu (r. 32)
export function tripTodo(d: TripData, timezone: string): TripTodo[] {
  const all = d.items.length;
  const done = d.items.filter((i) => i.done).length;
  const days = emptyDays(d, timezone);
  return [...unpaid(d), ...(done < all ? [{ kind: "pack" as const, left: all - done, done, all }] : []), ...(days.length ? [{ kind: "days" as const, days }] : [])];
}

export type TripCard = {
  // fly: dzień 1 do pierwszego wylotu, a bez lotu cały dzień 1
  phase: "soon" | "fly" | "on";
  // numer dnia wyjazdu, null przed wyjazdem
  day: number | null;
  days: number;
  daysTo: number;
  // plan na dziś, także punkty spoza Kalendarza
  rows: (PlanRow & { past: boolean })[];
  next: PlanRow | null;
  // ile minut zostało do `next`, także gdy zegar i punkt są w różnych strefach
  nextIn: number;
  todo: TripTodo[];
  spentToday: number;
  money: TripBudget;
};
// Treść karty wyjazdu na Dziś. Dzisiejsze wydatki: zapłacone dziś i koszty punktów planu, które już się zaczęły
export function tripCard(t: TodayTrip, timezone: string): TripCard {
  const { data: d, mode, today } = t;
  const day = mode === "on" ? dniMiedzy(d.trip.start, today) + 1 : null;
  // Przed lądowaniem zegar stoi jeszcze w strefie domu, a plan jest w czasie celu
  const teraz = clockInstant(t);
  const za = (r: PlanRow) => (r.flight ? legInstants(r.flight).start : planInstant(d, today, r.startMin ?? 0, timezone)) - teraz;
  const rows = day === null ? [] : dayPoints(d, day, timezone).map((r) => ({ ...r, past: r.startMin !== null && za(r) <= 0 }));
  const next = rows.find((r) => r.startMin !== null && !r.past) ?? null;
  const wylot = rows.find((r) => r.flight);
  const phase = mode === "soon" ? "soon" : day === 1 && (!wylot || !wylot.past) ? "fly" : "on";
  const naDzis = unpaid(d).filter((x) => x.booking.dueDate !== null && x.booking.dueDate <= today);
  return {
    phase,
    day,
    days: nights(d.trip) + 1,
    daysTo: daysTo(d.trip, today),
    rows,
    next,
    nextIn: next ? za(next) : 0,
    todo: phase === "soon" ? tripTodo(d, timezone) : phase === "fly" ? [...naDzis, ...d.items.filter((i) => !i.done).map((item) => ({ kind: "item" as const, item }))] : [],
    spentToday: d.payments.filter((p) => p.date === today).reduce((a, p) => a + p.amount, 0) + rows.filter((r) => r.past).reduce((a, r) => a + (r.point?.cost ?? 0), 0),
    money: tripBudget(d),
  };
}
