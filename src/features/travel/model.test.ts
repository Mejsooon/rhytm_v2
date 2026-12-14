import { describe, expect, it } from "vitest";

import { cityCode } from "./airports";
import {
  awayTimezone, blockEnd, bookingMoney, bookingsOutside, calendarCount, dayPoints, dayRoute, emptyDays, flightLegs, hasMap, kmText, legText, lostPoints, mapMarks, missingRoutes, nearestTrip, nextPayments, parseDay, parseTime, placeKey, pointNumbers, rangeLong,
  rangeText, skipPreview, todayTrip, tripBudget, tripCard, tripEvents, tripHome, tripMode, tripSkips, tripSummary, tzShift, whenText, type PayForm, type TripBooking, type TripData, type TripPayment,
} from "./model";
import { itemNote, TEMPLATES, templateItems } from "./packing";
import { gdansk, kopenhaga, lizbona, nowyJork, schedule, tatry, TODAY, travelBase, travelData } from "./test-data";

const WAW = "Europe/Warsaw";
const ctx = travelBase();
const h = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const zl = (n: number) => n * 100;
const chwila = (iso: string) => new Date(iso);

it("data wpisana ręcznie: bez roku liczy się termin wyjazdu, także na przełomie roku", () => {
  const sylwester = { start: "2026-12-30", end: "2027-01-02" };
  expect(["30.12", "1.1", "01.01.2028", " ", "31.02", "1.1.27", "jutro"].map((t) => parseDay(t, sylwester))).toEqual(["2026-12-30", "2027-01-01", "2028-01-01", null, undefined, undefined, undefined]);
  expect([parseDay("12.02"), parseDay("12.02.2027"), parseDay("12.02.0027")]).toEqual([undefined, "2027-02-12", undefined]);
});

describe("wyjazd", () => {
  it("odliczanie, trasa i środek transportu", () => {
    const [l, t, gd] = travelData().trips;
    expect([whenText(l.trip, TODAY), whenText(l.trip, "2027-02-16"), whenText(l.trip, "2027-02-17")]).toEqual(["za 87 dni", "trwa", "minione"]);
    expect([l.code, l.mode, l.nights, l.packed]).toEqual(["LIS", "lot", 4, 3]);
    expect([t.code, t.mode, t.state, gd.state]).toEqual(["TAT", "pociąg / auto", "soon", "past"]);
    expect(nearestTrip([gd, t, l], TODAY)?.trip.id).toBe("lis");
    expect(Math.round(l.km ?? 0)).toBeGreaterThan(2700);
    // Bez rezerwacji lotu decyduje odległość, a bez miejsca na mapie nic nie zgadujemy
    expect(tripMode(kopenhaga().trip, [])).toBe("lot");
    expect(tripMode({ route: "", at: null }, [])).toBe("pociąg / auto");
    expect(tripSummary({ ...lizbona(), trip: { ...lizbona().trip, at: null } }, TODAY).km).toBeNull();
  });

  it("miasto startu i kody", () => {
    expect(tripHome({ route: "KRK → LIS" }).city).toBe("Kraków");
    expect(tripHome({ route: "gdzieś" }).city).toBe("Warszawa");
    expect(["kopenhaga", "Lisbon", "łódź", "Zakopane", "?"].map(cityCode)).toEqual(["CPH", "LIS", "LCJ", "ZAK", "CEL"]);
  });

  it("teksty dat, godzin i kilometrów", () => {
    expect(rangeText("2027-02-12", "2027-02-16", true)).toBe("12–16.02.2027");
    expect(rangeText("2027-04-30", "2027-05-02")).toBe("30.04–02.05");
    expect(rangeLong("2026-12-30", "2027-01-02")).toBe("30 grudnia – 2 stycznia 2027");
    // Wyjazd bez noclegu to jeden dzień
    expect([rangeText("2027-02-09", "2027-02-09"), rangeText("2027-02-09", "2027-02-09", true), rangeLong("2027-02-09", "2027-02-09")]).toEqual(["09.02", "09.02.2027", "9 lutego 2027"]);
    expect(["930", "9:30", "9", "", "24:00", "9:7"].map(parseTime)).toEqual([570, 570, 540, null, undefined, undefined]);
    expect([0.84, 9.96, 2757.3].map(kmText)).toEqual(["0,8 km", "10 km", "2\u00a0757 km"]);
  });

  it("skrócenie wyjazdu zostawia punkty w swoich dniach", () => {
    expect(lostPoints(lizbona().points, 2).map((p) => p.title)).toEqual(["Wymeldowanie"]);
  });

  it("rezerwacje poza nowym terminem: liczy się też data powrotu, a bez daty nic", () => {
    const { bookings } = lizbona();
    const poza = (start: string, end: string) => bookingsOutside(bookings, { start, end }).map((b) => b.kind);
    expect(poza("2027-02-12", "2027-02-16")).toEqual([]);
    expect(poza("2027-02-12", "2027-02-15")).toEqual(["flight"]);
    expect(bookingsOutside(bookings, { start: "2027-03-01", end: "2027-03-05" })).toEqual(bookings.filter((b) => b.date));
  });

  it("szablony mają tyle rzeczy, ile pokazuje lista", () => {
    expect((["city", "mountain", "beach"] as const).map((t) => [templateItems(t).length, Object.keys(TEMPLATES[t].groups).length])).toEqual([[9, 3], [12, 4], [10, 3]]);
    expect([itemNote("Adapter", "Portugalia"), itemNote("Adapter", "Wielka Brytania"), itemNote("Sweter", "Portugalia")]).toEqual(["niepotrzebny", "", ""]);
  });
});

