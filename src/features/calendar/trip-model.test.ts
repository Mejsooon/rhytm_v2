import { describe, expect, it } from "vitest";

import { tripEvents, type TripData } from "@/features/travel/model";
import { lisbon, tatras } from "@/features/travel/test-data";
import { withoutSecondPart, tripBars, tripWhen } from "./trip-model";
import { addDays, viewRange } from "./view-range";

const C = { timezone: "Europe/Warsaw", currency: "zł", clock: "24" as const };
const weekOf = (d: string) => viewRange("tydzien", d, "mon").days;
const bars = (trips: TripData[], days: string[]) => tripBars(trips.flatMap((t) => tripEvents(t, days[0], days[days.length - 1], C)), trips, days, C.timezone);
const tripOn = (id: string, start: string, end: string): TripData => ({ ...tatras(), trip: { ...tatras().trip, id, title: id, start, end } });
const longDay = (d: string) => `Dzień, ${Number(d.slice(8))} lutego`;

describe("tripBars", () => {
  it("cuts the bar at the edge of the week and says until when it lasts", () => {
    expect(bars([lisbon()], weekOf("2027-02-12"))).toMatchObject([{ col: 4, span: 3, row: 0, cutStart: false, cutEnd: true, text: "godziny lokalne, −1 h · do wt. 16.02 →" }]);
    expect(bars([lisbon()], weekOf("2027-02-15"))).toMatchObject([{ col: 0, span: 2, row: 0, cutStart: true, cutEnd: false, text: "← od pt. 12.02 · −1 h" }]);
    // The middle of a trip in the day view: cut on both sides
    expect(bars([lisbon()], ["2027-02-14"])).toMatchObject([{ col: 0, span: 1, cutStart: true, cutEnd: true, text: "← od pt. 12.02 · −1 h · do wt. 16.02 →" }]);
  });

  it("does not mention local times in the same time zone", () => {
    expect(bars([tatras()], weekOf("2027-03-22"))[0].text).toBe("← od niedz. 21.03");
    expect(bars([tripOn("A", "2027-02-09", "2027-02-10")], weekOf("2027-02-09"))[0].text).toBe("9–10.02");
    expect(bars([tripOn("A", "2027-02-09", "2027-02-09")], weekOf("2027-02-09"))[0].text).toBe("09.02");
  });

  it("trips that share a day go to separate rows, and a separate one returns to the first row", () => {
    const trips = [tripOn("A", "2027-02-08", "2027-02-10"), tripOn("B", "2027-02-10", "2027-02-12"), tripOn("C", "2027-02-11", "2027-02-11"), tripOn("D", "2027-02-13", "2027-02-14")];
    expect(bars(trips, weekOf("2027-02-08")).map((p) => [p.event.title, p.row])).toEqual([["A", 0], ["B", 1], ["C", 0], ["D", 0]]);
  });
});

describe("an overnight flight", () => {
  const entries = (from: string, to: string) => tripEvents(lisbon(), from, to, C);

  it("is one entry in the month and the agenda, also when the range starts from the second part", () => {
    const flights = (from: string, to: string) => withoutSecondPart(entries(from, to), from).filter((e) => e.leg === 2).map((e) => e.date);
    expect(flights("2027-02-15", "2027-02-21")).toEqual(["2027-02-16"]);
    expect(flights("2027-02-17", "2027-02-23")).toEqual(["2027-02-17"]);
  });

  it("both parts give the whole flight", () => {
    const [a, b] = entries("2027-02-16", "2027-02-17").filter((e) => e.leg === 2);
    expect(addDays(a.date, 1)).toBe(b.date);
    for (const e of [a, b]) expect(tripWhen(e, longDay)).toBe("Wt. 16 lutego 19:40 – śr. 00:35");
  });
});
