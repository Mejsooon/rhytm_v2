import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { memorySupabase, type Hook } from "@/test-utils/memory-supabase";

const mocks = vi.hoisted(() => ({ session: vi.fn(), secret: vi.fn(), isVoiceOn: vi.fn(), transcribe: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.session }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.secret }));
vi.mock("@/features/assistant/voice/transcribe", async (original) => ({ ...(await original<object>()), isVoiceOn: mocks.isVoiceOn, transcribe: mocks.transcribe }));

import { CONSENT_VERSION } from "@/features/assistant/access";
import { ABANDONED_AFTER_MS } from "@/features/assistant/limits";
import { voiceCost, VoiceRefused } from "@/features/assistant/voice/transcribe";
import { encodeWav, MAX_WAV_BYTES, SAMPLE_RATE } from "@/features/assistant/voice/wav";
import { POST } from "./route";

const ME = "00000000-0000-4000-8000-00000000000a";
const OTHER = "00000000-0000-4000-8000-00000000000b";
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const SAID = "Podciąganie cztery serie po osiem.";
const WAV = encodeWav(new Float32Array(2 * SAMPLE_RATE));
const USD = voiceCost(2);

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
let user: { id: string } | null;
let secretBefore: Hook | undefined;
let secretDb: ReturnType<typeof memorySupabase>;
let rpc: ReturnType<typeof vi.fn>;

const call = (body: BodyInit | null = WAV, headers: Record<string, string> = {}) =>
  POST(new Request("http://x/api/rozmowy/glosowka", { method: "POST", headers: { "content-type": "audio/wav", ...headers }, body, duplex: "half" } as RequestInit));
const reply = async (response: Response) => {
  expect(response.headers.get("cache-control")).toBe("no-store");
  return [response.status, await response.json()];
};
const request = () => tables.assistant_requests.at(-1)!;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
  user = { id: ME };
  secretBefore = undefined;
  tables = {
    profiles: [{ user_id: ME, assistant_enabled: true, plan: "free", modules: [] }],
    assistant_settings: [{ user_id: ME, consented_at: ago(1000), consent_version: CONSENT_VERSION, read_modules: [], change_modules: [] }],
    assistant_requests: [],
  };
  const userDb = memorySupabase(tables);
  mocks.session.mockImplementation(async () => ({ auth: { getUser: async () => ({ data: { user } }) }, from: userDb.from }));
  secretDb = memorySupabase(tables, { before: (q) => secretBefore?.(q) });
  // As in the database: one transcription at a time
  rpc = vi.fn(async (_name: string, args: Row) => {
    if (tables.assistant_requests.some((r) => r.user_id === args.p_user && r.kind === "voice" && r.status === "reserved")) return { data: { ok: false, reason: "busy" }, error: null };
    tables.assistant_requests.push({ id: "v1", user_id: args.p_user, kind: "voice", status: "reserved", cost_usd: args.p_cost, created_at: new Date().toISOString() });
    return { data: { ok: true, id: "v1" }, error: null };
  });
  mocks.secret.mockImplementation(() => ({ from: secretDb.from, rpc }));
  mocks.isVoiceOn.mockReset().mockReturnValue(true);
  mocks.transcribe.mockReset().mockResolvedValue(SAID);
});
afterEach(() => {
  // The secret key never reaches any other table, and neither the text nor the recording is ever logged
  expect(new Set(secretDb.calls.map((c) => c.table)).difference(new Set(["assistant_requests"])).size).toBe(0);
  const logged = vi.mocked(console.error).mock.calls.flat();
  // Not JSON, which shows an Error as {}
  expect(inspect(logged, { depth: null, maxStringLength: null })).not.toContain("Podciąganie");
  expect(logged.some((value) => ArrayBuffer.isView(value) || value instanceof ArrayBuffer)).toBe(false);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("refusals before a reservation", () => {
  const refused = async (response: Promise<Response>, status: number, code: string) => {
    expect(await reply(await response)).toEqual([status, { code }]);
    expect(mocks.secret).not.toHaveBeenCalled();
    expect(mocks.transcribe).not.toHaveBeenCalled();
  };
  beforeEach(() => mocks.secret.mockClear());

  it("come in one order: session, type, account, consent, key, size, file", async () => {
    const tooBig = { "content-length": String(MAX_WAV_BYTES + 1) };
    const broken = new Uint8Array(44);
    user = null;
    tables.profiles[0].assistant_enabled = false;
    tables.assistant_settings[0].consent_version = CONSENT_VERSION - 1;
    mocks.isVoiceOn.mockReturnValue(false);
    await refused(call(broken, { ...tooBig, "content-type": "text/plain" }), 401, "session");
    user = { id: ME };
    await refused(call(broken, { ...tooBig, "content-type": "text/plain" }), 415, "input");
    await refused(call(broken, tooBig), 404, "missing");
    tables.profiles[0].assistant_enabled = true;
    await refused(call(broken, tooBig), 403, "consent");
    tables.assistant_settings[0].consent_version = CONSENT_VERSION;
    await refused(call(broken, tooBig), 503, "off");
    mocks.isVoiceOn.mockReturnValue(true);
    await refused(call(broken, tooBig), 413, "size");
    await refused(call(broken), 400, "input");
    await refused(call(null), 400, "input");
  });

  it("counts the body when its header lies or is missing, and stops reading", async () => {
    for (const headers of [{}, { "content-length": "100" }] as Record<string, string>[]) {
      let sent = 0;
      let cancelled = false;
      const endless = new ReadableStream<Uint8Array>({
        pull: (c) => {
          sent += 1_000_000;
          c.enqueue(new Uint8Array(1_000_000));
        },
        cancel: () => {
          cancelled = true;
        },
      });
      await refused(call(endless, headers), 413, "size");
      expect(cancelled).toBe(true);
      expect(sent).toBeLessThan(MAX_WAV_BYTES + 3_000_000);
    }
  });

  it("a header that promises another length than the body has", async () => {
    await refused(call(WAV.slice(0, -2)), 400, "input");
  });

  it("an unexpected error", async () => {
    mocks.session.mockRejectedValue(new Error(SAID));
    await refused(call(), 500, "server");
  });
});

describe("the reservation", () => {
  it.each([["disabled", 404, "missing"], ["busy", 409, "busy"], ["limit", 429, "limit"], ["cost", 429, "cost"]])("%s refuses", async (reason, status, code) => {
    rpc.mockResolvedValue({ data: { ok: false, reason }, error: null });
    expect(await reply(await call())).toEqual([status, { code }]);
    expect(mocks.transcribe).not.toHaveBeenCalled();
  });

  it("a database error does not reach the provider", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "57014" } });
    expect(await reply(await call())).toEqual([500, { code: "server" }]);
    expect(mocks.transcribe).not.toHaveBeenCalled();
  });

  it("gives back an abandoned one first, of this account only", async () => {
    const old = { kind: "voice", status: "reserved", cost_usd: 0.01, created_at: ago(ABANDONED_AFTER_MS + 1000) };
    tables.assistant_requests = [{ ...old, id: "o1", user_id: ME }, { ...old, id: "o2", user_id: OTHER }];
    expect((await call()).status).toBe(200);
    expect(tables.assistant_requests.map((r) => r.status)).toEqual(["refunded", "reserved", "done"]);
  });
});

