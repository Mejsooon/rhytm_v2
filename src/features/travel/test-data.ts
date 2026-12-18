// Trips from the mockups (Tuesday 17.11.2026). The functions return fresh copies.
import type { BlockRow } from "@/features/calendar/occurrences";
import { templateItems, type Template } from "./packing";
import { HOME, tripSummary, type LatLon, type PointKind, type Schedule, type TravelBase, type TravelData, type Trip, type TripBooking, type TripData, type TripPage, type TripPayment, type TripPoint } from "./model";

export const TODAY = "2026-11-17";
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const CARD = "acc-karta";
const SAVINGS = "acc-oszcz";

const trip = (over: Partial<Trip> & Pick<Trip, "id" | "title" | "start" | "end" | "budget">): Trip => ({
  country: "Polska", route: "", at: null, tz: "Europe/Warsaw", people: 2, stay: "", stayAddress: "", stayAt: null, template: "city", color: "#c2410c", inCalendar: true, inMoney: true,
  keep: ["Czytanie"], restored: [], packingSeen: false, createdAt: "2026-11-10T10:00:00Z", ...over,
});
const booking = (r: Partial<TripBooking> & Pick<TripBooking, "id" | "kind" | "title">): TripBooking => ({
  details: "", code: "", price: 0, per: "group", date: null, startMin: null, endMin: null, date2: null, start2: null, end2: null, inCalendar: false, dueDate: null, createdAt: "2026-11-14T10:00:00Z", ...r,
});
const payment = (id: string, bookingId: string | null, zloty: number, date: string, accountId: string, description: string): TripPayment => ({
  id, bookingId, amount: zloty * 100, date, accountId, description, createdAt: `${date}T12:00:00Z`,
});
const packingList = (trip: string, template: Template, done: string[]) =>
  templateItems(template).map((i, position) => ({ id: `${trip}-i${position}`, ...i, done: done.includes(i.title), fromTemplate: true, position }));

export function lisbon(): TripData {
  // [day, from, to, title, cost in PLN, place, position, kind, in the calendar]; no position = at the stay
  const plan: [number, string, string | null, string, number, string, [number, number] | null, PointKind, boolean][] = [
    [1, "10:20", null, "Przylot, transfer metrem do Baixa", 0, "Lotnisko LIS", [38.7742, -9.1342], "air", false],
    [1, "15:00", null, "Zameldowanie, spacer po Alfamie", 0, "", null, "bed", true],
    [1, "20:00", "22:00", "Kolacja: Time Out Market", 140, "Time Out Market", [38.7069, -9.1459], "food", false],
    [2, "09:00", "11:30", "Belém: klasztor Hieronimitów", 36, "Klasztor Hieronimitów", [38.6979, -9.2068], "see", false],
    [2, "13:00", null, "Pastéis de Belém", 0, "Pastéis de Belém", [38.6975, -9.2032], "food", false],
    [2, "17:30", null, "Zachód słońca w Miradouro da Senhora do Monte", 0, "Miradouro da Senhora do Monte", [38.7193, -9.1324], "see", false],
    [3, "10:00", null, "Pociąg do Sintry", 18, "Dworzec Rossio", [38.7139, -9.1411], "transit", true],
    [3, "12:00", "15:00", "Pałac Pena", 190, "Pałac Pena", [38.7876, -9.3906], "see", true],
    [3, "19:00", null, "Powrót do Lizbony", 0, "Dworzec Rossio", [38.7139, -9.1411], "transit", false],
    [5, "12:00", null, "Wymeldowanie", 0, "", null, "bed", false],
  ];
  return {
    trip: trip({
      id: "lis", title: "Lizbona", country: "Portugalia", route: "WAW → LIS", at: { lat: 38.7223, lon: -9.1393 }, tz: "Europe/Lisbon", start: "2027-02-12", end: "2027-02-16", budget: 300000,
      stay: "Casa Alfama", stayAddress: "Rua de São Miguel", stayAt: { lat: 38.7118, lon: -9.13 },
    }),
    points: plan.map(([day, from, to, title, zloty, place, at, kind, inCalendar], i): TripPoint => ({
      id: `lis-p${i + 1}`, day, startMin: minutesOf(from), endMin: to === null ? null : minutesOf(to), title, cost: zloty * 100, inCalendar, place, address: "", kind, atStay: at === null,
      at: at && ({ lat: at[0], lon: at[1] } satisfies LatLon), createdAt: `2026-11-14T10:${String(i).padStart(2, "0")}:00Z`,
    })),
    bookings: [
      booking({
        id: "lis-lot", kind: "flight", title: "Lot WAW ⇄ LIS · TAP", details: "TP1245 · TP1246", code: "QX7R2M", price: 69000, per: "person", inCalendar: true,
        date: "2027-02-12", startMin: minutesOf("06:35"), endMin: minutesOf("10:20"), date2: "2027-02-16", start2: minutesOf("19:40"), end2: minutesOf("00:35"),
      }),
      booking({ id: "lis-casa", kind: "stay", title: "Casa Alfama · 4 noce", details: "Rua de São Miguel · 12–16.02", code: "HB-88213", price: 92000, dueDate: "2027-02-12" }),
      booking({ id: "lis-card", kind: "ticket", title: "Lisboa Card 72 h", details: "13–15.02 · komunikacja i muzea", price: 10000, per: "person", dueDate: "2026-12-10" }),
    ],
    items: packingList("lis", "city", ["Paszport", "Karta EKUZ", "Wygodne buty"]),
    payments: [
      payment("lis-t1", "lis-lot", 1380, "2026-11-14", SAVINGS, "Lot WAW ⇄ LIS · TAP"),
      payment("lis-t2", "lis-casa", 300, "2026-11-14", SAVINGS, "Casa Alfama, zaliczka"),
      payment("lis-t3", null, 39, "2026-11-16", CARD, "Karta SIM"),
      payment("lis-t4", null, 50, "2026-11-14", CARD, "Ubezpieczenie podróżne"),
    ],
  };
}

