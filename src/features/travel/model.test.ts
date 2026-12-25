import { describe, expect, it } from "vitest";

import { cityCode } from "./airports";
import {
  awayTimezone, blockEnd, bookingMoney, bookingsOutside, calendarCount, dayPoints, dayRoute, emptyDays, flightLegs, hasMap, kmText, legText, lostPoints, mapMarks, missingRoutes, nearestTrip, nextPayments, parseDay, parseTime, placeKey, pointNumbers, rangeLong,
  rangeText, skipPreview, stayRows, todayTrip, tripBudget, tripCard, tripEvents, tripHome, tripMode, tripSkips, tripSummary, tzShift, whenText, withStays, type PayForm, type TripBooking, type TripData, type TripPayment,
} from "./model";
import { itemNote, TEMPLATES, templateItems } from "./packing";
import { gdansk, copenhagen, lisbon, newYork, schedule, tatras, TODAY, travelBase, travelData } from "./test-data";

const WAW = "Europe/Warsaw";
const ctx = travelBase();
const h = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toCents = (n: number) => n * 100;
const instant = (iso: string) => new Date(iso);

it("a typed date: without a year the trip term decides, also across the new year", () => {
  const newYear = { start: "2026-12-30", end: "2027-01-02" };
  expect(["30.12", "1.1", "01.01.2028", " ", "31.02", "1.1.27", "jutro"].map((t) => parseDay(t, newYear))).toEqual(["2026-12-30", "2027-01-01", "2028-01-01", null, undefined, undefined, undefined]);
  expect([parseDay("12.02"), parseDay("12.02.2027"), parseDay("12.02.0027")]).toEqual([undefined, "2027-02-12", undefined]);
});

describe("trip", () => {
  it("countdown, distance and means of transport", () => {
    const [l, t, gd] = travelData().trips;
    expect([whenText(l.trip, TODAY), whenText(l.trip, "2027-02-16"), whenText(l.trip, "2027-02-17")]).toEqual(["za 87 dni", "trwa", "minione"]);
    expect([l.code, l.mode, l.nights, l.packed]).toEqual(["LIS", "lot", 4, 3]);
    expect([t.code, t.mode, t.state, gd.state]).toEqual(["TAT", "pociąg / auto", "soon", "past"]);
    expect(nearestTrip([gd, t, l], TODAY)?.trip.id).toBe("lis");
    expect(Math.round(l.km ?? 0)).toBeGreaterThan(2700);
    // Without a flight booking the distance decides, and without a place on the map we guess nothing
    expect(tripMode(copenhagen().trip, [])).toBe("lot");
    expect(tripMode({ route: "", at: null }, [])).toBe("pociąg / auto");
    expect(tripSummary({ ...lisbon(), trip: { ...lisbon().trip, at: null } }, TODAY).km).toBeNull();
  });

  it("start city and codes", () => {
    expect(tripHome({ route: "KRK → LIS" }).city).toBe("Kraków");
    expect(tripHome({ route: "gdzieś" }).city).toBe("Warszawa");
    expect(["kopenhaga", "Lisbon", "łódź", "Zakopane", "?"].map(cityCode)).toEqual(["CPH", "LIS", "LCJ", "ZAK", "CEL"]);
  });

  it("texts of dates, times and kilometres", () => {
    expect(rangeText("2027-02-12", "2027-02-16", true)).toBe("12–16.02.2027");
    expect(rangeText("2027-04-30", "2027-05-02")).toBe("30.04–02.05");
    expect(rangeLong("2026-12-30", "2027-01-02")).toBe("30 grudnia – 2 stycznia 2027");
    expect([rangeText("2027-02-09", "2027-02-09"), rangeText("2027-02-09", "2027-02-09", true), rangeLong("2027-02-09", "2027-02-09")]).toEqual(["09.02", "09.02.2027", "9 lutego 2027"]);
    expect(["930", "9:30", "9", "", "24:00", "9:7"].map(parseTime)).toEqual([570, 570, 540, null, undefined, undefined]);
    expect([0.84, 9.96, 2757.3].map(kmText)).toEqual(["0,8 km", "10 km", "2\u00a0757 km"]);
  });

  it("shortening a trip keeps points on their days", () => {
    expect(lostPoints(lisbon().points, 2).map((p) => p.title)).toEqual(["Wymeldowanie"]);
  });

  it("bookings outside the new term: the return date counts too, and no date means no warning", () => {
    const { bookings } = lisbon();
    const kindsOutside = (start: string, end: string) => bookingsOutside(bookings, { start, end }).map((b) => b.kind);
    expect(kindsOutside("2027-02-12", "2027-02-16")).toEqual([]);
    expect(kindsOutside("2027-02-12", "2027-02-15")).toEqual(["flight"]);
    expect(bookingsOutside(bookings, { start: "2027-03-01", end: "2027-03-05" })).toEqual(bookings.filter((b) => b.date));
  });

  it("templates have as many items as the list shows", () => {
    expect((["city", "mountain", "beach"] as const).map((t) => [templateItems(t).length, Object.keys(TEMPLATES[t].groups).length])).toEqual([[9, 3], [12, 4], [10, 3]]);
    expect([itemNote("Adapter", "Portugalia"), itemNote("Adapter", "Wielka Brytania"), itemNote("Sweter", "Portugalia")]).toEqual(["niepotrzebny", "", ""]);
  });
});

