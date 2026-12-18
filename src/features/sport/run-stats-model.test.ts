import { describe, expect, it } from "vitest";

import { runStats } from "./run-stats-model";
import { run, sportData } from "./sport-test-data";

const { profile } = sportData();
// Tuesday 17.11.2026, 16:20
const c = { today: "2026-11-17", nowMin: 16 * 60 + 20 };
const stat = (items: ReturnType<typeof run>[], easy = false, p = profile) => runStats(items, p, c, easy);
let n = 0;
const b = (date: string, km: number, s: number, changes: Parameters<typeof run>[2] = {}) =>
  run(`a1000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, date, { distanceKm: km, durationS: s, startMin: 600, ...changes });

describe("runStats", () => {
  it("easy runs leave out intervals, threshold runs and races", () => {
    const items = [
      b("2026-11-03", 10, 3600, { runKind: "easy" }),
      b("2026-11-05", 5, 1500, { runKind: "intervals" }),
      b("2026-11-06", 5, 1500, { runKind: "tempo" }),
      b("2026-11-07", 5, 1500, { runKind: "race" }),
      b("2026-11-08", 10, 3700, { runKind: "long" }),
    ];
    const allRuns = stat(items);
    const easyRuns = stat(items, true);
    expect(allRuns.pace.points).toHaveLength(5);
    expect(easyRuns.pace.points.map((p) => p.item.runKind)).toEqual(["easy", "long"]);
    // The average and caption change, the best pace and the number of runs do not
    expect(easyRuns.readouts[2]).toMatchObject({ v: "6:05", sub: "z 2 spokojnych" });
    expect(allRuns.readouts[2].sub).toBe("z 5 biegów");
    expect(easyRuns.readouts[5]).toEqual(allRuns.readouts[5]);
    expect(easyRuns.readouts[4]).toEqual(allRuns.readouts[4]);
  });

  it("the best pace counts runs from 1 km", () => {
    const stats = stat([b("2026-11-03", 0.5, 100), b("2026-11-04", 5, 1500), b("2026-10-01", 0.2, 30)]);
    expect(stats.readouts[5]).toMatchObject({ v: "5:00", sub: "Spokojny · 4.11" });
    expect(stats.records.find((r) => r.label === "Najszybsze tempo")).toMatchObject({ value: "5:00 /km", when: "4.11" });
    expect(stats.recordKeys).not.toContain(stats.rows.find((i) => i.distanceKm === 0.5)!.key);
    expect(stats.pace.points.map((p) => [p.item.distanceKm, p.best])).toEqual([[0.5, false], [5, true]]);
    expect(stat([b("2026-11-03", 0.5, 100)]).pace.points[0].best).toBe(false);
  });

  it("the average pace is weighted by distance", () => {
    // 2 km at 6:00 and 10 km at 5:00: simple average 5:30, weighted 5:10
    const stats = stat([b("2026-11-03", 2, 720), b("2026-11-04", 10, 3000)]);
    expect(stats.pace.avgS).toBeCloseTo(3720 / 12, 5);
    expect(stats.readouts[2].v).toBe("5:10");
  });

  it("one run gives a point and an average", () => {
    const stats = stat([b("2026-11-03", 10, 3510)]);
    expect(stats.pace.points).toHaveLength(1);
    expect(stats.pace.points[0]).toMatchObject({ paceS: 351, best: true });
    expect(stats.pace.avgS).toBe(351);
  });

  it("no runs: empty lists, no NaN", () => {
    const stats = stat([]);
    expect(stats.weeks).toHaveLength(8);
    expect(stats.weeks.every((t) => t.km === 0 && t.plannedKm === 0)).toBe(true);
    expect(stats.weeks.at(-1)).toMatchObject({ current: true, label: "ten tydz." });
    expect(stats.pace).toEqual({ points: [], avgS: null });
    expect([stats.rows, stats.records, stats.kinds]).toEqual([[], [], []]);
    expect(stats.next).toBeNull();
    // A goal of 25 km without a plan: a gap that plans a run
    expect(stats.gap?.action).toMatchObject({ kind: "plan", what: "run" });
    expect(JSON.stringify(stats.readouts)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("the fastest 10 km takes runs of 9.8–10.4 km", () => {
    const items = [
      b("2026-10-01", 9.7, 2000), // too short, although the fastest
      b("2026-10-02", 10.5, 2100), // too long
      b("2026-10-03", 9.8, 3300),
      b("2026-10-04", 10.4, 3200),
      b("2025-03-04", 10, 3400, { runKind: "race" }),
    ];
    const record = stat(items).records.find((r) => r.label === "Najszybsze 10 km");
    expect(record).toEqual({ label: "Najszybsze 10 km", value: "53:20", when: "4.10" });
  });

  it("the most in a week respects the start of the week from the profile", () => {
    // Sunday 8.11 and Monday 9.11: in one week only when it starts on Sunday
    const items = [b("2026-11-08", 10, 3600), b("2026-11-09", 8, 2900)];
    const inWeek = (p: typeof profile) => stat(items, false, p).records.find((r) => r.label === "Najwięcej w tygodniu");
    expect(inWeek({ ...profile, weekStart: "mon" })).toEqual({ label: "Najwięcej w tygodniu", value: "10,0 km", when: "2–8.11" });
    expect(inWeek({ ...profile, weekStart: "sun" })).toEqual({ label: "Najwięcej w tygodniu", value: "18,0 km", when: "8–14.11" });
  });

  it.each([
    [1, "1 niezrobiony"],
    [2, "2 niezrobione"],
    [5, "5 niezrobionych"],
  ])("plural form of missed runs: %i", (count, text) => {
    const items = Array.from({ length: count }, (_, i) => b(`2026-11-0${i + 2}`, 10, 0, { planned: true, durationS: null }));
    expect(stat(items).readouts.find((r) => r.k === "Biegi")?.sub).toContain(text);
  });

  it("month table: the current plan and a missed run without numbers, descending; a future plan is next", () => {
    const items = [
      b("2026-11-01", 8, 2900),
      b("2026-11-12", 10, 3600, { planned: true, durationS: null, startMin: 600 }), // missed
      b("2026-11-17", 10, 0, { planned: true, durationS: null, startMin: 16 * 60, durationMin: 60 }), // live
      b("2026-11-21", 14, 0, { planned: true, durationS: null, title: "Długi bieg" }),
      b("2026-10-30", 5, 1700),
    ];
    const stats = stat(items);
    expect(stats.rows.map((i) => i.date)).toEqual(["2026-11-17", "2026-11-12", "2026-11-01"]);
    expect(stats.next?.title).toBe("Długi bieg");
    expect(stats.weeks.at(-1)).toMatchObject({ km: 0, plannedKm: 24 });
  });
});
