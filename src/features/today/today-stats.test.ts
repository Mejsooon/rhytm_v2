import { describe, expect, it } from "vitest";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import type { OccStatus, TodayBlock } from "./status-model";
import {
  blockStreak,
  dayHero,
  doneKpi,
  focusToday,
  nextUp,
  topCategory,
  weekBars,
  weekCounts,
  weekPlanKpi,
  weekTable,
} from "./today-stats";

// Wtorek 2026-12-08; tydzień pn 12-07 … nd 12-13
const DZIS = "2026-12-08";
let n = 0;
function blok(day: string, status: OccStatus, o: Partial<TodayBlock> = {}): TodayBlock {
  n += 1;
  return {
    key: `b${n}:${day}`,
    blockId: `b${n}`,
    origDate: day,
    day,
    startMin: 600,
    durationMin: 60,
    title: `Blok ${n}`,
    categoryId: null,
    tasksDone: 0,
    tasksTotal: 0,
    status,
    reason: null,
    moves: 0,
    movedAt: null,
    decidedAt: null,
    ...o,
  };
}
const kat = (id: string, color: string, name = id): CategoryRow =>
  ({ id, color, name, hidden: false, is_system: false, position: 0, user_id: "u", created_at: null });

describe("dayHero", () => {
  it("6 bloków: 2 zrobione, 1 trwa, 3 przed Tobą", () => {
    const bl = [
      ...["done", "done", "running", "planned", "planned", "planned"].map((s) => blok(DZIS, s as OccStatus)),
      blok("2026-12-09", "planned"),
    ];
    const h = dayHero(bl, DZIS);
    expect(h.title).toBe("2 z 6 bloków za Tobą");
    expect(h.segments).toEqual(["ok", "ok", "lv", "", "", ""]);
    expect(h.label).toBe("2 zrobione · 1 trwa · 3 przed Tobą");
  });
  it("4 z 6 zrobionych: Dobry rytm", () => {
    const bl = [...Array(4).fill("done"), "planned", "planned"].map((s) => blok(DZIS, s as OccStatus));
    expect(dayHero(bl, DZIS).title).toBe("Dobry rytm: 4 z 6 bloków za Tobą");
  });
  it("jeden blok: 'bloku'; do potwierdzenia i kilka trwających w podpisie", () => {
    expect(dayHero([blok(DZIS, "planned")], DZIS).title).toBe("0 z 1 bloku za Tobą");
    const h = dayHero([blok(DZIS, "pending"), blok(DZIS, "running"), blok(DZIS, "running")], DZIS);
    expect(h.label).toBe("0 zrobione · 2 trwają · 1 do potwierdzenia");
  });
  it("brak bloków dziś", () => {
    const h = dayHero([blok("2026-12-07", "done")], DZIS);
    expect(h).toMatchObject({ done: 0, total: 0, segments: [], title: "0 z 0 bloków za Tobą" });
  });
  it("wszystkie niepotwierdzone: puste segmenty", () => {
    const h = dayHero([blok(DZIS, "pending"), blok(DZIS, "pending")], DZIS);
    expect(h.segments).toEqual(["", ""]);
    expect(h.pending).toBe(2);
  });
  it("powyżej 12 bloków: 12 segmentów proporcjonalnie", () => {
    const bl = [...Array(12).fill("done"), ...Array(12).fill("planned")].map((s) => blok(DZIS, s as OccStatus));
    const h = dayHero(bl, DZIS);
    expect(h.segments).toHaveLength(12);
    expect(h.segments.filter((s) => s === "ok")).toHaveLength(6);
  });
});

describe("weekCounts", () => {
  it("tydzień od niedzieli pomija sobotę przed zakresem", () => {
    const bl = [
      blok("2026-12-05", "done"), // sobota przed
      blok("2026-12-06", "done"),
      blok("2026-12-07", "missed"),
      blok("2026-12-08", "pending"),
      blok("2026-12-09", "running"),
      blok("2026-12-10", "planned"),
    ];
    expect(weekCounts(bl, "2026-12-06", "2026-12-12")).toEqual({
      done: 1,
      pending: 1,
      missed: 1,
      planned: 2,
      total: 5,
    });
  });
  it("pusty tydzień", () => {
    expect(weekCounts([], "2026-12-07", "2026-12-13")).toEqual({
      done: 0,
      pending: 0,
      missed: 0,
      planned: 0,
      total: 0,
    });
  });
});

