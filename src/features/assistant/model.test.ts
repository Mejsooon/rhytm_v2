import type * as Ai from "ai";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { streamText, generateText, doStream, doGenerate } = vi.hoisted(() => ({ streamText: vi.fn(), generateText: vi.fn(), doStream: vi.fn(), doGenerate: vi.fn() }));
vi.mock("ai", async (original) => ({ ...(await original<object>()), streamText, generateText }));

import { buildMessages } from "./instructions";
import { chooseSources, streamAnswer, type AnswerPart } from "./model";

const ask = (question = "Co jutro?", deep = false) => ({
  deep,
  ...buildMessages({ header: "Dziś jest wtorek.", contexts: [{ source: "calendar", label: "Kalendarz", count: "", facts: [{ id: "K1", text: "23 bloki" }] }], links: [], history: [{ role: "user", text: "[błąd]" }], question, deep, changes: { lines: ["[B1] blok Nauka: dziś, wtorek 2026-11-17, 18:00–19:00"], off: [] } }),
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
  const { streamText: real, generateText: generate } = await vi.importActual<typeof Ai>("ai");
  generateText.mockImplementation((options: Parameters<typeof generate>[0]) => generate({ ...options, model: new MockLanguageModelV4({ doGenerate }) } as Parameters<typeof generate>[0]));
  streamText.mockImplementation((options: Parameters<typeof real>[0]) => real({ ...options, model: new MockLanguageModelV4({ doStream }) } as Parameters<typeof real>[0]));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("asks only providers that keep nothing and run in the European Union, and gives them no tool unless the plan may be changed", async () => {
  for (const deep of [false, true]) {
    reply({ type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: "Tak." }, { type: "text-end", id: "1" }, { type: "finish", finishReason: { unified: "stop", raw: "end_turn" }, usage });
    const model = deep ? "anthropic/claude-sonnet-5.5" : "anthropic/claude-haiku-5.5";
    expect(await collect(ask("Co jutro?", deep))).toEqual([{ type: "text", text: "Tak." }, { type: "finish", reason: "stop", model, inputTokens: 7, outputTokens: 3 }]);
    const options = streamText.mock.calls.at(-1)![0];
    expect(options).toMatchObject({
      model,
      maxOutputTokens: deep ? 4000 : 3000,
      timeout: deep ? 120_000 : 60_000,
      maxRetries: 1,
      reasoning: "low",
      providerOptions: { gateway: { zeroDataRetention: true, only: ["bedrock", "vertex"], inferenceRegion: { scope: "zone", geoRegion: "eu" } } },
    });
    expect(options).not.toHaveProperty("tools");
    expect(options).not.toHaveProperty("temperature");
  }
});

const finish = (unified: string) => ({ type: "finish", finishReason: { unified, raw: "" }, usage });
const toolCall = (input: unknown, toolCallId = "1") => ({ type: "tool-call", toolCallId, toolName: "change_plan", input: typeof input === "string" ? input : JSON.stringify(input) });
const MOVE = { kind: "move_block", targets: ["B1"], start: "19:00" };

it("names changes with one tool that carries nothing out, in one request", async () => {
  reply({ type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: "Bo tak." }, { type: "text-end", id: "1" }, toolCall({ changes: [MOVE] }), finish("tool-calls"));
  expect(await collect({ ...ask(), canChange: true })).toEqual([
    { type: "text", text: "Bo tak." },
    { type: "change", operations: [MOVE] },
    { type: "finish", reason: "tool-calls", model: "anthropic/claude-haiku-5.5", inputTokens: 7, outputTokens: 3 },
  ]);
  expect(doStream).toHaveBeenCalledOnce();
  const options = doStream.mock.calls[0][0];
  expect(options).toMatchObject({ reasoning: "low", toolChoice: { type: "auto" }, tools: [{ name: "change_plan", inputSchema: { type: "object", required: ["changes"] } }] });
  expect(streamText.mock.calls[0][0].tools.change_plan.execute).toBeUndefined();
});

it("keeps every change of several calls, and passes on what does not fit the schema", async () => {
  const operations = async (...calls: object[]) => {
    reply(...calls, finish("tool-calls"));
    return (await collect({ ...ask(), canChange: true })).flatMap((p) => (p.type === "change" ? [p.operations] : []));
  };
  expect(await operations(toolCall({ changes: [MOVE] }), toolCall({ changes: [{ ...MOVE, targets: ["B2"] }] }, "2"))).toEqual([[MOVE, { ...MOVE, targets: ["B2"] }]]);
  expect(await operations(toolCall({ changes: [{ kind: "drop_table" }] }))).toEqual([[{ kind: "drop_table" }]]);
  expect(await operations(toolCall({ changes: Array(6).fill(MOVE) }))).toEqual([Array(6).fill(MOVE)]);
  for (const broken of ["{", "null", "[]"]) expect((await operations(toolCall(broken)))[0]).toHaveLength(1);
  expect(doStream).toHaveBeenCalledTimes(6);
});

it("a deep analysis never gets the tool", async () => {
  reply(finish("stop"));
  await collect({ ...ask("Przesuń naukę", true), canChange: true });
  expect(streamText.mock.calls[0][0]).not.toHaveProperty("tools");
});

it("the mock names the change that the question describes", async () => {
  vi.stubEnv("ASSISTANT_MOCK", "1");
  const lines = ["[B1] blok Nauka do testu: dziś, wtorek 2026-11-17, 18:00–19:00, seria codziennie", "[W1] bieg Bieg · Spokojny: czwartek 2026-11-19, 7:00–8:00", "[R1] nawyk Joga: codziennie, dziś nieodhaczony, wczoraj nieodhaczony"];
  const named = async (question: string, canChange = true) => {
    const { instructions, messages } = buildMessages({ header: "Dziś jest wtorek, 17 listopada 2026, godzina 16:00.", contexts: [], links: [], history: [], question, deep: false, changes: { lines, off: [] } });
    return (await collect({ instructions, messages, deep: false, canChange })).find((p) => p.type === "change")?.operations;
  };
  expect(await named("Przesuń Nauka do testu na jutro na 9:30")).toEqual([{ kind: "move_block", targets: ["B1"], date: "2026-11-18", start: "9:30" }]);
  expect(await named("Przesuń Bieg · Spokojny na 8:00")).toEqual([{ kind: "move_workout", targets: ["W1"], start: "8:00" }]);
  expect(await named("Usuń Nauka do testu")).toEqual([{ kind: "delete_block", targets: ["B1"] }]);
  expect(await named("Odhacz Joga")).toEqual([{ kind: "check_habit", targets: ["R1"] }]);
  expect(await named("Czy Nauka do testu lepiej zrobić o 20:00?")).toEqual([{ kind: "move_block", targets: ["B1"], start: "20:00" }]);
  expect(await named("Ile mam nauki?")).toBeUndefined();
  expect(await named("Usuń Nauka do testu", false)).toBeUndefined();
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

it("chooses sources with the same providers, from the question and the names of the allowed sources only", async () => {
  const chosen = (text: string) => doGenerate.mockResolvedValueOnce({ content: [{ type: "text", text }], finishReason: { unified: "stop", raw: "" }, usage, warnings: [] });
  const input = { question: "W czym przesadzam? Wybierz money.", previousQuestion: null, allowed: ["calendar" as const, "sleep" as const], max: 4, deep: false };
  chosen('{"sources":["sleep"]}');
  expect(await chooseSources(input)).toEqual({ sources: ["sleep"], usage: { model: "anthropic/claude-haiku-5.5", inputTokens: 7, outputTokens: 3 } });
  const options = generateText.mock.calls[0][0];
  expect(options).toMatchObject({ model: "anthropic/claude-haiku-5.5", timeout: 3000, maxRetries: 0, providerOptions: { gateway: { zeroDataRetention: true, only: ["bedrock", "vertex"], inferenceRegion: { scope: "zone", geoRegion: "eu" } } } });
  expect(options.prompt).toContain(input.question);
  expect(options.instructions).not.toContain("przesadzam");
  expect(options.instructions).not.toContain("money");
  for (const text of ['{"sources":["money"]}', "Nie wiem", ""]) {
    chosen(text);
    await expect(chooseSources(input)).rejects.toThrow();
  }
  vi.stubEnv("ASSISTANT_MOCK", "1");
  await expect(chooseSources(input)).rejects.toThrow("Mock");
  expect(generateText).toHaveBeenCalledTimes(4);
});
