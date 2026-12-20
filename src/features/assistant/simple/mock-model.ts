import type { LanguageModel } from "ai";

import { isMock } from "../mock-answer";

// For e2e: a question "[akcje] [{ action, input }, …]" goes the way of the simple agent, with a model that only calls
// `act` with it. Everything else is the real code on a real database.
const MARK = "[akcje] ";
export const isMockAction = (question: string) => isMock() && question.startsWith(MARK);

type Model = Extract<LanguageModel, { specificationVersion: "v4" }>;
type Chunk = Awaited<ReturnType<Model["doStream"]>>["stream"] extends ReadableStream<infer T> ? T : never;

export function mockActionModel(question: string): LanguageModel {
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
  let step = 0;
  const model: Model = {
    specificationVersion: "v4",
    provider: "mock",
    modelId: "mock-actions",
    supportedUrls: {},
    doGenerate: () => Promise.reject(new Error("Mock only streams")),
    doStream: async ({ prompt }) => {
      const isFirst = step++ === 0;
      // The reply of the tool is the answer, so that a refusal can be seen in the test
      const reply = isFirst ? "" : /"value":"((?:[^"\\]|\\.)*)"/.exec(JSON.stringify(prompt.at(-1)))?.[1] ?? "Gotowe.";
      const chunks: Chunk[] = [
        { type: "stream-start", warnings: [] },
        ...(isFirst
          ? [{ type: "tool-call" as const, toolCallId: "a", toolName: "act", input: JSON.stringify({ actions: JSON.parse(question.slice(MARK.length)) }) }]
          : [{ type: "text-start" as const, id: "t" }, { type: "text-delta" as const, id: "t", delta: reply }, { type: "text-end" as const, id: "t" }]),
        { type: "finish", usage, finishReason: { unified: isFirst ? "tool-calls" : "stop", raw: undefined } },
      ];
      return {
        stream: new ReadableStream<Chunk>({
          start(controller) {
            for (const chunk of chunks) controller.enqueue(chunk);
            controller.close();
          },
        }),
      };
    },
  };
  return model;
}