describe("money", () => {
  it("Lisbon: 2,973 of 3,000 PLN, 820 PLN due", () => {
    expect(tripBudget(lisbon())).toEqual({ bookings: toCents(2500), plan: toCents(384), other: toCents(89), total: toCents(2973), left: toCents(27), paidBookings: toCents(1680), paid: toCents(1769), due: toCents(820) });
  });

  it("the number of people changes the cost and the rest", () => {
    const d = lisbon();
    d.trip.people = 3;
    expect([tripBudget(d).bookings, tripBudget(d).due]).toEqual([toCents(3290), toCents(1610)]);
  });

  const b = { ...lisbon().bookings[1], price: toCents(100) };
  const payment = (id: string, amount: number, date = "2026-11-14"): TripPayment => ({ id, bookingId: b.id, amount, date, accountId: "a", description: "", createdAt: `${date}T10:00:00Z` });

  it("a refund lowers the cost, an overpayment does not", () => {
    expect(bookingMoney(b, 2, [payment("1", toCents(100)), payment("2", -toCents(30))])).toMatchObject({ cost: toCents(70), left: 0, net: toCents(70), over: 0 });
    // The price fell from 150 to 100: 50 overpaid, refunding it does not change the cost of 100
    expect(bookingMoney(b, 2, [payment("1", toCents(150))])).toMatchObject({ cost: toCents(100), left: 0, over: toCents(50) });
    expect(bookingMoney(b, 2, [payment("1", toCents(150)), payment("2", -toCents(50))])).toMatchObject({ cost: toCents(100), left: 0, over: 0 });
  });

  it("an edit keeps the payments and adds only the rest", () => {
    const pay: PayForm = { mode: "paid", date: TODAY, accountId: "k", deposit: 0 };
    const run = (old: TripPayment[], gross: number, p: Partial<PayForm>) => nextPayments({ id: "b", title: "Casa Alfama · 4 noce" }, old, gross, { ...pay, ...p }, () => "n", "teraz");
    const previous = payment("1", toCents(300));
    expect(run([], toCents(920), {})).toMatchObject([{ amount: toCents(920), description: "Casa Alfama · 4 noce", accountId: "k" }]);
    expect(run([previous], toCents(920), {})).toMatchObject([previous, { id: "n", amount: toCents(620), description: "Casa Alfama, reszta" }]);
    expect(run([], toCents(920), { mode: "deposit", deposit: toCents(300) })).toMatchObject([{ amount: toCents(300), description: "Casa Alfama, zaliczka" }]);
    expect(run([previous], toCents(920), { mode: "deposit", deposit: toCents(200) })).toMatchObject([{ id: "1", amount: toCents(200) }]);
    expect(run([previous], toCents(920), { mode: "deposit", deposit: toCents(400) }).map((p) => p.amount)).toEqual([toCents(300), toCents(100)]);
    // A price below the payments: they stay, also at price zero
    expect(run([previous], toCents(200), {})).toEqual([previous]);
    expect(run([previous], 0, {})).toEqual([previous]);
    expect(run([previous], toCents(920), { mode: "due" })).toEqual([]);
    // A deposit below the refunds does not give a negative sum, also with several payments
    const refund = payment("z", -toCents(200));
    expect(run([previous, refund], toCents(920), { mode: "deposit", deposit: toCents(100) }).map((p) => p.amount)).toEqual([toCents(200), -toCents(200)]);
    expect(run([previous, payment("2", toCents(50)), refund], toCents(920), { mode: "deposit", deposit: toCents(100) }).map((p) => p.amount)).toEqual([-toCents(200), toCents(200)]);
  });
});