export const tatras = (): TripData => ({
  trip: trip({ id: "tat", title: "Tatry", at: { lat: 49.2992, lon: 19.9496 }, start: "2027-03-21", end: "2027-03-23", people: 3, budget: 120000, template: "mountain", color: "#3f7350", createdAt: "2026-11-12T10:00:00Z" }),
  points: [],
  bookings: [booking({ id: "tat-dom", kind: "stay", title: "Pensjonat pod Reglami · 2 noce", price: 64000, dueDate: "2027-03-10" })],
  items: packingList("tat", "mountain", []),
  payments: [],
});

export const gdansk = (): TripData => ({
  trip: trip({ id: "gdn", title: "Gdańsk", at: { lat: 54.352, lon: 18.6466 }, start: "2026-10-10", end: "2026-10-12", budget: 90000, color: "#2f5fd0", packingSeen: true, createdAt: "2026-09-20T10:00:00Z" }),
  points: [],
  bookings: [
    booking({ id: "gdn-poc", kind: "ticket", title: "Pociąg Warszawa – Gdańsk", price: 16000, per: "person" }),
    booking({ id: "gdn-hot", kind: "stay", title: "Hotel na Długiej · 2 noce", price: 54000 }),
  ],
  items: packingList("gdn", "city", templateItems("city").map((i) => i.title)).slice(0, 8),
  payments: [payment("gdn-t1", "gdn-poc", 320, "2026-09-21", CARD, "Pociąg Warszawa – Gdańsk"), payment("gdn-t2", "gdn-hot", 540, "2026-09-21", CARD, "Hotel na Długiej · 2 noce")],
});

// A trip right after it was created: no stay, plan or bookings
export const copenhagen = (): TripData => ({
  trip: trip({ id: "cph", title: "Kopenhaga", country: "Dania", route: "WAW → CPH", at: { lat: 55.6761, lon: 12.5683 }, tz: "Europe/Copenhagen", start: "2027-04-23", end: "2027-04-26", budget: 250000, color: "#be185d", createdAt: "2026-11-17T10:00:00Z" }),
  points: [],
  bookings: [],
  items: packingList("cph", "city", []),
  payments: [],
});

// A flight to the west: the landing (14:00 destination time) is 20:00 in Warsaw
export const newYork = (): TripData => {
  const point = (id: string, start: string, title: string, zloty: number): TripPoint => ({
    id, day: 1, startMin: minutesOf(start), endMin: null, title, cost: zloty * 100, inCalendar: true, place: "", address: "", at: null, kind: "see", atStay: false, createdAt: "2026-11-14T10:00:00Z",
  });
  return {
    trip: trip({ id: "jfk", title: "Nowy Jork", country: "USA", route: "WAW → JFK", at: { lat: 40.7128, lon: -74.006 }, tz: "America/New_York", start: "2027-02-12", end: "2027-02-16", budget: 900000 }),
    points: [point("ny-1", "08:00", "Taksówka na lotnisko", 5), point("ny-2", "14:30", "Meldunek", 40), point("ny-3", "16:00", "Broadway", 90)],
    bookings: [booking({ id: "ny-lot", kind: "flight", title: "Lot WAW → JFK", date: "2027-02-12", startMin: minutesOf("10:00"), endMin: minutesOf("14:00"), inCalendar: true })],
    items: [],
    payments: [],
  };
};