describe("blockStreak", () => {
  it("dni bez bloków neutralne, dziś bez done nie przerywa", () => {
    const bl = [blok("2026-12-05", "done"), blok("2026-12-07", "done"), blok(DZIS, "planned")];
    expect(blockStreak(bl, DZIS)).toBe(2);
  });
  it("wczoraj tylko missed → 0", () => {
    expect(blockStreak([blok("2026-12-07", "missed"), blok(DZIS, "planned")], DZIS)).toBe(0);
  });
  it("dzień z samym pending przerywa", () => {
    expect(blockStreak([blok("2026-12-06", "done"), blok("2026-12-07", "pending")], DZIS)).toBe(0);
  });
  it("dziś done zwiększa serię; brak bloków = 0", () => {
    expect(blockStreak([blok(DZIS, "done"), blok("2026-12-07", "done")], DZIS)).toBe(2);
    expect(blockStreak([], DZIS)).toBe(0);
  });
});

describe("focusToday", () => {
  it("1,5 h dziś, śr. 3 h → -90 min", () => {
    const bl = [
      blok(DZIS, "done", { durationMin: 90 }),
      blok(DZIS, "missed", { durationMin: 600 }),
      blok("2026-12-07", "done", { durationMin: 360 }),
    ];
    // początek tygodnia w niedzielę 12-06: dwa dni wstecz (nd + pn), razem 6 h
    expect(focusToday(bl, DZIS, "2026-12-06")).toEqual({ hours: 1.5, avgH: 3, deltaMin: -90 });
  });
  it("pierwszy dzień tygodnia: bez średniej", () => {
    expect(focusToday([blok(DZIS, "done")], DZIS, DZIS)).toEqual({ hours: 1, avgH: null, deltaMin: null });
  });
  it("brak done dziś", () => {
    expect(focusToday([], DZIS, "2026-12-07")).toEqual({ hours: 0, avgH: 0, deltaMin: 0 });
  });
});

describe("doneKpi", () => {
  it("9 done, 3 missed, 2 pending, 1 running → 64% z 14; poprzedni 56% → +8", () => {
    const bl = [
      ...Array(9).fill("done"),
      ...Array(3).fill("missed"),
      ...Array(2).fill("pending"),
      "running",
    ].map((s) => blok("2026-12-07", s as OccStatus));
    const prev = [...Array(14).fill("done"), ...Array(11).fill("missed")].map((s) =>
      blok("2026-11-30", s as OccStatus),
    );
    expect(doneKpi([...bl, ...prev], "2026-12-07", DZIS, 600)).toEqual({
      percent: 64,
      done: 9,
      ended: 14,
      deltaPoints: 8,
    });
  });
  it("bez minionych: null; bez poprzedniego tygodnia: bez delty", () => {
    expect(doneKpi([blok(DZIS, "planned")], "2026-12-07", DZIS, 600)).toEqual({
      percent: null,
      done: 0,
      ended: 0,
      deltaPoints: null,
    });
    expect(doneKpi([blok(DZIS, "done")], "2026-12-07", DZIS, 600).deltaPoints).toBeNull();
  });
});

describe("weekBars", () => {
  const kats = [
    kat("a", "#1d4ed8"),
    kat("b", "#15803d"),
    kat("c", "#c2410c"),
    kat("d", "#a16207"),
    kat("e", "#7c3aed"),
  ];
  it("4 kategorie + Inne, pastele, stany dni", () => {
    const bl = [
      blok("2026-12-07", "done", { categoryId: "a", durationMin: 240 }),
      blok("2026-12-07", "missed", { categoryId: "a", durationMin: 600 }),
      blok("2026-12-07", "done", { categoryId: "b", durationMin: 120 }),
      blok("2026-12-07", "done", { categoryId: "c", durationMin: 90 }),
      blok("2026-12-07", "done", { categoryId: "d", durationMin: 60 }),
      blok(DZIS, "pending", { categoryId: "e", durationMin: 30 }),
      blok("2026-12-10", "planned", { categoryId: "a", durationMin: 60 }),
    ];
    const w = weekBars(bl, kats, "2026-12-07", DZIS, "week");
    expect(w.legend.map((l) => l.key)).toEqual(["a", "b", "c", "d", "inne"]);
    expect(w.legend[0].color).toBe("#8fb0f0");
    expect(w.days.map((d) => d.state)).toEqual(["past", "today", "plan", "plan", "plan", "plan", "plan"]);
    expect(w.days[0].total).toBe(8.5); // bez missed
    expect(w.days[1].segs).toEqual([{ key: "inne", hours: 0.5 }]);
    expect(w.days[3].label).toBe("czw 10");
    expect(w.days[0].label).toBe("pn 7");
    expect(w.max).toBe(9);
  });
  it("pusty tydzień: max 4, bez legendy; poprzedni liczy tylko done", () => {
    expect(weekBars([], kats, "2026-12-07", DZIS, "week")).toMatchObject({ legend: [], max: 4 });
    const w = weekBars([blok("2026-12-10", "planned", { categoryId: "a" })], kats, "2026-11-30", DZIS, "prev");
    expect(w.days.every((d) => d.state === "past")).toBe(true);
  });
});

