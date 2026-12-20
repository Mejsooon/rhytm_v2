import { describe, expect, it } from "vitest";

import { runSimple } from "./run-simple";

// Calls the real model and costs money: ASSISTANT_EVAL=simple with ANTHROPIC_API_KEY. ASSISTANT_EVAL_ONLY="q,c" or
// "q1,q23,c5" asks only these questions and commands; nothing new starts above ASSISTANT_EVAL_MAX_USD (1 by default).
describe.skipIf(process.env.ASSISTANT_EVAL !== "simple")("the trial of the agent", () => {
  it("asks the questions and the commands", { timeout: 20 * 60_000 }, async () => {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error("Brak klucza: ustaw ANTHROPIC_API_KEY.");
    const { file, done, skipped } = await runSimple("test-results/prosty-agent", { only: process.env.ASSISTANT_EVAL_ONLY, maxUsd: Number(process.env.ASSISTANT_EVAL_MAX_USD ?? 1) });
    console.log(`Raport: ${file}${skipped > 0 ? `; pominięte przez limit kosztu: ${skipped}` : ""}`);
    expect(done.length).toBeGreaterThan(0);
  });
});
