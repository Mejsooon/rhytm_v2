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
export const MAX_OUTPUT_TOKENS = 10_000;
// Above it the next step has to answer. A week of meals with two corrections costs 0.10.
const MAX_ANSWER_USD = 0.25;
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
  // Of this answer only, such as the notes of the chat
  extraTools?: ToolSet;
  // null = the switch "Szukaj w internecie" is off. The test of a planted command gives its own.
  webSearch?: ToolSet[string] | null;
  // Before every step after the first: throws when the answer is no longer wanted or allowed
  beforeStep?: () => Promise<void>;
  model?: LanguageModel;
  abortSignal?: AbortSignal;
  // Of a short task: only these tools, fewer steps and a shorter answer
  toolNames?: string[];
  maxSteps?: number;
  maxOutputTokens?: number;
};
export type SimplePart = { type: "text"; text: string } | { type: "step" }
  // The model works, also when nothing of it can be seen yet
  | { type: "thinking" }
  // The input of a tool so far, while the model still writes it
  | { type: "writing"; tool: string; input: string }
  // Everything paid for so far. The last one comes also before a thrown error
  | { type: "usage"; inputTokens: number; outputTokens: number; usd: number }
  | { type: "tool"; name: string; input: unknown } | { type: "source"; url: string; title: string } | { type: "finish"; reason: string; usd: number; steps: number; searches: number; inputTokens: number; outputTokens: number };

export const anthropicSearch = () => anthropic.tools.webSearch_20250305({ maxUses: MAX_SEARCHES, userLocation: { type: "approximate", country: "PL" } });

// Throws on a provider error and on a timeout. No choice of sources, no rules about the question: the model has the
// conversation, the tools and the search, and goes on until it answers.
export async function* askSimple({ question, history = [], header, addressForm = "neutral", deps, extraTools, webSearch = anthropicSearch(), beforeStep, model = anthropic(SIMPLE_MODEL), abortSignal, toolNames, maxSteps = MAX_STEPS, maxOutputTokens = MAX_OUTPUT_TOKENS }: Input): AsyncGenerator<SimplePart> {
  const all: ToolSet = { ...simpleTools(deps), ...extraTools, ...(webSearch && { web_search: webSearch }) };
  const tools: ToolSet = toolNames ? Object.fromEntries(Object.entries(all).filter(([name]) => toolNames.includes(name))) : all;
  const messages: ModelMessage[] = [...history.map(({ role, text }): ModelMessage => ({ role, content: text })), { role: "user", content: `(${header})\n\n${question}` }];
  let searches = 0;
  let steps = 0;
  let refusal: unknown = null;
  const used = { inputTokens: 0, outputTokens: 0 };
  let usd = 0;
  // The model has begun to write in a step that has not told its tokens yet
  let isOpen = false;
  const spent = (): SimplePart => ({ type: "usage", ...used, usd: usd + searches * SEARCH_USD });
  const writing = new Map<string, { tool: string; input: string; day?: string }>();
  const { stream } = streamText({
    model,
    instructions: { role: "system", content: simpleInstructions(addressForm), providerOptions: CACHED },
    messages,
    tools,
    maxOutputTokens,
    stopWhen: isStepCount(maxSteps),
    // What was read in the earlier steps comes from the cache. The last step has to answer.
    prepareStep: async ({ stepNumber, messages: sent }) => {
      if (stepNumber > 0) {
        try {
          await beforeStep?.();
        } catch (error) {
          refusal = error;
          throw error;
        }
      }
      return {
        // One mark, always on the last message: the marks of earlier steps would use up the four that are allowed
        messages: sent.map((m, i) => (m.role === "assistant" ? m : { ...m, providerOptions: i === sent.length - 1 ? CACHED : undefined })),
        // maxUses holds for one step only
        activeTools: Object.keys(tools).filter((name) => name !== "web_search" || searches < MAX_SEARCHES),
        ...((stepNumber === maxSteps - 1 || usd + searches * SEARCH_USD > MAX_ANSWER_USD) && { toolChoice: "none" as const }),
      };
    },
    providerOptions: { anthropic: { effort: "low" } },
    maxRetries: 2,
    timeout: TIMEOUT_MS,
    abortSignal,
    // The default handler logs the error together with the whole prompt
    onError: () => {},
  });
  try {
    for await (const part of stream) {
      if (part.type === "text-delta" || part.type === "reasoning-start" || part.type === "tool-input-start" || part.type === "tool-call") isOpen = true;
      if (part.type === "text-delta") yield { type: "text", text: part.text };
      else if (part.type === "reasoning-start") yield { type: "thinking" };
      else if (part.type === "start-step") {
        if (steps++ > 0) yield { type: "step" };
      } else if (part.type === "finish-step") {
        used.inputTokens += part.usage.inputTokens ?? 0;
        used.outputTokens += part.usage.outputTokens ?? 0;
        usd += simpleUsd(part.usage, 0);
        isOpen = false;
        yield spent();
      } else if (part.type === "tool-input-start") {
        writing.set(part.id, { tool: part.toolName, input: "" });
        yield { type: "writing", tool: part.toolName, input: "" };
      } else if (part.type === "tool-input-delta") {
        const call = writing.get(part.id);
        if (!call) continue;
        call.input += part.delta;
        // Once for every day of a long plan
        const day = [...call.input.slice(-200).matchAll(/"date"\s*:\s*"[\d-]{10}"/g)].at(-1)?.[0];
        if (day && day !== call.day) {
          call.day = day;
          yield { type: "writing", tool: call.tool, input: call.input };
        }
      } else if (part.type === "tool-call") {
        if (part.toolName === "web_search") searches++;
        yield { type: "tool", name: part.toolName, input: part.input };
      } else if (part.type === "source" && part.sourceType === "url") yield { type: "source", url: part.url, title: part.title ?? part.url };
      else if (part.type === "error") throw refusal ?? part.error;
      else if (part.type === "abort") throw new DOMException("Answer timed out", "TimeoutError");
      else if (part.type === "finish") yield { type: "finish", reason: part.finishReason, usd: simpleUsd(part.totalUsage, searches), steps, searches, inputTokens: part.totalUsage.inputTokens ?? 0, outputTokens: part.totalUsage.outputTokens ?? 0 };
    }
  } catch (error) {
    // A step that broke off says nothing about its tokens, so it counts as the longest answer. Its
    // input is left out, which is little next to that.
    if (isOpen || (error as Error | null)?.name === "TimeoutError") {
      isOpen = true;
      used.outputTokens += maxOutputTokens;
      usd += (maxOutputTokens * PRICE.out) / 1_000_000;
    }
    if (isOpen || searches > 0) yield spent();
    throw error;
  }
}