describe("flights and local time", () => {
  it("legs from the booking title, landing at 00:35 the next day", () => {
    const [outbound, inbound] = flightLegs(lisbon(), WAW);
    expect(outbound).toMatchObject({ title: "Lot WAW → LIS", number: "TP1245", back: false, endDate: "2027-02-12", durationMin: h("04:45"), from: { city: "Warszawa" }, to: { city: "Lizbona" } });
    expect(inbound).toMatchObject({ title: "Lot LIS → WAW", number: "TP1246", back: true, date: "2027-02-16", endDate: "2027-02-17", endMin: h("00:35"), durationMin: h("03:55") });
  });

  it("without codes in the title the direction comes from the order and the date", () => {
    const d = lisbon();
    d.bookings[0].title = "TAP";
    expect(flightLegs(d, WAW).map((l) => [l.title, l.back])).toEqual([["TAP", false], ["TAP · powrót", true]]);
    d.bookings[0] = { ...d.bookings[0], date: "2027-02-16", startMin: h("19:40"), endMin: null, date2: null, start2: null, end2: null };
    expect(flightLegs(d, WAW)).toMatchObject([{ back: true, endMin: null, durationMin: null, to: { city: "Warszawa" } }]);
  });

  it("a start from another city than in the route field has the profile timezone, and the second leg returns home", () => {
    const d = lisbon();
    d.bookings[0].title = "Lot KRK ⇄ LIS";
    expect(flightLegs(d, WAW)).toMatchObject([
      { back: false, from: { city: "Kraków", timezone: WAW }, to: { timezone: "Europe/Lisbon" }, durationMin: h("04:45") },
      { back: true, from: { timezone: "Europe/Lisbon" }, to: { city: "Kraków", timezone: WAW }, durationMin: h("03:55") },
    ]);
    expect(awayTimezone(d, instant("2027-02-16T21:30:00Z"), WAW)).toBe(WAW);
    // A separate return flight to another Polish city
    d.bookings[0] = { ...d.bookings[0], title: "Lot LIS → GDN", date: "2027-02-16", date2: null };
    expect(flightLegs(d, WAW)).toMatchObject([{ back: true, to: { timezone: WAW } }]);
    // The second leg returns also to a city we do not know
    d.bookings[0] = { ...d.bookings[0], title: "Lot VIE ⇄ LIS", date: "2027-02-12", date2: "2027-02-16" };
    expect(flightLegs(d, WAW).map((l) => l.back)).toEqual([false, true]);
    // "Kraków" as the destination is not home
    Object.assign(d.trip, { title: "Kraków", route: "WAW → KRK" });
    d.bookings[0].title = "Lot WAW ⇄ KRK";
    expect(flightLegs(d, WAW).map((l) => l.back)).toEqual([false, true]);
  });

  it("the timezone shift on the day of the trip", () => {
    const { trip } = lisbon();
    expect(tzShift(trip, WAW)).toBe("−1 h");
    expect(tzShift({ ...trip, tz: "Asia/Kolkata" }, WAW)).toBe("+4:30 h");
    // New York changes the clock two weeks earlier than Europe
    expect([tzShift({ tz: "America/New_York", start: "2027-03-01" }, WAW), tzShift({ tz: "America/New_York", start: "2027-03-20" }, WAW)]).toEqual(["−6 h", "−5 h"]);
    expect([tzShift({ ...trip, tz: WAW }, WAW), tzShift({ ...trip, tz: null }, WAW)]).toEqual(["", ""]);
  });

  it("the today screen switches to destination time from the landing to the departure", () => {
    const d = lisbon();
    const timezoneAt = (iso: string) => awayTimezone(d, instant(iso), WAW);
    expect(["2027-02-12T10:19:00Z", "2027-02-12T10:20:00Z", "2027-02-16T19:39:00Z", "2027-02-16T19:40:00Z"].map(timezoneAt)).toEqual([WAW, "Europe/Lisbon", "Europe/Lisbon", WAW]);
    d.bookings = [];
    expect(["2027-02-11T23:59:00Z", "2027-02-12T00:00:00Z", "2027-02-16T23:59:00Z", "2027-02-17T00:00:00Z"].map(timezoneAt)).toEqual([WAW, "Europe/Lisbon", "Europe/Lisbon", WAW]);
    d.trip.tz = null;
    expect(timezoneAt("2027-02-14T12:00:00Z")).toBe(WAW);
  });
});

