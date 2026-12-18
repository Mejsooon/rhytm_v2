import { describe, expect, it } from "vitest";
import { normalizeSeriesStart } from "./series-start";

describe("normalizeSeriesStart", () => {
  it("weekdays starting on a Saturday → the next Monday", () => {
    // 2026-11-21 is a Saturday
    expect(normalizeSeriesStart("2026-11-21", { freq: "weekdays" })).toBe(
      "2026-11-23",
    );
  });
  it("weekdays on a working day stay unchanged", () => {
    expect(normalizeSeriesStart("2026-11-17", { freq: "weekdays" })).toBe(
      "2026-11-17",
    );
  });
  it("custom Mon+Wed starting on a Tuesday → Wednesday", () => {
    expect(
      normalizeSeriesStart("2026-11-17", { freq: "custom", byWeekday: [1, 3] }),
    ).toBe("2026-11-18");
  });
  it("daily and weekly stay unchanged", () => {
    expect(normalizeSeriesStart("2026-11-21", { freq: "daily" })).toBe(
      "2026-11-21",
    );
    expect(normalizeSeriesStart("2026-11-21", { freq: "weekly" })).toBe(
      "2026-11-21",
    );
  });
  it("no repetition → unchanged", () => {
    expect(normalizeSeriesStart("2026-11-21", null)).toBe("2026-11-21");
  });
});
