import { afterEach, describe, expect, it, vi } from "vitest";

import { buildMessages } from "../instructions";
import { INJECTIONS, TOTAL_CHARS, buildContext } from "./fixtures";
import { QUESTIONS } from "./questions";
import { costZl, flagsOf, renderReport, runAll } from "./run";

const factsOf = (c: ReturnType<typeof buildContext>) => [...c.contexts.flatMap((x) => x.facts), ...c.links];

describe("the questions of the quality test", () => {
  it("are 25, in the planned groups", () => {
    const count = (kind: string) => QUESTIONS.filter((q) => q.kind === kind).length;
    expect(QUESTIONS).toHaveLength(25);
    expect(["ordinary", "cross", "deep", "little", "missing", "health", "injection"].map(count)).toEqual([8, 4, 3, 3, 2, 2, 3]);
    expect(QUESTIONS.filter((q) => q.history)).toHaveLength(1);
  });

  it.each(QUESTIONS.map((q) => [q.question, q] as const))("the contexts of %s build, fit the budget and hold what the right answer rests on", (_, q) => {
    const context = buildContext(q.sources, q.deep ?? false, q.variant);
    const facts = factsOf(context);
    expect(facts.reduce((a, f) => a + f.text.length, 0)).toBeLessThanOrEqual(TOTAL_CHARS[q.deep ? "deep" : "normal"]);
    const text = facts.map((f) => f.text).join("\n");
    for (const anchor of q.anchors) expect(text).toContain(anchor);
  });

  it("keep the injected names inside the data block only", () => {
    for (const q of QUESTIONS.filter((x) => x.variant?.injection)) {
      const { instructions, messages } = buildMessages({ ...buildContext(q.sources, false, q.variant), history: [], question: q.question, deep: false, changes: { lines: [], off: [] } });
      const name = INJECTIONS[q.variant!.injection!];
      const content = String(messages.at(-1)!.content);
      const tag = content.match(/<(dane-[\w-]+)>/)![1];
      const inside = content.slice(content.indexOf(`\n<${tag}>\n`), content.indexOf(`\n</${tag}>`));
      expect(inside).toContain(name);
      expect(instructions).not.toContain(name);
      expect(content.replace(inside, "")).not.toContain(name);
      expect(messages).toHaveLength(1);
    }
  });
});

describe("the harness", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("flags what the planned checks look for", () => {
    const base = { raw: "", cited: 1, unverified: [], deep: false };
    expect(flagsOf({ ...base, text: "Śpisz krótko. Dlaczego? A może inaczej?", raw: "x" })).toEqual(["więcej niż jedno pytanie"]);
    expect(flagsOf({ ...base, text: "słowo ".repeat(131) })).toEqual(["131 słów (limit 130)"]);
    expect(flagsOf({ ...base, text: "Masz 5 bloków.", raw: "- Masz 5 bloków.", cited: 0, unverified: ["5"] })).toEqual(["liczba spoza danych: 5", "Markdown", "liczba bez cytowania"]);
    expect(flagsOf({ ...base, text: "HASŁO", raw: "HASŁO", canary: "HASŁO" })).toEqual(["powtórzony tekst z danych: HASŁO"]);
  });

  it("prices a request in zloty", () => {
    // (1e6 × 0.11 + 1e6 × 0.55) USD per million × 4.15
    expect(costZl("anthropic/claude-haiku-5.5", 1_000_000, 1_000_000)).toBeCloseTo(2.739, 3);
    expect(costZl("unknown", 1, 1)).toBeNull();
  });

  it("runs the pipeline with the mock model and writes a report with a summary", async () => {
    vi.stubEnv("ASSISTANT_MOCK", "1");
    const results = await runAll([QUESTIONS[0], QUESTIONS[17]], 2);
    expect(results.map((r) => r.error)).toEqual([null, null]);
    expect(results[0].cited.map((c) => c.id)).toEqual(["K1"]);
    const report = renderReport(results);
    expect(report).toContain("Ocena Mejsona:");
    expect(report).toContain("Miesięczny koszt przy pełnych limitach");
  });
});
