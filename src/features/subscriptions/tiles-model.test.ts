import { describe, expect, it } from "vitest";

import { stronaTestowa } from "@/features/pages/table/test-page";
import { subscriptionTiles, subsStats, tileGroups } from "./tiles-model";

const DZIS = "2026-11-17";

function dane(wiersze: Record<string, unknown>[]) {
  const b = stronaTestowa("subscriptions", "Subskrypcje", wiersze).blocks[0];
  return { fields: b.fields, rows: b.rows };
}

// Wycinek NWMain: Netflix jutro, YouTube za 7 dni, iCloud za 28 dni, Strava roczna, Disney+ wstrzymany
const WIERSZE = [
  { Nazwa: "Netflix", "Kwota cykliczna": { amount: 43, cycle: "month" }, "Data odnowienia": "2026-11-18", Kategoria: "Rozrywka", Aktywna: true },
  { Nazwa: "YouTube Premium", "Kwota cykliczna": { amount: 29.99, cycle: "month" }, "Data odnowienia": "2026-11-24", Kategoria: "Rozrywka", Aktywna: true },
  { Nazwa: "iCloud+", "Kwota cykliczna": { amount: 4.99, cycle: "month" }, "Data odnowienia": "2026-12-15", Kategoria: "Chmura", Aktywna: true },
  { Nazwa: "Strava", "Kwota cykliczna": { amount: 249.99, cycle: "year" }, "Data odnowienia": "2027-02-10", Kategoria: "Sport", Aktywna: true },
  { Nazwa: "Disney+", "Kwota cykliczna": { amount: 37.99, cycle: "month" }, "Data odnowienia": "2027-01-03", Kategoria: "Rozrywka", Aktywna: false },
];

describe("subscriptionTiles", () => {
  it("kafelki: nazwa, inicjały, kategoria, aktywność, następne odnowienie i dni", () => {
    const { fields, rows } = dane(WIERSZE);
    const t = subscriptionTiles(fields, rows, DZIS);
    expect(t.map((x) => [x.name, x.ini, x.category, x.active, x.next, x.days, x.soon])).toEqual([
      ["Netflix", "Ne", "Rozrywka", true, "2026-11-18", 1, true],
      ["YouTube Premium", "Yo", "Rozrywka", true, "2026-11-24", 7, true],
      ["iCloud+", "iC", "Chmura", true, "2026-12-15", 28, false],
      ["Strava", "St", "Sport", true, "2027-02-10", 85, false],
      ["Disney+", "Di", "Rozrywka", false, "2027-01-03", 47, false],
    ]);
    expect(t[0].canToggle).toBe(true);
  });

  it("odnowienie z przeszłości przesuwa się o cykl; usunięte wiersze odpadają", () => {
    const { fields, rows } = dane([{ ...WIERSZE[0], "Data odnowienia": "2026-10-18" }]);
    rows.push({ ...rows[0], id: "x", deletedAt: "2026-11-01T00:00:00Z" });
    const t = subscriptionTiles(fields, rows, DZIS);
    expect(t).toHaveLength(1);
    expect(t[0].next).toBe("2026-11-18");
  });

  it("bez pola Aktywna: wszystkie aktywne i bez przełącznika", () => {
    const { fields, rows } = dane(WIERSZE);
    const bez = fields.filter((f) => f.name !== "Aktywna");
    const t = subscriptionTiles(bez, rows, DZIS);
    expect(t.every((x) => x.active && !x.canToggle)).toBe(true);
  });
});

describe("tileGroups i subsStats", () => {
  it("„Wszystkie”: odnowienia w 7 dni, aktywne, wstrzymane; zakładki filtrują", () => {
    const { fields, rows } = dane(WIERSZE);
    const t = subscriptionTiles(fields, rows, DZIS);
    const nazwy = (tab: Parameters<typeof tileGroups>[1]) =>
      tileGroups(t, tab).map((g) => [g.title, g.tiles.map((x) => x.name)]);
    expect(nazwy("all")).toEqual([
      ["Odnowienia w 7 dni", ["Netflix", "YouTube Premium"]],
      ["Aktywne", ["iCloud+", "Strava"]],
      ["Wstrzymane", ["Disney+"]],
    ]);
    expect(nazwy("on")).toEqual([["Aktywne", ["Netflix", "YouTube Premium", "iCloud+", "Strava"]]]);
    expect(nazwy("soon")).toEqual([["Odnowienia w 7 dni", ["Netflix", "YouTube Premium"]]]);
    expect(nazwy("off")).toEqual([["Wstrzymane", ["Disney+"]]]);
  });

  it("sumy tylko z aktywnych, roczne jako 1/12; najbliższe odnowienie", () => {
    const { fields, rows } = dane(WIERSZE);
    const s = subsStats(subscriptionTiles(fields, rows, DZIS));
    // 43 + 29,99 + 4,99 + 249,99/12
    expect(s.monthly).toBeCloseTo(98.8125, 4);
    expect(s.yearly).toBeCloseTo(1185.75, 2);
    expect(s.next?.name).toBe("Netflix");
    expect(s.active).toBe(4);
  });
});
