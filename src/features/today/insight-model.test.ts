import { describe, expect, it } from "vitest";
import type { OccStatus, TodayBlock } from "./status-model";
import { mostMoved, timeWindows, weekInsight } from "./insight-model";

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

function dane(): TodayBlock[] {
  const nauka = { title: "Nauka do kolokwium", blockId: "nauka", startMin: 1140 };
  return [
    ...["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"].map((d) => blok(d, "done")),
    blok("2026-12-01", "missed", nauka),
    blok("2026-12-02", "missed", nauka),
    blok("2026-12-03", "missed", { title: "Inny", startMin: 1200 }),
    blok("2026-12-04", "done", { title: "Inny", startMin: 1200 }),
  ];
}

describe("timeWindows", () => {
  it("wybiera najlepsze i najgorsze okno 3 h", () => {
    expect(timeWindows(dane(), DZIS)).toEqual({
      best: { from: 10, to: 13, rate: 100, n: 4 },
      worst: { from: 19, to: 22, rate: 25, n: 4 },
    });
  });
  it("pomija decyzję sprzed 29 dni", () => {
    const b = [...dane(), blok("2026-11-09", "missed", { startMin: 600 })];
    expect(timeWindows(b, DZIS)?.best.n).toBe(4);
  });
  it("pomija okno z 2 decyzjami; jedno okno daje null", () => {
    const b = dane().filter((x) => x.startMin === 600 || x.title === "Nauka do kolokwium");
    expect(timeWindows(b, DZIS)).toBeNull();
    expect(timeWindows(dane().filter((x) => x.startMin === 600), DZIS)).toBeNull();
  });
});

describe("mostMoved", () => {
  const OD = "2026-12-07";
  const DO = "2026-12-13";
  it("remis rozstrzyga późniejszy movedAt", () => {
    const b = [
      blok(DZIS, "planned", { title: "Czytanie", moves: 2, movedAt: "2026-12-08T08:00:00Z" }),
      blok(DZIS, "planned", { title: "Nauka", moves: 2, movedAt: "2026-12-08T09:00:00Z" }),
    ];
    expect(mostMoved(b, OD, DO)).toBe("Nauka");
  });
  it("movedAt z poprzedniego tygodnia się nie liczy", () => {
    const b = [blok(DZIS, "planned", { title: "Stare", moves: 5, movedAt: "2026-12-03T09:00:00Z" })];
    expect(mostMoved(b, OD, DO)).toBeNull();
  });
});

describe("weekInsight", () => {
  it("składa zdanie z propozycją przeniesienia", () => {
    const w = weekInsight(dane(), DZIS);
    expect(w).toEqual({
      text: "Bloki rano (10–13) kończysz w 100%, wieczorne (19–22) w 25%. Spróbuj przenieść „Nauka do kolokwium” na przedpołudnie.",
      blockId: "nauka",
      startMin: 600,
    });
  });
  it("bez tytułu z 2 missed zostaje pierwsze zdanie", () => {
    const b = dane().map((x) => (x.blockId === "nauka" ? { ...x, blockId: `x${x.key}`, title: `T${x.key}` } : x));
    const w = weekInsight(b, DZIS);
    expect(w?.text).toBe("Bloki rano (10–13) kończysz w 100%, wieczorne (19–22) w 25%.");
    expect(w?.blockId).toBeNull();
  });
  it("różnica poniżej 15 pkt daje null", () => {
    const b = [
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((d) => blok(`2026-12-${String(d).padStart(2, "0")}`, "done")),
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((d) => blok(`2026-12-${String(d).padStart(2, "0")}`, d === 1 ? "missed" : "done", { startMin: 1140 })),
    ];
    expect(weekInsight(b, DZIS)).toBeNull();
  });
});
