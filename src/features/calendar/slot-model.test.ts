import { describe, expect, it } from "vitest";

import { dayPieces, firstSlot, latestStart, parseSlotTime, searchFrom, type SlotBusy, type SlotItem } from "./slot-model";

// Tuesday 17.11.2026, 16:20
const CLOCK = { today: "2026-11-17", nowMin: 980 };
const item = (over: Partial<SlotItem> = {}): SlotItem => ({
  key: "b1:2026-11-18", title: "Nauka", date: "2026-11-18", startMin: 1110, durationMin: 90, workout: false, ...over,
});
const busy = (day: string, startMin: number, endMin: number): SlotBusy => ({ key: `${day}${startMin}`, title: "X", color: "#000000", day, startMin, endMin });

describe("starting slot", () => {
  it("a future item being moved stays where it is", () => {
    expect(searchFrom(item(), false, CLOCK)).toBeNull();
    expect(firstSlot(item(), null, [])).toEqual({ date: "2026-11-18", startMin: 1110 });
  });

  it("a past item starts today while its time is still ahead, otherwise tomorrow", () => {
    expect(searchFrom(item({ date: "2026-11-16" }), false, CLOCK)).toBe("2026-11-17");
    expect(searchFrom(item({ date: "2026-11-16", startMin: 480 }), false, CLOCK)).toBe("2026-11-18");
  });

  it("a copy starts after the original and never in the past", () => {
    expect(searchFrom(item(), true, CLOCK)).toBe("2026-11-19");
    expect(searchFrom(item({ date: "2026-11-02", startMin: 480 }), true, CLOCK)).toBe("2026-11-18");
  });

  it("skips days with that time taken, also by something from before midnight", () => {
    expect(firstSlot(item(), "2026-11-19", [busy("2026-11-19", 1080, 1140)])).toEqual({ date: "2026-11-20", startMin: 1110 });
    expect(firstSlot(item({ startMin: 0 }), "2026-11-19", [busy("2026-11-18", 1380, 1470)])?.date).toBe("2026-11-20");
    const full = Array.from({ length: 9 }, (_, i) => busy(`2026-11-${17 + i}`, 0, 1440));
    expect(firstSlot(item(), "2026-11-19", full)?.date).toBe("2026-11-19");
  });

  it("a copy stays in its week: without a free day there is no proposal", () => {
    const taken = ["2026-11-19", "2026-11-20", "2026-11-21"].map((d) => busy(d, 1080, 1200));
    expect(firstSlot(item(), "2026-11-19", taken, "2026-11-22")?.date).toBe("2026-11-22");
    expect(firstSlot(item(), "2026-11-19", taken, "2026-11-21")).toBeNull();
    expect(firstSlot(item({ date: "2026-11-22" }), "2026-11-23", [], "2026-11-22")).toBeNull();
  });
});

it("a block must end by midnight, a workout may not", () => {
  expect(latestStart(item())).toBe(1350);
  expect(latestStart(item({ workout: true }))).toBe(1425);
});

it("the typed time", () => {
  expect(["18:30", "18.30", "1830", " 7:05 "].map(parseSlotTime)).toEqual([1110, 1110, 1110, 425]);
  expect(["", "25:00", "18:7", "abc"].map(parseSlotTime)).toEqual([null, null, null, null]);
});

it("an item over midnight is visible on both days", () => {
  const late = busy("2026-11-18", 1380, 1470);
  expect(dayPieces([late], "2026-11-18")).toMatchObject([{ from: 1380, to: 1440 }]);
  expect(dayPieces([late], "2026-11-19")).toMatchObject([{ from: 0, to: 30 }]);
  expect(dayPieces([late], "2026-11-20")).toEqual([]);
});
