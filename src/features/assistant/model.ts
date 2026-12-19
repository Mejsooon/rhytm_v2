import "server-only";

import { streamText, type ModelMessage } from "ai";

import { MAX_OUTPUT_TOKENS } from "./instructions";

const MODELS = { normal: "anthropic/claude-haiku-5.5", deep: "anthropic/claude-sonnet-5.5" };
const TIMEOUT_MS = { normal: 60_000, deep: 120_000 };

export type ModelUsage = { model: string; inputTokens: number | null; outputTokens: number | null };
export type AnswerPart = { type: "text"; text: string } | ({ type: "finish"; reason: string } & ModelUsage);
type ModelInput = { instructions: string; messages: ModelMessage[]; deep: boolean; abortSignal?: AbortSignal };

// Throws on a provider error and on a timeout. The last part is "finish".
export async function* streamAnswer({ instructions, messages, deep, abortSignal }: ModelInput): AsyncGenerator<AnswerPart> {
  if (process.env.ASSISTANT_MOCK === "1" && process.env.VERCEL_ENV !== "production") {
    yield* mockAnswer(messages);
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
    maxRetries: 1,
    timeout: TIMEOUT_MS[kind],
    abortSignal,
    // When no provider meets all three conditions, the request fails instead of going elsewhere
    providerOptions: { gateway: { zeroDataRetention: true, only: ["bedrock", "vertex"], inferenceRegion: { scope: "zone", geoRegion: "eu" } } },
    // The default handler logs the error together with the whole prompt
    onError: () => {},
  });
  for await (const part of stream) {
    if (part.type === "text-delta") yield { type: "text", text: part.text };
    else if (part.type === "error") throw part.error;
    else if (part.type === "abort") throw new DOMException("Answer timed out", "TimeoutError");
    else if (part.type === "finish") {
      yield { type: "finish", reason: part.finishReason, model, inputTokens: part.totalUsage.inputTokens ?? null, outputTokens: part.totalUsage.outputTokens ?? null };
    }
  }
}

async function* mockAnswer(messages: ModelMessage[]): AsyncGenerator<AnswerPart> {
  const prompt = String(messages.at(-1)?.content);
  if (prompt.slice(prompt.lastIndexOf("Pytanie:\n")).includes("[błąd]")) throw new Error("Mock provider error");
  const id = prompt.match(/\[([A-Z]\d+)\]/)?.[1];
  const text = `${id ? `To jest próbna odpowiedź na podstawie Twoich danych. [${id}]` : "To jest próbna odpowiedź bez żadnych danych."} Prawdziwy model nie dostał tego pytania.\n>> Co mam jutro w planie?`;
  for (const word of text.split(/(?<= )/)) {
    await new Promise((resolve) => setTimeout(resolve, 40));
    yield { type: "text", text: word };
  }
  yield { type: "finish", reason: "stop", model: "mock", inputTokens: 0, outputTokens: 0 };
}