describe("the transcription", () => {
  it("returns only the text and its cost, and keeps the cost", async () => {
    expect(await reply(await call(WAV, { "content-type": "Audio/WAV; rate=16000" }))).toEqual([200, { text: SAID, usd: USD }]);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("reserve_assistant_voice", { p_user: ME, p_cost: USD });
    expect(mocks.transcribe.mock.calls).toEqual([[WAV]]);
    expect(request()).toMatchObject({ status: "done", model: "microsoft/mai-transcribe-2.5", cost_usd: USD, finished_at: expect.any(String) });
    expect(JSON.stringify(tables)).not.toContain("Podciąganie");
  });

  it("silence is a success with an empty text", async () => {
    mocks.transcribe.mockResolvedValue("");
    expect(await reply(await call())).toEqual([200, { text: "", usd: USD }]);
    expect(request()).toMatchObject({ status: "done", cost_usd: USD });
  });

  it("a refusal of the provider gives the request and its cost back, a failure that may be billed does not", async () => {
    for (const [error, stored] of [
      [new VoiceRefused("Assistant voice: 503"), { status: "refunded", cost_usd: null }],
      [new Error("Assistant voice: TimeoutError"), { status: "done", cost_usd: USD }],
      [new Error(`Cannot parse: ${SAID}`), { status: "done", cost_usd: USD }],
    ] as const) {
      mocks.transcribe.mockRejectedValue(error);
      expect(await reply(await call())).toEqual([502, { code: "provider" }]);
      expect(request()).toMatchObject(stored);
    }
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain("Assistant voice: 503");
  });

  it("the text comes back also when the request cannot be finished", async () => {
    secretBefore = () => "57014";
    expect(await reply(await call())).toEqual([200, { text: SAID, usd: USD }]);
  });
});
