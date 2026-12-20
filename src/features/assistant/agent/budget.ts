// What one answer may cost. The limits are checked between the steps, with the real tokens of the steps before.
import type { LanguageModelUsage } from "ai";

// USD per 1M tokens, EU region, checked 2026-12-19
export const PRICES: Record<string, { in: number; out: number }> = {
  "anthropic/claude-haiku-5.5": { in: 0.11, out: 0.55 },
  "anthropic/claude-sonnet-5.5": { in: 2.2, out: 11 },
};
// What a search counts when its request failed: a little more than one in the trial, with the fee of the paid time
export const FAILED_USD = 0.006;
// Of the input price: what comes from the prompt cache, and what is written to it
const CACHE_READ = 0.1;
const CACHE_WRITE = 1.25;

// usd: above it the next step has to answer. answerTokens: room for that answer. lateMs: from then on too; what is left of
// the timeout is for one tool step that has just begun and a full answer.
export const BUDGET = {
  normal: { usd: 0.04, answerTokens: 4000, lateMs: 25_000 },
  deep: { usd: 0.15, answerTokens: 6000, lateMs: 45_000 },
};
// Less than this is no use for a step with tools
const MIN_STEP_TOKENS = 3000;
// Polish text with names and numbers: 2.0 to 2.1 in the paid runs of 2026-12-19
const CHARS_PER_TOKEN = 2;

export const tokensOf = (chars: number) => Math.ceil(chars / CHARS_PER_TOKEN);

export function stepUsd(model: string, { inputTokens = 0, outputTokens = 0, inputTokenDetails }: Pick<LanguageModelUsage, "inputTokens" | "outputTokens" | "inputTokenDetails">): number {
  const price = PRICES[model];
  if (!price) return 0;
  const { cacheReadTokens: read = 0, cacheWriteTokens: written = 0 } = inputTokenDetails;
  return ((inputTokens - read - written + read * CACHE_READ + written * CACHE_WRITE) * price.in + outputTokens * price.out) / 1_000_000;
}

type PaidStep = { usage: LanguageModelUsage; providerMetadata?: unknown };
// What the gateway says the step cost, with the prices of the cache; counted from the tokens when it says nothing
export function paidUsd(model: string, { usage, providerMetadata }: PaidStep): number {
  const cost = Number((providerMetadata as { gateway?: { cost?: string | number } } | undefined)?.gateway?.cost ?? NaN);
  return Number.isFinite(cost) ? cost : stepUsd(model, usage);
}
// cached and written: the input tokens that came from the prompt cache or went into it
export type Cost = { usd: number; cached: number; written: number };

// spent: in USD so far; input: the tokens that the next step will probably read, cached: how many of them come from the
// prompt cache. How much the next step may write when it
// still has tools; null = it has to answer.
export function roomForTools(kind: keyof typeof BUDGET, model: string, spent: number, input: number, max: number, cached = 0): number | null {
  const { usd } = BUDGET[kind];
  const price = PRICES[model];
  const room = Math.floor(((usd - spent) * 1_000_000 - (input - cached * (1 - CACHE_READ)) * price.in) / price.out);
  return room < MIN_STEP_TOKENS ? null : Math.min(max, room);
}

// One more step, when the model used a tool although it had to answer: never past twice the limit
export const canAffordAnswer = (kind: keyof typeof BUDGET, model: string, spent: number, input: number) =>
  spent + (input * PRICES[model].in + BUDGET[kind].answerTokens * PRICES[model].out) / 1_000_000 <= 2 * BUDGET[kind].usd;