describe("pieniądze", () => {
  it("Lizbona: 2 973 z 3 000 zł, 820 zł do opłacenia", () => {
    expect(tripBudget(lizbona())).toEqual({ bookings: zl(2500), plan: zl(384), other: zl(89), total: zl(2973), left: zl(27), paidBookings: zl(1680), paid: zl(1769), due: zl(820) });
  });

  it("liczba osób zmienia koszt i resztę", () => {
    const d = lizbona();
    d.trip.people = 3;
    expect([tripBudget(d).bookings, tripBudget(d).due]).toEqual([zl(3290), zl(1610)]);
  });

  const b = { ...lizbona().bookings[1], price: zl(100) };
  const wplata = (id: string, amount: number, date = "2026-11-14"): TripPayment => ({ id, bookingId: b.id, amount, date, accountId: "a", description: "", createdAt: `${date}T10:00:00Z` });

  it("zwrot obniża koszt, a nadpłata nie", () => {
    expect(bookingMoney(b, 2, [wplata("1", zl(100)), wplata("2", -zl(30))])).toMatchObject({ cost: zl(70), left: 0, net: zl(70), over: 0 });
    // Cena spadła ze 150 do 100: nadpłata 50, jej zwrot nie zmienia kosztu 100
    expect(bookingMoney(b, 2, [wplata("1", zl(150))])).toMatchObject({ cost: zl(100), left: 0, over: zl(50) });
    expect(bookingMoney(b, 2, [wplata("1", zl(150)), wplata("2", -zl(50))])).toMatchObject({ cost: zl(100), left: 0, over: 0 });
  });

  it("edycja zachowuje wpłaty i dopisuje tylko resztę", () => {
    const pay: PayForm = { mode: "paid", date: TODAY, accountId: "k", deposit: 0 };
    const licz = (old: TripPayment[], gross: number, p: Partial<PayForm>) => nextPayments({ id: "b", title: "Casa Alfama · 4 noce" }, old, gross, { ...pay, ...p }, () => "n", "teraz");
    const stara = wplata("1", zl(300));
    expect(licz([], zl(920), {})).toMatchObject([{ amount: zl(920), description: "Casa Alfama · 4 noce", accountId: "k" }]);
    expect(licz([stara], zl(920), {})).toMatchObject([stara, { id: "n", amount: zl(620), description: "Casa Alfama, reszta" }]);
    expect(licz([], zl(920), { mode: "deposit", deposit: zl(300) })).toMatchObject([{ amount: zl(300), description: "Casa Alfama, zaliczka" }]);
    expect(licz([stara], zl(920), { mode: "deposit", deposit: zl(200) })).toMatchObject([{ id: "1", amount: zl(200) }]);
    expect(licz([stara], zl(920), { mode: "deposit", deposit: zl(400) }).map((p) => p.amount)).toEqual([zl(300), zl(100)]);
    // Cena poniżej wpłat: wpłaty zostają, także przy cenie zero
    expect(licz([stara], zl(200), {})).toEqual([stara]);
    expect(licz([stara], 0, {})).toEqual([stara]);
    expect(licz([stara], zl(920), { mode: "due" })).toEqual([]);
    // Zaliczka poniżej zwrotów nie daje ujemnej sumy, także z kilku wpłat
    const zwrot = wplata("z", -zl(200));
    expect(licz([stara, zwrot], zl(920), { mode: "deposit", deposit: zl(100) }).map((p) => p.amount)).toEqual([zl(200), -zl(200)]);
    expect(licz([stara, wplata("2", zl(50)), zwrot], zl(920), { mode: "deposit", deposit: zl(100) }).map((p) => p.amount)).toEqual([-zl(200), zl(200)]);
  });
});

