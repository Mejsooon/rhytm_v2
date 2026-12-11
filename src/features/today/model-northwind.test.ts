import { describe, expect, it } from "vitest";
import type { IsoDate } from "@/components/controls/calendar-math";
import type { Occurrence } from "@/features/calendar/occurrences";
import type { TaskRow } from "@/features/tasks/model";
import {
  blockStatus,
  dayBlocksFrom,
  trackedWithDefaults,
} from "./model";

const d = (s: string) => s as IsoDate;

describe("blockStatus", () => {
  const base = { day: d("2026-11-17"), today: d("2026-11-17"), startMin: 600, durationMin: 60, tasksDone: 0, tasksTotal: 0 };
  it("blok w przyszłości jest zaplanowany", () => {
    expect(blockStatus({ ...base, nowMin: 500 })).toBe("planned");
    expect(blockStatus({ ...base, day: d("2026-11-18"), nowMin: 900 })).toBe("planned");
  });
  it("blok trwający teraz jest w toku", () => {
    expect(blockStatus({ ...base, nowMin: 630 })).toBe("running");
  });
  it("blok z zadaniami, żadne zrobione, po czasie, jest pominięty", () => {
    expect(blockStatus({ ...base, nowMin: 700, tasksTotal: 3 })).toBe("skipped");
    expect(blockStatus({ ...base, day: d("2026-11-16"), nowMin: 0, tasksTotal: 2 })).toBe("skipped");
  });
  it("blok bez zadań po czasie jest zrobiony", () => {
    expect(blockStatus({ ...base, nowMin: 700 })).toBe("done");
  });
  it("blok z częścią zadań zrobionych po czasie jest zrobiony", () => {
    expect(blockStatus({ ...base, nowMin: 700, tasksDone: 1, tasksTotal: 3 })).toBe("done");
  });
  it("blok kończący się o północy jest w toku o 23:59", () => {
    expect(blockStatus({ ...base, startMin: 1380, durationMin: 60, nowMin: 1439 })).toBe("running");
  });
});

describe("trackedWithDefaults", () => {
  it("brak klucza: bieg i siłownia włączone, reszta wyłączona", () => {
    const t = trackedWithDefaults({});
    expect(t.run.on).toBe(true);
    expect(t.gym.on).toBe(true);
    expect(t["tenis"]).toBeUndefined();
  });
  it("śmieci w danych są ignorowane", () => {
    expect(trackedWithDefaults(null).run.on).toBe(true);
    expect(trackedWithDefaults([1]).gym.on).toBe(true);
    expect(trackedWithDefaults({ tenis: { on: "tak" } })["tenis"]).toBeUndefined();
  });
});

describe("dayBlocksFrom", () => {
  const wyst = (date: string, key: string): Occurrence => ({
    key,
    blockId: "b1",
    date: d(date),
    startMin: 540,
    durationMin: 90,
    title: "Nauka",
    categoryId: null,
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
  });
  const zad = (done: boolean, occ: string) =>
    ({ id: Math.random().toString(), block_id: "b1", occurrence_date: occ, done }) as unknown as TaskRow;
  it("postęp zadań liczy się po oryginalnej dacie wystąpienia, także po przesunięciu", () => {
    const wynik = dayBlocksFrom(
      [wyst("2026-11-04", "b1:2026-11-03")],
      [zad(true, "2026-11-03"), zad(false, "2026-11-03"), zad(true, "2026-11-04")],
    );
    expect(wynik).toEqual([
      { day: "2026-11-04", startMin: 540, durationMin: 90, tasksDone: 1, tasksTotal: 2, title: "Nauka" },
    ]);
  });
});
