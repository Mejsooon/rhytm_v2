import { describe, expect, it } from "vitest";

import { datesFrom, planUse, type Planned } from "./plan-limit";

const planned = (kind: Planned["kind"], from: string, days: number): Planned => ({ kind, dates: datesFrom(from, days) });
const WEEK = planned("week", "2026-11-23", 7);

describe("planUse", () => {
  it("counts the first plan, and the same kind on at least half of its days is free", () => {
    expect(planUse(WEEK, [])).toBe("counts");
    expect(planUse(WEEK, [WEEK])).toBe("free");
    expect(planUse(planned("week", "2026-11-26", 7), [WEEK])).toBe("free");
    expect(planUse(planned("week", "2026-11-27", 7), [WEEK])).toBe("counts");
  });

  it("counts other days and another kind", () => {
    expect(planUse(planned("week", "2026-11-30", 7), [WEEK])).toBe("counts");
    expect(planUse(planned("run", "2026-11-23", 28), [WEEK])).toBe("counts");
    expect(planUse(planned("gym", "2026-11-23", 28), [planned("run", "2026-11-23", 28)])).toBe("counts");
    expect(planUse(planned("meals", "2026-11-23", 7), [WEEK])).toBe("counts");
  });

  it("does not count meals of one or two days, and they do not make a longer plan free", () => {
    const short = planned("meals", "2026-11-23", 2);
    expect(planUse(short, [])).toBe("free");
    expect(planUse(planned("meals", "2026-11-23", 7), [short])).toBe("counts");
    // Of a week it does not hold
    expect(planUse(planned("week", "2026-11-23", 1), [])).toBe("counts");
  });

  it("a free correction does not open the days after it", () => {
    expect(planUse(planned("week", "2026-11-26", 7), [WEEK])).toBe("free");
    expect(planUse(planned("week", "2026-11-29", 7), [WEEK])).toBe("counts");
  });
});
