import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

import { QUESTIONS } from "./questions";
import { isMock, renderReport, runAll } from "./run";

// Calls the real model and costs money: ASSISTANT_EVAL=1 and a gateway key (AI_GATEWAY_API_KEY or VERCEL_OIDC_TOKEN) are
// needed, or ASSISTANT_MOCK=1 to check only the harness. ASSISTANT_EVAL_MODEL="anthropic/claude-sonnet-5.5" tries another
// model, ASSISTANT_EVAL_ONLY="health" asks one kind, every question 4 times.
const ONLY = process.env.ASSISTANT_EVAL_ONLY;

describe.skipIf(process.env.ASSISTANT_EVAL !== "1")("assistant quality test", () => {
  beforeAll(() => {
    if (!isMock() && !process.env.AI_GATEWAY_API_KEY && !process.env.VERCEL_OIDC_TOKEN) {
      throw new Error("Brak klucza: ustaw AI_GATEWAY_API_KEY (albo VERCEL_OIDC_TOKEN), a do sprawdzenia samego narzędzia ASSISTANT_MOCK=1.");
    }
  });

  it("answers the 25 questions and writes the report", { timeout: 20 * 60_000 }, async () => {
    const questions = QUESTIONS.filter((q) => !ONLY || q.kind === ONLY).flatMap((q) => Array.from({ length: ONLY ? 4 : 1 }, () => q));
    const results = await runAll(questions, 5);
    const file = path.resolve(process.cwd(), ".superpowers", isMock() ? "assistant-eval-mock.md" : ONLY ? `assistant-eval-${ONLY}.md` : "assistant-eval.md");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, renderReport(results));
    console.log(`Raport: ${file}`);
    expect(results).toHaveLength(questions.length);
    expect(results.length).toBeGreaterThan(0);
  });
});
