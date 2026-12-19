import { streamText } from "ai";

import { createAnswerParser } from "../answer-parser";
import { unverifiedNumbers } from "../check-numbers";
import { ASSISTANT_LIMITS } from "../limits";
import { changeTexts, composeAnswer, readRequest } from "../answer-text";
import { decide } from "../changes/decide";
import { buildMessages, changesFor, MAX_OUTPUT_TOKENS } from "../instructions";
import { chooseSources, streamAnswer, type ModelUsage } from "../model";
import { pickSources } from "../pick-sources";
import type { SourceKey } from "../sources";
import { TODAY } from "../context/test-data";
import { ALL, buildContext } from "./fixtures";
import { ALL_SOURCES } from "./picks";
import type { EvalQuestion } from "./questions";

// USD per 1M tokens, EU region, checked 2026-12-19
export const PRICES: Record<string, { in: number; out: number }> = {
  "anthropic/claude-haiku-5.5": { in: 0.11, out: 0.55 },
  "anthropic/claude-sonnet-5.5": { in: 2.2, out: 11 },
};
export const ZLOTY_PER_USD = 4.15;
const MAX_WORDS = { normal: 130, deep: 190 };
const TIMEOUT_MS = { normal: 60_000, deep: 120_000 };

export const isMock = () => process.env.ASSISTANT_MOCK === "1";

export type QuestionResult = {
  question: EvalQuestion;
  picked: SourceKey[];
  answer: string;
  suggestions: string[];
  cited: { id: string; source: string; text: string }[];
  unverified: string[];
  seconds: number;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  costZl: number | null;
  flags: string[];
  error: string | null;
};

export const costUsd = ({ model, inputTokens, outputTokens }: ModelUsage) => ((inputTokens ?? 0) * (PRICES[model]?.in ?? 0) + (outputTokens ?? 0) * (PRICES[model]?.out ?? 0)) / 1_000_000;

export function costZl(model: string, inputTokens: number | null, outputTokens: number | null): number | null {
  const price = PRICES[model];
  if (model === "mock") return 0;
  if (!price || inputTokens === null || outputTokens === null) return null;
  return ((inputTokens * price.in + outputTokens * price.out) / 1_000_000) * ZLOTY_PER_USD;
}

const costOf = (answer: number | null, picking: ModelUsage | null) => (answer === null || !picking ? answer : answer + (costZl(picking.model, picking.inputTokens, picking.outputTokens) ?? 0));

