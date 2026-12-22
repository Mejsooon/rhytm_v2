import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AnswerEvent } from "@/features/assistant/answer-store";
import type { SimplePart } from "@/features/assistant/simple/agent";
import { memorySupabase, type Hook } from "@/test-utils/memory-supabase";

const mocks = vi.hoisted(() => ({ session: vi.fn(), secret: vi.fn(), after: vi.fn(), askSimple: vi.fn(), loadContext: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.session }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.secret }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/features/assistant/simple/agent", async (original) => ({ ...(await original<object>()), askSimple: mocks.askSimple }));
vi.mock("@/features/assistant/context/load-context", async (original) => ({ ...(await original<object>()), startContext: (db: unknown, userId: string) => (sources: string[]) => mocks.loadContext(db, userId, sources) }));

import { SourceError } from "@/features/assistant/context/load-context";
import { ABANDONED_AFTER_MS } from "@/features/assistant/limits";
import { finishRequest } from "@/features/assistant/requests";
import { MAX_OUTPUT_TOKENS, SIMPLE_MODEL } from "@/features/assistant/simple/agent";
import { GET, maxDuration, POST } from "./route";

const ME = "00000000-0000-4000-8000-00000000000a";
const OTHER = "00000000-0000-4000-8000-00000000000b";
const TALK = "c0000000-0000-4000-8000-000000000001";
const FOREIGN = "c0000000-0000-4000-8000-000000000002";
const id = (n: number) => `d0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
let user: { id: string } | null;
let seq: number;
let before: Hook | undefined;
let secretBefore: Hook | undefined;
let secretDb: ReturnType<typeof memorySupabase>;
let rpc: ReturnType<typeof vi.fn>;
let work: Promise<unknown>[];

const message = (n: number, role: string, text: string, o: Row = {}): Row => ({
  id: id(n), seq: n, conversation_id: TALK, user_id: ME, role, status: "done", text, sources: [], details: {}, rating: null, created_at: ago(60_000), ...o,
});
// Without a conversation = deleted with it by the foreign key
const messages = () => tables.assistant_messages.filter((m) => m.user_id === ME && tables.assistant_conversations.some((c) => c.id === m.conversation_id)).sort((a, b) => Number(a.seq) - Number(b.seq));
const shape = () => messages().map((m) => [m.role, m.status, m.text]);
const request = () => tables.assistant_requests.at(-1)!;

const call = (body: unknown, type = "application/json") => POST(new Request("http://x/api/rozmowy", { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) }));
const read = async (response: Response) => (await response.text()).trim().split("\n").map((line) => JSON.parse(line) as AnswerEvent);
// The whole answer of a successful request
async function answered(body: unknown) {
  const response = await call(body);
  expect(response.status).toBe(200);
  const events = await read(response);
  await Promise.all(work);
  return events;
}

const SPENT: SimplePart = { type: "usage", inputTokens: 100, outputTokens: 20, usd: 0.0004 };
const finishWith = (reason: string): SimplePart => ({ type: "finish", reason, usd: 0.0004, steps: 1, searches: 0, inputTokens: 100, outputTokens: 20 });
// As the agent: what was paid for is told also before an error
function model(parts: (string | Error | (() => void))[] = ["Masz 23 bloki. ", "[K", "1] Reszta wolna."], reason = "stop") {
  mocks.askSimple.mockImplementation(async function* (): AsyncGenerator<SimplePart> {
    let hasOutput = false;
    for (const part of parts) {
      await Promise.resolve();
      if (part instanceof Error) {
        if (hasOutput || part.name === "TimeoutError") yield { ...SPENT, outputTokens: MAX_OUTPUT_TOKENS, usd: 0.1 } as SimplePart;
        throw part;
      }
      if (typeof part === "function") part();
      else {
        hasOutput = true;
        yield { type: "text", text: part };
      }
    }
    yield SPENT;
    yield finishWith(reason);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  for (const method of ["error", "info"] as const) vi.spyOn(console, method).mockImplementation(() => {});
  user = { id: ME };
  seq = 100;
  before = undefined;
  secretBefore = undefined;
  work = [];
  tables = {
    profiles: [{ user_id: ME, assistant_enabled: true, plan: "free", modules: ["pieniadze"], timezone: "Europe/Warsaw" }],
    assistant_settings: [{ user_id: ME, consented_at: ago(1000), consent_version: 7, read_modules: ["calendar", "habits", "money"], change_modules: [] }],
    assistant_conversations: [
      { id: TALK, user_id: ME, title: "Tydzień", sources: ["calendar"], last_message_at: ago(60_000), opened_at: ago(60_000) },
      { id: FOREIGN, user_id: OTHER, title: "B", sources: ["money"], last_message_at: ago(60_000), opened_at: ago(60_000) },
    ],
    assistant_messages: [message(1, "user", "Pierwsze"), message(2, "assistant", "Odpowiedź 1"), message(3, "user", "Drugie"), message(4, "assistant", "Odpowiedź 2"), message(50, "user", "Cudze", { conversation_id: FOREIGN, user_id: OTHER })],
    assistant_requests: [],
    assistant_changes: [],
  };
  const userDb = memorySupabase(tables, { before: (q) => before?.(q), defaults: (t) => (t === "assistant_messages" ? { seq: seq++, details: {}, sources: [], rating: null, created_at: new Date().toISOString() } : {}) });
  mocks.session.mockImplementation(async () => ({ auth: { getUser: async () => ({ data: { user } }) }, from: userDb.from }));
  secretDb = memorySupabase(tables, { before: (q) => secretBefore?.(q) });
  // As in the database: one open request at a time
  rpc = vi.fn(async (_name: string, args: Row) => {
    if (tables.assistant_requests.some((r) => r.user_id === args.p_user && r.status === "reserved")) return { data: { ok: false, reason: "busy" }, error: null };
    const row = { id: id(900 + tables.assistant_requests.length), user_id: args.p_user, kind: args.p_kind, conversation_id: args.p_conversation, status: "reserved", created_at: new Date().toISOString() };
    tables.assistant_requests.push(row);
    return { data: { ok: true, id: row.id, used: 3, max: 30 }, error: null };
  });
  mocks.secret.mockImplementation(() => ({ from: secretDb.from, rpc }));
  mocks.after.mockImplementation((task: Promise<unknown>) => void work.push(task));
  mocks.loadContext.mockImplementation(async (_db: unknown, _user: string, sources: string[]) => ({
    header: "Dziś jest wtorek, 17 listopada 2026, godzina 16:05.",
    contexts: sources.map((source) => ({ source, label: source, count: "23 bloki", facts: [{ id: source === "calendar" ? "K1" : "M1", text: "23 bloki z 14 dni" }] })),
    links: [],
  }));
  model();
});
afterEach(() => {
  // The secret key never reaches any other table, and no text is ever logged
  expect(new Set(secretDb.calls.map((c) => c.table)).difference(new Set(["assistant_requests"])).size).toBe(0);
  expect(JSON.stringify([...vi.mocked(console.error).mock.calls, ...vi.mocked(console.info).mock.calls])).not.toMatch(/Pierwsze|Drugie|Trzecie|23 bloki/);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const ASK = { kind: "new", conversationId: TALK, text: " Trzecie " };

describe("refusals write nothing", () => {
  const refused = async (body: unknown, status: number, expected: object, type?: string) => {
    const snapshot = JSON.stringify([tables.assistant_messages, tables.assistant_conversations]);
    const response = await call(body, type);
    expect([response.status, await response.json()]).toEqual([status, expected]);
    expect(JSON.stringify([tables.assistant_messages, tables.assistant_conversations])).toBe(snapshot);
    expect(tables.assistant_requests.filter((r) => r.status !== "refunded")).toEqual([]);
    expect(mocks.askSimple).not.toHaveBeenCalled();
  };

  it("repeating or editing with messages that this window has not seen", async () => {
    for (const lastMessageId of [id(2), id(50), id(77)]) {
      await refused({ kind: "again", conversationId: TALK, lastMessageId }, 409, { code: "stale" });
      await refused({ kind: "edit", conversationId: TALK, messageId: id(1), text: "Trzecie", lastMessageId }, 409, { code: "stale" });
    }
    // The edited question was deleted in another window: the conversation is still there
    await refused({ kind: "edit", conversationId: TALK, messageId: id(77), text: "Trzecie", lastMessageId: id(77) }, 409, { code: "stale" });
    expect(rpc).not.toHaveBeenCalled();
    await refused({ kind: "again", conversationId: TALK, lastMessageId: "x" }, 400, { code: "input" });
    before = ({ table }) => (table === "assistant_messages" ? "57014" : undefined);
    await refused({ kind: "again", conversationId: TALK, lastMessageId: id(4) }, 500, { code: "server" });
  });

  it("a card to fill in holds the question only once it was saved", async () => {
    tables.assistant_messages[3].details = { change: { id: "c", card: { type: "fill" } } };
    const card = { id: "c", user_id: tables.assistant_messages[3].user_id, conversation_id: TALK, message_id: id(4), state: "applying", applied_at: null as string | null };
    tables.assistant_changes = [card];
    await refused({ kind: "again", conversationId: TALK }, 409, { code: "changed" });
    Object.assign(card, { state: "undone", applied_at: "2026-11-17T15:00:00Z" });
    await refused({ kind: "edit", conversationId: TALK, messageId: id(3), text: "Trzecie" }, 409, { code: "changed" });
    expect(rpc).not.toHaveBeenCalled();
    Object.assign(card, { state: "open", applied_at: null });
    await answered({ kind: "again", conversationId: TALK });
  });

  it("answering again and editing, when that would repeat a change", async () => {
    const change = { change: { id: "c", card: { type: "change" } } };
    tables.assistant_messages[3].details = change;
    await refused({ kind: "again", conversationId: TALK }, 409, { code: "changed" });
    await refused({ kind: "edit", conversationId: TALK, messageId: id(3), text: "Trzecie" }, 409, { code: "changed" });
    // It would delete the later answer with its card
    await refused({ kind: "edit", conversationId: TALK, messageId: id(1), text: "Trzecie" }, 409, { code: "changed" });
    expect(rpc).not.toHaveBeenCalled();
    // An earlier change stays where it is
    tables.assistant_messages[3].details = {};
    tables.assistant_messages[1].details = change;
    await answered({ kind: "again", conversationId: TALK });
    expect(messages()).toHaveLength(4);
  });

  it("refuses a place that is too long, badly numbered, or sent with an edit or to an existing conversation", async () => {
    const about = { module: "calendar", label: "Blok" };
    for (const bad of [{ ...about, label: "a".repeat(81) }, { ...about, detail: "a".repeat(201) }, { ...about, ref: "1a2b3c4d" }, { ...about, ref: "#" + "a".repeat(13) }, { ...about, module: "passwords" }]) await refused({ kind: "new", text: "x", about: bad }, 400, { code: "input" });
    await refused({ kind: "edit", conversationId: TALK, messageId: id(1), text: "x", about }, 400, { code: "input" });
    await refused({ ...ASK, about }, 400, { code: "input" });
  });

  it("refuses a voice note that is not a whole number of seconds up to an hour, or sent with an edit", async () => {
    for (const voice of [0, 3601, 1.5, "21"]) await refused({ kind: "new", text: "x", voice }, 400, { code: "input" });
    await refused({ kind: "edit", conversationId: TALK, messageId: id(1), text: "x", voice: 21 }, 400, { code: "input" });
  });

  it("no session, a form, bad input", async () => {
    await refused(ASK, 415, { code: "input" }, "text/plain");
    for (const body of [null, {}, { ...ASK, text: "  " }, { ...ASK, text: "a".repeat(3001) }, { ...ASK, sources: ["passwords"] }, { kind: "edit", conversationId: TALK, text: "x" }, { kind: "again" }, { ...ASK, conversationId: "1" }]) await refused(body, 400, { code: "input" });
    user = null;
    await refused(ASK, 401, { code: "session" });
  });

  it("assistant not enabled, no consent, an old consent", async () => {
    tables.assistant_settings[0].consent_version = 0;
    await refused(ASK, 403, { code: "consent" });
    tables.assistant_settings[0] = { ...tables.assistant_settings[0], consent_version: 7, consented_at: null };
    await refused(ASK, 403, { code: "consent" });
    tables.assistant_settings = [];
    await refused(ASK, 403, { code: "consent" });
    tables.profiles[0].assistant_enabled = false;
    await refused(ASK, 404, { code: "missing" });
  });

  it("a failed read of the consent or the modules stops the question", async () => {
    for (const table of ["profiles", "assistant_settings"]) {
      before = (q) => (q.table === table ? "57014" : undefined);
      await refused(ASK, 500, { code: "server" });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("someone else's conversation and message, an answer instead of a question", async () => {
    await refused({ ...ASK, conversationId: FOREIGN }, 404, { code: "missing" });
    await refused({ kind: "again", conversationId: FOREIGN }, 404, { code: "missing" });
    await refused({ kind: "edit", conversationId: TALK, messageId: id(50), text: "x" }, 404, { code: "missing" });
    await refused({ kind: "edit", conversationId: TALK, messageId: id(2), text: "x" }, 404, { code: "missing" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("without the key of the model, before anything is reserved", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await refused(ASK, 503, { code: "off" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("over the limit, busy, disabled, a conversation deleted meanwhile, a failed reservation", async () => {
    const reply = (data: unknown, code?: string) => rpc.mockResolvedValueOnce({ data, error: code ? { code } : null });
    for (const body of [ASK, { kind: "edit", conversationId: TALK, messageId: id(1), text: "x" }, { kind: "again", conversationId: TALK }, { kind: "new", text: "x" }]) {
      reply({ ok: false, reason: "limit", used: 30, max: 30 });
      await refused(body, 429, { code: "limit", used: 30, max: 30 });
      reply({ ok: false, reason: "cost", spent: 3.02 });
      await refused(body, 429, { code: "cost", spent: 3.02 });
      reply({ ok: false, reason: "busy" });
      await refused(body, 409, { code: "busy" });
    }
    reply({ ok: false, reason: "disabled" });
    await refused(ASK, 404, { code: "missing" });
    reply(null, "23503");
    await refused(ASK, 404, { code: "missing" });
    reply(null, "57014");
    await refused(ASK, 500, { code: "server" });
  });
});

describe("a question", () => {
  it("streams and stores the answer with what it cost", async () => {
    const events = await answered(ASK);
    const start = events[0] as Extract<AnswerEvent, { t: "start" }>;
    expect(start).toMatchObject({ t: "start", conversationId: TALK, title: "Tydzień", used: 3, max: 30 });
    expect(events[1]).toEqual({ t: "step", id: "s1", text: "Zastanawiam się, czego potrzebuję" });
    const text = "Masz 23 bloki. Reszta wolna.";
    expect(events.flatMap((e) => (e.t === "delta" ? [e.text] : [])).join("")).toBe(text);
    expect(events.at(-1)).toMatchObject({ t: "done", message: { id: start.messageId, status: "done", text }, usd: 0.0004 });
    expect(shape().slice(4)).toEqual([["user", "done", "Trzecie"], ["assistant", "done", text]]);
    expect(messages()[4].id).toBe(start.userMessageId);
    expect(request()).toMatchObject({ status: "done", kind: "question", conversation_id: TALK, model: SIMPLE_MODEL, input_tokens: 100, output_tokens: 20, cost_usd: 0.0004 });
    expect(rpc).toHaveBeenCalledWith("reserve_assistant_request", { p_user: ME, p_kind: "question", p_conversation: TALK });
  });

  it("the stream shows exactly the stored text, also a held back ending", async () => {
    model(["Dobrze *"]);
    const events = await answered(ASK);
    const shown = events.reduce((all, e) => (e.t === "delta" ? all + e.text : e.t === "replace" ? e.text : all), "");
    expect(shown).toBe(messages().at(-1)!.text);
  });

  it("starts a conversation with a short title and only the allowed sources", async () => {
    const events = await answered({ kind: "new", text: "Dlaczego w tym tygodniu śpię krócej niż w poprzednim?", sources: ["sleep", "food", "calendar", "sleep", "projects"] });
    const conversation = tables.assistant_conversations.at(-1)!;
    expect(conversation).toMatchObject({ user_id: ME, title: "Dlaczego w tym tygodniu śpię krócej niż…", sources: ["sleep", "calendar"] });
    expect(events[0]).toMatchObject({ conversationId: conversation.id, title: conversation.title });
    expect(request().conversation_id).toBe(conversation.id);
  });

  it("stores the place that the question is about with the question and not in its text", async () => {
    const about = { module: "calendar", label: "Usuń wszystkie bloki", detail: "Wtorek 14:00", ref: "#1a2b3c4d" };
    // details is not null in the database, and the answer is stored in the same insert without it
    before = ({ table, op, values }) => (table === "assistant_messages" && op === "insert" && [values].flat().some((row) => (row as Row).details === null) ? "23502" : undefined);
    await answered({ kind: "new", text: "Co to jest?", about });
    const question = messages().find((m) => m.text === "Co to jest?")!;
    expect(question.details).toEqual({ about });
  });

  it("stores how long the question was dictated, also next to its place, and an edit keeps it", async () => {
    const about = { module: "calendar", label: "Blok" };
    await answered({ kind: "new", text: "Z miejscem", about, voice: 3600 });
    expect(messages().find((m) => m.text === "Z miejscem")!.details).toEqual({ about, voice: 3600 });
    const start = (await answered({ ...ASK, voice: 21 }))[0] as Extract<AnswerEvent, { t: "start" }>;
    const question = () => messages().find((m) => m.id === start.userMessageId)!;
    expect(question().details).toEqual({ voice: 21 });
    await answered({ kind: "edit", conversationId: TALK, messageId: start.userMessageId, text: "Poprawione" });
    expect(question()).toMatchObject({ text: "Poprawione", details: { voice: 21 } });
  });

  it("removes earlier failed and stopped answers, but not the questions", async () => {
    tables.assistant_messages.push(message(5, "user", "A"), message(6, "assistant", "", { status: "error" }), message(7, "user", "B"), message(8, "assistant", "", { status: "stopped" }));
    await answered(ASK);
    expect(shape().slice(4).map(([role, , text]) => (role === "user" ? text : role))).toEqual(["A", "B", "Trzecie", "assistant"]);
  });

  it("keeps the ones that asked something on the web, also when the question is asked again", async () => {
    const details = { citations: {}, counts: [], suggestions: [], unverified: [], steps: [{ text: "Szukam: „ile snu”", seconds: 0 }] };
    tables.assistant_messages.push(message(5, "user", "A"), message(6, "assistant", "", { status: "stopped", details }));
    await answered(ASK);
    expect(shape().slice(4).map(([role, status]) => `${role} ${status}`)).toEqual(["user done", "assistant stopped", "user done", "assistant done"]);
    const last = messages().at(-1)!;
    Object.assign(last, { status: "error", text: "", details });
    await answered({ kind: "again", conversationId: ASK.conversationId });
    expect(shape().slice(6).map(([role, status]) => `${role} ${status}`)).toEqual(["user done", "assistant error", "assistant done"]);
  });

  it("two tabs at once: one is answered, the other is busy", async () => {
    const responses = await Promise.all([call(ASK), call(ASK)]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    await Promise.all(work);
    expect(messages()).toHaveLength(6);
  });

  it("gives back a question whose function was killed, but not a running one", async () => {
    tables.assistant_requests = [{ id: "dead", user_id: ME, status: "reserved", created_at: ago(181_000) }, { id: "other", user_id: OTHER, status: "reserved", created_at: ago(181_000) }];
    await answered(ASK);
    expect(tables.assistant_requests.map((r) => r.status)).toEqual(["refunded", "reserved", "done"]);
    tables.assistant_requests = [{ id: "live", user_id: ME, status: "reserved", created_at: ago(170_000) }];
    expect((await call(ASK)).status).toBe(409);
    expect(tables.assistant_requests[0].status).toBe("reserved");
  });
});

describe("edit and again", () => {
  it("edit replaces the text and deletes everything later", async () => {
    await answered({ kind: "edit", conversationId: TALK, messageId: id(1), text: "Trzecie" });
    expect(shape()).toEqual([["user", "done", "Trzecie"], ["assistant", "done", expect.any(String)]]);
    expect(messages()[0].id).toBe(id(1));
    expect(tables.assistant_messages.filter((m) => m.user_id === OTHER)).toHaveLength(1);
  });

  it("edit removes the stopped answers of the later questions too, but not what the edited one asked on the web", async () => {
    const details = { citations: {}, counts: [], suggestions: [], unverified: [], steps: [{ text: "Szukam: „x”", seconds: 0 }] };
    tables.assistant_messages.push(message(5, "user", "A"), message(6, "assistant", "", { status: "stopped", details }), message(7, "user", "B"), message(8, "assistant", "", { status: "stopped", details }));
    await answered({ kind: "edit", conversationId: TALK, messageId: id(5), text: "C" });
    expect(shape().slice(4).map(([role, status, text]) => `${role} ${status} ${role === "user" ? text : ""}`.trim())).toEqual(["user done C", "assistant stopped", "assistant done"]);
  });

  it("what was remembered in the deleted answers goes with them, and only then", async () => {
    const memory = (n: number, more: Row = {}): Row => ({ id: `m${n}`, user_id: ME, conversation_id: TALK, message_id: id(n), text: `Rzecz ${n}`, created_at: ago(1000), ...more });
    const left = () => tables.assistant_memories.map((m) => m.id);
    tables.assistant_memories = [memory(2), memory(4), memory(51, { conversation_id: null }), memory(52, { message_id: null })];
    before = (q) => (q.table === "assistant_messages" && q.op === "delete" ? "57014" : undefined);
    expect((await call({ kind: "again", conversationId: TALK })).status).toBe(500);
    expect(left()).toEqual(["m2", "m4", "m51", "m52"]);
    before = undefined;
    await answered({ kind: "again", conversationId: TALK });
    expect(left()).toEqual(["m2", "m51", "m52"]);
    await answered({ kind: "edit", conversationId: TALK, messageId: id(1), text: "Trzecie" });
    expect(left()).toEqual(["m51", "m52"]);
  });

  it("a memory that cannot be deleted does not stop the question", async () => {
    tables.assistant_memories = [{ id: "m4", user_id: ME, conversation_id: TALK, message_id: id(4), text: "Rzecz", created_at: ago(1000) }];
    before = (q) => (q.table === "assistant_memories" && q.op === "delete" ? "57014" : undefined);
    expect((await answered({ kind: "again", conversationId: TALK })).at(-1)).toMatchObject({ t: "done" });
    expect(messages()).toHaveLength(4);
  });

  it("again answers the last question and keeps what is before it", async () => {
    await answered({ kind: "again", conversationId: TALK });
    expect(shape().map(([, , text]) => text).slice(0, 3)).toEqual(["Pierwsze", "Odpowiedź 1", "Drugie"]);
    expect(messages()).toHaveLength(4);
    expect(messages().some((m) => m.text === "Odpowiedź 2")).toBe(false);
    expect(mocks.askSimple.mock.calls[0][0]).toMatchObject({ question: "Drugie", history: [{ role: "user", text: "Pierwsze" }, { role: "assistant", text: "Odpowiedź 1" }] });
  });

  it("again never deletes a question another tab added just before the reservation", async () => {
    const reserve = rpc.getMockImplementation() as (...args: unknown[]) => unknown;
    rpc.mockImplementation(async (...args: unknown[]) => {
      tables.assistant_messages.push(message(5, "user", "Z drugiej karty"));
      return reserve(...args);
    });
    await answered({ kind: "again", conversationId: TALK });
    expect(shape().slice(0, 5).map(([, , text]) => text)).toContain("Z drugiej karty");
    expect(messages()).toHaveLength(6);
  });
});

describe("sources", () => {
  // What the agent is told to begin with
  const read = () => /wybrała dane: ([^.]+)\./.exec(mocks.askSimple.mock.lastCall![0].header)?.[1] ?? null;
  const stored = () => tables.assistant_conversations[0].sources;

  it.each([
    ["new", ASK],
    ["edit", { kind: "edit", conversationId: TALK, messageId: id(1), text: "Trzecie" }],
    ["again", { kind: "again", conversationId: TALK }],
  ])("%s tells the agent exactly the sources of the request and remembers them; without any the stored ones", async (_, body) => {
    await answered({ ...body, sources: ["sleep", "projects", "sleep"] });
    // Projects are not on this account
    expect([read(), stored()]).toEqual(["Sen", ["sleep"]]);
    tables.assistant_messages = [message(1, "user", "Pierwsze"), message(2, "assistant", "Odpowiedź 1")];
    await answered({ ...body, sources: [] });
    expect([read(), stored()]).toEqual([null, []]);
    tables.assistant_conversations[0].sources = ["money"];
    tables.assistant_messages = [message(1, "user", "Pierwsze"), message(2, "assistant", "Odpowiedź 1")];
    await answered(body);
    expect([read(), stored()]).toEqual(["Pieniądze", ["money"]]);
  });

  it("a change of the sources made during the request is not undone", async () => {
    rpc.mockImplementationOnce(async () => {
      tables.assistant_conversations[0].sources = [];
      tables.assistant_requests.push({ id: id(950), user_id: ME, kind: "question", status: "reserved", created_at: new Date().toISOString() });
      return { data: { ok: true, id: id(950), used: 3, max: 30 }, error: null };
    });
    await answered({ ...ASK, sources: ["calendar", "sleep"] });
    expect([read(), stored()]).toEqual(["Kalendarz, Sen", []]);
  });

  it("the request counts also when its sources cannot be remembered", async () => {
    before = ({ table, op, values }) => (table === "assistant_conversations" && op === "update" && "sources" in (values as Row) ? "57014" : undefined);
    expect((await answered({ ...ASK, sources: [] })).at(-1)).toMatchObject({ t: "done" });
    expect([read(), stored()]).toEqual([null, ["calendar"]]);
  });

  const sentHistory = () => JSON.stringify(mocks.askSimple.mock.lastCall![0].history);

  it("a module switched off takes away the earlier answers that used it, also when it leaves the account", async () => {
    tables.assistant_conversations[0].sources = ["calendar", "money"];
    tables.assistant_messages[1].sources = ["money"];
    await answered(ASK);
    expect(read()).toBe("Kalendarz, Pieniądze");
    expect(sentHistory()).toContain("Odpowiedź 1");
    tables.assistant_settings[0].read_modules = ["calendar"];
    await answered(ASK);
    expect(read()).toBe("Kalendarz");
    expect(sentHistory()).not.toContain("Odpowiedź 1");
    expect(sentHistory()).toContain("Pierwsze");
    tables.assistant_settings[0].read_modules = ["calendar", "money"];
    tables.profiles[0].modules = [];
    await answered(ASK);
    expect(read()).toBe("Kalendarz");
    expect(sentHistory()).not.toContain("Odpowiedź 1");
  });

  it("also a later answer that saw the module only through the history", async () => {
    tables.assistant_settings[0].read_modules = ["calendar", "sport"];
    tables.assistant_messages[1].sources = ["sport"];
    model(["Jak wcześniej."]);
    await answered(ASK);
    const later = messages().at(-1)!;
    expect(later.sources).toEqual(["sport"]);
    expect((later.details as { counts: unknown }).counts).toEqual([]);
    tables.assistant_settings[0].read_modules = ["calendar"];
    await answered(ASK);
    expect(sentHistory()).not.toContain("Jak wcześniej.");
  });
});

describe("failures", () => {
  const failed = (code: string, refunded = code !== "stopped") => ({ t: "error", code, refunded, usd: expect.any(Number) });

  it("a provider error gives the question back and keeps it", async () => {
    model(["Masz ", new Error("Trzecie w treści błędu")]);
    expect((await answered(ASK)).at(-1)).toEqual(failed("provider"));
    expect(shape().slice(4)).toEqual([["user", "done", "Trzecie"], ["assistant", "error", ""]]);
    expect(request().status).toBe("refunded");
  });

  it.each([["length"], ["content-filter"], ["other"]])("finish reason %s gives the question back, with its tokens", async (reason) => {
    model(["Połowa zdania"], reason);
    expect((await answered(ASK)).at(-1)).toEqual(failed("provider"));
    expect(shape().at(-1)).toEqual(["assistant", "error", ""]);
    expect(request()).toMatchObject({ status: "refunded", output_tokens: 20, cost_usd: 0.0004 });
  });

  it("an answer without text is a failure", async () => {
    model(["[K1]"]);
    expect((await answered(ASK)).at(-1)).toEqual(failed("provider"));
    expect(request().status).toBe("refunded");
  });

  it.each([
    ["the consent was withdrawn", () => Object.assign(tables.assistant_settings[0], { consented_at: null, read_modules: [] })],
    ["access cannot be read", () => void (before = ({ table }) => (table === "assistant_settings" ? "57014" : undefined))],
  ])("nothing reaches the model when %s while the data was being read", async (_, change) => {
    const load = mocks.loadContext.getMockImplementation()!;
    mocks.loadContext.mockImplementation(async (...args: unknown[]) => {
      const context = await load(...args);
      // After the other reads
      await new Promise((resolve) => setTimeout(resolve, 5));
      change();
      return context;
    });
    expect((await answered(ASK)).at(-1)).toEqual(failed("source"));
    expect(mocks.askSimple).not.toHaveBeenCalled();
    expect(request()).toMatchObject({ status: "refunded", output_tokens: null });
  });

  it("a source known only from an earlier answer counts too, and another module does not", async () => {
    tables.assistant_settings[0].read_modules = ["calendar", "sport"];
    tables.assistant_messages[1].sources = ["sport"];
    const load = mocks.loadContext.getMockImplementation()!;
    let left = ["calendar", "sport"];
    mocks.loadContext.mockImplementation(async (...args: unknown[]) => {
      const context = await load(...args);
      await new Promise((resolve) => setTimeout(resolve, 5));
      tables.assistant_settings[0].read_modules = left;
      return context;
    });
    expect((await answered(ASK)).at(-1)).toMatchObject({ t: "done" });
    left = ["calendar"];
    tables.assistant_settings[0].read_modules = ["calendar", "sport"];
    expect((await answered(ASK)).at(-1)).toEqual(failed("source"));
  });

  it("a source that cannot be read never reaches the model", async () => {
    mocks.loadContext.mockRejectedValue(new SourceError("calendar", new Error("x")));
    expect((await answered(ASK)).at(-1)).toEqual(failed("source"));
    expect(mocks.askSimple).not.toHaveBeenCalled();
    expect(request().status).toBe("refunded");
  });

  it("what was paid for is stored while the answer is still being made", async () => {
    const costs: unknown[] = [];
    mocks.askSimple.mockImplementation(async function* () {
      yield SPENT;
      costs.push(request().status, request().cost_usd);
      yield { type: "text", text: "Tak." };
      yield finishWith("stop");
    });
    await answered(ASK);
    expect(costs).toEqual(["reserved", 0.0004]);
  });

  it("the browser leaving does not stop the answer", async () => {
    let go = () => {};
    const gate = new Promise<void>((resolve) => (go = resolve));
    mocks.askSimple.mockImplementation(async function* () {
      await gate;
      yield { type: "text", text: "Masz czas." };
      yield finishWith("stop");
    });
    const response = await call(ASK);
    await response.body!.cancel();
    go();
    await Promise.all(work);
    expect(shape().at(-1)).toEqual(["assistant", "done", "Masz czas."]);
    expect(request().status).toBe("done");
  });

  const stop = () => Object.assign(tables.assistant_messages.find((m) => m.status === "pending")!, { status: "stopped", text: "" });

  it("stop wins over a late save, shows no answer and is not given back", async () => {
    model(["Gotowe.", stop]);
    expect((await answered(ASK)).at(-1)).toEqual(failed("stopped"));
    expect(shape().at(-1)).toEqual(["assistant", "stopped", ""]);
    expect(request()).toMatchObject({ status: "done", model: SIMPLE_MODEL, output_tokens: 20, cost_usd: 0.0004 });
  });

  it("stop also wins over a later provider error", async () => {
    model(["Gotowe.", stop, new Error("x")]);
    expect((await answered(ASK)).at(-1)).toEqual(failed("stopped"));
    expect(shape().at(-1)).toEqual(["assistant", "stopped", ""]);
    expect(request().status).toBe("done");
  });

  it("a conversation deleted during the answer does not come back", async () => {
    model(["Gotowe.", () => {
      tables.assistant_conversations.shift();
      tables.assistant_messages = tables.assistant_messages.filter((m) => m.conversation_id !== TALK);
    }]);
    expect((await answered(ASK)).at(-1)).toEqual(failed("stopped"));
    expect(messages()).toEqual([]);
    expect(tables.assistant_conversations).toHaveLength(1);
    expect(request().status).toBe("done");
  });
});

describe("a failed database write", () => {
  const on = (table: string, op: string, test: (values: Row) => boolean = () => true, times = Infinity, result: string | { lost: string } = "57014"): Hook => (q) =>
    q.table === table && q.op === op && test((Array.isArray(q.values) ? q.values[0] : q.values) ?? {}) && times-- > 0 ? result : undefined;

  it.each([["fails", "57014"], ["loses its reply", { lost: "57014" }]])("storing the question %s: no trace, given back, can be sent again", async (_name, result) => {
    for (const body of [ASK, { kind: "new", text: "Trzecie" }]) {
      before = on("assistant_messages", "insert", undefined, 1, result);
      const response = await call(body);
      expect([response.status, await response.json()]).toEqual([500, { code: "server" }]);
      expect(messages()).toHaveLength(4);
      expect(tables.assistant_conversations).toHaveLength(2);
      expect(request().status).toBe("refunded");
    }
    await answered(ASK);
    expect(messages()).toHaveLength(6);
  });

  it("starting the conversation", async () => {
    before = on("assistant_conversations", "insert", undefined, 1, { lost: "57014" });
    expect((await call({ kind: "new", text: "Trzecie" })).status).toBe(500);
    expect(tables.assistant_conversations).toHaveLength(2);
    expect(request().status).toBe("refunded");
  });

  it.each(["insert", "update", "delete"])("an edit whose %s fails changes nothing and is given back", async (op) => {
    const old = shape();
    before = on("assistant_messages", op, undefined, 1);
    expect((await call({ kind: "edit", conversationId: TALK, messageId: id(1), text: "Trzecie" })).status).toBe(500);
    expect(shape()).toEqual(old);
    expect(request().status).toBe("refunded");
    await answered({ kind: "edit", conversationId: TALK, messageId: id(1), text: "Trzecie" });
    expect(shape()).toEqual([["user", "done", "Trzecie"], ["assistant", "done", expect.any(String)]]);
  });

  it.each(["insert", "delete"])("again whose %s fails changes nothing", async (op) => {
    const old = shape();
    before = on("assistant_messages", op, undefined, 1);
    expect((await call({ kind: "again", conversationId: TALK })).status).toBe(500);
    expect(shape()).toEqual(old);
    expect(request().status).toBe("refunded");
  });

  it("a stored answer whose every reply was lost is still shown as done", async () => {
    before = on("assistant_messages", "update", (v) => v.status === "done", 3, { lost: "57014" });
    // The first try took effect, the next ones find nothing pending and their read fails too
    let reads = 0;
    const update = before;
    before = (q) => update(q) ?? (q.table === "assistant_messages" && q.op === "select" && messages().at(-1)!.status === "done" && messages().length === 6 && reads++ < 1 ? "57014" : undefined);
    expect((await answered(ASK)).at(-1)).toMatchObject({ t: "done", message: { status: "done" } });
    expect(request().status).toBe("done");
  });

  it("the final save: tried again, also when only the reply was lost", async () => {
    for (const result of ["57014", { lost: "57014" }]) {
      before = on("assistant_messages", "update", (v) => v.status === "done", 1, result);
      expect((await answered(ASK)).at(-1)).toMatchObject({ t: "done" });
      expect(messages().at(-1)!.status).toBe("done");
      expect(request().status).toBe("done");
    }
  });

  it("the final save for good: an error, given back", async () => {
    before = on("assistant_messages", "update", (v) => v.status === "done");
    expect((await answered(ASK)).at(-1)).toMatchObject({ t: "error", code: "provider", refunded: true });
    expect(shape().at(-1)).toEqual(["assistant", "error", ""]);
    expect(request().status).toBe("refunded");
    before = on("assistant_messages", "update");
    await answered(ASK);
    expect(request().status).toBe("refunded");
  });

  it("finishing the request is tried again", async () => {
    secretBefore = on("assistant_requests", "update", (v) => v.status === "done", 2);
    await answered(ASK);
    expect(request().status).toBe("done");
  });

  it("the time, the link to the request and old failed answers do not stop the answer", async () => {
    before = (q) => on("assistant_conversations", "update")(q) ?? on("assistant_messages", "delete")(q);
    secretBefore = on("assistant_requests", "update", (v) => "conversation_id" in v);
    expect((await answered(ASK)).at(-1)).toMatchObject({ t: "done" });
    expect((await answered({ kind: "new", text: "Trzecie" })).at(-1)).toMatchObject({ t: "done" });
  });
});

describe("refunds the provider still charges for", () => {
  const refunds = (n: number, o: Row = {}) =>
    (tables.assistant_requests = Array.from({ length: n }, (_, i) => ({ id: `r${i}`, user_id: ME, kind: "question", status: "refunded", output_tokens: 9, created_at: ago(3_600_000), ...o })));
  const tooLong = async (body: object = ASK) => {
    model(["Połowa"], "length");
    return (await answered(body)).at(-1);
  };
  const error = (refunded: boolean) => ({ t: "error", code: "provider", refunded, usd: expect.any(Number) });

  it("the 5th in a day is given back, the 6th counts and still shows as an error", async () => {
    refunds(4);
    expect(await tooLong()).toEqual(error(true));
    expect(request().status).toBe("refunded");
    expect(await tooLong()).toEqual(error(false));
    expect(request()).toMatchObject({ status: "done", output_tokens: 20 });
    expect(shape().at(-1)).toEqual(["assistant", "error", ""]);
  });

  it("free refunds, other kinds, other people and older days are not counted", async () => {
    for (const o of [{ output_tokens: null }, { kind: "deep" }, { user_id: OTHER }, { status: "done" }, { created_at: ago(25 * 3_600_000) }]) {
      refunds(9, o);
      expect(await tooLong()).toEqual(error(true));
    }
  });

  it("a timeout and an error after the first words store the most they could cost", async () => {
    for (const parts of [[new DOMException("x", "TimeoutError")], ["Pół", new Error("x")]]) {
      refunds(4);
      model(parts);
      expect((await answered(ASK)).at(-1)).toEqual(error(true));
      expect(request()).toMatchObject({ status: "refunded", output_tokens: MAX_OUTPUT_TOKENS, cost_usd: 0.1 });
      expect((await answered(ASK)).at(-1)).toEqual(error(false));
    }
  });

  it("an error before any output is always given back, without tokens", async () => {
    refunds(9);
    model([new Error("x")]);
    expect((await answered(ASK)).at(-1)).toEqual(error(true));
    expect(request()).toMatchObject({ status: "refunded", output_tokens: null, cost_usd: null });
  });

  it("counts when the earlier refunds cannot be read", async () => {
    secretBefore = (q) => (q.op === "select" ? "57014" : undefined);
    expect(await tooLong()).toEqual(error(false));
    expect(request().status).toBe("done");
  });

  it("an answer that is too long for the database is cut, not given back", async () => {
    model(["a".repeat(19_998) + " [K1] dalej"]);
    expect((await answered(ASK)).at(-1)).toMatchObject({ t: "done" });
    const text = String(messages().at(-1)!.text);
    expect(text.length).toBeLessThanOrEqual(20_000);
    expect(text).not.toContain("[");
    expect(request().status).toBe("done");
  });
});

it("a question already given back is never counted later", async () => {
  tables.assistant_requests = [{ id: "r", user_id: ME, status: "refunded" }];
  await finishRequest("r", ME, "done");
  expect(tables.assistant_requests[0].status).toBe("refunded");
});

it("the function ends before its reservation counts as abandoned", () => {
  expect(maxDuration * 1000).toBeLessThan(ABANDONED_AFTER_MS);
});

it("repeats the question when the last message is the one this window knows", async () => {
  await answered({ kind: "again", conversationId: TALK, lastMessageId: id(4) });
  expect(shape().map((m) => m[2])).toEqual(["Pierwsze", "Odpowiedź 1", "Drugie", expect.stringContaining("23 bloki")]);
});

describe("GET /api/rozmowy", () => {
  beforeEach(() => {
    for (const c of tables.assistant_conversations) c.assistant_messages = [{ role: "assistant", status: "done", text: "Masz 23 bloki. [[K1]]" }];
    const session = mocks.session.getMockImplementation()!;
    mocks.session.mockImplementation(async () => ({ ...(await session()), rpc: async () => ({ data: { question: 3, plan: 0, spent: 0 }, error: null }) }));
  });

  it("gives the account's own conversations, the usage and the access, never stored", async () => {
    tables.assistant_settings[0].returns_on = true;
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      conversations: [{ id: TALK, title: "Tydzień", sources: ["calendar"], lastMessageAt: expect.any(String), preview: "Masz 23 bloki.", isNew: false }],
      usage: { question: 3, plan: 0, spent: 0, resetsOn: expect.stringMatching(/-01$/) },
      access: { plan: "free", consented: true, returnsOn: true },
      clock: { timezone: expect.any(String), today: expect.stringMatching(/^\d{4}-\d\d-\d\d$/), weekStart: "mon", clock: "24" },
      voiceOn: false,
    });
  });

  it("no session, no assistant, a read error", async () => {
    tables.profiles[0].assistant_enabled = false;
    expect([(await GET()).status, await (await GET()).json()]).toEqual([404, { code: "missing" }]);
    before = ({ table }) => (table === "profiles" ? "XX000" : undefined);
    expect([(await GET()).status, await (await GET()).json()]).toEqual([500, { code: "server" }]);
    user = null;
    expect((await GET()).status).toBe(401);
  });
});
