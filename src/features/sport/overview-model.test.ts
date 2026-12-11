import { describe, expect, it } from "vitest";

import type { SportItem } from "./model";
import { activityDetails, metric, periodRange, periodSummary, runRecords, shiftPeriod, sportRecords, stats } from "./overview-model";
import { daneSportu, SESJA_PUSH, WYCISKANIE } from "./sport-test-data";

function wpis(over: Partial<SportItem>): SportItem {
  return {
    key: "k", kind: "run", sessionId: "s", templateId: null, date: "2026-11-10", startMin: 600, durationMin: 60,
    title: "Spokojny", planned: false, showInCalendar: true, distanceKm: 10, durationS: 3600, kcal: null,
    difficulty: null, runKind: null, note: null, startLocal: null, endLocal: null, skipReason: null, feeling: null, ...over,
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

describe("liczenie przeglądu", () => {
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
