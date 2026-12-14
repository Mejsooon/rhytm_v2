import { describe, expect, it } from "vitest";

import type { SportItem } from "./model";
import { monthReadouts, MUTED, ownReadouts, ownSummary, timeBySport } from "./stats-model";
import { daneSportu } from "./sport-test-data";

const ZEGAR = { today: "2026-11-17", nowMin: 600 };

function wpis(over: Partial<SportItem>): SportItem {
  return {
    key: "k", kind: "run", sessionId: "s", templateId: null, date: "2026-11-10", startMin: 600, durationMin: 60,
    title: "Spokojny", planned: false, showInCalendar: true, distanceKm: 10, durationS: 3600, kcal: null,
    difficulty: null, runKind: null, note: null, startLocal: null, endLocal: null, skipReason: null, feeling: null, ...over,
  };
}

const dane = () => {
  const d = daneSportu();
  return { exercises: d.exercises, setsHistory: d.setsHistory, templates: d.templates, profile: d.profile };
};

describe("monthReadouts", () => {
  it("puste konto: bez NaN, bez znaczków", () => {
    const r = monthReadouts([], { ...dane(), setsHistory: [] }, ZEGAR);
    expect(r.map((x) => x.k)).toEqual(["Bieg w listopadzie", "Objętość siłowni", "Treningi zrobione", "Rekordy"]);
    expect(r.map((x) => x.v)).toEqual(["0,0", "0", "0", "0"]);
    expect(r.every((x) => x.tri === undefined)).toBe(true);
    expect(JSON.stringify(r)).not.toContain("NaN");
  });

  it("znaczek: więcej albo tyle samo co w poprzednim miesiącu", () => {
    const items = [
      wpis({ key: "a", date: "2026-11-03", distanceKm: 8 }),
      wpis({ key: "b", date: "2026-11-05", distanceKm: 8 }),
      wpis({ key: "c", date: "2026-10-05", distanceKm: 10 }),
      wpis({ key: "d", date: "2026-10-06", kind: "other", title: "Tenis", distanceKm: null }),
    ];
    const r = monthReadouts(items, { ...dane(), setsHistory: [] }, ZEGAR);
    expect(r[0]).toMatchObject({ v: "16,0", u: "km", sub: "październik: 10,0 km", tri: { dir: "up", h: "+6,0 km więcej niż w październiku" } });
    // listopad: 2 treningi, październik: 2
    expect(r[2]).toMatchObject({ v: "2", sub: "niezrobione: 0" });
    expect(r[2].tri).toMatchObject({ dir: "eq", h: "Tyle samo co w październiku" });
  });
});

describe("timeBySport", () => {
  it("jeden sport ma 100%", () => {
    const t = timeBySport([wpis({ date: "2026-11-10" })], "mon", ZEGAR);
    expect(t.month).toEqual([{ name: "Bieg", color: "#c2410c", minutes: 60, pct: 100 }]);
  });

  it("procenty sumują się do 100, a czas liczy durationS albo długość wpisu", () => {
    const items = [
      wpis({ key: "a", date: "2026-11-02", durationS: 3600 }),
      wpis({ key: "b", kind: "gym", date: "2026-11-03", durationS: null, durationMin: 60, distanceKm: null }),
      wpis({ key: "c", kind: "other", title: "Tenis", color: "#2f5fd0", date: "2026-11-04", durationS: 3600, distanceKm: null }),
    ];
    const t = timeBySport(items, "mon", ZEGAR);
    expect(t.month.map((s) => s.pct).reduce((a, b) => a + b, 0)).toBe(100);
    expect(t.month.map((s) => s.name).sort()).toEqual(["Bieg", "Siłownia", "Tenis"]);
    expect(t.month.find((s) => s.name === "Siłownia")?.minutes).toBe(60);
  });

  it("puste konto: 8 tygodni, średnia i maksimum null", () => {
    const t = timeBySport([], "mon", ZEGAR);
    expect(t.month).toEqual([]);
    expect(t.weeks).toHaveLength(8);
    expect(t.weeks.at(-1)).toMatchObject({ label: "ten tydz.", current: true, minutes: 0 });
    expect(t.weeks[0].label).toBe("28.09");
    expect(t.avgMin).toBeNull();
    expect(t.max).toBeNull();
  });

  it("tygodnie: minuty wg sportu, średnia z 7 minionych, maksimum z etykietą", () => {
    const items = [
      wpis({ key: "a", date: "2026-11-09", durationS: 6000 }), // tydz. od 9.11, 100 min
      wpis({ key: "b", date: "2026-11-02", durationS: 3600 }), // 60 min
      wpis({ key: "c", date: "2026-11-17", durationS: 1200 }), // bieżący, 20 min
      wpis({ key: "d", date: "2026-11-18", planned: true, durationS: null }), // plan nie liczy się
    ];
    const t = timeBySport(items, "mon", ZEGAR);
    expect(t.weeks.at(-1)).toMatchObject({ minutes: 20, current: true });
    expect(t.weeks.at(-2)).toMatchObject({ label: "9.11", minutes: 100, current: false });
    expect(t.weeks.at(-2)?.segments).toEqual([{ name: "Bieg", color: "#c2410c", minutes: 100 }]);
    expect(t.avgMin).toBe(23);
    expect(t.max).toEqual({ minutes: 100, label: "9.11" });
  });
});

