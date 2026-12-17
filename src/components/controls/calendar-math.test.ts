import { describe, expect, it } from "vitest";
import {
  buildMonthGrid,
  formatDatePl,
  monthTitlePl,
  todayIso,
} from "./calendar-math";

describe("calendar-math", () => {
  it("the grid of November 2026 starts on Monday", () => {
    const g = buildMonthGrid(2026, 10, "mon"); // 2026-11-01 is a Sunday
    expect(g).toHaveLength(42);
    expect(g[0]).toEqual({ date: "2026-10-26", inMonth: false });
    expect(g[6]).toEqual({ date: "2026-11-01", inMonth: true });
  });

  it("week starting on Sunday", () => {
    expect(buildMonthGrid(2026, 10, "sun")[0]).toEqual({
      date: "2026-11-01",
      inMonth: true,
    });
  });

  it("number of days in February, also in a leap year", () => {
    expect(
      buildMonthGrid(2027, 1, "mon").filter((c) => c.inMonth),
    ).toHaveLength(28);
    expect(
      buildMonthGrid(2028, 1, "mon").filter((c) => c.inMonth),
    ).toHaveLength(29);
  });

  it("formats dates and month titles in Polish", () => {
    expect(formatDatePl("2026-11-16")).toBe("16.11.2026");
    expect(monthTitlePl(2026, 0)).toBe("styczeń 2026");
    expect(monthTitlePl(2026, 11)).toBe("grudzień 2026");
  });

  it("todayIso returns YYYY-MM-DD in the given time zone", () => {
    expect(todayIso("Pacific/Kiritimati")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
