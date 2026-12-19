import "server-only";

import { isStepCount, streamText, type LanguageModel } from "ai";

import { accountCard } from "./account";
import { AGENT_INSTRUCTIONS, FINAL_NOTE, userMessage } from "./instructions";
import { usdOf, type WebPage } from "./search";
import { afterStep, FIRST_STEP, LONG_CALLS } from "./steps";
import { agentTools, emptyTrace, type AgentDeps, type AgentTrace } from "./tools";

const MAX_STEPS = 8;
const COMMON = {
  maxOutputTokens: 10_000,
  maxRetries: 1,
  timeout: 240_000,
  providerOptions: { gateway: { zeroDataRetention: true, only: ["bedrock", "vertex"], inferenceRegion: { scope: "zone", geoRegion: "eu" }, caching: "auto" } },
  // The default handler logs the error together with the whole prompt
  onError: () => {},
} as const;

export type AgentStep = { line: string; ms: number };
export type AgentResult = {
  // All the text the person sees, also what came before the last call
  answer: string;
  // The pages the answer points at, by their number
  sources: (WebPage & { number: number })[];
  wrongSources: number[];
  steps: AgentStep[];
  calls: { tool: string; input: unknown }[];
  trace: AgentTrace;
  ms: { firstLine: number; firstWord: number | null; end: number };
  usage: { input: number; cached: number; output: number };
  usd: number;
  modelSteps: number;
  error: string | null;
};

type Input = Omit<AgentDeps, "onStep"> & {
  model: LanguageModel;
  // Another model that writes the answer from what the first one has read
  finalModel?: LanguageModel;
  reasoning?: "low" | "medium";
  onStep?: (step: AgentStep) => void;
  abortSignal?: AbortSignal;
};

export async function runAgent({ model, finalModel, reasoning = "low", onStep, abortSignal, ...deps }: Input): Promise<AgentResult> {
  const started = performance.now();
  const now = () => Math.round(performance.now() - started);
  const trace = emptyTrace();
  const result: AgentResult = { answer: "", sources: [], wrongSources: [], steps: [], calls: [], trace, ms: { firstLine: 0, firstWord: null, end: 0 }, usage: { input: 0, cached: 0, output: 0 }, usd: 0, modelSteps: 0, error: null };
  const { steps, calls, usage } = result;
  const say = (line: string) => {
    if (steps.at(-1)?.line === line) return;
    const step = { line, ms: now() };
    steps.push(step);
    onStep?.(step);
  };
  say(FIRST_STEP);
  result.ms.firstLine = steps[0].ms;

  // One request with all its steps; write gets the text as it comes
  const run = async (options: Parameters<typeof streamText>[0], write: (text: string) => void) => {
    const { stream } = streamText({ ...COMMON, ...options, reasoning, abortSignal } as Parameters<typeof streamText>[0]);
    let hasCall = false;
    for await (const part of stream) {
      if (part.type === "start-step") {
        hasCall = false;
        result.modelSteps++;
        write("\n\n");
      } else if (part.type === "text-delta") write(part.text);
      else if (part.type === "tool-input-start") {
        if (LONG_CALLS[part.toolName]) say(LONG_CALLS[part.toolName]);
      } else if (part.type === "tool-call") {
        hasCall = true;
        calls.push({ tool: part.toolName, input: part.input });
      } else if (part.type === "finish-step") {
        result.usd += usdOf(part.providerMetadata);
        usage.input += part.usage.inputTokens ?? 0;
        usage.cached += part.usage.inputTokenDetails.cacheReadTokens ?? 0;
        usage.output += part.usage.outputTokens ?? 0;
        const line = hasCall ? afterStep(calls.at(-1)!.tool) : null;
        if (line) say(line);
        if (!hasCall && part.finishReason !== "stop") result.error = `finish: ${part.finishReason}`;
      } else if (part.type === "error") throw part.error;
      else if (part.type === "abort") throw new DOMException("Answer timed out", "TimeoutError");
    }
  };
  const show = (text: string) => {
    if (text.trim()) result.ms.firstWord ??= now();
    result.answer += text;
  };

  const card = accountCard(deps.account);
  let final: Promise<void> | null = null;
  // Text means that the first model has read enough. Its own draft is not shown.
  const startFinal = (text: string) => {
    if (!text.trim() || final) return;
    const read = trace.outputs.map((output, i) => `WYNIK ${i + 1}\n${output}`).join("\n\n");
    final = run({ model: finalModel!, instructions: AGENT_INSTRUCTIONS + FINAL_NOTE, messages: [userMessage(card, `${deps.question}\n\n${read}`)] }, show).then(() => void (result.ms.end = now()));
    // Awaited below; without this a failure before that is an unhandled rejection
    final.catch(() => {});
  };
  try {
    await run(
      {
        model,
        instructions: AGENT_INSTRUCTIONS,
        messages: [userMessage(card, deps.question)],
        tools: agentTools({ ...deps, onStep: say }, trace),
        stopWhen: isStepCount(MAX_STEPS),
        // The last step has to be an answer
        prepareStep: ({ stepNumber }) => (stepNumber === MAX_STEPS - 1 ? { toolChoice: "none" } : {}),
      },
      finalModel ? startFinal : show,
    );
    await final;
  } catch (cause) {
    result.error = cause instanceof Error ? cause.message : String(cause);
  }

  result.ms.end ||= now();
  result.usd += trace.searchUsd;
  result.answer = result.answer.trim().replace(/\n{3,}/g, "\n\n");
  const cited = [...new Set([...result.answer.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)].flatMap(([, list]) => list.split(",").map(Number)))].sort((a, b) => a - b);
  result.sources = cited.flatMap((number) => (trace.pages[number - 1] ? [{ ...trace.pages[number - 1], number }] : []));
  result.wrongSources = cited.filter((number) => !trace.pages[number - 1]);
  return result;
}