describe("topCategory", () => {
  it("pomija missed i bloki bez kategorii", () => {
    const kats = [kat("a", "#1d4ed8", "Praca"), kat("b", "#15803d", "Sport")];
    const bl = [
      blok("2026-12-07", "missed", { categoryId: "a", durationMin: 600 }),
      blok("2026-12-07", "done", { durationMin: 600 }),
      blok("2026-12-08", "done", { categoryId: "b", durationMin: 90 }),
      blok("2026-12-09", "planned", { categoryId: "a", durationMin: 60 }),
    ];
    expect(topCategory(bl, kats, "2026-12-07", "2026-12-13")).toEqual({ name: "Sport", hours: 1.5 });
    expect(topCategory([], kats, "2026-12-07", "2026-12-13")).toBeNull();
  });
});

describe("nextUp", () => {
  it("pierwszy planned dziś, inaczej pierwszy jutro", () => {
    const a = blok(DZIS, "planned", { startMin: 900 });
    const b = blok(DZIS, "planned", { startMin: 700 });
    const j = blok("2026-12-09", "planned", { startMin: 480 });
    expect(nextUp([a, b, j], DZIS)).toBe(b);
    expect(nextUp([blok(DZIS, "done"), j], DZIS)).toBe(j);
    expect(nextUp([blok(DZIS, "done")], DZIS)).toBeNull();
  });
});

describe("częściowo = zrobione", () => {
  it("weekCounts liczy partial jako done", () => {
    expect(weekCounts([blok(DZIS, "partial"), blok(DZIS, "missed")], DZIS, DZIS)).toMatchObject({ done: 1, missed: 1 });
  });
});

describe("weekPlanKpi", () => {
  it("% zrobionych z tych, których termin minął, i różnica do 4 tygodni (łącznie)", () => {
    const k = weekPlanKpi(
      [
        blok("2026-12-07", "done"),
        blok("2026-12-07", "partial"),
        blok(DZIS, "missed"),
        blok(DZIS, "planned"),
        // 4 poprzednie tygodnie: 1 z 2 = 50%
        blok("2026-11-10", "done"),
        blok("2026-12-06", "missed"),
        // Sprzed 4 tygodni — nie liczy się
        blok("2026-11-08", "missed"),
      ],
      "2026-12-07",
      DZIS,
    );
    expect(k).toEqual({ percent: 67, done: 2, ended: 3, avgPercent: 50, deltaPoints: 17 });
  });

  it("bez zakończonych bloków → null", () => {
    expect(weekPlanKpi([blok(DZIS, "planned")], "2026-12-07", DZIS)).toMatchObject({ percent: null, deltaPoints: null });
  });
});

describe("weekTable", () => {
  it("kategoria × dzień: zrobione i plan w godzinach, Σ, Razem; bez kategorii na końcu jako „Inne”", () => {
    const t = weekTable(
      [
        blok("2026-12-07", "done", { categoryId: "s", durationMin: 120 }),
        blok("2026-12-07", "missed", { categoryId: "s", durationMin: 60 }),
        blok(DZIS, "partial", { categoryId: "p", durationMin: 30 }),
        blok("2026-12-10", "planned", { categoryId: "p", durationMin: 240 }),
        blok("2026-12-10", "planned", { durationMin: 60 }),
        blok("2026-12-14", "planned", { categoryId: "s" }),
      ],
      [kat("s", "#1d4ed8", "Studia"), kat("p", "#7c3aed", "Projekty")],
      "2026-12-07",
      DZIS,
    );
    expect(t.days.map((d) => `${d.label}:${d.state}`)).toEqual([
      "pn 7:past",
      "wt 8:today",
      "śr 9:plan",
      "cz 10:plan",
      "pt 11:plan",
      "sb 12:plan",
      "nd 13:plan",
    ]);
    expect(t.rows.map((r) => [r.name, r.sum])).toEqual([
      ["Projekty", { done: 0.5, plan: 4.5 }],
      ["Studia", { done: 2, plan: 3 }],
      ["Inne", { done: 0, plan: 1 }],
    ]);
    expect(t.rows[1].cells[0]).toEqual({ done: 2, plan: 3 });
    expect(t.total.cells[3]).toEqual({ done: 0, plan: 5 });
    expect(t.total.sum).toEqual({ done: 2.5, plan: 8.5 });
  });
});