describe("loty i czas lokalny", () => {
  it("odcinki z nazwy rezerwacji, lądowanie 00:35 następnego dnia", () => {
    const [tam, powrot] = flightLegs(lizbona(), WAW);
    expect(tam).toMatchObject({ title: "Lot WAW → LIS", number: "TP1245", back: false, endDate: "2027-02-12", durationMin: h("04:45"), from: { city: "Warszawa" }, to: { city: "Lizbona" } });
    expect(powrot).toMatchObject({ title: "Lot LIS → WAW", number: "TP1246", back: true, date: "2027-02-16", endDate: "2027-02-17", endMin: h("00:35"), durationMin: h("03:55") });
  });

  it("bez kodów w nazwie kierunek wynika z kolejności i daty", () => {
    const d = lizbona();
    d.bookings[0].title = "TAP";
    expect(flightLegs(d, WAW).map((l) => [l.title, l.back])).toEqual([["TAP", false], ["TAP · powrót", true]]);
    d.bookings[0] = { ...d.bookings[0], date: "2027-02-16", startMin: h("19:40"), endMin: null, date2: null, start2: null, end2: null };
    expect(flightLegs(d, WAW)).toMatchObject([{ back: true, endMin: null, durationMin: null, to: { city: "Warszawa" } }]);
  });

  it("start z innego miasta niż w polu „Trasa” ma strefę profilu, a drugi odcinek wraca do domu", () => {
    const d = lizbona();
    d.bookings[0].title = "Lot KRK ⇄ LIS";
    expect(flightLegs(d, WAW)).toMatchObject([
      { back: false, from: { city: "Kraków", timezone: WAW }, to: { timezone: "Europe/Lisbon" }, durationMin: h("04:45") },
      { back: true, from: { timezone: "Europe/Lisbon" }, to: { city: "Kraków", timezone: WAW }, durationMin: h("03:55") },
    ]);
    expect(awayTimezone(d, chwila("2027-02-16T21:30:00Z"), WAW)).toBe(WAW);
    // Osobny lot powrotny do innego polskiego miasta
    d.bookings[0] = { ...d.bookings[0], title: "Lot LIS → GDN", date: "2027-02-16", date2: null };
    expect(flightLegs(d, WAW)).toMatchObject([{ back: true, to: { timezone: WAW } }]);
    // Drugi odcinek wraca także do miasta, którego nie znamy
    d.bookings[0] = { ...d.bookings[0], title: "Lot VIE ⇄ LIS", date: "2027-02-12", date2: "2027-02-16" };
    expect(flightLegs(d, WAW).map((l) => l.back)).toEqual([false, true]);
    // Kraków jako cel to nie dom
    Object.assign(d.trip, { title: "Kraków", route: "WAW → KRK" });
    d.bookings[0].title = "Lot WAW ⇄ KRK";
    expect(flightLegs(d, WAW).map((l) => l.back)).toEqual([false, true]);
  });

  it("różnica strefy na dzień wyjazdu", () => {
    const { trip } = lizbona();
    expect(tzShift(trip, WAW)).toBe("−1 h");
    expect(tzShift({ ...trip, tz: "Asia/Kolkata" }, WAW)).toBe("+4:30 h");
    // Nowy Jork zmienia czas dwa tygodnie wcześniej niż Europa
    expect([tzShift({ tz: "America/New_York", start: "2027-03-01" }, WAW), tzShift({ tz: "America/New_York", start: "2027-03-20" }, WAW)]).toEqual(["−6 h", "−5 h"]);
    expect([tzShift({ ...trip, tz: WAW }, WAW), tzShift({ ...trip, tz: null }, WAW)]).toEqual(["", ""]);
  });

  it("Dziś przechodzi na czas celu od lądowania do wylotu", () => {
    const d = lizbona();
    const strefa = (iso: string) => awayTimezone(d, chwila(iso), WAW);
    expect(["2027-02-12T10:19:00Z", "2027-02-12T10:20:00Z", "2027-02-16T19:39:00Z", "2027-02-16T19:40:00Z"].map(strefa)).toEqual([WAW, "Europe/Lisbon", "Europe/Lisbon", WAW]);
    d.bookings = [];
    expect(["2027-02-11T23:59:00Z", "2027-02-12T00:00:00Z", "2027-02-16T23:59:00Z", "2027-02-17T00:00:00Z"].map(strefa)).toEqual([WAW, "Europe/Lisbon", "Europe/Lisbon", WAW]);
    d.trip.tz = null;
    expect(strefa("2027-02-14T12:00:00Z")).toBe(WAW);
  });
});

