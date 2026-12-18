import { describe, expect, it } from "vitest";

import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { BusySlot } from "@/features/learn/course-model";
import { freeSlots, seriesLength, seriesText, seriesValid, suggestSeries } from "./blocks-model";
import { TODAY, BUSY } from "./test-data";

const text = (days: number[], startMin: number, h: number, o: Partial<Parameters<typeof seriesText>[2]> = {}) =>
  seriesText({ days, startMin }, h, { active: true, from: null, due: null, today: TODAY, nowMin: 980, busy: [], ...o });

describe("length and suggestion", () => {
  it("the plan is split into days by 15 min, at least 15", () => {
    expect([seriesLength(3, 2), seriesLength(4, 5), seriesLength(1, 7), seriesLength(3, 0)]).toEqual([90, 45, 15, 180]);
  });

  it("suggests days and the first hour that is free in all of them", () => {
    expect(suggestSeries(3, BUSY, TODAY)).toEqual({ days: [2, 5], startMin: 1200 });
    expect(suggestSeries(4, BUSY, TODAY)).toEqual({ days: [3, 5], startMin: 1200 });
    expect(suggestSeries(8, BUSY, TODAY)).toEqual({ days: [3, 4, 5, 6], startMin: 1200 });
    expect(suggestSeries(20, BUSY, TODAY)).toEqual({ days: [1, 2, 3, 4, 5, 6, 7], startMin: 1260 });
  });

  it("every suggestion fits within a day, also at 40 h and with a full calendar", () => {
    const full: BusySlot[] = Array.from({ length: 14 }, (_, i) => ({ day: addDays(TODAY, i), startMin: 0, endMin: 1440, title: "Zajęte" }));
    for (let h = 1; h <= 40; h++) {
      for (const busy of [[], BUSY, full]) expect(seriesValid(suggestSeries(h, busy, TODAY), h)).toEqual({ days: true, time: true });
    }
  });

  it("rejects no days and a block past midnight", () => {
    expect(seriesValid({ days: [2, 4], startMin: 1410 }, 3)).toEqual({ days: true, time: false });
    expect(seriesValid({ days: [2, 4], startMin: 1350 }, 3)).toEqual({ days: true, time: true });
    expect(seriesValid({ days: [], startMin: 1140 }, 3)).toEqual({ days: false, time: true });
  });
});

describe("series description", () => {
  it("sums up the hours and the difference from the plan", () => {
    expect(text([4, 2], 1140, 3).sum).toBe("Wt i czw, 19:00–20:30 · 2 × 1 h 30 min = 3 h");
    expect(text([1, 2, 3, 4, 5], 1140, 4).sum).toBe("Pn, wt, śr, czw i pt, 19:00–19:45 · 5 × 45 min = 3 h 45 min z 4 h planu");
    expect(text([1, 2, 3, 4, 5, 6, 7], 1425, 1).sum).toBe("Pn, wt, śr, czw, pt, sob i niedz, 23:45–24:00 · 7 × 15 min = 1 h 45 min (plan 1 h)");
  });

  it("says from when and until when", () => {
    expect(text([2, 4], 1140, 3, { due: "2026-12-15" }).when).toBe("Co tydzień od 17.11 do 15.12 · termin wolny");
    // today's time has already passed
    expect(text([2, 4], 900, 3).when).toBe("Co tydzień od 19.11 · termin wolny");
    expect(text([2, 4], 900, 3, { from: "2026-11-24" }).when).toBe("Co tydzień od 24.11 · termin wolny");
    expect(text([2, 4], 1140, 3, { active: false }).when).toBe("Co tydzień od startu projektu · termin wolny");
    // Without an answer from the calendar it is not known whether the time is free
    expect(text([2, 4], 1140, 3, { busy: null }).when).toBe("Co tydzień od 17.11");
  });

  it("a taken time only warns, day by day", () => {
    expect(text([4, 1], 1140, 3, { busy: BUSY })).toMatchObject({
      when: "Co tydzień od 19.11",
      warn: "Pn 19:00 zajmuje „Bazy danych — projekt”. Czw 19:00 zajmuje „Sprzątanie”. Możesz zapisać mimo to.",
    });
  });

  it("an incomplete time has no description", () => {
    expect(text([], 1140, 3)).toEqual({ sum: "", when: "", warn: "" });
    expect(text([2, 4], 1410, 3)).toEqual({ sum: "", when: "", warn: "" });
  });
});

describe("free slots", () => {
  it("one a day from tomorrow until the due date, in the order of hours from the mockup", () => {
    // on Wednesday and Friday 2 h are free only at 20:00
    expect(freeSlots(BUSY, TODAY, "2026-11-20", 5)).toEqual([
      { date: "2026-11-18", startMin: 1200 },
      { date: "2026-11-19", startMin: 1020 },
      { date: "2026-11-20", startMin: 1200 },
    ]);
  });

  it("skips busy days, also because of a block from the previous night", () => {
    const busy: BusySlot[] = [
      { day: "2026-11-18", startMin: 0, endMin: 1440, title: "Wyjazd" },
      { day: "2026-11-19", startMin: 1200, endMin: 2700, title: "Dyżur" },
    ];
    expect(freeSlots(busy, TODAY, "2026-11-21", 9)).toEqual([
      { date: "2026-11-19", startMin: 1020 },
      { date: "2026-11-21", startMin: 1020 },
    ]);
  });

  it("at most as many as there are tasks, and 14 at once; nothing after the due date", () => {
    expect(freeSlots([], TODAY, "2027-01-10", 20)).toHaveLength(14);
    expect(freeSlots([], TODAY, "2027-01-10", 2)).toHaveLength(2);
    expect(freeSlots([], TODAY, TODAY, 3)).toEqual([]);
  });
});

it("data from the mockup lands on the right days", () => {
  expect(BUSY.filter((b) => b.title === "Zakupy").map((b) => weekdayOf(b.day))).toEqual([6, 6]);
});
