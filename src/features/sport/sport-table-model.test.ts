import { describe, expect, it } from "vitest";

import type { SportItem } from "./model";
import { BEZ_FILTRA, calendarWeek, historyRows, sportSubline, type HistoryFilter } from "./sport-table-model";

const DZIS = "2026-12-02"; // środa
const TERAZ = { today: DZIS, nowMin: 430 }; // 7:10, w trakcie treningu z 7:00

function poz(p: Partial<SportItem>): SportItem {
  return {
    key: `s:${p.title ?? "x"}-${p.date ?? DZIS}`,
    kind: "run",
    sessionId: "id",
    templateId: null,
    date: DZIS,
    startMin: 420,
    durationMin: 60,
    title: "Bieg",
    planned: false,
    showInCalendar: true,
    distanceKm: null,
    durationS: null,
    kcal: null,
    difficulty: null,
    runKind: null,
    note: null,
    startLocal: null,
    endLocal: null,
    skipReason: null,
    feeling: null,
    ...p,
  };
}

describe("historyRows", () => {
  const lista = [
    poz({ key: "bieg", date: "2026-12-01", title: "Bieg łatwy", distanceKm: 5, durationS: 1500, difficulty: 4 }),
    poz({ key: "push", date: "2026-12-01", startMin: 1020, kind: "gym", title: "Push", difficulty: 8, note: "Ciężka ława" }),
    poz({ key: "joga", date: "2026-12-02", startMin: 360, kind: "other", title: "Joga", difficulty: 5, note: "  " }),
    poz({ key: "trwa", date: DZIS, planned: true, title: "Bieg 10 km", distanceKm: 10 }),
    poz({ key: "po", date: DZIS, startMin: 300, durationMin: 30, planned: true, title: "Rozruch" }),
    poz({ key: "brak", date: "2026-12-01", startMin: 300, planned: true, title: "Pull", kind: "gym" }),
    poz({ key: "plan", date: "2026-12-05", planned: true, title: "Długi bieg", distanceKm: 14 }),
    poz({ key: "stary", date: "2026-03-10", title: "Żółty szlak", distanceKm: 21, durationS: 7200, note: "Błoto" }),
  ];
  const klucze = (f: Partial<HistoryFilter> = {}, rekordy: string[] = [], l = lista) =>
    historyRows(l, { ...BEZ_FILTRA, ...f }, "2026-12", new Set(rekordy), TERAZ).map((i) => i.key);

  it("pokazuje miesiąc bez planów, od najnowszych; trwające i do potwierdzenia zostają", () => {
    expect(klucze()).toEqual(["trwa", "joga", "po", "push", "bieg", "brak"]);
  });

  it("zakładka zostawia rodzaj", () => {
    expect(klucze({ tab: "gym" })).toEqual(["push", "brak"]);
    expect(klucze({ tab: "other" })).toEqual(["joga"]);
  });

  it("stany: Zrobione obejmuje trwające, Niezrobione tylko niezrobione", () => {
    expect(klucze({ statuses: ["done"] })).toEqual(["trwa", "joga", "push", "bieg"]);
    expect(klucze({ statuses: ["missed"] })).toEqual(["brak"]);
    expect(klucze({ statuses: ["live", "missed"] })).toEqual(["trwa", "brak"]);
  });

  it("wysiłek, rekord i notatka", () => {
    expect(klucze({ minEffort: 5 })).toEqual(["joga", "push"]);
    expect(klucze({ onlyRecords: true }, ["bieg", "stary"])).toEqual(["bieg"]);
    expect(klucze({ onlyNotes: true })).toEqual(["push"]);
  });

  it("sortowanie: remis rozstrzyga nowsza data, brak wartości zawsze na końcu", () => {
    const l = [
      poz({ key: "a", date: "2026-12-01", distanceKm: 5, durationS: 1 }),
      poz({ key: "b", date: "2026-12-02", startMin: 100, distanceKm: 5, durationS: 1 }),
      poz({ key: "c", date: "2026-12-01", startMin: 100, distanceKm: 8, durationS: 1 }),
      poz({ key: "d", date: "2026-12-02", kind: "gym" }),
    ];
    expect(klucze({ sort: { by: "distance", dir: -1 } }, [], l)).toEqual(["c", "b", "a", "d"]);
    expect(klucze({ sort: { by: "distance", dir: 1 } }, [], l)).toEqual(["b", "a", "c", "d"]);
    expect(klucze({ sort: { by: "date", dir: 1 } }, [], l)).toEqual(["c", "a", "b", "d"]);
    expect(klucze({ tab: "gym", sort: { by: "title", dir: 1 } })).toEqual(["brak", "push"]);
  });

  it("szukanie bez ogonków w nazwie i notatce obejmuje całą historię", () => {
    expect(klucze({ query: " ZOLTY " })).toEqual(["stary"]);
    expect(klucze({ query: "bloto" })).toEqual(["stary"]);
    expect(klucze({ query: "ława" })).toEqual(["push"]);
    // Planów nie ma też przy szukaniu
    expect(klucze({ query: "dlugi" })).toEqual([]);
  });
});

