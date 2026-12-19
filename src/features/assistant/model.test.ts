import type * as Ai from "ai";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { streamText, generateText, doStream, doGenerate } = vi.hoisted(() => ({ streamText: vi.fn(), generateText: vi.fn(), doStream: vi.fn(), doGenerate: vi.fn() }));
vi.mock("ai", async (original) => ({ ...(await original<object>()), streamText, generateText }));

import { writingLine } from "./agent/steps";
import { agentTools } from "./agent/tools";
import { buildMessages } from "./instructions";
import { chooseRoute, streamAnswer, type AnswerPart } from "./model";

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
      maxOutputTokens: deep ? 10_000 : 6000,
      timeout: deep ? 120_000 : 60_000,
      maxRetries: 1,
      reasoning: "low",
      providerOptions: { gateway: { zeroDataRetention: true, only: ["bedrock", "vertex"], inferenceRegion: { scope: "zone", geoRegion: "eu" }, caching: "auto" } },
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

it("the stronger model that was asked for may change the plan too", async () => {
  reply(finish("stop"));
  await collect({ ...ask("Przesuń naukę", true), canChange: true });
  expect(streamText.mock.calls[0][0]).toMatchObject({ model: "anthropic/claude-sonnet-5.5", tools: { change_plan: {} } });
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

describe("the loop", () => {
  const read = vi.fn();
  const tools = () => agentTools({ reader: { read, computed: [], use: () => {}, take: (text) => text, useWeb: () => null, addPages: () => [] }, steps: { say: () => () => {} }, talk: [], isKnown: () => true, readFood: async () => null });
  const readCall = (module = "sleep", toolCallId = "1") => ({ type: "tool-call", toolCallId, toolName: "read_data", input: JSON.stringify({ module }) });
  const say = (text: string) => [{ type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: text }, { type: "text-end", id: "1" }, finish("stop")];
  beforeEach(() => void read.mockReset().mockResolvedValue("[N1] średnio 7 h"));

  it("reads with the tools and answers in the next step; the tokens of all steps are counted", async () => {
    reply(readCall("sleep", "1"), readCall("sport", "2"), finish("tool-calls"));
    reply(...say("Śpisz 7 h."));
    const beforeStep = vi.fn(async () => {});
    expect(await collect({ ...ask(), canChange: true, tools: tools(), beforeStep })).toEqual([{ type: "step" }, { type: "text", text: "Śpisz 7 h." }, { type: "finish", reason: "stop", model: "anthropic/claude-haiku-5.5", inputTokens: 14, outputTokens: 6 }]);
    expect(read.mock.calls.map(([input]) => input.module)).toEqual(["sleep", "sport"]);
    expect(beforeStep).toHaveBeenCalledOnce();
    expect(doStream.mock.calls[0][0].tools.map((t: { name: string }) => t.name).sort()).toEqual(["calculate", "change_plan", "check_meal_plan", "read_data"]);
    expect(JSON.stringify(doStream.mock.calls[1][0].prompt)).toContain("średnio 7 h");
  });

  it("the stronger model may change the plan also when the question chose it", async () => {
    reply(finish("stop"));
    await collect({ ...ask(), strong: true, canChange: true });
    expect(streamText.mock.calls[0][0]).toMatchObject({ model: "anthropic/claude-sonnet-5.5", timeout: 120_000, tools: { change_plan: {} } });
  });

  const sentTo = (call: number) => JSON.stringify(doStream.mock.calls[call][0].prompt);
  const LIMIT = "To był limit czytania i liczenia";
  const cost = (input: number, output: number, cacheRead = 0) => ({ type: "finish", finishReason: { unified: "tool-calls", raw: "" }, usage: { inputTokens: { total: input, noCache: input - cacheRead, cacheRead, cacheWrite: 0 }, outputTokens: { total: output, text: output, reasoning: 0 } } });

  it("has eight steps and one more: the eighth is told to answer, keeps the tools, and they only say that it is over", async () => {
    for (let i = 0; i < 12; i++) doStream.mockImplementationOnce(async () => ({ stream: simulateReadableStream({ chunks: [readCall(), finish("tool-calls")] }) }));
    const parts = await collect({ ...ask(), tools: tools() });
    expect(doStream).toHaveBeenCalledTimes(9);
    expect(read).toHaveBeenCalledTimes(7);
    expect(parts.at(-1)).toMatchObject({ type: "finish", reason: "tool-calls" });
    expect(sentTo(6)).not.toContain(LIMIT);
    expect(sentTo(7)).toContain(`Od aplikacji: ${LIMIT}`);
    for (const [options] of doStream.mock.calls) expect([options.toolChoice, options.tools.length]).toEqual([{ type: "auto" }, 3]);
    doStream.mockReset();
  });

  it("answers in the step after the limit when it used a tool once more", async () => {
    reply(readCall(), finish("tool-calls"));
    reply(readCall(), finish("tool-calls"));
    reply(...say("Tak."));
    expect((await collect({ ...ask(), tools: tools(), maxSteps: 2 })).at(-2)).toEqual({ type: "text", text: "Tak." });
    expect(read).toHaveBeenCalledOnce();
    expect(sentTo(2).split(LIMIT)).toHaveLength(3);
  });

  it.each([
    ["normal", 25_001],
    ["strong", 45_001],
  ])("starts no new reading when it is late (%s)", async (kind, ms) => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(0);
    read.mockImplementationOnce(async () => (clock.mockReturnValue(ms), "x"));
    reply(readCall(), finish("tool-calls"));
    reply(...say("Tak."));
    await collect({ ...ask(), strong: kind === "strong", tools: tools() });
    expect(sentTo(1)).toContain(LIMIT);
    expect(doStream.mock.calls[1][0].maxOutputTokens).toBe(kind === "strong" ? 6000 : 4000);
  });

  it("answers once the money for one question is used up, counted from the real tokens", async () => {
    // 30,000 × 2.2 + 7,000 × 11 USD per million = 0.143
    reply(readCall(), cost(30_000, 7_000));
    reply(...say("Tak."));
    await collect({ ...ask(), strong: true, tools: tools() });
    expect(sentTo(1)).toContain(LIMIT);
    // The same tokens cost next to nothing on the ordinary model
    doStream.mockClear();
    reply(readCall(), cost(30_000, 7_000));
    reply(...say("Tak."));
    await collect({ ...ask(), tools: tools() });
    expect(sentTo(1)).not.toContain(LIMIT);
  });

  it("what a search has cost counts into the money for one question", async () => {
    let paid = 0;
    read.mockImplementation(async () => ((paid = 0.16), "x"));
    reply(readCall(), cost(1_000, 100));
    reply(...say("Tak."));
    await collect({ ...ask(), strong: true, tools: tools(), extraUsd: () => paid });
    expect(sentTo(1)).toContain(LIMIT);
  });

  it("guesses the next step before it starts, and leaves it no more than what is left", async () => {
    read.mockResolvedValueOnce("a".repeat(100_000));
    reply(readCall(), cost(20_000, 100));
    reply(...say("Tak."));
    await collect({ ...ask(), strong: true, tools: tools() });
    // 40,000 new tokens would already cost 0.09 more
    expect(sentTo(1)).toContain(LIMIT);
    doStream.mockClear();
    reply(readCall(), cost(20_000, 100));
    reply(...say("Tak."));
    await collect({ ...ask(), strong: true, tools: tools() });
    const room = doStream.mock.calls[1][0].maxOutputTokens;
    expect(room).toBeGreaterThan(3000);
    expect(room).toBeLessThan(6000);
  });

  it("gives up instead of one more step that would cost twice the limit", async () => {
    reply(readCall(), cost(60_000, 1_000));
    reply(readCall(), cost(60_000, 1_000));
    await collect({ ...ask(), strong: true, tools: tools() });
    expect(doStream).toHaveBeenCalledTimes(2);
  });

  it("tells the tokens after every step, also when a later one fails", async () => {
    const onUsage = vi.fn();
    reply(readCall(), finish("tool-calls"));
    doStream.mockRejectedValueOnce(new Error("x"));
    await expect(collect({ ...ask(), tools: tools(), onUsage })).rejects.toThrow();
    expect(onUsage.mock.calls).toEqual([[{ model: "anthropic/claude-haiku-5.5", inputTokens: 7, outputTokens: 3 }]]);
  });

  it("ends with a change, also one that does not fit the schema or comes together with a read", async () => {
    reply(readCall(), toolCall({ changes: [{ kind: "drop_table" }] }, "2"), finish("tool-calls"));
    expect(await collect({ ...ask(), canChange: true, tools: tools() })).toContainEqual({ type: "change", operations: [{ kind: "drop_table" }] });
    expect(doStream).toHaveBeenCalledOnce();
  });

  it("sends nothing more once reading is no longer allowed, and throws that error", async () => {
    reply(readCall(), finish("tool-calls"));
    await expect(collect({ ...ask(), tools: tools(), beforeStep: async () => Promise.reject(new Error("consent")) })).rejects.toThrow("consent");
    expect(doStream).toHaveBeenCalledOnce();
  });

  it("passes the text on as it comes, also after a tool", async () => {
    reply(readCall(), finish("tool-calls"));
    let go = (): void => {};
    const gate = new Promise<void>((resolve) => (go = resolve));
    doStream.mockResolvedValueOnce({
      stream: new ReadableStream({
        async start(controller) {
          for (const chunk of [{ type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: "Raz " }]) controller.enqueue(chunk);
          await gate;
          for (const chunk of [{ type: "text-delta", id: "1", delta: "dwa." }, { type: "text-end", id: "1" }, finish("stop")]) controller.enqueue(chunk);
          controller.close();
        },
      }),
    });
    const parts = streamAnswer({ ...ask(), tools: tools() });
    expect((await parts.next()).value).toEqual({ type: "step" });
    // The rest of the stream is still shut
    expect((await parts.next()).value).toEqual({ type: "text", text: "Raz " });
    go();
    expect((await parts.next()).value).toEqual({ type: "text", text: "dwa." });
    for await (const part of parts) void part;
  });

  it("names the day of a long plan that is being written", async () => {
    const delta = (text: string) => ({ type: "tool-input-delta", id: "1", delta: text });
    reply({ type: "tool-input-start", id: "1", toolName: "check_meal_plan" }, delta('{"dayCount":2,"days":[{"da'), delta('te":"2026-11-18","meals":['), delta(']},{"date":"2026-11-19"'), { type: "tool-input-end", id: "1" }, finish("stop"));
    const writing = (await collect({ ...ask(), tools: tools() })).filter((p) => p.type === "writing");
    expect(writing.map((p) => writingLine("check_meal_plan", p.input))).toEqual(["Układam posiłki", "Układam posiłki: śr. 18.11, 1 z 2", "Układam posiłki: czw. 19.11, 2 z 2"]);
  });

  it("the mock searches with the real tool, and only a question that asks for it is one for the web", async () => {
    vi.stubEnv("ASSISTANT_MOCK", "1");
    const search = vi.fn(async () => ({ pages: [], usd: 0, usage: null }));
    const web = { names: async () => ({ person: [], projects: [], plan: [], topics: [] }), isAllowed: async () => true, search, onFound: () => {} };
    const page = { id: "E1", url: "https://example.org/x", title: "Sen", date: null, text: "x" };
    const own = agentTools({ reader: { read, computed: [], use: () => {}, take: (text) => text, useWeb: () => null, addPages: () => [page] }, steps: { say: () => () => {} }, talk: [], isKnown: () => true, readFood: async () => null, web });
    const parts = await collect({ ...ask("Ile spać? [szukaj ile snu]"), tools: own });
    expect(search).toHaveBeenCalledExactlyOnceWith("ile snu", undefined);
    expect(parts.map((p) => (p.type === "text" ? p.text : "")).join("")).toContain("[E1]");
    expect(await chooseRoute({ question: "Ile? [szukaj ile snu]", previousQuestion: null, previousSources: [], max: 4, deep: false })).toMatchObject({ web: true });
  });

  it("the mock reads with the real tool", async () => {
    vi.stubEnv("ASSISTANT_MOCK", "1");
    read.mockResolvedValue("Sport\n[S1] 3 biegi");
    const parts = await collect({ ...ask("Co mam? [doczytaj sport] [doczytaj hasla]"), tools: tools() });
    expect(read).toHaveBeenCalledExactlyOnceWith({ module: "sport" });
    expect(parts[0]).toEqual({ type: "step" });
    expect(parts.map((p) => (p.type === "text" ? p.text : "")).join("")).toContain("Doczytane: [S1].");
  });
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

it("chooses sources with the same providers, from the questions and names of sources only", async () => {
  const chosen = (text: string) => doGenerate.mockResolvedValueOnce({ content: [{ type: "text", text }], finishReason: { unified: "stop", raw: "" }, usage, warnings: [] });
  const input = { question: "W czym przesadzam? Wybierz money.", previousQuestion: "Ile spałem?", previousSources: ["sleep" as const], max: 4, deep: false };
  chosen('{"sources":["sleep"],"strong":true,"web":false}');
  expect(await chooseRoute(input)).toEqual({ sources: ["sleep"], strong: true, web: false, usage: { model: "anthropic/claude-haiku-5.5", inputTokens: 7, outputTokens: 3 } });
  const options = generateText.mock.calls[0][0];
  expect(options).toMatchObject({ model: "anthropic/claude-haiku-5.5", timeout: 3000, maxRetries: 0, providerOptions: { gateway: { zeroDataRetention: true, only: ["bedrock", "vertex"], inferenceRegion: { scope: "zone", geoRegion: "eu" } } } });
  expect(options.prompt).toContain(input.question);
  expect(options.instructions).not.toContain("przesadzam");
  expect(options.prompt).toContain(input.previousQuestion);
  for (const text of ['{"sources":["passwords"],"strong":false,"web":false}', '{"sources":["sleep"]}', "Nie wiem", ""]) {
    chosen(text);
    await expect(chooseRoute(input)).rejects.toThrow();
  }
  vi.stubEnv("ASSISTANT_MOCK", "1");
  await expect(chooseRoute(input)).rejects.toThrow("Mock");
  expect(generateText).toHaveBeenCalledTimes(5);
});