// [weekdays 1–7, time, minutes, title, category]
const WEEK: [number[], string, number, string, string][] = [
  [[1], "08:00", 90, "Matematyka — ćwiczenia", "study"], [[1], "13:00", 90, "Systemy operacyjne", "study"], [[1], "19:00", 90, "Bazy danych — projekt", "projects"],
  [[2, 3], "07:00", 30, "Poranna rutyna", "home"], [[2], "10:00", 120, "rhytm — kod", "projects"], [[2], "13:00", 90, "Wykład — Systemy operacyjne", "study"], [[2], "16:00", 60, "Bieg 10 km", "sport"],
  [[2], "18:30", 120, "Nauka do kolokwium", "study"], [[2], "21:30", 60, "Czytanie", "home"], [[3], "12:00", 90, "Bazy danych — wykład", "study"], [[3], "15:00", 120, "Framer — strona klienta", "projects"],
  [[4], "07:00", 45, "Bieg regeneracyjny 6 km", "sport"], [[4], "10:00", 90, "Wykład — Matematyka", "study"], [[4], "14:00", 120, "Nauka C#", "study"], [[4], "19:00", 60, "Sprzątanie", "home"],
  [[5], "13:00", 120, "Framer — strona klienta", "projects"], [[6], "09:00", 90, "Długi bieg 15 km", "sport"], [[6], "12:00", 60, "Zakupy", "home"], [[6], "14:00", 120, "rhytm — landing", "projects"],
  [[7], "19:00", 60, "Planowanie tygodnia", "home"], [[7], "20:00", 60, "Czytanie", "home"],
];
const block = (id: string, title: string, start: string, duration_min: number, category_id: string, recurrence: BlockRow["recurrence"]): BlockRow => ({
  id, title, start_local: start, duration_min, category_id, recurrence, note: null, remind: false, timezone: "Europe/Warsaw", user_id: "u1", created_at: null, updated_at: null,
});
export const schedule = (): Schedule => ({
  blocks: [
    ...WEEK.map(([byWeekday, h, min, title, category], i) => block(`b${i + 1}`, title, `2026-09-01T${h}:00`, min, category, { freq: "custom", byWeekday })),
    // A one-off block on the days of the new trip to Copenhagen
    block("b-raz", "Wizyta u dentysty", "2027-04-24T15:30:00", 60, "home", null),
  ],
  exceptions: [],
  colors: { study: "#2f5fd0", projects: "#7c3aed", sport: "#c2410c", home: "#b7860b" },
  templates: [["plecy", 1, "17:00"], ["nogi", 3, "18:30"], ["klatka", 5, "17:00"]].map(([name, weekday, h]) => ({
    id: `t-${name}`, name: `Siłownia — ${name}`, weekdays: [Number(weekday)], planSince: "2026-09-01", startMin: minutesOf(String(h)), durationMin: 75,
  })),
  skips: [],
  settled: [],
  trained: [],
});

export const travelBase = (over: Partial<TravelBase> = {}): TravelBase => ({
  today: TODAY, nowMin: minutesOf("16:20"), timezone: "Europe/Warsaw", currency: "zł", clock: "24", weekStart: "mon", defaultAccountId: CARD, schedule: schedule(),
  accounts: [{ id: CARD, name: "Karta", kind: "card" }, { id: "acc-osob", name: "Konto osobiste", kind: "own" }, { id: SAVINGS, name: "Oszczędności", kind: "savings" }],
  ...over,
});
// trips: [] gives an empty account, [gdansk()] only past trips
export const travelData = (trips: TripData[] = [lisbon(), tatras(), gdansk()], over: Partial<TravelBase> = {}): TravelData => {
  const base = travelBase(over);
  return { ...base, home: HOME, trips: trips.map((t) => tripSummary(t, base.today)), lastKeep: ["Czytanie"] };
};
export const tripPage = (data: TripData = lisbon(), over: Partial<TravelBase> = {}): TripPage => ({ ...travelBase(over), data });
