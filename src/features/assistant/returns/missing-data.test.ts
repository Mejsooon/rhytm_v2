import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addDays } from "@/features/calendar/view-range";
import { NOW, planDb, TODAY, uid, USER } from "../changes/test-plan";
import { isEnough, measureNeeds, type NeedKey } from "./missing-data";

let db: ReturnType<typeof planDb>;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  db = planDb();
  for (const table of ["sleep_logs", "blocks", "block_statuses", "block_exceptions", "tasks"]) db.tables[table] = [];
});
afterEach(() => void vi.useRealTimers());

// Nights and blocks this many days ago
const nights = (...ago: number[]) => void (db.tables.sleep_logs = ago.map((n) => ({ user_id: USER, date: addDays(TODAY, -n), slept_at: "23:00:00", woke_at: "07:00:00", feeling: null, tags: [], note: null, wakeups: null })));
function blocks(status: string | null, ...ago: number[]) {
  for (const n of ago) {
    const [id, date] = [uid(`b${db.tables.blocks.length}`), addDays(TODAY, -n)];
    db.tables.blocks.push({ id, user_id: USER, title: "x", category_id: null, note: null, start_local: `${date}T08:00:00`, duration_min: 60, timezone: "Europe/Warsaw", recurrence: null, remind: false, created_at: "2026-11-01", updated_at: "2026-11-01" });
    db.tables.block_statuses.push({ block_id: id, user_id: USER, occurrence_date: date, status, reason: null, moves: 0, moved_at: null, decided_at: null });
  }
}
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const measure = (...needs: NeedKey[]) => measureNeeds(db.client as never, USER, needs, TODAY);

describe("measureNeeds", () => {
  it("is enough with 10 nights in 30 days, and an older night does not count", async () => {
    nights(...range(20, 29));
    const need = await measure("nights");
    expect(need).toEqual({ rows: [{ key: "nights", have: 10, need: 10 }], expectedOn: null });
    expect(isEnough(need)).toBe(true);
    nights(...range(21, 30));
    expect((await measure("nights")).rows[0].have).toBe(9);
  });

  it("counts blocks of 28 days done also in part, but not missed and not confirmed", async () => {
    blocks("done", ...range(1, 9), 27, 28);
    blocks("partial", 3);
    blocks("missed", 4);
    blocks(null, 5);
    expect((await measure("blocks")).rows).toEqual([{ key: "blocks", have: 11, need: 20 }]);
  });

  it("gives the day when the pace of the last 14 days fills the window", async () => {
    nights(1, 3, 5, 7, 9, 11, 13);
    expect(await measure("nights")).toEqual({ rows: [{ key: "nights", have: 7, need: 10 }], expectedOn: "2026-11-23" });
  });

  it("a fresh account is not slowed down by the days before its first entry", async () => {
    nights(0, 1, 2);
    blocks("done", 0, 0, 1, 1, 2, 2);
    expect(await measure("nights", "blocks")).toEqual({ rows: [{ key: "nights", have: 3, need: 10 }, { key: "blocks", have: 6, need: 20 }], expectedOn: "2026-11-24" });
  });

  it("gives no day to blocks that would need longer than their own 28 days", async () => {
    // 9 in 13 days are 19.4 in 28 days, and 20.8 in the 30 days of the nights
    blocks("done", ...Array<number>(9).fill(12));
    expect((await measure("blocks")).expectedOn).toBeNull();
  });

  it("gives no day when the pace is too slow, also when old nights leave the window before the last one comes", async () => {
    nights(5, 13);
    expect((await measure("nights")).expectedOn).toBeNull();
    nights(2, 8, 12, ...range(24, 29));
    expect(await measure("nights")).toEqual({ rows: [{ key: "nights", have: 9, need: 10 }], expectedOn: null });
    nights();
    expect(await measure("nights")).toEqual({ rows: [{ key: "nights", have: 0, need: 10 }], expectedOn: null });
  });
});