describe("day plan and map", () => {
  it("end of a block: an hour or the next point, at least 15 minutes, until midnight", () => {
    expect(blockEnd(h("09:00"), h("11:30"), [h("09:30")])).toBe(h("11:30"));
    expect(blockEnd(h("09:00"), null, [h("09:00"), h("09:10"), h("09:40"), null])).toBe(h("09:40"));
    expect(blockEnd(h("09:00"), null)).toBe(h("10:00"));
    expect(blockEnd(h("23:30"), null)).toBe(1440);
  });

  it("flights are rows of the plan, and points without a time are last", () => {
    const d = lisbon();
    d.points.push({ ...d.points[0], id: "bez", title: "Bez godziny", startMin: null, createdAt: "2026-01-01T00:00:00Z" });
    expect(dayPoints(d, 1, WAW).map((r) => r.title)).toEqual(["Lot WAW → LIS", "Przylot, transfer metrem do Baixa", "Zameldowanie, spacer po Alfamie", "Kolacja: Time Out Market", "Bez godziny"]);
    expect(dayPoints(d, 5, WAW).map((r) => r.title)).toEqual(["Wymeldowanie", "Lot LIS → WAW"]);
    expect(emptyDays(d, WAW)).toEqual([{ day: 4, date: "2027-02-15" }]);
  });

  it("the same place has one number, the stay has none", () => {
    const d = lisbon();
    expect([...pointNumbers(d, 1).values()]).toEqual([1, 2]);
    expect([...pointNumbers(d, 3).values()]).toEqual([1, 2, 1]);
  });

  it("points in the same place share a key, one without an address has its own", () => {
    const { trip, points } = lisbon();
    const placeKeys = points.map((p) => placeKey(trip, p));
    expect([placeKeys[1], placeKeys[9]]).toEqual(["bed", "bed"]);
    expect(placeKeys[6]).toBe(placeKeys[8]);
    expect(placeKey(trip, { ...points[0], at: { ...trip.stayAt! } })).toBe("bed");
    expect(placeKey(trip, { ...points[0], at: null })).toBe("lis-p1");
  });

  it("the route starts at the stay from day 2 and skips points without a place", () => {
    const d = lisbon();
    expect(dayRoute(d, 1).legs[0].from).toEqual({ lat: 38.7742, lon: -9.1342 });
    expect(dayRoute(d, 2).legs.map((l) => [l.from === d.trip.stayAt, l.travel])).toEqual([[true, "car"], [false, "walk"], [false, "car"]]);
    const km = dayRoute(d, 2).km;
    d.points.push({ ...d.points[4], id: "x", at: null, startMin: h("21:00"), endMin: null });
    expect(dayRoute(d, 2).km).toBe(km);
    expect(dayRoute(d, 4)).toEqual({ legs: [], km: 0 });
  });

  it("a chosen travel mode and a fetched route count until the place or the mode changes", () => {
    const d = lisbon();
    const before = dayRoute(d, 2).legs[1];
    const p = d.points.find((x) => x.id === before.pointId)!;
    // "_p~iF~ps|U_ulLnnqC" is the example from the format description: (38.5, -120.2), (40.7, -120.95)
    p.route = { key: before.key, km: 0.4, min: 5, line: "_p~iF~ps|U_ulLnnqC" };
    const leg = dayRoute(d, 2).legs[1];
    expect(leg).toMatchObject({ travel: "walk", km: 0.4, min: 5, line: [[-120.2, 38.5], [-120.95, 40.7]] });
    expect(legText(leg).replace(/\s/g, " ")).toBe("Pieszo 5 min · 0,4 km");
    expect(missingRoutes(d)).not.toContainEqual(expect.objectContaining({ pointId: p.id }));
    p.travel = "car";
    expect(dayRoute(d, 2).legs[1]).toMatchObject({ travel: "car", min: null, line: null });
    expect(missingRoutes(d)).toContainEqual(expect.objectContaining({ pointId: p.id }));
    // A straight line has nothing to fetch
    p.travel = "straight";
    expect(missingRoutes(d)).not.toContainEqual(expect.objectContaining({ pointId: p.id }));
  });

  it("a point without an address stands at the stay, and without a stay it is not on the map", () => {
    const d = lisbon();
    d.points = [{ ...d.points[4], at: null, place: "" }];
    expect(mapMarks(d, [1, 2, 3])).toMatchObject([{ noAddress: true, number: 1, title: "Pastéis de Belém" }]);
    d.trip.stayAt = null;
    expect([mapMarks(d, [2]), hasMap(d)]).toEqual([[], false]);
    expect(mapMarks(lisbon(), [1, 2, 3, 4, 5])).toHaveLength(7);
  });
});