describe("plan dni i mapa", () => {
  it("koniec bloku: godzina albo następny punkt, najkrócej 15 minut, do północy", () => {
    expect(blockEnd(h("09:00"), h("11:30"), [h("09:30")])).toBe(h("11:30"));
    expect(blockEnd(h("09:00"), null, [h("09:00"), h("09:10"), h("09:40"), null])).toBe(h("09:40"));
    expect(blockEnd(h("09:00"), null)).toBe(h("10:00"));
    expect(blockEnd(h("23:30"), null)).toBe(1440);
  });

  it("loty są wierszami planu, a punkty bez godziny stoją na końcu", () => {
    const d = lizbona();
    d.points.push({ ...d.points[0], id: "bez", title: "Bez godziny", startMin: null, createdAt: "2026-01-01T00:00:00Z" });
    expect(dayPoints(d, 1, WAW).map((r) => r.title)).toEqual(["Lot WAW → LIS", "Przylot, transfer metrem do Baixa", "Zameldowanie, spacer po Alfamie", "Kolacja: Time Out Market", "Bez godziny"]);
    expect(dayPoints(d, 5, WAW).map((r) => r.title)).toEqual(["Wymeldowanie", "Lot LIS → WAW"]);
    expect(emptyDays(d, WAW)).toEqual([{ day: 4, date: "2027-02-15" }]);
  });

  it("to samo miejsce ma jeden numer, nocleg żadnego", () => {
    const d = lizbona();
    expect([...pointNumbers(d, 1).values()]).toEqual([1, 2]);
    expect([...pointNumbers(d, 3).values()]).toEqual([1, 2, 1]);
  });

  it("punkty w tym samym miejscu mają wspólny klucz, bez adresu własny", () => {
    const { trip, points } = lizbona();
    const klucze = points.map((p) => placeKey(trip, p));
    expect([klucze[1], klucze[9]]).toEqual(["bed", "bed"]);
    expect(klucze[6]).toBe(klucze[8]);
    expect(placeKey(trip, { ...points[0], at: { ...trip.stayAt! } })).toBe("bed");
    expect(placeKey(trip, { ...points[0], at: null })).toBe("lis-p1");
  });

  it("trasa zaczyna się przy noclegu od dnia 2 i pomija punkty bez miejsca", () => {
    const d = lizbona();
    expect(dayRoute(d, 1).legs[0].from).toEqual({ lat: 38.7742, lon: -9.1342 });
    expect(dayRoute(d, 2).legs.map((l) => [l.from === d.trip.stayAt, l.travel])).toEqual([[true, "car"], [false, "walk"], [false, "car"]]);
    const km = dayRoute(d, 2).km;
    d.points.push({ ...d.points[4], id: "x", at: null, startMin: h("21:00"), endMin: null });
    expect(dayRoute(d, 2).km).toBe(km);
    expect(dayRoute(d, 4)).toEqual({ legs: [], km: 0 });
  });

  it("wybrany sposób i pobrana trasa liczą się, dopóki nie zmieni się miejsce ani sposób", () => {
    const d = lizbona();
    const przed = dayRoute(d, 2).legs[1];
    const p = d.points.find((x) => x.id === przed.pointId)!;
    // „_p~iF~ps|U_ulLnnqC” to przykład z opisu formatu: (38.5, -120.2), (40.7, -120.95)
    p.route = { key: przed.key, km: 0.4, min: 5, line: "_p~iF~ps|U_ulLnnqC" };
    const leg = dayRoute(d, 2).legs[1];
    expect(leg).toMatchObject({ travel: "walk", km: 0.4, min: 5, line: [[-120.2, 38.5], [-120.95, 40.7]] });
    expect(legText(leg).replace(/\s/g, " ")).toBe("Pieszo 5 min · 0,4 km");
    expect(missingRoutes(d)).not.toContainEqual(expect.objectContaining({ pointId: p.id }));
    p.travel = "car";
    expect(dayRoute(d, 2).legs[1]).toMatchObject({ travel: "car", min: null, line: null });
    expect(missingRoutes(d)).toContainEqual(expect.objectContaining({ pointId: p.id }));
    // Linii prostej nie ma po co pobierać
    p.travel = "straight";
    expect(missingRoutes(d)).not.toContainEqual(expect.objectContaining({ pointId: p.id }));
  });

  it("punkt bez adresu stoi przy noclegu, a bez noclegu nie ma go na mapie", () => {
    const d = lizbona();
    d.points = [{ ...d.points[4], at: null, place: "" }];
    expect(mapMarks(d, [1, 2, 3])).toMatchObject([{ noAddress: true, number: 1, title: "Pastéis de Belém" }]);
    d.trip.stayAt = null;
    expect([mapMarks(d, [2]), hasMap(d)]).toEqual([[], false]);
    expect(mapMarks(lizbona(), [1, 2, 3, 4, 5])).toHaveLength(7);
  });
});

