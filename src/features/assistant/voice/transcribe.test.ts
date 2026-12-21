import { inspect } from "node:util";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { isVoiceOn, transcribe, voiceCost, VoiceRefused } from "./transcribe";
import { encodeWav, SAMPLE_RATE } from "./wav";

const SAID = "Podciąganie cztery serie po osiem.";
const WAV = encodeWav(new Float32Array(SAMPLE_RATE));
const send = vi.fn<typeof fetch>();
const answer = (body: unknown, status = 200) => send.mockResolvedValue(new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
const failure = async () => {
  const error = await transcribe(WAV).then(() => null, (e: unknown) => e as Error);
  expect(error?.message).toMatch(/^Assistant voice: \w+$/);
  expect(inspect(error, { depth: null })).not.toContain("Podciąganie");
  return error;
};

beforeEach(() => {
  vi.stubEnv("ASSISTANT_MOCK", "");
  vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
  vi.stubGlobal("fetch", send.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("needs the key or the mock", () => {
  expect(isVoiceOn()).toBe(true);
  vi.stubEnv("AI_GATEWAY_API_KEY", "");
  expect(isVoiceOn()).toBe(false);
  vi.stubEnv("ASSISTANT_MOCK", "1");
  expect(isVoiceOn()).toBe(true);
});

it("two minutes cost a third of a cent", () => {
  expect(voiceCost(120)).toBeCloseTo(0.00333, 5);
});

it("sends the recording once, in Polish, not to be kept or trained on", async () => {
  answer({ text: ` ${SAID} ` });
  expect(await transcribe(WAV)).toBe(SAID);
  expect(send).toHaveBeenCalledOnce();
  const [, init] = send.mock.calls[0];
  expect(new Headers(init?.headers).get("ai-model-id")).toBe("microsoft/mai-transcribe-2.5");
  expect(JSON.parse(init?.body as string)).toMatchObject({
    audio: Buffer.from(WAV).toString("base64"),
    providerOptions: { gateway: { zeroDataRetention: true, disallowPromptTraining: true }, azure: { locales: ["pl"] } },
  });
});

it("silence is an empty text", async () => {
  answer({ text: "" });
  expect(await transcribe(WAV)).toBe("");
});

it.each([401, 403, 429, 500, 503])("an answer with the status %s is a refusal, without another try", async (status) => {
  answer({ error: { message: SAID, type: "internal_server_error" } }, status);
  expect(await failure()).toBeInstanceOf(VoiceRefused);
  expect(send).toHaveBeenCalledOnce();
});

it.each([[403, { error: SAID, type: "permission_denied" }], [413, SAID]])("so is a %s in another shape", async (status, body) => {
  answer(body, status);
  const error = await failure();
  expect(error).toBeInstanceOf(VoiceRefused);
  expect(error?.message).toContain(String(status));
});

it.each([["not JSON", SAID], ["another shape", { transcript: SAID }]])("an unreadable success (%s) may have been billed", async (_name, body) => {
  answer(body);
  expect(await failure()).not.toBeInstanceOf(VoiceRefused);
});

it("so may a timeout", async () => {
  send.mockRejectedValue(new DOMException("late", "TimeoutError"));
  expect(await failure()).not.toBeInstanceOf(VoiceRefused);
});
