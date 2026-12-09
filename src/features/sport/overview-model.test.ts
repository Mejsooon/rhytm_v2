import { describe, expect, it } from "vitest";

import type { SportItem } from "./model";
import { activityDetails, metric, periodRange, paceSeries, periodSummary, runRecords, shiftPeriod, sportRecords, stats, timeBySport } from "./overview-model";
import { daneSportu, SESJA_PUSH, WYCISKANIE } from "./sport-test-data";

function wpis(over: Partial<SportItem>): SportItem {
  return {
    key: "k", kind: "run", sessionId: "s", templateId: null, date: "2026-11-10", startMin: 600, durationMin: 60,
    title: "Spokojny", planned: false, showInCalendar: true, distanceKm: 10, durationS: 3600, kcal: null,
    difficulty: null, runKind: null, note: null, ...over,
  };
}

describe("periodRange", () => {
  it("miesiąc: tygodnie przycięte do miesiąca", () => {
    const z = periodRange("miesiac", "2026-11-17", "mon");
    expect(z.title).toBe("Listopad 2026");
    expect(z.bins[0]).toEqual({ from: "2026-11-01", to: "2026-11-01", label: "tydz. 44" });
    expect(z.bins.at(-1)).toMatchObject({ from: "2026-11-30", to: "2026-11-30" });
  });
  it("rok ma 12 miesięcy, a przesunięcie miesiąca nie przeskakuje lutego", () => {
    expect(periodRange("rok", "2026-11-17", "mon").bins).toHaveLength(12);
    expect(shiftPeriod("miesiac", "2027-01-31", 1)).toBe("2027-02-01");
  });
});

describe("stats i metric", () => {
  const dane = [
    wpis({}),
    wpis({ distanceKm: 14, planned: true, durationS: null }),
    wpis({ kind: "gym", distanceKm: null, durationS: null }),
    wpis({ kind: "other", title: "Rower", distanceKm: 20 }),
  ];
  it("liczy wykonane", () => {
    expect(stats(dane)).toMatchObject({ km: 10, runs: 1, gym: 1, other: 1, paceS: 360, totalS: 10800 });
  });
  it("słupek: km biegu albo liczba treningów, plan osobno", () => {
    expect(metric(dane, "all")).toBe(10);
    expect(metric(dane, "all", true)).toBe(14);
    expect(metric(dane, "gym")).toBe(1);
  });
});

describe("runRecords", () => {
  it("najlepszy czas na 10 km, najdłuższy bieg i trasa aktywności", () => {
    const r = runRecords(
      [wpis({ durationS: 3700 }), wpis({ durationS: 3500 }), wpis({ distanceKm: 16 }), wpis({ kind: "other", title: "Rower", distanceKm: 42 })],
      (s) => `${s}`,
    );
    expect(r.map((x) => [x.label, x.value])).toEqual([
      ["10 km", "3500"],
      ["Najdłuższy bieg", "16,0 km"],
      ["Rower · najdłuższa trasa", "42,0 km"],
    ]);
  });
});