describe("calendarWeek", () => {
  const tydzien = [
    poz({ key: "1", date: "2026-11-30", distanceKm: 9, durationS: 1 }),
    poz({ key: "2", date: "2026-12-01", distanceKm: 10, durationS: 1 }),
    poz({ key: "3", date: DZIS, planned: true, distanceKm: 5 }),
    poz({ key: "4", date: "2026-12-05", planned: true, distanceKm: 14 }),
    poz({ key: "5", date: "2026-12-01", startMin: 300, planned: true, distanceKm: 6 }),
  ];

  it("liczy km zrobionych i w planie tylko z dni miesiąca, bez niezrobionych", () => {
    const w = calendarWeek(tydzien, "2026-11-30", "2026-12", 25, TERAZ);
    expect(w).toMatchObject({ label: "tydz. 49", state: "current", value: "10,0 km", caption: "1 zrob. · 2 w planie" });
    expect(w.bar).toEqual({ done: 40, planned: 60 });
  });

  it("bez celu i w przyszłym tygodniu nie ma paska", () => {
    expect(calendarWeek(tydzien, "2026-11-30", "2026-12", null, TERAZ).bar).toBeNull();
    expect(calendarWeek(tydzien, "2026-12-07", "2026-12", 25, TERAZ)).toMatchObject({ state: "future", value: "—", caption: "nic w planie", bar: null });
    expect(calendarWeek([], "2026-11-30", "2026-11", 25, TERAZ)).toMatchObject({ value: "0,0 km", caption: "bez treningów", bar: { done: 0, planned: 0 } });
  });
});

describe("calendarWeek: Twój sport", () => {
  it("liczy sesje śledzonych sportów względem celu sesji, a bieg pomija", () => {
    const pole = (key: string, date: string, zmiany: Partial<SportItem> = {}) => poz({ key, kind: "other", title: "Pole dance", date, durationS: 3600, ...zmiany });
    const joga = poz({ key: "j", kind: "other", title: "Joga", date: "2026-12-03", durationS: 3600 });
    const tydzien = [pole("1", "2026-12-01"), pole("2", "2026-12-04", { planned: true, durationS: null }), joga, poz({ key: "3", date: "2026-12-02", distanceKm: 9, durationS: 1 })];
    const w = calendarWeek(tydzien, "2026-11-30", "2026-12", null, TERAZ, { names: ["Pole dance", "Joga"], goal: 4 });
    expect(w).toMatchObject({ value: "2 ses.", caption: "2 zrob. · 1 w planie" });
    expect(w.bar).toEqual({ done: 25, planned: 25 });
    expect(calendarWeek(tydzien, "2026-12-07", "2026-12", null, TERAZ, { names: ["Pole dance", "Joga"], goal: 4 })).toMatchObject({ value: "—", bar: null });
  });

  it("pasek liczy tylko pierwszy sport: sesja Jogi nie wypełnia celu Pole dance", () => {
    const joga = poz({ key: "j", kind: "other", title: "Joga", date: "2026-12-03", durationS: 3600 });
    const w = calendarWeek([joga], "2026-11-30", "2026-12", null, TERAZ, { names: ["Pole dance", "Joga"], goal: 2 });
    expect(w).toMatchObject({ value: "1 ses." });
    expect(w.bar).toEqual({ done: 0, planned: 0 });
  });
});

describe("sportSubline", () => {
  it("składa podtytuł z miesiąca", () => {
    const l = [poz({ key: "1", date: "2026-12-01", distanceKm: 10, durationS: 3000 }), poz({ key: "2", kind: "gym", date: "2026-12-01" })];
    expect(sportSubline(l, DZIS, 3)).toBe("Grudzień: 10,0 km biegu · 1 trening na siłowni · 3 rekordy");
  });
  it("bez rekordów i bez innych sportów pomija te części", () => {
    expect(sportSubline([], DZIS, 0)).toBe("Grudzień: 0,0 km biegu · 0 treningów na siłowni");
  });
});
