import { describe, expect, it } from "vitest";

import type { SportItem } from "./model";
import { monthReadouts, MUTED, ownReadouts, ownSummary, sportKpis, timeBySport } from "./stats-model";
import { sportData } from "./sport-test-data";

const CLOCK = { today: "2026-11-17", nowMin: 600 };

function item(over: Partial<SportItem>): SportItem {
  return {
    key: "k", kind: "run", sessionId: "s", templateId: null, date: "2026-11-10", startMin: 600, durationMin: 60,
    title: "Spokojny", planned: false, showInCalendar: true, distanceKm: 10, durationS: 3600, kcal: null,
    difficulty: null, runKind: null, note: null, startLocal: null, endLocal: null, skipReason: null, feeling: null, ...over,
  };
}

const sampleDetails = () => {
  const d = sportData();
  return { exercises: d.exercises, setsHistory: d.setsHistory, templates: d.templates, profile: d.profile };
};

describe("monthReadouts", () => {
  it("empty account: no NaN, no badges", () => {
    const r = monthReadouts([], { ...sampleDetails(), setsHistory: [] }, CLOCK);
    expect(r.map((x) => x.name)).toEqual(["Bieg w listopadzie", "Rekordy w listopadzie", "Treningi w listopadzie", "Siłownia w listopadzie"]);
    expect(r.map((x) => x.value)).toEqual(["0,0 km", "0", "0", "0 kg"]);
    expect(r.every((x) => x.tri === undefined)).toBe(true);
    expect(JSON.stringify(r)).not.toContain("NaN");
  });

  it("badge: more or the same as in the previous month", () => {
    const items = [
      item({ key: "a", date: "2026-11-03", distanceKm: 8 }),
      item({ key: "b", date: "2026-11-05", distanceKm: 8 }),
      item({ key: "c", date: "2026-10-05", distanceKm: 10 }),
      item({ key: "d", date: "2026-10-06", kind: "other", title: "Tenis", distanceKm: null }),
    ];
    const r = monthReadouts(items, { ...sampleDetails(), setsHistory: [] }, CLOCK);
    expect(r[0]).toMatchObject({ value: "16,0 km", text: "w październiku 10,0 km", tri: { dir: "up", h: "+6,0 km więcej niż w październiku" } });
    // November: 2 workouts, October: 2
    expect(r[2]).toMatchObject({ value: "2", text: "niezrobione: 0" });
    expect(r[2].tri).toMatchObject({ dir: "eq", h: "Tyle samo co w październiku" });
  });
});

describe("sportKpis", () => {
  const goal = { key: "km" as const, label: "Bieg", done: 10, planned: 14.5, goal: 25, missing: 0.5 };
  const month = ["a", "b", "c", "d"].map((name) => ({ name, value: "1", text: "" }));

  it("always four tiles: goals of the week first, the month fills the rest", () => {
    expect(sportKpis([goal], month).map((k) => k.name)).toEqual(["Bieg w tym tygodniu", "a", "b", "c"]);
    expect(sportKpis([], month)).toHaveLength(4);
    expect(sportKpis([goal], month)[0]).toMatchObject({ value: "10 z 25 km", text: "razem z planem 24,5 km" });
  });
});

describe("timeBySport", () => {
  it("one sport has 100%", () => {
    const t = timeBySport([item({ date: "2026-11-10" })], "mon", CLOCK);
    expect(t.month).toEqual([{ name: "Bieg", color: "#c2410c", minutes: 60, pct: 100 }]);
  });

  it("percentages add up to 100, and time counts durationS or the length of the entry", () => {
    const items = [
      item({ key: "a", date: "2026-11-02", durationS: 3600 }),
      item({ key: "b", kind: "gym", date: "2026-11-03", durationS: null, durationMin: 60, distanceKm: null }),
      item({ key: "c", kind: "other", title: "Tenis", color: "#2f5fd0", date: "2026-11-04", durationS: 3600, distanceKm: null }),
    ];
    const t = timeBySport(items, "mon", CLOCK);
    expect(t.month.map((s) => s.pct).reduce((a, b) => a + b, 0)).toBe(100);
    expect(t.month.map((s) => s.name).sort()).toEqual(["Bieg", "Siłownia", "Tenis"]);
    expect(t.month.find((s) => s.name === "Siłownia")?.minutes).toBe(60);
  });

  it("empty account: 8 weeks, average and maximum are null", () => {
    const t = timeBySport([], "mon", CLOCK);
    expect(t.month).toEqual([]);
    expect(t.weeks).toHaveLength(8);
    expect(t.weeks.at(-1)).toMatchObject({ label: "ten tydz.", current: true, minutes: 0 });
    expect(t.weeks[0].label).toBe("28.09");
    expect(t.avgMin).toBeNull();
    expect(t.max).toBeNull();
  });

  it("weeks: minutes by sport, average of 7 past weeks, maximum with a label", () => {
    const items = [
      item({ key: "a", date: "2026-11-09", durationS: 6000 }), // week from 9.11, 100 min
      item({ key: "b", date: "2026-11-02", durationS: 3600 }), // 60 min
      item({ key: "c", date: "2026-11-17", durationS: 1200 }), // current, 20 min
      item({ key: "d", date: "2026-11-18", planned: true, durationS: null }), // a plan does not count
    ];
    const t = timeBySport(items, "mon", CLOCK);
    expect(t.weeks.at(-1)).toMatchObject({ minutes: 20, current: true });
    expect(t.weeks.at(-2)).toMatchObject({ label: "9.11", minutes: 100, current: false });
    expect(t.weeks.at(-2)?.segments).toEqual([{ name: "Bieg", color: "#c2410c", minutes: 100 }]);
    expect(t.avgMin).toBe(23);
    expect(t.max).toEqual({ minutes: 100, label: "9.11" });
  });
});

