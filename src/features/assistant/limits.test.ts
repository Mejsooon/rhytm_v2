import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ASSISTANT_LIMITS, COST_LIMITS, limitReached } from "./limits";

describe("ASSISTANT_LIMITS", () => {
  it("matches assistant_limit in the migration for all nine plan and kind pairs", () => {
    const sql = readFileSync("supabase/migrations/20270106100000_assistant_agent.sql", "utf8");
    const body = sql.slice(sql.indexOf("function public.assistant_limit"));
    for (const kind of ["question", "deep", "plan"] as const) {
      const line = body.split("\n").find((l) => l.includes(`when '${kind}' then`))!;
      for (const plan of ["free", "pro", "ultra"] as const) {
        const value = Number(new RegExp(`when '${plan}' then (\\d+)`).exec(line)?.[1]);
        expect(ASSISTANT_LIMITS[plan][kind], `${plan}/${kind}`).toBe(value);
      }
    }
  });
});

describe("COST_LIMITS", () => {
  it("matches assistant_cost_limit in the migration", () => {
    const sql = readFileSync("supabase/migrations/20270109100000_assistant_cost_limit.sql", "utf8");
    const line = sql.split("\n").find((l) => l.includes("case p_plan when"))!;
    for (const plan of ["free", "pro", "ultra"] as const) expect(COST_LIMITS[plan], plan).toBe(Number(new RegExp(`when '${plan}' then (\\d+)`).exec(line)?.[1]));
  });

  it("either of the two limits ends the month", () => {
    expect(limitReached("free", { question: 29, spent: 2.99 })).toBeNull();
    expect(limitReached("free", { question: 30, spent: 0 })).toBe("question");
    expect(limitReached("free", { question: 4, spent: 3.01 })).toBe("cost");
    expect(limitReached("pro", { question: 4, spent: 3.01 })).toBeNull();
  });
});
