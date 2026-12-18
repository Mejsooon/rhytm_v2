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
  it("a future block is planned", () => {
    expect(blockStatus({ ...base, nowMin: 500 })).toBe("planned");
    expect(blockStatus({ ...base, day: d("2026-11-18"), nowMin: 900 })).toBe("planned");
  });
  it("a block running now is in progress", () => {
    expect(blockStatus({ ...base, nowMin: 630 })).toBe("running");
  });
  it("a block with tasks, none done, past its time, is skipped", () => {
    expect(blockStatus({ ...base, nowMin: 700, tasksTotal: 3 })).toBe("skipped");
    expect(blockStatus({ ...base, day: d("2026-11-16"), nowMin: 0, tasksTotal: 2 })).toBe("skipped");
  });
  it("a block without tasks past its time is done", () => {
    expect(blockStatus({ ...base, nowMin: 700 })).toBe("done");
  });
  it("a block with some tasks done past its time is done", () => {
    expect(blockStatus({ ...base, nowMin: 700, tasksDone: 1, tasksTotal: 3 })).toBe("done");
  });
  it("a block ending at midnight is in progress at 23:59", () => {
    expect(blockStatus({ ...base, startMin: 1380, durationMin: 60, nowMin: 1439 })).toBe("running");
  });
});

describe("trackedWithDefaults", () => {
  it("no key: run and gym on, the rest off", () => {
    const t = trackedWithDefaults({});
    expect(t.run.on).toBe(true);
    expect(t.gym.on).toBe(true);
    expect(t["tenis"]).toBeUndefined();
  });
  it("junk in the data is ignored", () => {
    expect(trackedWithDefaults(null).run.on).toBe(true);
    expect(trackedWithDefaults([1]).gym.on).toBe(true);
    expect(trackedWithDefaults({ tenis: { on: "yes" } })["tenis"]).toBeUndefined();
  });
});

describe("dayBlocksFrom", () => {
  const occurrence = (date: string, key: string): Occurrence => ({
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
  const task = (done: boolean, occ: string) =>
    ({ id: Math.random().toString(), block_id: "b1", occurrence_date: occ, done }) as unknown as TaskRow;
  it("task progress is counted by the original date of the occurrence, also after a move", () => {
    const result = dayBlocksFrom(
      [occurrence("2026-11-04", "b1:2026-11-03")],
      [task(true, "2026-11-03"), task(false, "2026-11-03"), task(true, "2026-11-04")],
    );
    expect(result).toEqual([
      { day: "2026-11-04", startMin: 540, durationMin: 90, tasksDone: 1, tasksTotal: 2, title: "Nauka" },
    ]);
  });
});
