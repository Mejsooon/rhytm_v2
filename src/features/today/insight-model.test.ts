import { describe, expect, it } from "vitest";
import type { OccStatus, TodayBlock } from "./status-model";
import { startInsight } from "./insight-model";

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

describe("startInsight", () => {
  // 26 blocks at 10:00 (24 done, 2 of them partially) and 13 after 18:00 (8 done) in the last 4 weeks
  function history(): TodayBlock[] {
    const result: TodayBlock[] = [];
    for (let i = 0; i < 26; i++) {
      result.push(block(`2026-11-${String(11 + (i % 20)).padStart(2, "0")}`, i < 22 ? "done" : i < 24 ? "partial" : "missed", { startMin: 600 }));
    }
    for (let i = 0; i < 13; i++) {
      result.push(block(`2026-11-${String(11 + i).padStart(2, "0")}`, i < 8 ? "done" : "missed", { startMin: 1140 }));
    }
    return result;
  }

  it("the best start span before 18:00 against after 18:00, data for \"Skąd to wiem?\", the candidate to move", () => {
    const study = block(TODAY, "planned", { title: "Nauka do kolokwium", startMin: 1110, durationMin: 90 });
    const insight = startInsight([...history(), study, block(TODAY, "pending", { startMin: 1200 })], TODAY);
    expect(insight).toEqual({
      n: 39,
      doneCount: 32,
      ready: true,
      best: { from: 10, to: 13, done: 24, n: 26, rate: 92 },
      evening: { done: 8, n: 13, rate: 62 },
      candidate: { blockId: study.blockId, origDate: TODAY, title: "Nauka do kolokwium", startMin: 1110, durationMin: 90 },
    });
  });

  it("under 20 done → ready: false; no decisions → empty spans", () => {
    expect(startInsight([block(TODAY, "done"), block(TODAY, "done"), block(TODAY, "missed")], TODAY)).toMatchObject({
      n: 3,
      doneCount: 2,
      ready: false,
      best: { from: 10, to: 13, rate: 67 },
      evening: null,
    });
    expect(startInsight([], TODAY)).toEqual({ n: 0, doneCount: 0, ready: false, best: null, evening: null, candidate: null });
  });
});
