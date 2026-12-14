import { describe, expect, it } from "vitest";

import { calcKind, exerciseReadouts, exerciseRecords, exerciseSessions, inRange, metrics, nextGoal } from "./exercise-stats";
import { seriaTreningu } from "./gym-test-data";
import type { GymSetRow } from "./model";

const seria = (id: string, nr: number, kg: number | null, powt: number | null, zmiany: Partial<GymSetRow> = {}) => ({
  ...seriaTreningu(id, "s", "e", 1, nr, kg, powt, true),
  ...zmiany,
});
const sesja = (id: string, day: string, sets: GymSetRow[]) => ({
  sessionId: id,
  startLocal: `${day}T16:00:00`,
  title: "Push",
  completed: true,
  sets,
});

const historia = [
  sesja("a", "2026-11-05", [seria("a1", 1, 60, 8)]),
  sesja("b", "2026-11-12", [
    seria("b0", 1, 100, 5, { set_type: "W" }),
    seria("b1", 2, 70, 6),
    seria("b2", 3, 90, 3, { set_type: "D" }),
  ]),
];

describe("liczby ćwiczenia", () => {
  const sesje = exerciseSessions(historia, "e", "wr", null);

  it("rozgrzewka nie liczy się nigdzie, drop set tylko do objętości", () => {
    expect(sesje[1].volume).toBe(70 * 6 + 90 * 3);
    expect(sesje[1].heaviest?.kg).toBe(70);
    expect(sesje[1].rm).toBe(84);
    expect(sesje[1].working.map((s) => s.id)).toEqual(["b1"]);
  });

  it("rekordy z datą i plakietką „nowy” z ostatniego treningu", () => {
    const r = exerciseRecords(sesje, "wr");
    expect(r.map((x) => [x.label, x.value, x.day, x.fresh])).toEqual([
      ["Szacowany 1RM", "84 kg", "2026-11-12", true],
      ["Najcięższa seria", "70 × 6", "2026-11-12", true],
      ["Najwięcej powtórzeń", "60 × 8", "2026-11-05", false],
      ["Objętość treningu", "690 kg", "2026-11-12", true],
    ]);
  });

  it("czas: najdłuższa seria i łączny czas", () => {
    const plank = exerciseSessions(
      [sesja("a", "2026-11-05", [seria("p1", 1, null, null, { duration_s: 60 }), seria("p2", 2, null, null, { duration_s: 45 })])],
      "e",
      "dur",
      null,
    );
    expect(exerciseRecords(plank, "dur").map((x) => x.value)).toEqual(["01:00", "01:45"]);
    expect(nextGoal(plank[0], "8–10", "dur")).toBeNull();
  });

  const po = (kg: number | null, powt: number, zakres: string | null, kind: "wr" | "bw" | "wbw" = "wr") =>
    nextGoal(exerciseSessions([sesja("a", "2026-11-05", [seria("x", 1, kg, powt)])], "e", kind, 72)[0], zakres, kind);

  it("cel: +1 powtórzenie w zakresie, +2,5 kg po dojściu do góry", () => {
    expect(po(72.5, 5, "5–8")).toEqual({ goal: "72,5 × 6", last: "72,5 × 5", change: "+1 powtórzenie" });
    expect(po(72.5, 8, "5–8")).toEqual({ goal: "75 × 5", last: "72,5 × 8", change: "+2,5 kg" });
    expect(po(40, 5, "5")?.goal).toBe("42,5 × 5");
    expect(po(40, 5, null)?.goal).toBe("40 × 6");
    expect(po(40, 12, "AMRAP")?.goal).toBe("40 × 13");
    expect(po(null, 12, "8–10", "bw")?.goal).toBe("13 powt.");
    expect(po(10, 10, "8–10", "wbw")?.goal).toBe("mc + 12,5 × 8");
  });

  it("niezakończone treningi i treningi bez wyniku są pomijane", () => {
    expect(exerciseSessions([{ ...historia[0], completed: false }], "e", "wr", null)).toEqual([]);
    expect(exerciseSessions([sesja("c", "2026-11-05", [seria("c1", 1, 60, null)])], "e", "wr", null)).toEqual([]);
  });
});

