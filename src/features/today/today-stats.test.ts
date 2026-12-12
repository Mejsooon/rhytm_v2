import { describe, expect, it } from "vitest";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import type { OccStatus, TodayBlock } from "./status-model";
import {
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
    habitsDone: 0,
    habitsTotal: 0,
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
