import { describe, expect, it } from "vitest";

import { laneText, moneyPanel, nearestTodo, onAxis, splitTrips, travelLead, travelReadout, weekdaysText, yearAxis } from "./list-model";
import { gdansk, lizbona, tatry, TODAY, travelData } from "./test-data";

const data = travelData();
const s = splitTrips(data);
const zwykle = (t: string) => t.replaceAll("\u00a0", " ");

describe("lista wyjazdów: liczby z makiety", () => {
  it("odczyt i zdanie nad nim", () => {
    expect(travelLead(s, TODAY)).toBe("2 nadchodzące · najbliższy Lizbona za 87 dni · 6 nocy w 2027");
    // Twarda spacja w kwotach
    const ro = travelReadout(s, data).map((r) => ({ ...r, v: zwykle(r.v), d: zwykle(r.d), sub: zwykle(r.sub) }));
    expect(ro.map((r) => `${r.v} ${r.u}`)).toEqual(["2 wyjazdy", "87 dni", "6 nocy", "4 200 zł", "4 rezerwacje", "3/9 Lizbona"]);
    expect(ro[3]).toMatchObject({ d: "rezerwacje 3 140 zł", sub: "z planem dni 3 613 zł" });
    expect(ro[4].d).toBe("1 460 zł do opłacenia");
    expect(ro[5].d).toBe("6 rzeczy zostało");
  });

  it("budżet w Pieniądzach liczy zapłacone, a pomija wyjazdy poza Pieniędzmi", () => {
    expect(moneyPanel(s)).toMatchObject({ budget: 420000, paid: 176900, due: 146000, total: 361300, before: 86000, next: { left: 20000 } });
    const poza = lizbona();
    poza.trip.inMoney = false;
    expect(moneyPanel(splitTrips(travelData([poza, tatry()])))).toMatchObject({ budget: 120000, paid: 0, next: { left: 64000 } });
  });

  it("lista do zrobienia najbliższego wyjazdu", () => {
    const todo = nearestTodo(s.nearest!, data);
    expect(todo.map((t) => t.title)).toEqual(["Plan dnia 4 · pn 15.02", "6 rzeczy do spakowania", "Ubezpieczenie podróżne", "Lisboa Card 72 h do opłacenia"]);
    expect(todo[0].sub).toBe("pusty, dni 1–3 i 5 zaplanowane");
    expect(todo.filter((t) => !t.done)).toHaveLength(3);
  });

  it("same minione: bez najbliższego, rok bieżący", () => {
    const stare = splitTrips(travelData([gdansk()]));
    expect(travelLead(stare, TODAY)).toBe("Brak nadchodzących wyjazdów · 1 miniony");
    expect(travelReadout(stare, data).map((r) => r.k)).toContain("Noce w 2026");
  });
});

describe("oś roku", () => {
  it("ma 12 miesięcy od miesiąca przed bieżącym, także w styczniu", () => {
    const os = yearAxis(TODAY);
    expect(os.months.map((m) => m.label).join(" ")).toBe("paź lis gru sty 27 lut mar kwi maj cze lip sie wrz");
    expect(yearAxis("2027-01-05").months[0].label).toBe("gru");
  });

  it("wyjazd bez noclegu ma jeden dzień zamiast zakresu", () => {
    const d = tatry();
    d.trip.end = d.trip.start;
    const [t] = travelData([d]).trips;
    expect([laneText(t), weekdaysText(t.trip.start, t.trip.end), travelReadout(splitTrips(travelData([d])), data)[1].d]).toEqual(["Tatry · 21.03 · 0 nocy", "nd · mar", "Tatry · 21.03"]);
  });

  it("wyjazd spoza okna nie ma paska", () => {
    const daleki = tatry();
    daleki.trip = { ...daleki.trip, id: "x", start: "2027-10-02", end: "2027-10-05" };
    expect(onAxis(travelData([lizbona(), daleki]).trips, yearAxis(TODAY)).map((t) => t.trip.id)).toEqual(["lis"]);
  });
});
