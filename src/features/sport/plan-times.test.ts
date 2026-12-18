import { describe, expect, it } from "vitest";

import { findClash, freeTimes, minutesTo, type BusyItem } from "./plan-times";

const DAY = "2026-11-18";
const MORNING = { today: "2026-11-17", nowMin: 600 };
const busyItem = (startMin: number, endMin: number, day = DAY): BusyItem => ({ day, startMin, endMin, title: "Blok" });

describe("freeTimes", () => {
  it("empty day: one slot per part of the day, 17:30 in the evening", () => {
    expect(freeTimes([], DAY, 60, MORNING)).toEqual([
      { label: "rano", startMin: 420, until: null },
      { label: "po południu", startMin: 720, until: null },
      { label: "wieczorem", startMin: 1050, until: null },
    ]);
  });

  it("avoids busy hours and says until when it is free", () => {
    const result = freeTimes([busyItem(420, 450), busyItem(540, 660), busyItem(1080, 1200)], DAY, 55, MORNING);
    // 17:30 overlaps the block from 18:00, and 17:00 fits
    expect(result.map((t) => [t.startMin, t.until])).toEqual([[450, 540], [720, 1080], [1020, 1080]]);
  });

  it("does not suggest hours that have passed today, and a workout that is too long gets no slot after 22:30", () => {
    expect(freeTimes([], "2026-11-17", 60, { today: "2026-11-17", nowMin: 16 * 60 }).map((t) => t.startMin)).toEqual([990, 1050]);
    expect(freeTimes([busyItem(420, 1290)], DAY, 90, MORNING)).toEqual([]);
  });

  it("a block of the previous day past midnight takes the morning", () => {
    expect(freeTimes([busyItem(1380, 1440 + 450, "2026-11-17")], DAY, 30, MORNING)[0].startMin).toBe(450);
  });
});

describe("minutesTo", () => {
  it("an end past midnight counts up to 6 hours, a later one stays an error", () => {
    expect(minutesTo(1380, 30)).toBe(90);
    expect(minutesTo(1050, 1020)).toBe(-30);
    expect(minutesTo(1050, 1110)).toBe(60);
  });
});

describe("findClash", () => {
  it("a block of the previous day past midnight is a clash and shows its own hours", () => {
    expect(findClash([busyItem(1380, 1500, "2026-11-17")], DAY, 30, 30)).toMatchObject({ startMin: 1380, endMin: 60 });
    expect(findClash([busyItem(600, 660)], DAY, 660, 30)).toBeUndefined();
  });
});