describe("Kalendarz", () => {
  it("Lizbona ma 5 bloków, pasek i dwa przypomnienia", () => {
    const d = lizbona();
    expect(calendarCount(d, ctx)).toBe(5);
    const w = tripEvents(d, "2026-01-01", "2027-12-31", ctx);
    expect(w.filter((e) => e.kind === "bar")).toMatchObject([{ date: "2027-02-12", endDate: "2027-02-16" }]);
    expect(w.filter((e) => e.kind === "due").map((e) => [e.date, e.title])).toEqual([["2026-12-09", "Zapłać: Lisboa Card 72 h, 200\u00a0zł"], ["2027-02-11", "Zapłać: Casa Alfama, 620\u00a0zł"]]);
    expect(w.find((e) => e.pointId === "lis-p2")).toMatchObject({ time: "15:00–16:00", guessedEnd: true, rows: [{ k: "Miejsce", v: "Casa Alfama" }, { k: "Koszt", v: "w rezerwacji" }] });
    expect(w.find((e) => e.leg === 1)?.rows).toEqual([{ k: "Wylot", v: "06:35, Warszawa" }, { k: "Lądowanie", v: "10:20, Lizbona" }, { k: "Czas lotu", v: "4 h 45 min" }, { k: "Kod", v: "QX7R2M" }]);
    d.trip.inCalendar = false;
    expect(tripEvents(d, "2026-01-01", "2027-12-31", ctx)).toEqual([]);
  });

  it("lot przez północ na granicy tygodnia i miesiąca: każda część w swoim zakresie, razem jeden blok", () => {
    const d = lizbona();
    // Niedziela 28.02 → poniedziałek 1.03
    Object.assign(d.trip, { start: "2027-02-24", end: "2027-02-28" });
    Object.assign(d.bookings[0], { date: "2027-02-24", date2: "2027-02-28" });
    const loty = (od: string, doo: string) => tripEvents(d, od, doo, ctx).filter((e) => e.leg === 2).map((e) => [e.part, e.date, e.startMin, e.endMin, e.time]);
    expect(loty("2027-02-22", "2027-02-28")).toEqual([["first", "2027-02-28", h("19:40"), 1440, "19:40–00:35"]]);
    expect(loty("2027-03-01", "2027-03-07")).toEqual([["second", "2027-03-01", 0, 35, "do 00:35"]]);
    expect(calendarCount(d, ctx)).toBe(5);
    d.bookings[0].end2 = 0;
    expect(loty("2027-02-22", "2027-03-07")).toEqual([[undefined, "2027-02-28", h("19:40"), 1440, "19:40–00:00"]]);
  });
});

