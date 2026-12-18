import { describe, expect, it } from "vitest";

import { dragResult, snapMinutes } from "./drag";

const D = "2026-11-17";

describe("snapMinutes", () => {
  it("rounds to a 15-minute step", () => {
    expect(snapMinutes(487)).toBe(480);
    expect(snapMinutes(488)).toBe(495);
  });
});

describe("dragResult — creating", () => {
  it("a range from 600 to 640 includes the last step: 600–645", () => {
    expect(
      dragResult("create", { date: D, min: 600 }, { date: D, min: 640 }),
    ).toEqual({
      date: D,
      startMin: 600,
      durationMin: 45,
    });
  });

  it("dragging up (640 → 600) gives the same range 600–645", () => {
    expect(
      dragResult("create", { date: D, min: 640 }, { date: D, min: 600 }),
    ).toEqual({
      date: D,
      startMin: 600,
      durationMin: 45,
    });
  });

  it("no move gives the minimum of 15 minutes", () => {
    expect(
      dragResult("create", { date: D, min: 600 }, { date: D, min: 601 }),
    ).toEqual({
      date: D,
      startMin: 600,
      durationMin: 15,
    });
  });

  it("does not go past 24:00", () => {
    const result = dragResult(
      "create",
      { date: D, min: 1400 },
      { date: D, min: 1440 },
    );
    expect(result).toEqual({ date: D, startMin: 1395, durationMin: 45 });
  });
});

describe("dragResult — moving", () => {
  it("a 60 min block from 1410 is limited to 1380 (the end at 24:00)", () => {
    expect(
      dragResult(
        "move",
        { date: D, min: 1420 },
        { date: D, min: 1420 },
        { startMin: 1410, durationMin: 60 },
      ),
    ).toEqual({ date: D, startMin: 1380, durationMin: 60 });
  });

  it("moving an hour down", () => {
    expect(
      dragResult(
        "move",
        { date: D, min: 500 },
        { date: D, min: 560 },
        { startMin: 480, durationMin: 30 },
      ),
    ).toEqual({ date: D, startMin: 540, durationMin: 30 });
  });

  it("the start does not go below 0", () => {
    expect(
      dragResult(
        "move",
        { date: D, min: 100 },
        { date: D, min: 0 },
        { startMin: 30, durationMin: 60 },
      ),
    ).toEqual({ date: D, startMin: 0, durationMin: 60 });
  });

  it("moving to another day keeps the duration", () => {
    expect(
      dragResult(
        "move",
        { date: D, min: 500 },
        { date: "2026-11-19", min: 500 },
        { startMin: 480, durationMin: 90 },
      ),
    ).toEqual({ date: "2026-11-19", startMin: 480, durationMin: 90 });
  });

  it("returns null without the original", () => {
    expect(
      dragResult("move", { date: D, min: 500 }, { date: D, min: 560 }),
    ).toBeNull();
  });
});

describe("dragResult — resizing", () => {
  it("extends the end, the start stays", () => {
    expect(
      dragResult(
        "resize",
        { date: D, min: 540 },
        { date: D, min: 600 },
        { startMin: 480, durationMin: 60 },
      ),
    ).toEqual({ date: D, startMin: 480, durationMin: 120 });
  });

  it("below 15 minutes gives 15", () => {
    expect(
      dragResult(
        "resize",
        { date: D, min: 540 },
        { date: D, min: 400 },
        { startMin: 480, durationMin: 60 },
      ),
    ).toEqual({ date: D, startMin: 480, durationMin: 15 });
  });

  it("the end does not go past 24:00", () => {
    expect(
      dragResult(
        "resize",
        { date: D, min: 1380 },
        { date: D, min: 1440 },
        { startMin: 1320, durationMin: 60 },
      ),
    ).toEqual({ date: D, startMin: 1320, durationMin: 120 });
  });
});
