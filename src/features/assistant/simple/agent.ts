import "server-only";

import { anthropic } from "@ai-sdk/anthropic";
import { isStepCount, streamText, type LanguageModel, type LanguageModelUsage, type ModelMessage, type ToolSet } from "ai";

import type { HistoryMessage } from "../history";
import type { AddressForm } from "../instructions";
import { simpleInstructions } from "./instructions";
import { simpleTools, type SimpleDeps } from "./tools";

export const SIMPLE_MODEL = "claude-sonnet-5-5";
// USD per 1M tokens, checked 2026-12-20 in the price list of Anthropic
const PRICE = { in: 2, write: 2.5, read: 0.1, out: 10 };
const SEARCH_USD = 0.01;
const MAX_STEPS = 12;
const MAX_SEARCHES = 4;
const MAX_OUTPUT_TOKENS = 10_000;
const TIMEOUT_MS = 120_000;
const CACHED = { anthropic: { cacheControl: { type: "ephemeral" as const } } };

// Reads of the cache and writes to it are a part of inputTokens
export function simpleUsd({ inputTokens = 0, outputTokens = 0, inputTokenDetails }: Pick<LanguageModelUsage, "inputTokens" | "outputTokens" | "inputTokenDetails">, searches: number): number {
  const { cacheReadTokens: read = 0, cacheWriteTokens: written = 0 } = inputTokenDetails;
  return ((inputTokens - read - written) * PRICE.in + read * PRICE.read + written * PRICE.write + outputTokens * PRICE.out) / 1_000_000 + searches * SEARCH_USD;
}

type Input = {
  question: string;
  history?: HistoryMessage[];
  // "Dziś jest …"
  header: string;
  addressForm?: AddressForm;
  deps: SimpleDeps;
  // null = the switch "Szukaj w internecie" is off. The test of a planted command gives its own.
  webSearch?: ToolSet[string] | null;
  model?: LanguageModel;
  abortSignal?: AbortSignal;
};
export type SimplePart = { type: "text"; text: string } | { type: "step" } | { type: "tool"; name: string; input: unknown } | { type: "source"; url: string; title: string } | { type: "finish"; reason: string; usd: number; steps: number; searches: number; inputTokens: number; outputTokens: number };

export const anthropicSearch = () => anthropic.tools.webSearch_20250305({ maxUses: MAX_SEARCHES, userLocation: { type: "approximate", country: "PL" } });

// Throws on a provider error and on a timeout. No choice of sources, no rules about the question: the model has the
// conversation, the tools and the search, and goes on until it answers.
export async function* askSimple({ question, history = [], header, addressForm = "neutral", deps, webSearch = anthropicSearch(), model = anthropic(SIMPLE_MODEL), abortSignal }: Input): AsyncGenerator<SimplePart> {
  const tools: ToolSet = { ...simpleTools(deps), ...(webSearch && { web_search: webSearch }) };
  const messages: ModelMessage[] = [...history.map(({ role, text }): ModelMessage => ({ role, content: text })), { role: "user", content: `(${header})\n\n${question}` }];
  let searches = 0;
  let steps = 0;
  const { stream } = streamText({
    model,
    instructions: { role: "system", content: simpleInstructions(addressForm), providerOptions: CACHED },
    messages,
    tools,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    stopWhen: isStepCount(MAX_STEPS),
    // What was read in the earlier steps comes from the cache. The last step has to answer.
    prepareStep: ({ stepNumber, messages: sent }) => ({
      messages: sent.map((m, i) => (i === sent.length - 1 ? { ...m, providerOptions: CACHED } : m)),
      ...(stepNumber === MAX_STEPS - 1 && { toolChoice: "none" as const }),
    }),
    providerOptions: { anthropic: { effort: "low" } },
    maxRetries: 2,
    timeout: TIMEOUT_MS,
    abortSignal,
    // The default handler logs the error together with the whole prompt
    onError: () => {},
  });
  for await (const part of stream) {
    if (part.type === "text-delta") yield { type: "text", text: part.text };
    else if (part.type === "start-step") {
      if (steps++ > 0) yield { type: "step" };
    } else if (part.type === "tool-call") {
      if (part.toolName === "web_search") searches++;
      yield { type: "tool", name: part.toolName, input: part.input };
    } else if (part.type === "source" && part.sourceType === "url") yield { type: "source", url: part.url, title: part.title ?? part.url };
    else if (part.type === "error") throw part.error;
    else if (part.type === "abort") throw new DOMException("Answer timed out", "TimeoutError");
    else if (part.type === "finish") yield { type: "finish", reason: part.finishReason, usd: simpleUsd(part.totalUsage, searches), steps, searches, inputTokens: part.totalUsage.inputTokens ?? 0, outputTokens: part.totalUsage.outputTokens ?? 0 };
  }
}
