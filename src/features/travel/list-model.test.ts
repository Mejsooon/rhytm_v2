import { describe, expect, it } from "vitest";

import { laneText, moneyPanel, nearestTodo, onAxis, splitTrips, travelLead, travelReadout, weekdaysText, yearAxis } from "./list-model";
import { gdansk, lisbon, tatras, TODAY, travelData } from "./test-data";

const data = travelData();
const s = splitTrips(data);
const plainSpaces = (t: string) => t.replaceAll("\u00a0", " ");

describe("trip list: numbers from the mockup", () => {
  it("the readout and the sentence above it", () => {
    expect(travelLead(s, TODAY)).toBe("2 nadchodzące · najbliższy Lizbona za 87 dni · 6 nocy w 2027");
    // Non-breaking space in amounts
    const ro = travelReadout(s, data).map((r) => ({ ...r, v: plainSpaces(r.v), d: plainSpaces(r.d), sub: plainSpaces(r.sub) }));
    expect(ro.map((r) => `${r.v} ${r.u}`)).toEqual(["2 wyjazdy", "87 dni", "6 nocy", "4 200 zł", "4 rezerwacje", "3/9 Lizbona"]);
    expect(ro[3]).toMatchObject({ d: "rezerwacje 3 140 zł", sub: "z planem dni 3 613 zł" });
    expect(ro[4].d).toBe("1 460 zł do opłacenia");
    expect(ro[5].d).toBe("6 rzeczy zostało");
  });

  it("the budget in money counts what is paid and skips trips outside money", () => {
    expect(moneyPanel(s)).toMatchObject({ budget: 420000, paid: 176900, due: 146000, total: 361300, before: 86000, next: { left: 20000 } });
    const outside = lisbon();
    outside.trip.inMoney = false;
    expect(moneyPanel(splitTrips(travelData([outside, tatras()])))).toMatchObject({ budget: 120000, paid: 0, next: { left: 64000 } });
  });

  it("the to-do list of the nearest trip", () => {
    const todo = nearestTodo(s.nearest!, data);
    expect(todo.map((t) => t.title)).toEqual(["Plan dnia 4 · pn 15.02", "6 rzeczy do spakowania", "Ubezpieczenie podróżne", "Lisboa Card 72 h do opłacenia"]);
    expect(todo[0].sub).toBe("pusty, dni 1–3 i 5 zaplanowane");
    expect(todo.filter((t) => !t.done)).toHaveLength(3);
  });

  it("only past trips: no nearest one, current year", () => {
    const pastOnly = splitTrips(travelData([gdansk()]));
    expect(travelLead(pastOnly, TODAY)).toBe("Brak nadchodzących wyjazdów · 1 miniony");
    expect(travelReadout(pastOnly, data).map((r) => r.k)).toContain("Noce w 2026");
  });
});

describe("year axis", () => {
  it("has 12 months from the month before the current one, also in January", () => {
    const axis = yearAxis(TODAY);
    expect(axis.months.map((m) => m.label).join(" ")).toBe("paź lis gru sty 27 lut mar kwi maj cze lip sie wrz");
    expect(yearAxis("2027-01-05").months[0].label).toBe("gru");
  });

  it("a trip without a night has one day instead of a range", () => {
    const d = tatras();
    d.trip.end = d.trip.start;
    const [t] = travelData([d]).trips;
    expect([laneText(t), weekdaysText(t.trip.start, t.trip.end), travelReadout(splitTrips(travelData([d])), data)[1].d]).toEqual(["Tatry · 21.03 · 0 nocy", "nd · mar", "Tatry · 21.03"]);
  });

  it("a trip outside the window has no bar", () => {
    const distant = tatras();
    distant.trip = { ...distant.trip, id: "x", start: "2027-10-02", end: "2027-10-05" };
    expect(onAxis(travelData([lisbon(), distant]).trips, yearAxis(TODAY)).map((t) => t.trip.id)).toEqual(["lis"]);
  });
});
