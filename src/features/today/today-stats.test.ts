import { describe, expect, it } from "vitest";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import type { OccStatus, TodayBlock } from "./status-model";
import { weekTable } from "./today-stats";

// Tuesday 2026-12-08; the week Mon 12-07 … Sun 12-13
const TODAY = "2026-12-08";
let n = 0;
function block(day: string, status: OccStatus, o: Partial<TodayBlock> = {}): TodayBlock {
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
const category = (id: string, color: string, name = id): CategoryRow =>
  ({ id, color, name, hidden: false, is_system: false, position: 0, user_id: "u", created_at: null });

describe("weekTable", () => {
  it("category × day: done and planned in hours, Σ, \"Razem\"; without a category at the end as \"Inne\"", () => {
    const t = weekTable(
      [
        block("2026-12-07", "done", { categoryId: "s", durationMin: 120 }),
        block("2026-12-07", "missed", { categoryId: "s", durationMin: 60 }),
        block(TODAY, "partial", { categoryId: "p", durationMin: 30 }),
        block("2026-12-10", "planned", { categoryId: "p", durationMin: 240 }),
        block("2026-12-10", "planned", { durationMin: 60 }),
        block("2026-12-14", "planned", { categoryId: "s" }),
      ],
      [category("s", "#1d4ed8", "Studia"), category("p", "#7c3aed", "Projekty")],
      "2026-12-07",
      TODAY,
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
