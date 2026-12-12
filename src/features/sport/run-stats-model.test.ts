import { describe, expect, it } from "vitest";

import { runStats } from "./run-stats-model";
import { bieg, daneSportu } from "./sport-test-data";

const { profile } = daneSportu();
// Wtorek 17.11.2026, 16:20
const c = { today: "2026-11-17", nowMin: 16 * 60 + 20 };
const stat = (items: ReturnType<typeof bieg>[], easy = false, p = profile) => runStats(items, p, c, easy);
let n = 0;
const b = (date: string, km: number, s: number, zmiany: Parameters<typeof bieg>[2] = {}) =>
  bieg(`a1000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, date, { distanceKm: km, durationS: s, startMin: 600, ...zmiany });

describe("runStats", () => {
  it("Spokojne pomija interwały, tempo i zawody", () => {
    const items = [
      b("2026-11-03", 10, 3600, { runKind: "easy" }),
      b("2026-11-05", 5, 1500, { runKind: "intervals" }),
      b("2026-11-06", 5, 1500, { runKind: "tempo" }),
      b("2026-11-07", 5, 1500, { runKind: "race" }),
      b("2026-11-08", 10, 3700, { runKind: "long" }),
    ];
    const wszystkie = stat(items);
    const spokojne = stat(items, true);
    expect(wszystkie.pace.points).toHaveLength(5);
    expect(spokojne.pace.points.map((p) => p.item.runKind)).toEqual(["easy", "long"]);
    // Średnia i podpis zmieniają się, najszybsze tempo i liczba biegów nie
    expect(spokojne.readouts[2]).toMatchObject({ v: "6:05", sub: "z 2 spokojnych" });
    expect(wszystkie.readouts[2].sub).toBe("z 5 biegów");
    expect(spokojne.readouts[5]).toEqual(wszystkie.readouts[5]);
    expect(spokojne.readouts[4]).toEqual(wszystkie.readouts[4]);
  });

  it("najszybsze tempo liczy biegi od 1 km", () => {
    const w = stat([b("2026-11-03", 0.5, 100), b("2026-11-04", 5, 1500), b("2026-10-01", 0.2, 30)]);
    expect(w.readouts[5]).toMatchObject({ v: "5:00", sub: "Spokojny · 4.11" });
    expect(w.records.find((r) => r.label === "Najszybsze tempo")).toMatchObject({ value: "5:00 /km", when: "4.11" });
    expect(w.recordKeys).not.toContain(w.rows.find((i) => i.distanceKm === 0.5)!.key);
    expect(w.pace.points.map((p) => [p.item.distanceKm, p.best])).toEqual([[0.5, false], [5, true]]);
    expect(stat([b("2026-11-03", 0.5, 100)]).pace.points[0].best).toBe(false);
  });

  it("średnie tempo jest ważone dystansem", () => {
    // 2 km w 6:00 i 10 km w 5:00: średnia prosta 5:30, ważona 5:10
    const w = stat([b("2026-11-03", 2, 720), b("2026-11-04", 10, 3000)]);
    expect(w.pace.avgS).toBeCloseTo(3720 / 12, 5);
    expect(w.readouts[2].v).toBe("5:10");
  });

  it("jeden bieg daje punkt i średnią", () => {
    const w = stat([b("2026-11-03", 10, 3510)]);
    expect(w.pace.points).toHaveLength(1);
    expect(w.pace.points[0]).toMatchObject({ paceS: 351, best: true });
    expect(w.pace.avgS).toBe(351);
  });

  it("brak biegów: puste listy, bez NaN", () => {
    const w = stat([]);
    expect(w.weeks).toHaveLength(8);
    expect(w.weeks.every((t) => t.km === 0 && t.plannedKm === 0)).toBe(true);
    expect(w.weeks.at(-1)).toMatchObject({ current: true, label: "ten tydz." });
    expect(w.pace).toEqual({ points: [], avgS: null });
    expect([w.rows, w.records, w.kinds]).toEqual([[], [], []]);
    expect(w.next).toBeNull();
    // Cel 25 km bez planu: luka z „Zaplanuj bieg”
    expect(w.gap?.action).toMatchObject({ kind: "plan", what: "run" });
    expect(JSON.stringify(w.readouts)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("najszybsze 10 km bierze biegi 9,8–10,4 km", () => {
    const items = [
      b("2026-10-01", 9.7, 2000), // za krótki, choć najszybszy
      b("2026-10-02", 10.5, 2100), // za długi
      b("2026-10-03", 9.8, 3300),
      b("2026-10-04", 10.4, 3200),
      b("2025-03-04", 10, 3400, { runKind: "race" }),
    ];
    const rekord = stat(items).records.find((r) => r.label === "Najszybsze 10 km");
    expect(rekord).toEqual({ label: "Najszybsze 10 km", value: "53:20", when: "4.10" });
  });

  it("najwięcej w tygodniu respektuje początek tygodnia z profilu", () => {
    // Niedziela 8.11 i poniedziałek 9.11: razem w jednym tygodniu tylko od niedzieli
    const items = [b("2026-11-08", 10, 3600), b("2026-11-09", 8, 2900)];
    const wTygodniu = (p: typeof profile) => stat(items, false, p).records.find((r) => r.label === "Najwięcej w tygodniu");
    expect(wTygodniu({ ...profile, weekStart: "mon" })).toEqual({ label: "Najwięcej w tygodniu", value: "10,0 km", when: "2–8.11" });
    expect(wTygodniu({ ...profile, weekStart: "sun" })).toEqual({ label: "Najwięcej w tygodniu", value: "18,0 km", when: "8–14.11" });
  });

  it.each([
    [1, "1 niezrobiony"],
    [2, "2 niezrobione"],
    [5, "5 niezrobionych"],
  ])("odmiana niezrobionych biegów: %i", (ile, tekst) => {
    const items = Array.from({ length: ile }, (_, i) => b(`2026-11-0${i + 2}`, 10, 0, { planned: true, durationS: null }));
    expect(stat(items).readouts.find((r) => r.k === "Biegi")?.sub).toContain(tekst);
  });

  it("tabela miesiąca: bieżący plan i niezrobiony bez liczb, malejąco; przyszły plan jest następnym", () => {
    const items = [
      b("2026-11-01", 8, 2900),
      b("2026-11-12", 10, 3600, { planned: true, durationS: null, startMin: 600 }), // niezrobiony
      b("2026-11-17", 10, 0, { planned: true, durationS: null, startMin: 16 * 60, durationMin: 60 }), // trwa
      b("2026-11-21", 14, 0, { planned: true, durationS: null, title: "Długi bieg" }),
      b("2026-10-30", 5, 1700),
    ];
    const w = stat(items);
    expect(w.rows.map((i) => i.date)).toEqual(["2026-11-17", "2026-11-12", "2026-11-01"]);
    expect(w.next?.title).toBe("Długi bieg");
    expect(w.weeks.at(-1)).toMatchObject({ km: 0, plannedKm: 24 });
  });
});
