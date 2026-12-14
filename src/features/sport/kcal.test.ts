import { describe, expect, it } from "vitest";

import { gymMet, metKcal, runKcal, sessionBurn } from "./kcal";
import type { SportItem } from "./model";

const teraz = { today: "2026-11-17", nowMin: 600 };
const trening = (o: Partial<SportItem>): SportItem => ({
  key: "s:1", kind: "gym", sessionId: "1", templateId: null, date: "2026-11-17", startMin: 1080, durationMin: 60, title: "Push", planned: true,
  showInCalendar: true, startLocal: "2026-11-17T18:00:00", endLocal: "2026-11-17T19:00:00", distanceKm: null, durationS: null, kcal: null,
  difficulty: null, runKind: null, note: null, skipReason: null, feeling: null, ...o,
});

describe("kcal ponad spoczynek", () => {
  it("wzory z makiety przy 72 kg", () => {
    expect(runKcal(10, 72)).toBe(720);
    expect(runKcal(14, 72)).toBe(1010);
    expect(metKcal(7.3, 75 * 60, 72)).toBe(570);
    expect([3.5, 5, 6].map((met) => metKcal(met, 3600, 72))).toEqual([180, 290, 360]);
    expect([1, 4, 5, 7, 8, 10, null].map(gymMet)).toEqual([3.5, 3.5, 5, 5, 6, 6, 5]);
    expect([runKcal(10, null), runKcal(null, 72), metKcal(5, null, 72)]).toEqual([null, null, null]);
  });

  it("plan: planowana długość i średnia trudność, niezrobiony zero", () => {
    expect(sessionBurn(trening({ difficulty: 9 }), teraz, 72, [])).toEqual({ kcal: 290, missing: null });
    expect(sessionBurn(trening({ kind: "run", distanceKm: 10 }), teraz, 72, [])).toEqual({ kcal: 720, missing: null });
    expect(sessionBurn(trening({ kind: "other", title: "tenis", durationMin: 75 }), teraz, 72, [])).toEqual({ kcal: 570, missing: null });
    expect(sessionBurn(trening({ skippedAt: "2026-11-17T10:00:00Z" }), teraz, 72, [])).toEqual({ kcal: 0, missing: null });
    expect(sessionBurn(trening({ date: "2026-11-10" }), teraz, 72, [])).toEqual({ kcal: 0, missing: null });
  });

  it("zrobiony: zapisana liczba wygrywa, inaczej wynik z trudnością", () => {
    expect(sessionBurn(trening({ planned: false, kcal: 355, difficulty: 8 }), teraz, 100, []).kcal).toBe(355);
    expect(sessionBurn(trening({ planned: false, difficulty: 8 }), teraz, 72, []).kcal).toBe(360);
    expect(sessionBurn(trening({ planned: false, kind: "other", title: "Własny sport", durationS: 3600 }), teraz, 72, []).kcal).toBe(290);
  });

  it("brak czasu albo wagi nic nie dokłada i mówi, czego brakuje", () => {
    expect(sessionBurn(trening({ planned: false, endLocal: null }), teraz, 72, [])).toEqual({ kcal: 0, missing: "time" });
    expect(sessionBurn(trening({ planned: false, kind: "other", title: "Joga" }), teraz, 72, [])).toEqual({ kcal: 0, missing: "time" });
    expect(sessionBurn(trening({}), teraz, null, [])).toEqual({ kcal: 0, missing: "weight" });
  });
});
