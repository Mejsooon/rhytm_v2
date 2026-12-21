import { describe, expect, it } from "vitest";

import type { Slot } from "../../changes/targets";
import { otherSlot, withOthers } from "./other-slot";

const at = (date: string, hour: number, durationMin = 60): Slot => ({ date, startMin: hour * 60, durationMin }) as Slot;
const NOW = { today: "2026-11-23", nowMin: 480 } as const;
const ok = (a: Slot, b: Slot) => a.date !== b.date || a.startMin + a.durationMin <= b.startMin || b.startMin + b.durationMin <= a.startMin;

describe("otherSlot", () => {
  it("takes the nearest free start on the same day, at least an hour away", () => {
    const old = at("2026-11-24", 10);
    expect(otherSlot(old, [], { now: NOW })).toEqual(at("2026-11-24", 9));
    // 9:00 and 11:00 are taken, so 12:00 is the nearest free start
    expect(otherSlot(old, [at("2026-11-24", 11), at("2026-11-24", 8, 180)], { now: NOW })?.startMin).toBe(12 * 60);
  });
  it("does not go into the past", () => {
    expect(otherSlot(at("2026-11-23", 11), [], { now: { today: "2026-11-23", nowMin: 11 * 60 } })?.startMin).toBe(12 * 60);
  });
  it("goes to the same hour of the nearest allowed day when the day is full", () => {
    const full = [at("2026-11-24", 7, 16 * 60)];
    expect(otherSlot(at("2026-11-24", 10), full, { now: NOW, days: ["2026-11-24", "2026-11-26", "2026-11-25"] })).toEqual(at("2026-11-25", 10));
  });
  it("is null when there is nowhere", () => {
    const full = [at("2026-11-24", 7, 16 * 60)];
    expect(otherSlot(at("2026-11-24", 10), full, { now: NOW })).toBeNull();
    expect(otherSlot(at("2026-11-24", 10), full, { now: NOW, days: ["2026-11-24"] })).toBeNull();
  });
});

describe("withOthers", () => {
  it("never puts two chosen slots on each other, whatever the swaps", () => {
    const busy = [at("2026-11-24", 8), at("2026-11-24", 13), at("2026-11-24", 18, 120)];
    const items = [10, 11, 15, 16].map((hour) => ({ name: String(hour), detail: "", slots: [at("2026-11-24", hour)] }));
    const done = withOthers(items, busy, () => ({ now: NOW, days: ["2026-11-24", "2026-11-25"] }));
    expect(done.every((item) => item.slots.length === 2)).toBe(true);
    for (let mask = 0; mask < 16; mask++) {
      const chosen = done.map((item, i) => item.slots[(mask >> i) & 1]);
      chosen.forEach((a, i) => {
        expect(busy.every((b) => ok(a, b))).toBe(true);
        chosen.slice(i + 1).forEach((b) => expect(ok(a, b)).toBe(true));
      });
    }
  });
  it("leaves one slot where there is no other time", () => {
    const [item] = withOthers([{ name: "x", detail: "", slots: [at("2026-11-24", 10)] }], [at("2026-11-24", 7, 16 * 60)], () => ({ now: NOW }));
    expect(item.slots).toHaveLength(1);
  });
});
