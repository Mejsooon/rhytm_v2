import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { describe, expect, it } from "vitest";

import { datesFrom } from "../simple/plans/plan-limit";
import { mockModel } from "../simple/mock-model";
import type { PlanCase } from "./plan-cases";
import { runPlans } from "./run-plans";

// Calls the real model and costs money: ASSISTANT_EVAL=plans with ANTHROPIC_API_KEY. ASSISTANT_EVAL_ONLY="1,5" runs only
// these cases; nothing new starts above ASSISTANT_EVAL_MAX_USD (1 by default).
describe.skipIf(process.env.ASSISTANT_EVAL !== "plans")("the trial of made plans", () => {
  it("asks for every plan", { timeout: 30 * 60_000 }, async () => {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error("Brak klucza: ustaw ANTHROPIC_API_KEY.");
    const { file, done, usd, skipped } = await runPlans("test-results/ulozone-plany", { only: process.env.ASSISTANT_EVAL_ONLY, maxUsd: Number(process.env.ASSISTANT_EVAL_MAX_USD ?? 1) });
    process.stdout.write(`Raport: ${file}, ${usd.toFixed(3)} $, pominięte: ${skipped}\n`);
    expect(done.length).toBeGreaterThan(0);
  });
});

const call = (tool: string, input: object) => `[call ${tool} ${JSON.stringify(input)}]`;
const read = (module: string) => call("read", { module });
const FROM = "2026-11-23";
const week = (start: string, project?: string) => call("plan_week", { from: FROM, days: 7, blocks: [{ date: "2026-11-24", start, minutes: 60, title: "Oferta", project, reason: "termin 30.11" }] });
const FANABERIA = "@Strona Fanaberia";
const training = (sport: "run" | "gym", workouts: (dates: string[], n: number) => object[]) => call("plan_training", { sport, from: FROM, pain: "none", weeks: [0, 1, 2, 3].map((n) => ({ workouts: workouts(datesFrom(FROM, 28).slice(7 * n), n) })) });
const TEXT = "Piątek jest już wolny.";
const usage = { inputTokens: { total: 1000, noCache: 1000, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 100, text: 100, reasoning: 0 } };

describe("the dry run of the trial", () => {
  const CASES: PlanCase[] = [
    // 11:00 is taken, 14:00 is free
    { title: "Tydzień", turns: [{ say: `Ułóż ${read("projects")} ${week("11:00", FANABERIA)} ${week("14:00", FANABERIA)}`, expected: "week" }, { say: "Zostaw wolny piątek", expected: "week" }] },
    { title: "Bieganie", turns: [{ say: `Biegi ${training("run", (d, n) => [{ date: d[1], start: "15:00", km: 7, kind: "easy" }, { date: d[3], start: "17:00", km: n === 3 ? 4 : 7, kind: "tempo" }, { date: d[6], start: "9:00", km: [12, 13, 14, 9][n], kind: "long" }])}`, expected: "question" }] },
    { title: "Siłownia", turns: [{ say: `Siłownia ${read("sport")} ${training("gym", (d) => [{ date: d[1], start: "16:00", template: "@siłowni Nogi" }, { date: d[3], start: "15:00", template: "@siłowni Push" }])}`, expected: "gym" }] },
    { title: "Pytanie w zapełnionym tygodniu", account: { isCrowded: true }, turns: [{ say: `Co najpierw? ${call("ask", { title: "Co ma pierwszeństwo?", options: ["Fanaberia", "Po równo"] })}`, expected: "question" }] },
    { title: "Limit", isLimitUsed: true, turns: [{ say: `Limit ${week("14:00")}`, expected: "nothing", says: /1\.12/ }] },
  ];

  it("judges every answer and writes down the calls, the problems, the cards and the cost", { timeout: 60_000 }, async () => {
    const correction = new MockLanguageModelV4({
      doStream: async () => ({ stream: simulateReadableStream({ chunks: [{ type: "stream-start", warnings: [] }, { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: TEXT }, { type: "text-end", id: "t" }, { type: "finish", usage, finishReason: { unified: "stop", raw: undefined } }] }) }),
    });
    const folder = mkdtempSync(path.join(tmpdir(), "plans-"));
    try {
      const { file, done, skipped } = await runPlans(folder, { cases: CASES, maxUsd: 1, limit: CASES.length, modelOf: (say) => (say.startsWith("Zostaw") ? correction : mockModel(say)) });
      expect(skipped).toBe(0);
      const remarks = (title: string, turn = 0) => done.filter((d) => d.title.endsWith(title))[turn].remarks;
      for (const title of ["Tydzień", "Siłownia", "Pytanie w zapełnionym tygodniu", "Limit"]) expect(remarks(title), title).toEqual([]);
      // A plan before the question, and a text without a card
      expect(remarks("Bieganie")).toEqual(["jest karta biegania, a powinno być: pytanie z przyciskami"]);
      expect(remarks("Tydzień", 1)).toEqual(["jest sam tekst, a powinno być: karta tygodnia"]);

      // The correction knows the plan from before it
      const asked = JSON.stringify(correction.doStreamCalls[0].prompt);
      expect(asked).toContain("Ostatni plan z tej rozmowy, Tydzień 23–29.11");
      expect(asked).toContain("(Karta w aplikacji z dnia");

      const report = readFileSync(file, "utf8");
      expect(report).toMatch(/Runda uwag 1 \(plan_week\):\n> Planu jeszcze nie ma\.\n> .*Projekt drony/);
      expect(report).toMatch(/wt\. 24\.11 14:00–15:00 \*\*Oferta\*\* \[projekt fb\]: termin 30\.11 ⇄ wt\. 24\.11 \d+:00/);
      expect(report).toContain("- Tydzień 1: 26 km nowe + 0 km już w planie");
      expect(report).toContain("Przysiad 90 kg, Martwy ciąg rumuński 65 kg");
      expect(report).toContain("Pytanie: Co ma pierwszeństwo? [Fanaberia] [Po równo]");
      expect(report).toContain(`> ${TEXT}`);
      expect(report).toMatch(/Razem: 0,00\d \$\n$/);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});
