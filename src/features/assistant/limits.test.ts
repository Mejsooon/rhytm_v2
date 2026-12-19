import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ASSISTANT_LIMITS } from "./limits";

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
