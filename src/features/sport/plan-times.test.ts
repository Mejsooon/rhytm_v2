import { describe, expect, it } from "vitest";

import { findClash, freeTimes, minutesTo, type BusyItem } from "./plan-times";

const DZIEN = "2026-11-18";
const PORANEK = { today: "2026-11-17", nowMin: 600 };
const zajete = (startMin: number, endMin: number, day = DZIEN): BusyItem => ({ day, startMin, endMin, title: "Blok" });

describe("freeTimes", () => {
  it("pusty dzień: po jednym terminie na porę, wieczorem 17:30", () => {
    expect(freeTimes([], DZIEN, 60, PORANEK)).toEqual([
      { label: "rano", startMin: 420, until: null },
      { label: "po południu", startMin: 720, until: null },
      { label: "wieczorem", startMin: 1050, until: null },
    ]);
  });

  it("omija zajęte godziny i mówi, do kiedy jest wolne", () => {
    const wynik = freeTimes([zajete(420, 450), zajete(540, 660), zajete(1080, 1200)], DZIEN, 55, PORANEK);
    // 17:30 nachodzi na blok od 18:00, a 17:00 się mieści
    expect(wynik.map((t) => [t.startMin, t.until])).toEqual([[450, 540], [720, 1080], [1020, 1080]]);
  });

  it("dziś nie proponuje godzin, które minęły, a za długi trening nie dostaje terminu po 22:30", () => {
    expect(freeTimes([], "2026-11-17", 60, { today: "2026-11-17", nowMin: 16 * 60 }).map((t) => t.startMin)).toEqual([990, 1050]);
    expect(freeTimes([zajete(420, 1290)], DZIEN, 90, PORANEK)).toEqual([]);
  });

  it("blok z poprzedniego dnia sięgający po północy zajmuje poranek", () => {
    expect(freeTimes([zajete(1380, 1440 + 450, "2026-11-17")], DZIEN, 30, PORANEK)[0].startMin).toBe(450);
  });
});

describe("minutesTo", () => {
  it("koniec po północy liczy się do 6 godzin, dalszy zostaje błędem", () => {
    expect(minutesTo(1380, 30)).toBe(90);
    expect(minutesTo(1050, 1020)).toBe(-30);
    expect(minutesTo(1050, 1110)).toBe(60);
  });
});

describe("findClash", () => {
  it("blok z poprzedniego dnia po północy jest kolizją i pokazuje swoje godziny", () => {
    expect(findClash([zajete(1380, 1500, "2026-11-17")], DZIEN, 30, 30)).toMatchObject({ startMin: 1380, endMin: 60 });
    expect(findClash([zajete(600, 660)], DZIEN, 660, 30)).toBeUndefined();
  });
});