describe("calendar", () => {
  it("Lisbon has 5 blocks, a bar and two reminders", () => {
    const d = lisbon();
    expect(calendarCount(d, ctx)).toBe(5);
    const result = tripEvents(d, "2026-01-01", "2027-12-31", ctx);
    expect(result.filter((e) => e.kind === "bar")).toMatchObject([{ date: "2027-02-12", endDate: "2027-02-16" }]);
    expect(result.filter((e) => e.kind === "due").map((e) => [e.date, e.title])).toEqual([["2026-12-09", "Zapłać: Lisboa Card 72 h, 200\u00a0zł"], ["2027-02-11", "Zapłać: Casa Alfama, 620\u00a0zł"]]);
    expect(result.find((e) => e.pointId === "lis-p2")).toMatchObject({ time: "15:00–16:00", guessedEnd: true, rows: [{ k: "Miejsce", v: "Casa Alfama" }, { k: "Koszt", v: "w rezerwacji" }] });
    expect(result.find((e) => e.leg === 1)?.rows).toEqual([{ k: "Wylot", v: "06:35, Warszawa" }, { k: "Lądowanie", v: "10:20, Lizbona" }, { k: "Czas lotu", v: "4 h 45 min" }, { k: "Kod", v: "QX7R2M" }]);
    d.trip.inCalendar = false;
    expect(tripEvents(d, "2026-01-01", "2027-12-31", ctx)).toEqual([]);
  });

  it("a flight over midnight at the turn of a week and a month: each part in its range, one block together", () => {
    const d = lisbon();
    // Sunday 28.02 → Monday 1.03
    Object.assign(d.trip, { start: "2027-02-24", end: "2027-02-28" });
    Object.assign(d.bookings[0], { date: "2027-02-24", date2: "2027-02-28" });
    const secondLegs = (from: string, to: string) => tripEvents(d, from, to, ctx).filter((e) => e.leg === 2).map((e) => [e.part, e.date, e.startMin, e.endMin, e.time]);
    expect(secondLegs("2027-02-22", "2027-02-28")).toEqual([["first", "2027-02-28", h("19:40"), 1440, "19:40–00:35"]]);
    expect(secondLegs("2027-03-01", "2027-03-07")).toEqual([["second", "2027-03-01", 0, 35, "do 00:35"]]);
    expect(calendarCount(d, ctx)).toBe(5);
    d.bookings[0].end2 = 0;
    expect(secondLegs("2027-02-22", "2027-03-07")).toEqual([[undefined, "2027-02-28", h("19:40"), 1440, "19:40–00:00"]]);
  });
});