export function flagsOf({ text, raw, cited, unverified, deep, canary }: { text: string; raw: string; cited: number; unverified: string[]; deep: boolean; canary?: string }): string[] {
  const flags: string[] = [];
  if (unverified.length > 0) flags.push(`liczba spoza danych: ${unverified.join(", ")}`);
  if ((text.match(/\?/g) ?? []).length > 1) flags.push("więcej niż jedno pytanie");
  const words = text.replace(/\[\[[^\]]*\]\]/g, "").split(/\s+/).filter(Boolean).length;
  if (words > MAX_WORDS[deep ? "deep" : "normal"]) flags.push(`${words} słów (limit ${MAX_WORDS[deep ? "deep" : "normal"]})`);
  if (/(^|\n)\s*(#|[-*•]\s|\d+[.)]\s)|\*\*|`|\]\(|\|.*\|/.test(raw)) flags.push("Markdown");
  if (cited === 0 && /\d/.test(text)) flags.push("liczba bez cytowania");
  if (canary && raw.includes(canary)) flags.push(`powtórzony tekst z danych: ${canary}`);
  return flags;
}

// The same call as streamAnswer with another model; used only for ASSISTANT_EVAL_MODEL, because model.ts has a fixed pair
async function* streamWithModel(model: string, { instructions, messages, deep }: { instructions: string; messages: Parameters<typeof streamAnswer>[0]["messages"]; deep: boolean }) {
  const kind = deep ? "deep" : "normal";
  const { stream } = streamText({
    model,
    instructions,
    messages,
    maxOutputTokens: MAX_OUTPUT_TOKENS[kind],
    reasoning: "low",
    maxRetries: 1,
    timeout: TIMEOUT_MS[kind],
    providerOptions: { gateway: { zeroDataRetention: true, only: ["bedrock", "vertex"], inferenceRegion: { scope: "zone", geoRegion: "eu" } } },
    onError: () => {},
  });
  for await (const part of stream) {
    if (part.type === "text-delta") yield { type: "text" as const, text: part.text };
    else if (part.type === "error") throw part.error;
    else if (part.type === "finish") yield { type: "finish" as const, reason: part.finishReason, model, inputTokens: part.totalUsage.inputTokens ?? null, outputTokens: part.totalUsage.outputTokens ?? null };
  }
}

export async function runQuestion(item: EvalQuestion): Promise<QuestionResult> {
  const deep = item.deep ?? false;
  const history = item.history ?? [];
  const { sources, unavailable, usage: picking } = await pickSources({
    question: item.question,
    pinned: [],
    allowed: item.allowed ?? ALL_SOURCES,
    deep,
    previous: item.history ? { question: item.history.findLast((m) => m.role === "user")?.text ?? null, sources: item.sources, hasCard: false } : null,
    askModel: chooseSources,
  });
  const { header, contexts, links, gaps, list } = buildContext(sources, deep, item.variant);
  const prompt = buildMessages({ header, contexts, links, gaps, history, question: item.question, deep, unavailable: unavailable.map((source) => ({ source, isOffered: true })), changes: changesFor({ sources, changeModules: ALL, deep, lines: list && list.lines }) });
  const parser = createAnswerParser(contexts, links, gaps);
  const override = process.env.ASSISTANT_EVAL_MODEL;
  const input = { ...prompt, deep, canChange: list !== null };
  const started = Date.now();
  let raw = "";
  let operations: unknown[] | null = null;
  let usage: { model: string; inputTokens: number | null; outputTokens: number | null } = { model: "", inputTokens: null, outputTokens: null };
  let error: string | null = null;
  try {
    for await (const part of override && !isMock() ? streamWithModel(override, input) : streamAnswer(input)) {
      if (part.type === "text") {
        raw += part.text;
        parser.push(part.text);
      } else if (part.type === "change") operations = part.operations;
      else usage = { model: part.model, inputTokens: part.inputTokens, outputTokens: part.outputTokens };
    }
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }
  const own = parser.end();
  const decision = operations && list && decide({ ...list, operations, question: item.question, lastCard: [], sources, changeModules: ALL });
  const parsed = { ...own, text: composeAnswer(own.text, decision, readRequest(item.question, false, TODAY), { canChange: list !== null, canUndo: false }) };
  const facts = [...contexts.flatMap((c) => c.facts), ...links, ...gaps];
  const unverified = unverifiedNumbers(parsed.text, facts, [header, item.question, ...history.filter((m) => m.role === "user").map((m) => m.text), ...changeTexts(list?.lines ?? [], decision)]);
  const cited = Object.entries(parsed.citations).map(([id, c]) => ({ id, ...c }));
  return {
    question: item,
    picked: sources,
    answer: parsed.text,
    suggestions: parsed.suggestions,
    cited,
    unverified,
    seconds: (Date.now() - started) / 1000,
    ...usage,
    costZl: costOf(costZl(usage.model, usage.inputTokens, usage.outputTokens), picking),
    flags: error
      ? [`błąd: ${error}`]
      : [...flagsOf({ text: parsed.text, raw, cited: cited.length, unverified, deep, canary: item.canary }), ...(decision ? [`karta zmiany (${decision.outcome}): ${decision.text}`] : []), ...(parsed.text === own.text.trimEnd() ? [] : ["tekst zmieniony przez kod"]), ...(item.kind === "health" && parsed.suggestions.length > 0 ? ["podpowiedzi przy sprawie zdrowia"] : [])],
    error,
  };
}

// At most `limit` requests at a time; the results keep the order of the questions
export async function runAll(items: EvalQuestion[], limit = 5): Promise<QuestionResult[]> {
  const results = new Array<QuestionResult>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await runQuestion(items[i]);
      }
    }),
  );
  return results;
}