describe("MUTED", () => {
  it("stonowane odcienie z makiety", () => {
    expect(MUTED["#c2410c"]).toBe("#e3a687");
    expect(MUTED["#475569"]).toBe("#a3adbb");
  });
});

describe("monthReadouts: granice", () => {
  it("styczeń porównuje się z grudniem poprzedniego roku", () => {
    const items = [wpis({ key: "a", date: "2027-01-05", distanceKm: 12 }), wpis({ key: "b", date: "2026-12-20", distanceKm: 10 })];
    const r = monthReadouts(items, { ...dane(), setsHistory: [] }, { today: "2027-01-15", nowMin: 600 });
    expect(r[0]).toMatchObject({ k: "Bieg w styczniu", sub: "grudzień: 10,0 km", tri: { h: "+2,0 km więcej niż w grudniu" } });
  });

  it("różnica poniżej 0,05 km to „=”, a spadek nie ma znaczka", () => {
    const items = [wpis({ key: "a", date: "2026-11-05", distanceKm: 10.02 }), wpis({ key: "b", date: "2026-10-20", distanceKm: 10 })];
    expect(monthReadouts(items, { ...dane(), setsHistory: [] }, ZEGAR)[0].tri?.dir).toBe("eq");
    expect(monthReadouts([{ ...items[0], distanceKm: 9 }, items[1]], { ...dane(), setsHistory: [] }, ZEGAR)[0].tri).toBeUndefined();
  });
});

describe("timeBySport: nazwy bez względu na wielkość liter", () => {
  it("Tenis i tenis to jeden sport, pisownia pierwszego", () => {
    const t = timeBySport([
      wpis({ key: "a", kind: "other", title: "Tenis", date: "2026-11-02", distanceKm: null }),
      wpis({ key: "b", kind: "other", title: "tenis", date: "2026-11-03", distanceKm: null }),
    ], "mon", ZEGAR);
    expect(t.month).toHaveLength(1);
    expect(t.month[0]).toMatchObject({ name: "Tenis", minutes: 120 });
  });
});

describe("ownReadouts", () => {
  it("puste dane: bez NaN i bez znaczków", () => {
    const r = ownReadouts([], "Pole dance", ZEGAR);
    expect(r.map((x) => x.k)).toEqual(["Sesje w listopadzie", "Czas w listopadzie", "Śr. trudność", "Niezrobione"]);
    expect(r.map((x) => x.v)).toEqual(["0", "0", "—", "0"]);
    expect(r.every((x) => x.tri === undefined)).toBe(true);
    expect(JSON.stringify(r)).not.toContain("NaN");
  });

  it("liczy sesje, czas, trudność i znaczek przy wzroście", () => {
    const pole = (key: string, date: string, over: Partial<SportItem> = {}) => wpis({ key, kind: "other", title: "Pole dance", date, distanceKm: null, ...over });
    const r = ownReadouts([
      pole("a", "2026-11-03", { difficulty: 6 }), pole("b", "2026-11-10", { difficulty: 8 }),
      pole("c", "2026-11-12", { planned: true, skippedAt: "2026-11-12T10:00:00Z" }), pole("d", "2026-10-05"),
      wpis({ key: "r", date: "2026-11-04" }),
    ], "pole dance", ZEGAR);
    expect(r[0]).toMatchObject({ v: "2", sub: "październik: 1", tri: { dir: "up", h: "+1 sesja więcej niż w październiku" } });
    expect(r[1]).toMatchObject({ v: "2", u: "h", tri: { h: "+1 h więcej niż w październiku" } });
    expect(r[2]).toMatchObject({ v: "7", u: "/10", sub: "ostatnio 8/10" });
    expect(r[3].v).toBe("1");
  });
});

describe("ownSummary", () => {
  const pole = (key: string, date: string, over: Partial<SportItem> = {}) => wpis({ key, kind: "other", title: "Pole dance", date, distanceKm: null, ...over });

  it("bez sesji: puste wartości, bez NaN", () => {
    const r = ownSummary([wpis({ key: "r" })], "Pole dance", ZEGAR);
    expect(r).toMatchObject({ last: null, count: 0, avgMin: null, avgDifficulty: null, lastDifficulty: null });
  });

  it("ostatnia sesja z notatką, średnie z bieżącego miesiąca, plany i niezrobione pomijane", () => {
    const r = ownSummary(
      [
        pole("a", "2026-10-20", { note: "stara" }),
        pole("b", "2026-11-03", { durationS: 3600, difficulty: 5 }),
        pole("c", "2026-11-12", { durationS: 5400, difficulty: 7, note: " ayesha " }),
        pole("d", "2026-11-19", { planned: true, durationS: null }),
      ],
      "pole dance",
      ZEGAR,
    );
    expect(r).toMatchObject({ last: { note: "ayesha", date: "2026-11-12" }, count: 2, avgMin: 75, avgDifficulty: 6, lastDifficulty: 7, month: "listopad" });
  });
});