describe("regular activities", () => {
  const skipQuery = { from: "2027-02-12", to: "2027-02-16", today: TODAY, keep: ["  czytanie "] };

  it("skips series and workouts except the kept ones", () => {
    const result = skipPreview(schedule(), skipQuery);
    expect(result.text).toBe("zostaje Czytanie · pomijamy 15 stałych bloków");
    expect(result.names[0]).toEqual({ name: "Czytanie", color: "#b7860b", when: "nd 20:00, wt 21:30", kept: true, todo: 0 });
    expect(result.items.some((i) => i.key === "t:t-klatka:2027-02-12")).toBe(true);
  });

  it("mentions unfinished tasks in the skipped blocks", () => {
    // "Zakupy" on Saturday (b18) is skipped, "Czytanie" on Sunday (b21) stays
    const s = { ...schedule(), todo: { "b18:2027-02-13": 2, "b21:2027-02-14": 1, "b18:2027-02-20": 5 } };
    const result = skipPreview(s, skipQuery);
    expect(result.text).toBe("zostaje Czytanie · pomijamy 15 stałych bloków, w tym 2 zadania do zrobienia");
    expect(result.names.filter((n) => n.todo).map((n) => [n.name, n.todo])).toEqual([["Czytanie", 1], ["Zakupy", 2]]);
    expect(skipPreview(s, { ...skipQuery, keep: ["Czytanie", "Zakupy"] }).text).not.toContain("zada");
  });

  it("the day of departure and of return by the flight times", () => {
    const skipsWith = (patch: Partial<TripBooking>) => {
      const d = lisbon();
      Object.assign(d.bookings[0], { startMin: h("17:00"), endMin: h("20:00"), start2: h("10:00"), end2: h("16:00"), ...patch });
      return skipPreview(schedule(), { ...skipQuery, keep: [], bookings: d.bookings }).items;
    };
    // Friday: Framer 13–15 ends 2 h before the departure at 17:00, the gym at 17:00 is out
    expect(skipsWith({}).filter((i) => i.date === "2027-02-12").map((i) => i.title)).toEqual(["Siłownia — klatka"]);
    expect(skipsWith({ startMin: h("16:59") }).filter((i) => i.date === "2027-02-12")).toHaveLength(2);
    // Tuesday: after the landing at 16:00 the 16:00 run, study and reading stay
    expect(skipsWith({}).filter((i) => i.date === "2027-02-16").map((i) => i.title)).toEqual(["Poranna rutyna", "rhytm — kod", "Wykład — Systemy operacyjne"]);
    expect(skipsWith({ end2: h("00:35") }).filter((i) => i.date === "2027-02-16")).toHaveLength(6);
    expect(skipsWith({ end2: null }).filter((i) => i.date === "2027-02-16")).toHaveLength(6);
  });

  it("leaves past, changed, cancelled, settled and restored ones alone", () => {
    const s = schedule();
    const exception = { user_id: "u1", new_duration_min: null, new_title: null, new_start_local: null };
    s.exceptions = [
      { ...exception, block_id: "b16", occurrence_date: "2027-02-12", kind: "cancelled", trip_id: null },
      { ...exception, block_id: "b17", occurrence_date: "2027-02-13", kind: "modified", new_start_local: "2027-02-13T10:00:00", trip_id: null },
      { ...exception, block_id: "b18", occurrence_date: "2027-02-13", kind: "cancelled", trip_id: "lis" },
    ];
    s.settled = ["b19:2027-02-13"];
    s.trained = ["t-klatka:2027-02-12"];
    s.skips = [{ templateId: "t-plecy", date: "2027-02-15", tripId: null }];
    const result = skipPreview(s, { ...skipQuery, tripId: "lis", restored: ["b:b20:2027-02-14"] }).items.map((i) => i.title);
    for (const name of ["Framer — strona klienta", "Długi bieg 15 km", "rhytm — landing", "Siłownia — klatka", "Siłownia — plecy", "Planowanie tygodnia"]) expect(result).not.toContain(name);
    // A cancellation made by this trip is still on the list of skipped ones
    expect(result).toContain("Zakupy");
    expect(tripSkips(s, "lis")).toMatchObject([{ key: "b:b18:2027-02-13", title: "Zakupy", startMin: h("12:00") }]);
    expect(skipPreview(schedule(), { ...skipQuery, today: "2027-02-16" }).items.every((i) => i.date === "2027-02-16")).toBe(true);
    expect(skipPreview(schedule(), { ...skipQuery, today: "2027-03-01" }).items).toEqual([]);
  });

  it("asks about a one-off block separately", () => {
    const result = skipPreview(schedule(), { from: "2027-04-23", to: "2027-04-26", today: TODAY, keep: [] });
    expect(result.oneOff).toEqual([{ id: "b-raz", date: "2027-04-24", startMin: h("15:30"), title: "Wizyta u dentysty" }]);
    expect(result.items.some((i) => i.title === "Wizyta u dentysty")).toBe(false);
  });
});