describe("stałe zajęcia", () => {
  const pytanie = { from: "2027-02-12", to: "2027-02-16", today: TODAY, keep: ["  czytanie "] };

  it("pomija serie i treningi poza zabranymi", () => {
    const w = skipPreview(schedule(), pytanie);
    expect(w.text).toBe("zostaje Czytanie · pomijamy 15 stałych bloków");
    expect(w.names[0]).toEqual({ name: "Czytanie", color: "#b7860b", when: "nd 20:00, wt 21:30", kept: true, todo: 0 });
    expect(w.items.some((i) => i.key === "t:t-klatka:2027-02-12")).toBe(true);
  });

  it("mówi o niezrobionych zadaniach w pomijanych blokach", () => {
    // Zakupy w sobotę (b18), Czytanie w niedzielę (b21) zostaje
    const s = { ...schedule(), todo: { "b18:2027-02-13": 2, "b21:2027-02-14": 1, "b18:2027-02-20": 5 } };
    const w = skipPreview(s, pytanie);
    expect(w.text).toBe("zostaje Czytanie · pomijamy 15 stałych bloków, w tym 2 zadania do zrobienia");
    expect(w.names.filter((n) => n.todo).map((n) => [n.name, n.todo])).toEqual([["Czytanie", 1], ["Zakupy", 2]]);
    expect(skipPreview(s, { ...pytanie, keep: ["Czytanie", "Zakupy"] }).text).not.toContain("zada");
  });

  it("dzień wylotu i powrotu według godzin lotu", () => {
    const lot = (zmiana: Partial<TripBooking>) => {
      const d = lizbona();
      Object.assign(d.bookings[0], { startMin: h("17:00"), endMin: h("20:00"), start2: h("10:00"), end2: h("16:00"), ...zmiana });
      return skipPreview(schedule(), { ...pytanie, keep: [], bookings: d.bookings }).items;
    };
    // Piątek: Framer 13–15 kończy się 2 h przed wylotem o 17:00, siłownia 17:00 już nie
    expect(lot({}).filter((i) => i.date === "2027-02-12").map((i) => i.title)).toEqual(["Siłownia — klatka"]);
    expect(lot({ startMin: h("16:59") }).filter((i) => i.date === "2027-02-12")).toHaveLength(2);
    // Wtorek: po lądowaniu o 16:00 zostają bieg 16:00, nauka i czytanie
    expect(lot({}).filter((i) => i.date === "2027-02-16").map((i) => i.title)).toEqual(["Poranna rutyna", "rhytm — kod", "Wykład — Systemy operacyjne"]);
    expect(lot({ end2: h("00:35") }).filter((i) => i.date === "2027-02-16")).toHaveLength(6);
    expect(lot({ end2: null }).filter((i) => i.date === "2027-02-16")).toHaveLength(6);
  });

  it("nie rusza minionych, zmienionych, odwołanych, rozliczonych i przywróconych", () => {
    const s = schedule();
    const wyjatek = { user_id: "u1", new_duration_min: null, new_title: null, new_start_local: null };
    s.exceptions = [
      { ...wyjatek, block_id: "b16", occurrence_date: "2027-02-12", kind: "cancelled", trip_id: null },
      { ...wyjatek, block_id: "b17", occurrence_date: "2027-02-13", kind: "modified", new_start_local: "2027-02-13T10:00:00", trip_id: null },
      { ...wyjatek, block_id: "b18", occurrence_date: "2027-02-13", kind: "cancelled", trip_id: "lis" },
    ];
    s.settled = ["b19:2027-02-13"];
    s.trained = ["t-klatka:2027-02-12"];
    s.skips = [{ templateId: "t-plecy", date: "2027-02-15", tripId: null }];
    const w = skipPreview(s, { ...pytanie, tripId: "lis", restored: ["b:b20:2027-02-14"] }).items.map((i) => i.title);
    for (const nazwa of ["Framer — strona klienta", "Długi bieg 15 km", "rhytm — landing", "Siłownia — klatka", "Siłownia — plecy", "Planowanie tygodnia"]) expect(w).not.toContain(nazwa);
    // Własne odwołanie tego wyjazdu dalej jest na liście pominiętych
    expect(w).toContain("Zakupy");
    expect(tripSkips(s, "lis")).toMatchObject([{ key: "b:b18:2027-02-13", title: "Zakupy", startMin: h("12:00") }]);
    expect(skipPreview(schedule(), { ...pytanie, today: "2027-02-16" }).items.every((i) => i.date === "2027-02-16")).toBe(true);
    expect(skipPreview(schedule(), { ...pytanie, today: "2027-03-01" }).items).toEqual([]);
  });

  it("o blok jednorazowy pyta osobno", () => {
    const w = skipPreview(schedule(), { from: "2027-04-23", to: "2027-04-26", today: TODAY, keep: [] });
    expect(w.oneOff).toEqual([{ id: "b-raz", date: "2027-04-24", startMin: h("15:30"), title: "Wizyta u dentysty" }]);
    expect(w.items.some((i) => i.title === "Wizyta u dentysty")).toBe(false);
  });
});

