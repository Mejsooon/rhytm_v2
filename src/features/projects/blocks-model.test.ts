import { describe, expect, it } from "vitest";

import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { BusySlot } from "@/features/learn/course-model";
import { freeSlots, seriesLength, seriesText, seriesValid, suggestSeries } from "./blocks-model";
import { DZIS, ZAJETE } from "./test-data";

const tekst = (days: number[], startMin: number, h: number, o: Partial<Parameters<typeof seriesText>[2]> = {}) =>
  seriesText({ days, startMin }, h, { active: true, from: null, due: null, today: DZIS, nowMin: 980, busy: [], ...o });

describe("długość i podpowiedź", () => {
  it("plan dzieli się na dni po 15 min, najmniej 15", () => {
    expect([seriesLength(3, 2), seriesLength(4, 5), seriesLength(1, 7), seriesLength(3, 0)]).toEqual([90, 45, 15, 180]);
  });

  it("podpowiada dni i pierwszą godzinę wolną we wszystkich", () => {
    expect(suggestSeries(3, ZAJETE, DZIS)).toEqual({ days: [2, 5], startMin: 1200 });
    expect(suggestSeries(4, ZAJETE, DZIS)).toEqual({ days: [3, 5], startMin: 1200 });
    expect(suggestSeries(8, ZAJETE, DZIS)).toEqual({ days: [3, 4, 5, 6], startMin: 1200 });
    expect(suggestSeries(20, ZAJETE, DZIS)).toEqual({ days: [1, 2, 3, 4, 5, 6, 7], startMin: 1260 });
  });

  it("każda podpowiedź mieści się w dobie, także przy 40 h i pełnym Kalendarzu", () => {
    const pelny: BusySlot[] = Array.from({ length: 14 }, (_, i) => ({ day: addDays(DZIS, i), startMin: 0, endMin: 1440, title: "Zajęte" }));
    for (let h = 1; h <= 40; h++) {
      for (const busy of [[], ZAJETE, pelny]) expect(seriesValid(suggestSeries(h, busy, DZIS), h)).toEqual({ days: true, time: true });
    }
  });

  it("odrzuca brak dni i blok po północy", () => {
    expect(seriesValid({ days: [2, 4], startMin: 1410 }, 3)).toEqual({ days: true, time: false });
    expect(seriesValid({ days: [2, 4], startMin: 1350 }, 3)).toEqual({ days: true, time: true });
    expect(seriesValid({ days: [], startMin: 1140 }, 3)).toEqual({ days: false, time: true });
  });
});

describe("opis stałego bloku", () => {
  it("podsumowuje godziny i różnicę od planu", () => {
    expect(tekst([4, 2], 1140, 3).sum).toBe("Wt i czw, 19:00–20:30 · 2 × 1 h 30 min = 3 h");
    expect(tekst([1, 2, 3, 4, 5], 1140, 4).sum).toBe("Pn, wt, śr, czw i pt, 19:00–19:45 · 5 × 45 min = 3 h 45 min z 4 h planu");
    expect(tekst([1, 2, 3, 4, 5, 6, 7], 1425, 1).sum).toBe("Pn, wt, śr, czw, pt, sob i niedz, 23:45–24:00 · 7 × 15 min = 1 h 45 min (plan 1 h)");
  });

  it("mówi, od kiedy i do kiedy", () => {
    expect(tekst([2, 4], 1140, 3, { due: "2026-12-15" }).when).toBe("Co tydzień od 17.11 do 15.12 · termin wolny");
    // dzisiejsza godzina już minęła
    expect(tekst([2, 4], 900, 3).when).toBe("Co tydzień od 19.11 · termin wolny");
    expect(tekst([2, 4], 900, 3, { from: "2026-11-24" }).when).toBe("Co tydzień od 24.11 · termin wolny");
    expect(tekst([2, 4], 1140, 3, { active: false }).when).toBe("Co tydzień od startu projektu · termin wolny");
    // Bez odpowiedzi Kalendarza nie wiadomo, czy wolny
    expect(tekst([2, 4], 1140, 3, { busy: null }).when).toBe("Co tydzień od 17.11");
  });

  it("zajęty termin tylko ostrzega, po kolei dni", () => {
    expect(tekst([4, 1], 1140, 3, { busy: ZAJETE })).toMatchObject({
      when: "Co tydzień od 19.11",
      warn: "Pn 19:00 zajmuje „Bazy danych — projekt”. Czw 19:00 zajmuje „Sprzątanie”. Możesz zapisać mimo to.",
    });
  });

  it("niepełny termin nie ma opisu", () => {
    expect(tekst([], 1140, 3)).toEqual({ sum: "", when: "", warn: "" });
    expect(tekst([2, 4], 1410, 3)).toEqual({ sum: "", when: "", warn: "" });
  });
});

describe("wolne terminy", () => {
  it("jeden dziennie od jutra do terminu, w kolejności godzin z makiety", () => {
    // w śr. i pt. 2 h są wolne dopiero o 20:00
    expect(freeSlots(ZAJETE, DZIS, "2026-11-20", 5)).toEqual([
      { date: "2026-11-18", startMin: 1200 },
      { date: "2026-11-19", startMin: 1020 },
      { date: "2026-11-20", startMin: 1200 },
    ]);
  });

  it("pomija zajęte dni, także przez blok z poprzedniej nocy", () => {
    const busy: BusySlot[] = [
      { day: "2026-11-18", startMin: 0, endMin: 1440, title: "Wyjazd" },
      { day: "2026-11-19", startMin: 1200, endMin: 2700, title: "Dyżur" },
    ];
    expect(freeSlots(busy, DZIS, "2026-11-21", 9)).toEqual([
      { date: "2026-11-19", startMin: 1020 },
      { date: "2026-11-21", startMin: 1020 },
    ]);
  });

  it("najwyżej tyle, ile zadań, i 14 naraz; po terminie nic", () => {
    expect(freeSlots([], DZIS, "2027-01-10", 20)).toHaveLength(14);
    expect(freeSlots([], DZIS, "2027-01-10", 2)).toHaveLength(2);
    expect(freeSlots([], DZIS, DZIS, 3)).toEqual([]);
  });
});

// ZAJETE odpowiada tygodniowi z makiety od dziś na 14 dni
it("dane z makiety trafiają w swoje dni", () => {
  expect(ZAJETE.filter((b) => b.title === "Zakupy").map((b) => weekdayOf(b.day))).toEqual([6, 6]);
});