describe("zakres, rodzaje i odczyt", () => {
  const dzien = (id: string, day: string, serie: [number | null, number][]) =>
    sesja(id, day, serie.map(([kg, r], i) => seria(`${id}${i}`, i + 1, kg, r)));
  const dane = [
    dzien("a", "2026-08-10", [[60, 6]]),
    dzien("b", "2026-10-15", [[65, 6], [67.5, 5]]),
    dzien("c", "2026-11-12", [[70, 6], [72.5, 5]]),
  ];
  const sesje = exerciseSessions(dane, "e", "wr", null);

  it("zakres po datach: 3 mies., 6 mies., wszystko", () => {
    expect(inRange(sesje, "2026-11-17", "3m").map((s) => s.id)).toEqual(["b", "c"]);
    expect(inRange(sesje, "2026-11-17", "6m").map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(inRange(sesje, "2027-06-01", "all")).toHaveLength(3);
    expect(inRange(sesje, "2027-06-01", "6m")).toEqual([]);
  });

  it("masa ciała bez wagi liczy się po powtórzeniach, bez 1RM i kilogramów", () => {
    expect(calcKind("wbw", null)).toBe("bw");
    expect(calcKind("wbw", 72)).toBe("wbw");
    expect(calcKind("dur", null)).toBe("dur");
    expect(metrics("bw").map((m) => m.key)).toEqual(["reps", "totalReps"]);
    expect(metrics("wr").map((m) => m.key)).toEqual(["rm", "heaviest", "volume"]);
    const pompki = exerciseSessions([dzien("a", "2026-11-05", [[null, 10]]), dzien("b", "2026-11-12", [[null, 12], [null, 8]])], "e", "bw", 72);
    expect(pompki.map((s) => [s.reps, s.totalReps, s.record])).toEqual([[10, 10, false], [12, 20, true]]);
    expect(exerciseRecords(pompki, "bw").map((r) => [r.label, r.value, r.fresh])).toEqual([
      ["Najwięcej powtórzeń", "12 powt.", true],
      ["Powtórzenia w treningu", "20 powt.", true],
    ]);
    const remis = exerciseSessions([dzien("a", "2026-11-05", [[null, 12]]), dzien("b", "2026-11-12", [[null, 12]])], "e", "bw", 72);
    expect(exerciseRecords(remis, "bw")[0]).toMatchObject({ value: "12 powt.", day: "2026-11-12" });
  });

  it("odczyt ze znaczkami do poprzedniego treningu i postępem od pierwszego", () => {
    const r = exerciseReadouts(sesje, "wr", "wr");
    expect(r.map((x) => x.k)).toEqual(["Szac. 1RM", "Najlepsza seria", "Objętość ostatnio", "Postęp od sierpnia"]);
    expect(r[0]).toMatchObject({ v: "84,5", u: "kg", sub: "z serii 72,5 × 5" });
    expect(r[0].tri).toMatchObject({ dir: "up", h: "+5,5 kg więcej niż 15.10" });
    expect(r[1]).toMatchObject({ v: "72,5 × 5", sub: "12.11 · rekord" });
    expect(r[3]).toMatchObject({ v: "+12,5", u: "kg", sub: "najcięższa seria: 60 → 72,5 kg" });
  });

  it("różnica, która zaokrągla się do zera, to „=”", () => {
    // 10 000 → 10 040 kg to 0,4%, 10 000 → 10 060 kg to 1%
    const objetosc = (kg: number) => exerciseReadouts(exerciseSessions([dzien("a", "2026-11-05", [[100, 100]]), dzien("b", "2026-11-12", [[kg, 100]])], "e", "wr", null), "wr", "wr")[2].tri;
    expect(objetosc(100.4)).toMatchObject({ dir: "eq", h: "Tyle samo co 05.11" });
    expect(objetosc(100.6)).toMatchObject({ dir: "up", h: "+1% więcej niż 05.11" });
  });

  it("jeden trening: bez znaczków i bez postępu", () => {
    const r = exerciseReadouts(sesje.slice(0, 1), "wr", "wr");
    expect(r.map((x) => x.k)).toEqual(["Szac. 1RM", "Najlepsza seria", "Objętość ostatnio"]);
    expect(r.some((x) => x.tri)).toBe(false);
  });

  it("masa ciała: odczyt tylko z powtórzeń", () => {
    const pompki = exerciseSessions([dzien("a", "2026-11-05", [[null, 10]]), dzien("b", "2026-11-12", [[null, 12]])], "e", "bw", 72);
    const r = exerciseReadouts(pompki, "bw", "bw");
    expect(r.map((x) => x.k)).toEqual(["Najwięcej powtórzeń", "Powtórzenia ostatnio", "Postęp od listopada"]);
    expect(r[0]).toMatchObject({ v: "12", u: "powt." });
    expect(r.some((x) => `${x.v}${x.u}${x.sub}`.includes("kg"))).toBe(false);
  });
});

