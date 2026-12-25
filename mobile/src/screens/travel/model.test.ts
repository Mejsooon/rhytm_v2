import { copenhagen, gdansk, lisbon, tatras, travelData } from "@/features/travel/test-data";
import type { PhoneTravel } from "@/features/phone/contract";

import { bookingDraft, budgetNote, cutPoints, newBooking, newTrip, readBooking, readPoint, newPoint, readTrip, skipsOf, tripDraft, withKind } from "./form-model";
import { allTrips, bookingView, budgetOf, calendarOf, dayPlan, liveOf, overview, plain, todoOf } from "./model";

const phone = (trips = [lisbon(), tatras(), gdansk()], today = "2026-11-17"): PhoneTravel => ({ ...travelData(trips, { today }), plan: "pro" });
const NOW = new Date("2026-11-17T15:20:00Z");
const clean = (text: string) => text.replace(/\s/g, " ");

it("sorts what is left to do by its date and marks what is late", () => {
  const data = phone();
  expect(overview(data, NOW)).toMatchObject({ live: null, year: 2027 });
  expect(todoOf(data.trips, data, false).map(({ title }) => title).slice(0, 3)).toEqual(["Zapłać: Lisboa Card 72 h", "Zaplanuj dzień 4", "Zapłać: Casa Alfama"]);
  const late = phone([lisbon()], "2027-02-13");
  expect(todoOf(late.trips, late, true)[0].isUrgent).toBe(true);
});

it("shows today of the trip in its own time zone", () => {
  // 00:30 in Warsaw on the 14th is still the 13th in Lisbon
  const live = liveOf(phone([lisbon()], "2027-02-14"), new Date("2027-02-13T23:30:00Z"));
  expect(live).toMatchObject({ day: 2, days: 5, today: "2027-02-13" });
  expect(liveOf(phone(), NOW)).toBeNull();
});

it("counts the budget with the plan of days", () => {
  const data = phone();
  const { value, parts, isOver } = budgetOf(data.trips.find(({ trip }) => trip.id === "lis")!, data);
  expect(clean(value)).toBe("27 zł");
  expect(isOver).toBe(false);
  expect(parts.map((part) => clean(part.value))).toEqual(["2 500 zł", "384 zł", "89 zł"]);
});

it("keeps the numbers of flights out of the details", () => {
  const data = phone();
  const trip = data.trips.find((one) => one.trip.id === "lis")!;
  const [flight] = trip.bookings;
  expect(bookingView(trip, flight, data).lead).toBe("Lot, Lizbona");
  const draft = bookingDraft(flight, trip, data);
  expect([draft.number, draft.number2, draft.details]).toEqual(["TP1245", "TP1246", ""]);
  // Saved without a change, it is the same booking
  expect(readBooking(draft, trip, data)).toMatchObject({ problem: "", input: { details: "TP1245 · TP1246", price: 69000, per: "person", start2: 1180, end2: 35 } });
});

it("lets an older stay without days be changed, but a new one needs them", () => {
  const data = phone();
  const trip = data.trips.find((one) => one.trip.id === "lis")!;
  const stay = trip.bookings.find(({ kind }) => kind === "stay")!;
  expect(readBooking(bookingDraft(stay, trip, data), trip, data).problem).toBe("");
  const added = { ...newBooking(trip, "n", data), ...withKind(newBooking(trip, "n", data), "stay", trip), title: "Hostel" };
  expect(readBooking({ ...added, date: null, date2: null }, trip, data).problem).toBe("Wybierz pierwszy dzień");
});

it("warns when a booking takes more than the budget has", () => {
  const data = phone();
  const trip = data.trips.find((one) => one.trip.id === "lis")!;
  const draft = { ...newBooking(trip, "n", data, "ticket"), title: "Oceanarium", priceText: "40", per: "person" as const };
  expect(clean(budgetNote(readBooking(draft, trip, data), trip, data.currency)!.text)).toBe("Razem 80 zł. Budżet przekroczony o 53 zł.");
});

it("asks before a shorter trip loses points of its plan", () => {
  const data = phone();
  const draft = { ...tripDraft(data.trips.find((one) => one.trip.id === "lis")!), end: "2027-02-15" };
  expect(cutPoints(draft)).toHaveLength(1);
  expect(readTrip(draft, data).problem).toBe("Potwierdź usunięcie 1 punktu");
  expect(readTrip({ ...draft, canDrop: true }, data)).toMatchObject({ problem: "", edited: { dropPoints: true, end: "2027-02-15" } });
});

it("offers to move a single block out of the days of a new trip", () => {
  const data = phone();
  const draft = { ...newTrip(data), title: "Kopenhaga", start: "2027-04-23", end: "2027-04-26", budgetText: "2500" };
  const [block] = skipsOf(draft, data)!.oneOff;
  expect(block.title).toBe("Wizyta u dentysty");
  const chosen = { ...draft, oneOff: { [block.id]: "move" as const } };
  expect(readTrip(chosen, data).input.oneOff).toEqual([{ id: block.id, action: "move" }]);
  expect(readTrip({ ...chosen, inCalendar: false }, data).input.oneOff).toEqual([]);
});

it("reads a point only with a name and hours in order", () => {
  const data = phone([copenhagen()]);
  const draft = newPoint(data.trips[0], 1, "p", data.timezone);
  expect(readPoint(draft).problem).toBe("Wpisz, co planujesz");
  expect(readPoint({ ...draft, title: "Tivoli", startMin: 600, endMin: 540 }).problem).toBe("Koniec jest przed początkiem");
  expect(readPoint({ ...draft, title: "Tivoli", startMin: null, endMin: 540, inCalendar: true })).toMatchObject({ problem: "", input: { endMin: null, inCalendar: false } });
});

it("puts flights and points of a day in order", () => {
  const data = phone();
  const trip = data.trips.find((one) => one.trip.id === "lis")!;
  const { items } = dayPlan(trip, 1, data, null);
  expect(items.map(({ time }) => time)).toEqual(["06:35", "10:20", "15:00", "20:00"]);
  expect(items[0].bookingId).toBe("lis-lot");
  expect(calendarOf(trip, data).count).toBe(5);
  expect(allTrips(data).months.filter(({ trips }) => trips.length).map(({ trips }) => plain(trips[0].trip.title))).toEqual(["Gdańsk", "Lizbona", "Tatry"]);
});