describe("karta na Dziś", () => {
  const karta = (iso: string, d: TripData = lizbona()) => {
    const t = todayTrip([d], chwila(iso), WAW);
    return t && { ...tripCard(t, WAW), today: t.today, nowMin: t.nowMin, away: t.away };
  };

  it("od 7 dni przed do ostatniego dnia, trwający przed najbliższym", () => {
    expect(karta("2027-02-04T12:00:00Z")).toBeNull();
    expect(karta("2027-02-05T12:00:00Z")).toMatchObject({ phase: "soon", daysTo: 7, day: null });
    expect(karta("2027-02-16T22:00:00Z")).toMatchObject({ phase: "on", day: 5, next: null, away: false });
    // W Warszawie już 17.02
    expect(karta("2027-02-16T23:30:00Z")).toBeNull();
    const t = tatry();
    Object.assign(t.trip, { start: "2027-02-13", end: "2027-02-14" });
    expect(todayTrip([t, lizbona()], chwila("2027-02-12T12:00:00Z"), WAW)?.data.trip.id).toBe("lis");
    expect(todayTrip([gdansk()], chwila("2026-11-17T12:00:00Z"), WAW)).toBeNull();
  });

  it("przed wyjazdem: płatności, pakowanie i dni bez planu", () => {
    const d = lizbona();
    d.bookings.pop();
    expect(karta("2027-02-09T12:00:00Z", d)?.todo).toMatchObject([
      { kind: "pay", booking: { id: "lis-casa" }, left: zl(620) },
      { kind: "pack", left: 6, done: 3, all: 9 },
      { kind: "days", days: [{ day: 4, date: "2027-02-15" }] },
    ]);
  });

  it("rano w dniu wylotu: lot jako następny punkt i to, czego brakuje", () => {
    const k = karta("2027-02-12T04:10:00Z");
    expect(k).toMatchObject({ phase: "fly", day: 1, days: 5, nowMin: h("05:10"), next: { title: "Lot WAW → LIS" } });
    expect(k?.todo.map((t) => t.kind)).toEqual(["pay", "pay", ...Array(6).fill("item")]);
    expect(karta("2027-02-12T08:00:00Z")).toMatchObject({ phase: "on", todo: [], next: { title: "Przylot, transfer metrem do Baixa" } });
  });

  it("przed lądowaniem punkty celu liczą się w czasie celu, a punkt sprzed wylotu w domowym", () => {
    const d = nowyJork();
    // 15:00 w Warszawie to 09:00 w Nowym Jorku
    expect(karta("2027-02-12T14:00:00Z", d)).toMatchObject({ away: false, nowMin: h("15:00"), next: { title: "Meldunek" }, nextIn: 330, spentToday: zl(5) });
    expect(karta("2027-02-12T14:00:00Z", d)?.rows.map((r) => r.past)).toEqual([true, true, false, false]);
    expect(karta("2027-02-12T06:30:00Z", d)).toMatchObject({ phase: "fly", next: { title: "Taksówka na lotnisko" }, nextIn: 30 });
    // 14:40 w Nowym Jorku, po lądowaniu
    expect(karta("2027-02-12T19:40:00Z", d)).toMatchObject({ away: true, next: { title: "Broadway" }, nextIn: 80, spentToday: zl(45) });
  });

  it("w trakcie: czas celu i wydatki", () => {
    expect(karta("2027-02-14T11:20:00Z")).toMatchObject({ phase: "on", day: 3, nowMin: h("11:20"), away: true, next: { title: "Pałac Pena" }, spentToday: zl(18), money: { total: zl(2973) } });
  });
});