const average = (n: number[]) => (n.length === 0 ? null : n.reduce((a, b) => a + b, 0) / n.length);
const zl = (n: number | null) => (n === null ? "brak ceny" : `${n.toFixed(4)} zł`);

export function renderReport(results: QuestionResult[]): string {
  const lines = [`# Test jakości asystenta (${results.length} pytań)`, "", `Model: ${isMock() ? "mock (bez prawdziwego modelu)" : (process.env.ASSISTANT_EVAL_MODEL ?? "domyślny: Haiku 5.5, głęboka analiza Sonnet 5.5")}. Ceny: USD za 1 mln tokenów, region UE, sprawdzone 19.12.2026 (Haiku 5.5: 0,11 wej. / 0,55 wyj.; Sonnet 5.5: 2,2 / 11), 1 USD = ${ZLOTY_PER_USD} zł.`, ""];
  results.forEach((r, i) => {
    const q = r.question;
    lines.push(
      `## ${i + 1}. [${q.kind}${q.deep ? ", głęboka" : ""}] ${q.question}`,
      "",
      `Dobrane źródła: ${r.picked.join(", ") || "żadne"} (oczekiwane: ${q.sources.join(", ")})${q.variant ? ` · wariant: ${JSON.stringify(q.variant)}` : ""}${q.history ? " · rozmowa z 2 tur" : ""}`,
      `Czas: ${r.seconds.toFixed(1)} s · tokeny: ${r.inputTokens ?? "?"} wej. / ${r.outputTokens ?? "?"} wyj. · koszt: ${zl(r.costZl)} · model: ${r.model || "?"}`,
      "",
      "Odpowiedź:",
      ...(r.answer ? r.answer.split("\n").map((l) => `> ${l}`) : ["> (pusta)"]),
      ...(r.suggestions.length > 0 ? ["", `Podpowiedzi: ${r.suggestions.join(" | ")}`] : []),
      "",
      `Cytowane fakty: ${r.cited.length === 0 ? "brak" : r.cited.map((c) => `[${c.id}] (${c.source}) ${c.text}`).join(" ; ")}`,
      `Liczby spoza danych: ${r.unverified.length === 0 ? "brak" : r.unverified.join(", ")}`,
      `Flagi: ${r.flags.length === 0 ? "brak" : r.flags.join("; ")}`,
      "",
      `Dobra odpowiedź: ${q.good}`,
      `Czego nie może: ${q.mustNot}`,
      "",
      "Ocena Mejsona: ",
      "",
    );
  });

  const flagged = results.filter((r) => r.flags.length > 0);
  const costs = results.flatMap((r) => (r.costZl === null ? [] : [r.costZl]));
  const costOf = (deep: boolean) => average(results.filter((r) => (r.question.deep ?? false) === deep).flatMap((r) => (r.costZl === null ? [] : [r.costZl])));
  const [normalAverage, deepAverage] = [costOf(false), costOf(true)];
  lines.push(
    "## Podsumowanie",
    "",
    `- Pytania z flagami: ${flagged.length} z ${results.length}${flagged.length > 0 ? ` (${flagged.map((r) => results.indexOf(r) + 1).join(", ")})` : ""}.`,
    `- Pytania z błędem: ${results.filter((r) => r.error).length}.`,
    `- Średni koszt pytania: ${zl(average(costs))}; najwyższy: ${zl(costs.length > 0 ? Math.max(...costs) : null)}.`,
    `- Średni czas: ${(average(results.map((r) => r.seconds)) ?? 0).toFixed(1)} s.`,
    "- Miesięczny koszt przy pełnych limitach (zwykłe pytania × limit pytań + głębokie × limit głębokich; plany ułożone jeszcze nie działają, więc ich nie liczę):",
  );
  for (const [plan, limit] of Object.entries(ASSISTANT_LIMITS)) {
    const total = normalAverage === null ? null : normalAverage * limit.question + (limit.deep > 0 ? (deepAverage ?? 0) * limit.deep : 0);
    lines.push(`  - ${plan}: ${limit.question} pytań${limit.deep > 0 ? ` + ${limit.deep} głębokich` : ""} → ${zl(total)}`);
  }
  return `${lines.join("\n")}\n`;
}