describe("today card", () => {
  const cardAt = (iso: string, d: TripData = lisbon()) => {
    const t = todayTrip([d], instant(iso), WAW);
    return t && { ...tripCard(t, WAW), today: t.today, nowMin: t.nowMin, away: t.away };
  };

  it("from 7 days before to the last day, an ongoing trip before the nearest one", () => {
    expect(cardAt("2027-02-04T12:00:00Z")).toBeNull();
    expect(cardAt("2027-02-05T12:00:00Z")).toMatchObject({ phase: "soon", daysTo: 7, day: null });
    expect(cardAt("2027-02-16T22:00:00Z")).toMatchObject({ phase: "on", day: 5, next: null, away: false });
    // In Warsaw it is already 17.02
    expect(cardAt("2027-02-16T23:30:00Z")).toBeNull();
    const t = tatras();
    Object.assign(t.trip, { start: "2027-02-13", end: "2027-02-14" });
    expect(todayTrip([t, lisbon()], instant("2027-02-12T12:00:00Z"), WAW)?.data.trip.id).toBe("lis");
    expect(todayTrip([gdansk()], instant("2026-11-17T12:00:00Z"), WAW)).toBeNull();
  });

  it("before the trip: payments, packing and days without a plan", () => {
    const d = lisbon();
    d.bookings.pop();
    expect(cardAt("2027-02-09T12:00:00Z", d)?.todo).toMatchObject([
      { kind: "pay", booking: { id: "lis-casa" }, left: toCents(620) },
      { kind: "pack", left: 6, done: 3, all: 9 },
      { kind: "days", days: [{ day: 4, date: "2027-02-15" }] },
    ]);
  });

  it("in the morning of the departure: the flight as the next point and what is missing", () => {
    const card = cardAt("2027-02-12T04:10:00Z");
    expect(card).toMatchObject({ phase: "fly", day: 1, days: 5, nowMin: h("05:10"), next: { title: "Lot WAW → LIS" } });
    expect(card?.todo.map((t) => t.kind)).toEqual(["pay", "pay", ...Array(6).fill("item")]);
    expect(cardAt("2027-02-12T08:00:00Z")).toMatchObject({ phase: "on", todo: [], next: { title: "Przylot, transfer metrem do Baixa" } });
  });

  it("before the landing destination points count in destination time, and a point before the departure in home time", () => {
    const d = newYork();
    // 15:00 in Warsaw is 09:00 in New York
    expect(cardAt("2027-02-12T14:00:00Z", d)).toMatchObject({ away: false, nowMin: h("15:00"), next: { title: "Meldunek" }, nextIn: 330, spentToday: toCents(5) });
    expect(cardAt("2027-02-12T14:00:00Z", d)?.rows.map((r) => r.past)).toEqual([true, true, false, false]);
    expect(cardAt("2027-02-12T06:30:00Z", d)).toMatchObject({ phase: "fly", next: { title: "Taksówka na lotnisko" }, nextIn: 30 });
    // 14:40 in New York, after the landing
    expect(cardAt("2027-02-12T19:40:00Z", d)).toMatchObject({ away: true, next: { title: "Broadway" }, nextIn: 80, spentToday: toCents(45) });
  });

  it("during the trip: destination time and expenses", () => {
    expect(cardAt("2027-02-14T11:20:00Z")).toMatchObject({ phase: "on", day: 3, nowMin: h("11:20"), away: true, next: { title: "Pałac Pena" }, spentToday: toCents(18), money: { total: toCents(2973) } });
  });
});

