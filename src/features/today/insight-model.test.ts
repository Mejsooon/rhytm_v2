import { describe, expect, it } from "vitest";
import type { OccStatus, TodayBlock } from "./status-model";
import { startInsight } from "./insight-model";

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

describe("startInsight", () => {
  // 26 bloków 10:00 (24 zrobione, w tym 2 częściowo) i 13 po 18:00 (8 zrobionych) w ostatnich 4 tygodniach
  function historia(): TodayBlock[] {
    const wynik: TodayBlock[] = [];
    for (let i = 0; i < 26; i++) {
      wynik.push(blok(`2026-11-${String(11 + (i % 20)).padStart(2, "0")}`, i < 22 ? "done" : i < 24 ? "partial" : "missed", { startMin: 600 }));
    }
    for (let i = 0; i < 13; i++) {
      wynik.push(blok(`2026-11-${String(11 + i).padStart(2, "0")}`, i < 8 ? "done" : "missed", { startMin: 1140 }));
    }
    return wynik;
  }

  it("najlepsze okno startu do 18:00 kontra po 18:00, dane do „Skąd to wiem?”, kandydat do przeniesienia", () => {
    const nauka = blok(DZIS, "planned", { title: "Nauka do kolokwium", startMin: 1110, durationMin: 90 });
    const w = startInsight([...historia(), nauka, blok(DZIS, "pending", { startMin: 1200 })], DZIS);
    expect(w).toEqual({
      n: 39,
      doneCount: 32,
      ready: true,
      best: { from: 10, to: 13, done: 24, n: 26, rate: 92 },
      evening: { done: 8, n: 13, rate: 62 },
      candidate: { blockId: nauka.blockId, origDate: DZIS, title: "Nauka do kolokwium", startMin: 1110, durationMin: 90 },
    });
  });

  it("poniżej 20 zrobionych → ready: false; bez decyzji → puste okna", () => {
    expect(startInsight([blok(DZIS, "done"), blok(DZIS, "done"), blok(DZIS, "missed")], DZIS)).toMatchObject({
      n: 3,
      doneCount: 2,
      ready: false,
      best: { from: 10, to: 13, rate: 67 },
      evening: null,
    });
    expect(startInsight([], DZIS)).toEqual({ n: 0, doneCount: 0, ready: false, best: null, evening: null, candidate: null });
  });
});
