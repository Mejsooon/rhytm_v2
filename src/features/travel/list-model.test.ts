import { describe, expect, it } from "vitest";

import { moneyPanel, nearestTodo, splitTrips, tileDays, travelKpis, yearMonths } from "./list-model";
import { gdansk, lisbon, tatras, TODAY, travelData } from "./test-data";

const data = travelData();
const s = splitTrips(data);
const plainSpaces = (t: string) => t.replaceAll("\u00a0", " ");

describe("trip list: numbers from the mockup", () => {
  it("the four tiles", () => {
    // Non-breaking space in amounts
    expect(travelKpis(s, "zł").map((k) => [k.name, k.value, k.text].map(plainSpaces).join(" | "))).toEqual([
      "Nadchodzące wyjazdy | 2 | Lizbona i Tatry",
      "Do zapłaty za rezerwacje | 1 460 zł | Lizbona 820 zł, Tatry 640 zł",
      "Zostało z budżetu na 2027 | 587 zł | z 4 200 zł na 2 wyjazdy",
      "Noce poza domem w 2027 | 6 | Lizbona 4, Tatry 2",
    ]);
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

  it("only past trips: the current year", () => {
    const names = travelKpis(splitTrips(travelData([gdansk()])), "zł").map((k) => k.name);
    expect(names).toContain("Noce poza domem w 2026");
  });
});

describe("twelve months", () => {
  it("start from the month before the current one, also in January", () => {
    expect(yearMonths([], TODAY).map((m) => m.label).join(" ")).toBe("paź 2026 lis gru sty 2027 lut mar kwi maj cze lip sie wrz");
    expect(yearMonths([], "2027-01-05")[0].label).toBe("gru 2026");
  });

  it("each trip stands in the month of its start, one outside the window nowhere", () => {
    const distant = tatras();
    distant.trip = { ...distant.trip, id: "x", start: "2027-10-02", end: "2027-10-05" };
    const months = yearMonths(travelData([lisbon(), distant]).trips, TODAY);
    expect(months.flatMap((m) => m.trips.map((t) => [m.label, t.trip.id]))).toEqual([["lut", "lis"]]);
  });

  it("a trip without a night has one day instead of a range", () => {
    const d = tatras();
    d.trip.end = d.trip.start;
    expect(tileDays(travelData([d]).trips[0])).toBe("21");
  });
});
