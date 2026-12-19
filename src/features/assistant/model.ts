import "server-only";

import { streamText, tool, type ModelMessage } from "ai";
import { z } from "zod";

import { operationsSchema } from "./changes/operations";
import { MAX_OUTPUT_TOKENS } from "./instructions";
import { mockAnswer } from "./mock-answer";

const MODELS = { normal: "anthropic/claude-haiku-5.5", deep: "anthropic/claude-sonnet-5.5" };
const TIMEOUT_MS = { normal: 60_000, deep: 120_000 };

export type ModelUsage = { model: string; inputTokens: number | null; outputTokens: number | null };
// operations: what the model pointed at, not checked yet, also when it does not fit the schema; decide() has to read it
export type AnswerPart = { type: "text"; text: string } | { type: "change"; operations: unknown[] } | ({ type: "finish"; reason: string } & ModelUsage);
type ModelInput = { instructions: string; messages: ModelMessage[]; deep: boolean; canChange?: boolean; abortSignal?: AbortSignal };

// Without execute: the model only names the changes, and the answer ends there
const CHANGE_PLAN = tool({
  description: "Wskazuje zmiany w planie. Aplikacja je sprawdza, pyta o zgodę, gdy trzeba, i sama pisze o wyniku.",
  inputSchema: z.object({ changes: operationsSchema }),
});

// Throws on a provider error and on a timeout. The last part is "finish", and at most one "change" comes before it.
export async function* streamAnswer({ instructions, messages, deep, canChange = false, abortSignal }: ModelInput): AsyncGenerator<AnswerPart> {
  if (process.env.ASSISTANT_MOCK === "1" && process.env.VERCEL_ENV !== "production") {
    yield* mockAnswer(messages, canChange && !deep);
    return;
  }
  const kind = deep ? "deep" : "normal";
  const model = MODELS[kind];
  const { stream } = streamText({
    model,
    instructions,
    messages,
    maxOutputTokens: MAX_OUTPUT_TOKENS[kind],
    reasoning: "low",
    // A deep analysis never changes anything. One step, so one question is one request.
    ...(canChange && !deep && { tools: { change_plan: CHANGE_PLAN } }),
    maxRetries: 1,
    timeout: TIMEOUT_MS[kind],
    abortSignal,
    // When no provider meets all three conditions, the request fails instead of going elsewhere
    providerOptions: { gateway: { zeroDataRetention: true, only: ["bedrock", "vertex"], inferenceRegion: { scope: "zone", geoRegion: "eu" } } },
    // The default handler logs the error together with the whole prompt
    onError: () => {},
  });
  // Two calls in one answer are one list, so that none of them is lost silently
  let operations: unknown[] | null = null;
  for await (const part of stream) {
    if (part.type === "text-delta") yield { type: "text", text: part.text };
    else if (part.type === "error") throw part.error;
    else if (part.type === "abort") throw new DOMException("Answer timed out", "TimeoutError");
    else if (part.type === "tool-call") {
      const changes = (part.input as { changes?: unknown } | null)?.changes;
      operations = [...(operations ?? []), ...(Array.isArray(changes) ? changes : [part.input])];
    } else if (part.type === "finish") {
      if (operations) yield { type: "change", operations };
      yield { type: "finish", reason: part.finishReason, model, inputTokens: part.totalUsage.inputTokens ?? null, outputTokens: part.totalUsage.outputTokens ?? null };
    }
  }
}