describe("MUTED", () => {
  it("muted shades from the mockup", () => {
    expect(MUTED["#c2410c"]).toBe("#e3a687");
    expect(MUTED["#475569"]).toBe("#a3adbb");
  });
});

describe("monthReadouts: boundaries", () => {
  it("January compares with December of the previous year", () => {
    const items = [item({ key: "a", date: "2027-01-05", distanceKm: 12 }), item({ key: "b", date: "2026-12-20", distanceKm: 10 })];
    const r = monthReadouts(items, { ...sampleDetails(), setsHistory: [] }, { today: "2027-01-15", nowMin: 600 });
    expect(r[0]).toMatchObject({ name: "Bieg w styczniu", text: "w grudniu 10,0 km", tri: { h: "+2,0 km więcej niż w grudniu" } });
  });

  it("September takes \"we\"", () => {
    const r = monthReadouts([], { ...sampleDetails(), setsHistory: [] }, { today: "2026-10-15", nowMin: 600 });
    expect(r[0].text).toBe("we wrześniu 0,0 km");
  });

  it("a difference below 0.05 km is \"=\", and a drop has no badge", () => {
    const items = [item({ key: "a", date: "2026-11-05", distanceKm: 10.02 }), item({ key: "b", date: "2026-10-20", distanceKm: 10 })];
    expect(monthReadouts(items, { ...sampleDetails(), setsHistory: [] }, CLOCK)[0].tri?.dir).toBe("eq");
    expect(monthReadouts([{ ...items[0], distanceKm: 9 }, items[1]], { ...sampleDetails(), setsHistory: [] }, CLOCK)[0].tri).toBeUndefined();
  });
});

describe("timeBySport: names regardless of case", () => {
  it("\"Tenis\" and \"tenis\" are one sport, spelled like the first one", () => {
    const t = timeBySport([
      item({ key: "a", kind: "other", title: "Tenis", date: "2026-11-02", distanceKm: null }),
      item({ key: "b", kind: "other", title: "tenis", date: "2026-11-03", distanceKm: null }),
    ], "mon", CLOCK);
    expect(t.month).toHaveLength(1);
    expect(t.month[0]).toMatchObject({ name: "Tenis", minutes: 120 });
  });
});

describe("ownReadouts", () => {
  it("empty data: no NaN and no badges", () => {
    const r = ownReadouts([], "Pole dance", CLOCK);
    expect(r.map((x) => x.name)).toEqual(["Sesje w listopadzie", "Czas w listopadzie", "Średnia trudność", "Niezrobione w listopadzie"]);
    expect(r.map((x) => x.value)).toEqual(["0", "0 h", "—", "0"]);
    expect(r.every((x) => x.tri === undefined)).toBe(true);
    expect(JSON.stringify(r)).not.toContain("NaN");
  });

  it("counts sessions, time, difficulty and a badge on growth", () => {
    const entry = (key: string, date: string, over: Partial<SportItem> = {}) => item({ key, kind: "other", title: "Pole dance", date, distanceKm: null, ...over });
    const r = ownReadouts([
      entry("a", "2026-11-03", { difficulty: 6 }), entry("b", "2026-11-10", { difficulty: 8 }),
      entry("c", "2026-11-12", { planned: true, skippedAt: "2026-11-12T10:00:00Z" }), entry("d", "2026-10-05"),
      item({ key: "r", date: "2026-11-04" }),
    ], "pole dance", CLOCK);
    expect(r[0]).toMatchObject({ value: "2", text: "w październiku 1", tri: { dir: "up", h: "+1 sesja więcej niż w październiku" } });
    expect(r[1]).toMatchObject({ value: "2 h", tri: { h: "+1 h więcej niż w październiku" } });
    expect(r[2]).toMatchObject({ value: "7 z 10", text: "ostatnio 8 z 10" });
    expect(r[3].value).toBe("1");
  });
});

describe("ownSummary", () => {
  const entry = (key: string, date: string, over: Partial<SportItem> = {}) => item({ key, kind: "other", title: "Pole dance", date, distanceKm: null, ...over });

  it("without sessions: empty values, no NaN", () => {
    const r = ownSummary([item({ key: "r" })], "Pole dance", CLOCK);
    expect(r).toMatchObject({ last: null, count: 0, avgMin: null, avgDifficulty: null, lastDifficulty: null });
  });

  it("the last session with its note, averages of the current month, plans and missed ones left out", () => {
    const r = ownSummary(
      [
        entry("a", "2026-10-20", { note: "stara" }),
        entry("b", "2026-11-03", { durationS: 3600, difficulty: 5 }),
        entry("c", "2026-11-12", { durationS: 5400, difficulty: 7, note: " ayesha " }),
        entry("d", "2026-11-19", { planned: true, durationS: null }),
      ],
      "pole dance",
      CLOCK,
    );
    expect(r).toMatchObject({ last: { note: "ayesha", date: "2026-11-12" }, count: 2, avgMin: 75, avgDifficulty: 6, lastDifficulty: 7, monthIn: "listopadzie" });
  });
});
