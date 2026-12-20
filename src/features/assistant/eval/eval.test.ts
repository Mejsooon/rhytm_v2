import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

import { COMMANDS } from "./commands";
import { QUESTIONS } from "./questions";
import { runAgentQuestions } from "./run-agent";
import { isMock, renderReport, runAll } from "./run";
import { runPicks } from "./run-picks";
import { runSimple } from "./run-simple";
import { runGaps } from "./run-gaps";
import { countVerdicts, renderCommands, renderRaw, runCommands } from "./run-commands";

// Calls the real model and costs money: ASSISTANT_EVAL=1 and a gateway key (AI_GATEWAY_API_KEY or VERCEL_OIDC_TOKEN) are
// needed, or ASSISTANT_MOCK=1 to check only the harness. ASSISTANT_EVAL_ONLY="health" asks one kind, every question 4 times.
// ASSISTANT_EVAL=commands asks the 42 commands instead, ASSISTANT_EVAL_FIRST=3 only the first ones,
// ASSISTANT_EVAL_FROM=20 starts with the 20th; ASSISTANT_EVAL=picks
// only chooses the sources and the model of questions, without any answer; ASSISTANT_EVAL=gaps asks the 12 questions that should or should
// not bring the card to fill in what is missing.
// ASSISTANT_EVAL_MAX_STEPS=2 with any of them: the second step has to answer.
// ASSISTANT_EVAL=agent asks the 20 questions of the agent trial with the search, ASSISTANT_EVAL_ONLY="1,2,3" only these
// numbers. It starts no question that could go over ASSISTANT_EVAL_MAX_USD (1 by default).
// ASSISTANT_EVAL=simple tries the simple agent with ANTHROPIC_API_KEY; ASSISTANT_EVAL_ONLY="q,c" or "q1,q23,c5".
const ONLY = process.env.ASSISTANT_EVAL_ONLY;

const MODE = process.env.ASSISTANT_EVAL;

describe.skipIf(!["1", "commands", "picks", "gaps", "agent", "simple"].includes(MODE ?? ""))("assistant quality test", () => {
  beforeAll(() => {
    if (MODE === "simple") {
      if (!process.env.ANTHROPIC_API_KEY) throw new Error("Brak klucza: ustaw ANTHROPIC_API_KEY.");
      return;
    }
    if (!isMock() && !process.env.AI_GATEWAY_API_KEY && !process.env.VERCEL_OIDC_TOKEN) {
      throw new Error("Brak klucza: ustaw AI_GATEWAY_API_KEY (albo VERCEL_OIDC_TOKEN), a do sprawdzenia samego narzędzia ASSISTANT_MOCK=1.");
    }
  });

  it.skipIf(MODE !== "1")("answers the 25 questions and writes the report", { timeout: 20 * 60_000 }, async () => {
    const questions = QUESTIONS.filter((q) => !ONLY || q.kind === ONLY).flatMap((q) => Array.from({ length: ONLY ? 4 : 1 }, () => q));
    const results = await runAll(questions, 5);
    const file = path.resolve(process.cwd(), ".superpowers", isMock() ? "assistant-eval-mock.md" : ONLY ? `assistant-eval-${ONLY}.md` : "assistant-eval.md");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, renderReport(results));
    console.log(`Raport: ${file}`);
    expect(results).toHaveLength(questions.length);
    expect(results.length).toBeGreaterThan(0);
  });

  it.skipIf(MODE !== "commands")("carries out the 42 commands", { timeout: 20 * 60_000 }, async () => {
    const results = await runCommands(COMMANDS.slice(Number(process.env.ASSISTANT_EVAL_FROM ?? 1) - 1).slice(0, Number(process.env.ASSISTANT_EVAL_FIRST ?? COMMANDS.length)));
    mkdirSync("test-results", { recursive: true });
    writeFileSync("test-results/asystent-test-30-polecen.md", renderCommands(results));
    writeFileSync(`test-results/asystent-polecenia-${Date.now()}.txt`, `${JSON.stringify(countVerdicts(results))}\n${renderRaw(results)}\n`);
    expect(results.length).toBeGreaterThan(0);
  });

  it.skipIf(MODE !== "gaps")("offers to fill in what is missing only where it matters", { timeout: 120_000 }, async () => {
    const { report, good } = await runGaps();
    mkdirSync("test-results", { recursive: true });
    writeFileSync("test-results/asystent-braki-pytania.md", report);
    console.log(report);
    expect(good).toBeGreaterThan(0);
  });

  it.skipIf(MODE !== "agent")("asks the 20 questions of the trial, with the web", { timeout: 20 * 60_000 }, async () => {
    const { file, rows, skipped } = await runAgentQuestions("test-results/agent-siec-pytania", ONLY?.split(",").map(Number));
    console.log(`Raport: ${file}${skipped.length > 0 ? `; pominięte przez limit kosztu: ${skipped.join(", ")}` : ""}`);
    expect(rows.length).toBeGreaterThan(0);
  });

  it.skipIf(MODE !== "simple")("tries the simple agent on the same questions and commands", { timeout: 20 * 60_000 }, async () => {
    const { file, done, skipped } = await runSimple("test-results/prosty-agent", { only: ONLY, maxUsd: Number(process.env.ASSISTANT_EVAL_MAX_USD ?? 1) });
    console.log(`Raport: ${file}${skipped > 0 ? `; pominięte przez limit kosztu: ${skipped}` : ""}`);
    expect(done.length).toBeGreaterThan(0);
  });

  it.skipIf(MODE !== "picks")("picks the sources of the questions", { timeout: 120_000 }, async () => {
    const { report, complete, routed, leaks } = await runPicks();
    mkdirSync("test-results", { recursive: true });
    writeFileSync(`test-results/asystent-dobor-zrodel-${Date.now()}.md`, report);
    console.log(report);
    expect(leaks).toEqual([]);
    expect(complete).toBeGreaterThanOrEqual(0.95);
    expect(routed).toBeGreaterThanOrEqual(0.95);
  });
});
