import type * as Ai from "ai";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { streamText, doStream } = vi.hoisted(() => ({ streamText: vi.fn(), doStream: vi.fn() }));
vi.mock("ai", async (original) => ({ ...(await original<object>()), streamText }));

import { buildMessages } from "./instructions";
import { streamAnswer, type AnswerPart } from "./model";

const ask = (question = "Co jutro?", deep = false) => ({
  deep,
  ...buildMessages({ header: "Dziś jest wtorek.", contexts: [{ source: "calendar", label: "Kalendarz", count: "", facts: [{ id: "K1", text: "23 bloki" }] }], links: [], history: [{ role: "user", text: "[błąd]" }], question, deep }),
});
async function collect(input: Parameters<typeof streamAnswer>[0]) {
  const parts: AnswerPart[] = [];
  for await (const part of streamAnswer(input)) parts.push(part);
  return parts;
}
const usage = { inputTokens: { total: 7, noCache: 7, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 3, text: 3, reasoning: undefined } };
const reply = (...chunks: object[]) => doStream.mockResolvedValueOnce({ stream: simulateReadableStream({ chunks }) });

beforeEach(async () => {
  vi.clearAllMocks();
  const { streamText: real } = await vi.importActual<typeof Ai>("ai");
  streamText.mockImplementation((options: Parameters<typeof real>[0]) => real({ ...options, model: new MockLanguageModelV4({ doStream }) } as Parameters<typeof real>[0]));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("asks only providers that keep nothing and run in the European Union, without tools", async () => {
  for (const deep of [false, true]) {
    reply({ type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: "Tak." }, { type: "text-end", id: "1" }, { type: "finish", finishReason: { unified: "stop", raw: "end_turn" }, usage });
    const model = deep ? "anthropic/claude-sonnet-5.5" : "anthropic/claude-haiku-5.5";
    expect(await collect(ask("Co jutro?", deep))).toEqual([{ type: "text", text: "Tak." }, { type: "finish", reason: "stop", model, inputTokens: 7, outputTokens: 3 }]);
    const options = streamText.mock.calls.at(-1)![0];
    expect(options).toMatchObject({
      model,
      maxOutputTokens: deep ? 4000 : 2000,
      timeout: deep ? 120_000 : 60_000,
      maxRetries: 1,
      reasoning: "low",
      providerOptions: { gateway: { zeroDataRetention: true, only: ["bedrock", "vertex"], inferenceRegion: { scope: "zone", geoRegion: "eu" } } },
    });
    expect(options).not.toHaveProperty("tools");
    expect(options).not.toHaveProperty("temperature");
  }
});

it("throws on a provider error, also in the middle, and logs nothing", async () => {
  doStream.mockRejectedValueOnce(new Error("x"));
  await expect(collect(ask())).rejects.toThrow();
  reply({ type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: "Ta" }, { type: "error", error: new Error("x") });
  await expect(collect(ask())).rejects.toThrow();
  expect(console.error).not.toHaveBeenCalled();
});

it("throws when the call is cut off", async () => {
  doStream.mockImplementationOnce(({ abortSignal }: { abortSignal: AbortSignal }) => new Promise((_, reject) => abortSignal.addEventListener("abort", () => reject(abortSignal.reason))));
  await expect(collect({ ...ask(), abortSignal: AbortSignal.timeout(20) })).rejects.toMatchObject({ name: "TimeoutError" });
});

it("the mock cites the first fact, fails only on its own question and is off in production", async () => {
  vi.stubEnv("ASSISTANT_MOCK", "1");
  const text = (await collect(ask())).map((p) => (p.type === "text" ? p.text : "")).join("");
  expect(text).toContain("[K1]");
  expect(text).toMatch(/\n>> .{1,40}$/);
  await expect(collect(ask("Pytanie [błąd]"))).rejects.toThrow("Mock");
  expect(streamText).not.toHaveBeenCalled();
  vi.stubEnv("VERCEL_ENV", "production");
  doStream.mockRejectedValueOnce(new Error("x"));
  await expect(collect(ask())).rejects.toThrow();
  expect(streamText).toHaveBeenCalledOnce();
});