describe("wspólne liczenie przeglądu (web i telefon)", () => {
  const dane = daneSportu();

  it("bieg bez dystansu i czasu pokazuje „—”", () => {
    const s = activityDetails(wpis({ distanceKm: null, durationS: null }), dane);
    expect(s.pola).toContainEqual(["Dystans", "—"]);
    expect(s.pola).toContainEqual(["Tempo", "—"]);
    expect(s.akcja).toBe("Edytuj bieg");
  });

  it("zaplanowana siłownia z szablonu bez sesji bierze ćwiczenia z szablonu", () => {
    const plan = dane.items.find((i) => i.sessionId === null)!;
    const s = activityDetails(plan, dane);
    expect(s.cwiczenia).toEqual([
      { n: "Wyciskanie na ławce", v: "jak ostatnio" },
      { n: "Pompki na poręczach", v: "jak ostatnio" },
    ]);
    expect(s.akcja).toBe("Rozpocznij trening");
  });

  it("rekordy siłowe: bez rozgrzewki i drop setów, najwyżej dwa", () => {
    const [push] = dane.setsHistory.filter((x) => x.sessionId === SESJA_PUSH);
    const ciezka = { ...push.sets[0], weight_kg: 200, reps: 5 };
    const setsHistory = [{ ...push, sets: [...push.sets, { ...ciezka, set_type: "W" }, { ...ciezka, set_type: "D" }] }];
    const exercises = [...dane.exercises, { ...dane.exercises[0], id: "e3", name: "Przysiad" }, { ...dane.exercises[0], id: "e4", name: "Martwy ciąg" }];
    const wiecej = [{ ...setsHistory[0], sets: [...setsHistory[0].sets, { ...ciezka, exercise_id: "e3", weight_kg: 100 }, { ...ciezka, exercise_id: "e4", weight_kg: 120 }] }];
    const silowe = sportRecords([], { ...dane, exercises, setsHistory: wiecej }).filter((r) => r.kind === "gym");
    expect(silowe.map((r) => r.label)).toEqual(["Martwy ciąg · 1RM", "Przysiad · 1RM"]);
    const jedno = sportRecords([], { ...dane, setsHistory }).find((r) => r.key === WYCISKANIE)!;
    expect(jedno.value).toBe("84,5 kg");
  });

  it("pusty poprzedni okres: „brak porównania”", () => {
    const s = periodSummary([wpis({})], "all", "miesiac", "2026-11-17", "2026-11-17", dane);
    expect(s.title).toBe("Listopad 2026");
    expect(s.razem).toBe(10);
    expect(s.zmiana.tekst).toBe("brak porównania");
    expect(s.kafle[0]).toEqual(["Biegi", "1"]);
    expect(s.slupki).toHaveLength(6);
  });
});

describe("timeBySport", () => {
  const l = [
    wpis({ key: "a", date: "2026-11-02", durationS: 3600 }),
    wpis({ key: "b", date: "2026-11-03", kind: "gym", durationS: 5400 }),
    wpis({ key: "c", date: "2026-11-04", kind: "other", title: "Tenis", color: "#0a0", durationS: null, durationMin: 30 }),
    wpis({ key: "d", date: "2026-11-05", planned: true }),
    wpis({ key: "e", date: "2026-10-30", durationS: 9999 }),
  ];
  it("minuty, procenty i godziny w środku donuta, malejąco", () => {
    const t = timeBySport(l, "2026-11");
    expect(t.totalHours).toBe("3,0");
    expect(t.slices.map((s) => [s.label, s.duration, s.percent])).toEqual([["Siłownia", "1 h 30 min", 50], ["Bieg", "1 h 00 min", 33], ["Tenis", "30 min", 17]]);
    expect(t.slices[2]).toMatchObject({ color: "#0a0", minutes: 30 });
  });
  it("pusty miesiąc", () => {
    expect(timeBySport([], "2026-11")).toMatchObject({ totalHours: "0,0", slices: [] });
  });
});

describe("paceSeries", () => {
  const l = [
    wpis({ key: "a", date: "2026-11-01", title: "Spokojny", distanceKm: 10, durationS: 3600, runKind: "easy" }),
    wpis({ key: "b", date: "2026-11-15", title: "Długi bieg", distanceKm: 12, durationS: 4212, runKind: "long" }),
    wpis({ key: "c", date: "2026-11-09", title: "Interwały", distanceKm: 6, durationS: 1908, runKind: "intervals" }),
    wpis({ key: "d", date: "2026-11-10", distanceKm: null, durationS: null }),
    wpis({ key: "e", date: "2026-11-11", planned: true }),
  ];
  it("wszystkie: punkty rosnąco po dacie, najszybszy wyróżniony, dymek", () => {
    const p = paceSeries(l, "2026-11", "all");
    expect(p.points.map((x) => x.day)).toEqual([1, 9, 15]);
    expect(p.points.find((x) => x.fastest)).toMatchObject({ key: "c", label: "5:18" });
    expect(p.points[2]).toMatchObject({ label: "5:51", tooltip: "Długi bieg · 15.11 · 5:51 /km" });
    expect(p.domain).toEqual({ fastS: 300, slowS: 360 });
    expect(p.xTicks).toEqual([1, 8, 15, 22, 30]);
  });
  it("Spokojne: bez interwałów", () => {
    expect(paceSeries(l, "2026-11", "calm").points.map((x) => x.key)).toEqual(["a", "b"]);
  });
  it("brak biegów: bez domeny", () => {
    expect(paceSeries([], "2026-11", "all").domain).toBeNull();
  });
});
