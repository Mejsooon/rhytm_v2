import { describe, expect, it } from "vitest";

import { tripEvents, type TripData } from "@/features/travel/model";
import { lisbon, tatras } from "@/features/travel/test-data";
import { bezDrugiejCzesci, tripBars, tripWhen } from "./trip-model";
import { addDays, viewRange } from "./view-range";

const C = { timezone: "Europe/Warsaw", currency: "zł", clock: "24" as const };
const tydzien = (d: string) => viewRange("tydzien", d, "mon").days;
const paski = (trips: TripData[], days: string[]) => tripBars(trips.flatMap((t) => tripEvents(t, days[0], days[days.length - 1], C)), trips, days, C.timezone);
const termin = (id: string, start: string, end: string): TripData => ({ ...tatras(), trip: { ...tatras().trip, id, title: id, start: start, end } });
const dzienSlownie = (d: string) => `Dzień, ${Number(d.slice(8))} lutego`;

describe("tripBars", () => {
  it("ucina pasek na granicy tygodnia i mówi, dokąd trwa", () => {
    expect(paski([lisbon()], tydzien("2027-02-12"))).toMatchObject([{ col: 4, span: 3, row: 0, cutStart: false, cutEnd: true, text: "godziny lokalne, −1 h · do wt. 16.02 →" }]);
    expect(paski([lisbon()], tydzien("2027-02-15"))).toMatchObject([{ col: 0, span: 2, row: 0, cutStart: true, cutEnd: false, text: "← od pt. 12.02 · −1 h" }]);
    // Środek wyjazdu w widoku dnia: ucięty z obu stron
    expect(paski([lisbon()], ["2027-02-14"])).toMatchObject([{ col: 0, span: 1, cutStart: true, cutEnd: true, text: "← od pt. 12.02 · −1 h · do wt. 16.02 →" }]);
  });

  it("w tej samej strefie nie pisze o godzinach lokalnych", () => {
    expect(paski([tatras()], tydzien("2027-03-22"))[0].text).toBe("← od niedz. 21.03");
    expect(paski([termin("A", "2027-02-09", "2027-02-10")], tydzien("2027-02-09"))[0].text).toBe("9–10.02");
    expect(paski([termin("A", "2027-02-09", "2027-02-09")], tydzien("2027-02-09"))[0].text).toBe("09.02");
  });

  it("wyjazdy ze wspólnym dniem idą do osobnych rzędów, a rozłączny wraca do pierwszego", () => {
    const trips = [termin("A", "2027-02-08", "2027-02-10"), termin("B", "2027-02-10", "2027-02-12"), termin("C", "2027-02-11", "2027-02-11"), termin("D", "2027-02-13", "2027-02-14")];
    expect(paski(trips, tydzien("2027-02-08")).map((p) => [p.event.title, p.row])).toEqual([["A", 0], ["B", 1], ["C", 0], ["D", 0]]);
  });
});

describe("lot przez północ", () => {
  const wpisy = (od: string, doo: string) => tripEvents(lisbon(), od, doo, C);

  it("w miesiącu i agendzie jest jednym wpisem, także gdy zakres zaczyna się od drugiej części", () => {
    const loty = (od: string, doo: string) => bezDrugiejCzesci(wpisy(od, doo), od).filter((e) => e.leg === 2).map((e) => e.date);
    expect(loty("2027-02-15", "2027-02-21")).toEqual(["2027-02-16"]);
    expect(loty("2027-02-17", "2027-02-23")).toEqual(["2027-02-17"]);
  });

  it("obie części podają cały lot", () => {
    const [a, b] = wpisy("2027-02-16", "2027-02-17").filter((e) => e.leg === 2);
    expect(addDays(a.date, 1)).toBe(b.date);
    for (const e of [a, b]) expect(tripWhen(e, dzienSlownie)).toBe("Wt. 16 lutego 19:40 – śr. 00:35");
  });
});
