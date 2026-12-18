import { describe, expect, it } from "vitest";

import { monthSummary } from "./month-summary";

describe("monthSummary", () => {
  it("the done/total summary only for past days", () => {
    const s = ["done", "partial", "missed", "pending"] as const;
    expect(monthSummary("2026-11-16", "2026-11-17", [...s])).toEqual({ done: 2, total: 4 });
    expect(monthSummary("2026-11-17", "2026-11-17", [...s])).toBeNull();
    expect(monthSummary("2026-11-18", "2026-11-17", [...s])).toBeNull();
  });

  it("skips planned and running; a day without decided blocks has no summary", () => {
    expect(monthSummary("2026-11-10", "2026-11-17", ["done", "planned", "running"])).toEqual({ done: 1, total: 1 });
    expect(monthSummary("2026-11-10", "2026-11-17", ["planned"])).toBeNull();
    expect(monthSummary("2026-11-10", "2026-11-17", [])).toBeNull();
  });
});