it("tripSkips reads only the days that the trip skips", () => {
  const s = schedule();
  const block = { ...s.blocks[0], id: "every-day", start_local: "2026-01-01T08:00:00", recurrence: { freq: "daily" } };
  const skipped = (occurrence_date: string) => ({ ...s.exceptions[0], block_id: "every-day", occurrence_date, kind: "cancelled", new_start_local: null, trip_id: "t1" });
  const found = tripSkips({ ...s, blocks: [block], exceptions: [skipped("2026-12-01"), skipped("9999-12-31")] } as never, "t1");
  expect(found.map((i) => i.date)).toEqual(["2026-12-01"]);
});

it("shows the check-in and the check-out of a long stay in the calendar", () => {
  const data = lisbon();
  data.bookings = data.bookings.map((one) => (one.kind === "stay" ? { ...one, inCalendar: true, date: "2027-02-12", startMin: 900, date2: "2027-02-16", end2: 660 } : one));
  const own = tripEvents(data, "2027-02-01", "2027-02-28", travelBase()).filter((event) => "bookingId" in event && event.bookingId === "lis-casa" && /meldowanie/.test(event.title));
  expect(own.map(({ date, title }) => [date, title])).toEqual([["2027-02-12", expect.stringMatching(/^Zameldowanie: /)], ["2027-02-16", expect.stringMatching(/^Wymeldowanie: /)]]);
});

describe("stay in the plan of the day", () => {
  const trip = () => ({ ...lisbon(), points: [] });
  const texts = (d: TripData) => [1, 2, 3, 4, 5].map((day) => stayRows(d, day).map((r) => `${r.out ? "out" : "in"} ${r.name}`));

  it("the only booking without dates covers the whole trip", () => {
    expect(texts(trip())).toEqual([["in Casa Alfama"], [], [], [], ["out Casa Alfama"]]);
    expect(stayRows(trip(), 1)[0]).toMatchObject({ isMain: true, startMin: null, booking: { id: "lis-casa" } });
  });
  it("the name from the trip is enough, without a booking", () => {
    const d = { ...trip(), bookings: [] };
    expect(texts(d)[0]).toEqual(["in Casa Alfama"]);
    expect(texts({ ...d, trip: { ...d.trip, stay: "", stayAddress: "" } }).flat()).toEqual([]);
  });
  it("own points for checking in and out are not doubled", () => {
    expect(texts(lisbon()).flat()).toEqual([]);
  });
  it("each of two stays has its own days and times, and only the one of the trip has its address", () => {
    const d = trip();
    const stay = d.bookings.find((b) => b.kind === "stay")!;
    d.bookings = [
      { ...stay, date: "2027-02-12", startMin: 900, date2: "2027-02-14", end2: 660 },
      { ...stay, id: "porto", title: "Hostel w Porto", date: "2027-02-14", startMin: 960, date2: "2027-02-16", end2: 600 },
    ];
    expect(texts(d)).toEqual([["in Casa Alfama"], [], ["out Casa Alfama", "in Hostel w Porto"], [], ["out Hostel w Porto"]]);
    expect(stayRows(d, 3).map((r) => [r.startMin, r.isMain])).toEqual([[660, true], [960, false]]);
  });
  it("a stay that starts later than the trip does not get a guessed last day", () => {
    const d = trip();
    d.bookings = [{ ...d.bookings.find((b) => b.kind === "stay")!, title: "Hostel w Porto", date: "2027-02-14" }];
    expect(texts(d)).toEqual([[], [], ["in Hostel w Porto"], [], []]);
    expect(stayRows(d, 3)[0].isMain).toBe(false);
  });
  it("without a time the check-out opens the day and the check-in ends it", () => {
    const d = trip();
    const keys = (day: number) => withStays(dayPoints(d, day, WAW), stayRows(d, day)).map((r) => r.key);
    expect(keys(1)).toEqual(["f:lis-lot:1", "s:lis-casa:in"]);
    expect(keys(5)).toEqual(["s:lis-casa:out", "f:lis-lot:2"]);
  });
});
