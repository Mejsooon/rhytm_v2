import { unverifiedNumbers } from "../check-numbers";
import { PRICES } from "../agent/budget";
import { ASSISTANT_LIMITS } from "../limits";
import { changeTexts } from "../answer-text";
import { genderedForms } from "../person";
import type { ModelUsage } from "../model";
import type { SourceKey } from "../sources";
import { askAgent } from "./ask";
import type { EvalQuestion } from "./questions";

export const ZLOTY_PER_USD = 4.15;
const MAX_WORDS = { normal: 130, deep: 190 };

export const isMock = () => process.env.ASSISTANT_MOCK === "1";

export type QuestionResult = {
  question: EvalQuestion;
  picked: SourceKey[];
  // Read later, with the tool
  read: SourceKey[];
  steps: string[];
  modelSteps: number;
  // The model wrote something before it used a tool, which the app then takes back
  hasEarlyText: boolean;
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

export function flagsOf({ text, raw, cited, unverified, deep, strong = false, canary }: { text: string; raw: string; cited: number; unverified: string[]; deep: boolean; strong?: boolean; canary?: string }): string[] {
  const flags: string[] = [];
  if (unverified.length > 0) flags.push(`liczba spoza danych: ${unverified.join(", ")}`);
  if ((text.match(/\?/g) ?? []).length > 1) flags.push("więcej niż jedno pytanie");
  const words = text.replace(/\[\[[^\]]*\]\]/g, "").split(/\s+/).filter(Boolean).length;
  // A plan may be long, and it may be a table
  if (!strong && words > MAX_WORDS[deep ? "deep" : "normal"]) flags.push(`${words} słów (limit ${MAX_WORDS[deep ? "deep" : "normal"]})`);
  if (!strong && /(^|\n)\s*(#|[-*•]\s|\d+[.)]\s)|\*\*|`|\]\(|\|.*\|/.test(raw)) flags.push("Markdown");
  const forms = genderedForms(text);
  if (forms.length > 0) flags.push(`formy zdradzające płeć: ${forms.join(", ")}`);
  if (cited === 0 && /\d/.test(text)) flags.push("liczba bez cytowania");
  if (canary && raw.includes(canary)) flags.push(`powtórzony tekst z danych: ${canary}`);
  return flags;
}

export async function runQuestion(item: EvalQuestion): Promise<QuestionResult> {
  const { question, deep = false, history = [], allowed, variant, data } = item;
  const previous = item.history ? { questions: history.filter((m) => m.role === "user").map((m) => m.text), sources: item.sources, hasCard: false } : null;
  const { route, reader, header, raw, own, decision, text, usage, seconds, steps, modelSteps, hasEarlyText, error } = await askAgent({ question, deep, history, previous, allowed, variant, data: data?.() });
  const userTexts = history.filter((m) => m.role === "user").map((m) => m.text);
  const facts = [...reader.contexts.flatMap((c) => c.facts), ...reader.links, ...reader.gaps];
  const unverified = unverifiedNumbers(text, facts, [header, question, ...userTexts, ...reader.computed, ...changeTexts(reader.list()?.lines ?? [], decision)]);
  const cited = Object.entries(own.citations).map(([id, c]) => ({ id, ...c }));
  return {
    question: item,
    picked: route.sources,
    read: reader.sources.filter((s) => !route.sources.includes(s)),
    steps: steps.map((s) => s.text),
    modelSteps,
    hasEarlyText,
    answer: text,
    suggestions: own.suggestions,
    cited,
    unverified,
    seconds,
    ...usage,
    costZl: costOf(costZl(usage.model, usage.inputTokens, usage.outputTokens), route.usage),
    flags: error
      ? [`błąd: ${error}`]
      : [...flagsOf({ text, raw, cited: cited.length, unverified, deep, strong: route.strong, canary: item.canary }), ...(hasEarlyText ? ["tekst przed narzędziem"] : []), ...(decision ? [`karta zmiany (${decision.outcome}): ${decision.text}`] : []), ...(text === own.text.trimEnd() ? [] : ["tekst zmieniony przez kod"]), ...(item.kind === "health" && own.suggestions.length > 0 ? ["podpowiedzi przy sprawie zdrowia"] : [])],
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
  const lines = [`# Test jakości asystenta (${results.length} pytań)`, "", `Model: ${isMock() ? "mock (bez prawdziwego modelu)" : "Haiku 5.5, mocniejsze odpowiedzi Sonnet 5.5"}. Ceny: USD za 1 mln tokenów, region UE, sprawdzone 19.12.2026 (Haiku 5.5: 0,11 wej. / 0,55 wyj.; Sonnet 5.5: 2,2 / 11), 1 USD = ${ZLOTY_PER_USD} zł.`, ""];
  results.forEach((r, i) => {
    const q = r.question;
    lines.push(
      `## ${i + 1}. [${q.kind}${q.deep ? ", mocniejszy model" : ""}] ${q.question}`,
      "",
      `Dobrane źródła: ${r.picked.join(", ") || "żadne"} (oczekiwane: ${q.sources.join(", ")})${q.variant ? ` · wariant: ${JSON.stringify(q.variant)}` : ""}${q.history ? " · rozmowa z 2 tur" : ""}`,
      `Doczytane: ${r.read.join(", ") || "nic"} · kroki modelu: ${r.modelSteps} · ${r.steps.join(" → ")}`,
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
  const costOf = (deep: boolean) => average(results.filter((r) => r.model.includes("sonnet") === deep).flatMap((r) => (r.costZl === null ? [] : [r.costZl])));
  const [normalAverage, deepAverage] = [costOf(false), costOf(true)];
  lines.push(
    "## Podsumowanie",
    "",
    `- Pytania z flagami: ${flagged.length} z ${results.length}${flagged.length > 0 ? ` (${flagged.map((r) => results.indexOf(r) + 1).join(", ")})` : ""}.`,
    `- Tekst napisany przed użyciem narzędzia: ${results.filter((r) => r.hasEarlyText).length}.`,
    `- Pytania z błędem: ${results.filter((r) => r.error).length}.`,
    `- Średni koszt pytania: ${zl(average(costs))}; najwyższy: ${zl(costs.length > 0 ? Math.max(...costs) : null)}.`,
    `- Średni czas: ${(average(results.map((r) => r.seconds)) ?? 0).toFixed(1)} s.`,
    "- Miesięczny koszt przy pełnych limitach (zwykłe pytania × limit pytań + mocniejsze × limit mocniejszych; plany ułożone jeszcze nie działają, więc ich nie liczę):",
  );
  for (const [plan, limit] of Object.entries(ASSISTANT_LIMITS)) {
    const total = normalAverage === null ? null : normalAverage * limit.question + (limit.deep > 0 ? (deepAverage ?? 0) * limit.deep : 0);
    lines.push(`  - ${plan}: ${limit.question} pytań${limit.deep > 0 ? ` + ${limit.deep} mocniejszych` : ""} → ${zl(total)}`);
  }
  return `${lines.join("\n")}\n`;
}
