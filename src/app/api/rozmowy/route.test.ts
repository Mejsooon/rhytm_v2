import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AnswerPart } from "@/features/assistant/model";
import type { AnswerEvent } from "@/features/assistant/write-answer";
import { memorySupabase, type Hook } from "@/test-utils/memory-supabase";

const mocks = vi.hoisted(() => ({ session: vi.fn(), secret: vi.fn(), after: vi.fn(), streamAnswer: vi.fn(), chooseRoute: vi.fn(), loadContext: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.session }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.secret }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/features/assistant/model", () => ({ streamAnswer: mocks.streamAnswer, chooseRoute: mocks.chooseRoute }));
vi.mock("@/features/assistant/context/load-context", async (original) => ({ ...(await original<object>()), startContext: (db: unknown, userId: string, _certain: unknown, options: unknown) => (sources: string[]) => mocks.loadContext(db, userId, sources, options) }));

import { SourceError } from "@/features/assistant/context/load-context";
import { MAX_OUTPUT_TOKENS } from "@/features/assistant/instructions";
import { ABANDONED_AFTER_MS } from "@/features/assistant/limits";
import { finishRequest } from "@/features/assistant/requests";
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
  id: id(n), seq: n, conversation_id: TALK, user_id: ME, role, status: "done", text, deep: false, sources: [], details: {}, rating: null, created_at: ago(60_000), ...o,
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

const FINISH = { type: "finish", reason: "stop", model: "m", inputTokens: 100, outputTokens: 20 } as const;
function model(parts: (string | Error | (() => void))[] = ["Masz 23 bloki. ", "[K", "1] Reszta wolna.", "\n>> Co jutro?"], finish: Partial<typeof FINISH> | { reason: string } = {}) {
  mocks.streamAnswer.mockImplementation(async function* (): AsyncGenerator<AnswerPart> {
    for (const part of parts) {
      await Promise.resolve();
      if (part instanceof Error) throw part;
      if (typeof part === "function") part();
      else yield { type: "text", text: part };
    }
    yield { ...FINISH, ...finish };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
  for (const method of ["error", "info"] as const) vi.spyOn(console, method).mockImplementation(() => {});
  user = { id: ME };
  seq = 100;
  before = undefined;
  secretBefore = undefined;
  work = [];
  tables = {
    profiles: [{ user_id: ME, assistant_enabled: true, plan: "free", modules: ["pieniadze"], timezone: "Europe/Warsaw" }],
    assistant_settings: [{ user_id: ME, consented_at: ago(1000), consent_version: 4, read_modules: ["calendar", "habits", "money"], change_modules: [] }],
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
  // The questions of these tests say nothing about a source, so only the pinned ones are read
  mocks.chooseRoute.mockResolvedValue({ sources: [], usage: { model: "p", inputTokens: 0, outputTokens: 0 } });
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
    expect(mocks.streamAnswer).not.toHaveBeenCalled();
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

  it("no session, a form, bad input", async () => {
    await refused(ASK, 415, { code: "input" }, "text/plain");
    for (const body of [null, {}, { ...ASK, text: "  " }, { ...ASK, text: "a".repeat(2001) }, { ...ASK, sources: ["passwords"] }, { kind: "edit", conversationId: TALK, text: "x" }, { kind: "again" }, { ...ASK, conversationId: "1" }]) await refused(body, 400, { code: "input" });
    user = null;
    await refused(ASK, 401, { code: "session" });
  });

  it("assistant not enabled, no consent, an old consent", async () => {
    tables.assistant_settings[0].consent_version = 0;
    await refused(ASK, 403, { code: "consent" });
    tables.assistant_settings[0] = { ...tables.assistant_settings[0], consent_version: 4, consented_at: null };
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

  it("a deep analysis without Ultra", async () => {
    await refused({ ...ASK, deep: true }, 403, { code: "deep" });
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
  it("streams, cites before the first use and stores the answer", async () => {
    const events = await answered(ASK);
    const start = events[0] as Extract<AnswerEvent, { t: "start" }>;
    expect(start).toMatchObject({ t: "start", conversationId: TALK, title: "Tydzień", used: 3, max: 30 });
    expect(events[1]).toEqual({ t: "step", id: "s1", text: "Zastanawiam się, czego potrzebuję" });
    const shown = events.slice(1, -1).filter((e) => e.t !== "step");
    expect(shown.map((e) => e.t)).toEqual(["delta", "cite", "delta"]);
    expect(shown[1]).toEqual({ t: "cite", id: "K1", source: "Kalendarz", text: "23 bloki z 14 dni" });
    const text = "Masz 23 bloki. [[K1]] Reszta wolna.";
    expect(events.flatMap((e) => (e.t === "delta" ? [e.text] : [])).join("")).toBe(text);
    expect(events.at(-1)).toMatchObject({
      t: "done",
      message: { id: start.messageId, status: "done", text, sources: ["calendar"], details: { counts: [["calendar", "23 bloki"]], suggestions: ["Co jutro?"], unverified: [], citations: { K1: { source: "Kalendarz" } } } },
    });
    expect(shape().slice(4)).toEqual([["user", "done", "Trzecie"], ["assistant", "done", text]]);
    expect(messages()[4].id).toBe(start.userMessageId);
    expect(request()).toMatchObject({ status: "done", kind: "question", conversation_id: TALK, model: "m", input_tokens: 100, output_tokens: 20 });
    expect(rpc).toHaveBeenCalledWith("reserve_assistant_request", { p_user: ME, p_kind: "question", p_conversation: TALK });
  });

  it("the stream shows exactly the stored text, also a held back ending", async () => {
    model(["Dobrze *"]);
    const events = await answered(ASK);
    const shown = events.flatMap((e) => (e.t === "delta" ? [e.text] : [])).join("");
    expect(shown).toBe(messages().at(-1)!.text);
  });

  it("starts a conversation with a short title and only the allowed sources", async () => {
    const events = await answered({ kind: "new", text: "Dlaczego w tym tygodniu śpię krócej niż w poprzednim?", sources: ["sleep", "food", "calendar", "sleep", "projects"] });
    const conversation = tables.assistant_conversations.at(-1)!;
    expect(conversation).toMatchObject({ user_id: ME, title: "Dlaczego w tym tygodniu śpię krócej niż…", sources: ["sleep", "calendar"] });
    expect(events[0]).toMatchObject({ conversationId: conversation.id, title: conversation.title });
    expect(request().conversation_id).toBe(conversation.id);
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

  it("a deep analysis uses its own limit and says the period", async () => {
    tables.profiles[0].plan = "ultra";
    await answered({ ...ASK, deep: true });
    expect(request().kind).toBe("deep");
    expect(mocks.streamAnswer.mock.calls[0][0].deep).toBe(true);
    expect((messages().at(-1)!.details as { period: string }).period).toMatch(/^\d{1,2}\.\d{1,2}–\d{1,2}\.\d{1,2}$/);
  });

  it("a deep analysis is there on Pro too; with none left it becomes an ordinary question that says so", async () => {
    tables.profiles[0].plan = "pro";
    expect((await answered({ ...ASK, deep: true }))[0]).toMatchObject({ t: "start", deep: true });
    expect(request().kind).toBe("deep");
    rpc.mockResolvedValueOnce({ data: { ok: false, reason: "limit", used: 30, max: 30 }, error: null });
    const events = await answered({ ...ASK, deep: true });
    expect(events[0]).toMatchObject({ t: "start", deep: false });
    expect(rpc.mock.calls.slice(-2).map(([, args]) => args.p_kind)).toEqual(["deep", "question"]);
    expect(tables.assistant_requests.map((r) => [r.kind, r.status])).toEqual([["deep", "done"], ["question", "done"]]);
    expect(messages().at(-1)).toMatchObject({ deep: false, text: expect.stringContaining("Mocniejsze odpowiedzi na ten miesiąc są wykorzystane") });
    expect(mocks.streamAnswer.mock.lastCall![0]).toMatchObject({ deep: false, strong: false });
  });

  it("both counters used up: refused, and the reply says which one", async () => {
    tables.profiles[0].plan = "pro";
    rpc.mockResolvedValueOnce({ data: { ok: false, reason: "limit", used: 30, max: 30 }, error: null }).mockResolvedValueOnce({ data: { ok: false, reason: "limit", used: 300, max: 300 }, error: null });
    const response = await call({ ...ASK, deep: true });
    expect([response.status, await response.json()]).toEqual([429, { code: "limit", used: 300, max: 300, kind: "question" }]);
    expect(messages()).toHaveLength(4);
  });

  describe("that needs the stronger model", () => {
    const reserve = () => rpc.getMockImplementation() as (name: string, args: Row) => Promise<unknown>;
    // As in the database
    function upgrades(replies: ("ok" | "none" | "error" | "lost")[]) {
      const original = reserve();
      rpc.mockImplementation(async (name: string, args: Row) => {
        if (name !== "upgrade_assistant_request") return original(name, args);
        const reply = replies.shift();
        const row = tables.assistant_requests.find((r) => r.id === args.p_id && r.user_id === args.p_user && r.status === "reserved");
        if (reply === "ok" || reply === "lost") row!.kind = "deep";
        return reply === "ok" ? { data: { ok: true, used: 7, max: 30 }, error: null } : reply === "none" ? { data: { ok: false }, error: null } : { data: null, error: { code: "57014" } };
      });
    }
    beforeEach(() => {
      tables.profiles[0].plan = "pro";
      mocks.chooseRoute.mockResolvedValue({ sources: ["calendar"], strong: true, web: false, usage: { model: "p", inputTokens: 0, outputTokens: 0 } });
    });
    const kinds = () => tables.assistant_requests.map((r) => [r.kind, r.status]);

    it("takes from one counter only, the one of the model that answered", async () => {
      upgrades(["ok"]);
      expect(await answered(ASK)).toContainEqual({ t: "strong", used: 7, max: 30 });
      expect([kinds(), mocks.streamAnswer.mock.lastCall![0].strong]).toEqual([[["deep", "done"]], true]);
    });

    it("stays an ordinary question when none is left", async () => {
      upgrades(["none"]);
      await answered(ASK);
      expect([kinds(), mocks.streamAnswer.mock.lastCall![0].strong]).toEqual([[["question", "done"]], false]);
    });

    it("a lost reply is asked for again, and when it stays unknown the question goes back to its counter", async () => {
      upgrades(["lost", "ok"]);
      await answered(ASK);
      expect(kinds()).toEqual([["deep", "done"]]);
      tables.assistant_requests = [];
      upgrades(["lost", "error"]);
      await answered(ASK);
      expect([kinds(), mocks.streamAnswer.mock.lastCall![0].strong]).toEqual([[["question", "done"]], false]);
    });

    it("a failure gives back the stronger one", async () => {
      upgrades(["ok"]);
      model([new Error("x")]);
      expect((await answered(ASK)).at(-1)).toEqual({ t: "error", code: "provider", refunded: true });
      expect(kinds()).toEqual([["deep", "refunded"]]);
    });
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

  it("again answers the last question and keeps what is before it", async () => {
    await answered({ kind: "again", conversationId: TALK });
    expect(shape().map(([, , text]) => text).slice(0, 3)).toEqual(["Pierwsze", "Odpowiedź 1", "Drugie"]);
    expect(messages()).toHaveLength(4);
    expect(messages().some((m) => m.text === "Odpowiedź 2")).toBe(false);
    const { messages: prompt } = mocks.streamAnswer.mock.calls[0][0];
    expect(prompt.slice(0, 2)).toEqual([{ role: "user", content: "Pierwsze" }, { role: "assistant", content: "Odpowiedź 1" }]);
    expect(prompt[2].content).toMatch(/Pytanie:\nDrugie$/);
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
  const read = () => mocks.loadContext.mock.lastCall?.[2];
  const stored = () => tables.assistant_conversations[0].sources;

  it.each([
    ["new", ASK],
    ["edit", { kind: "edit", conversationId: TALK, messageId: id(1), text: "Trzecie" }],
    ["again", { kind: "again", conversationId: TALK }],
  ])("%s reads exactly the sources of the request and remembers them; without any it reads the stored ones", async (_, body) => {
    await answered({ ...body, sources: ["sleep", "projects", "sleep"] });
    // Projects are not on this account
    expect([read(), stored()]).toEqual([["sleep"], ["sleep"]]);
    tables.assistant_messages = [message(1, "user", "Pierwsze"), message(2, "assistant", "Odpowiedź 1")];
    await answered({ ...body, sources: [] });
    expect([read(), stored()]).toEqual([[], []]);
    tables.assistant_conversations[0].sources = ["money"];
    tables.assistant_messages = [message(1, "user", "Pierwsze"), message(2, "assistant", "Odpowiedź 1")];
    await answered(body);
    expect([read(), stored()]).toEqual([["money"], ["money"]]);
  });

  it("a change of the sources made during the request is not undone", async () => {
    rpc.mockImplementationOnce(async () => {
      tables.assistant_conversations[0].sources = [];
      tables.assistant_requests.push({ id: id(950), user_id: ME, kind: "question", status: "reserved", created_at: new Date().toISOString() });
      return { data: { ok: true, id: id(950), used: 3, max: 30 }, error: null };
    });
    await answered({ ...ASK, sources: ["calendar", "sleep"] });
    expect([read(), stored()]).toEqual([["calendar", "sleep"], []]);
  });

  it("the request counts also when its sources cannot be remembered", async () => {
    before = ({ table, op, values }) => (table === "assistant_conversations" && op === "update" && "sources" in (values as Row) ? "57014" : undefined);
    expect((await answered({ ...ASK, sources: [] })).at(-1)).toMatchObject({ t: "done" });
    expect([read(), stored()]).toEqual([[], ["calendar"]]);
  });

  const sentHistory = () => JSON.stringify(mocks.streamAnswer.mock.calls.at(-1)![0].messages.slice(0, -1));

  it("a module switched off takes away its facts and the earlier answers that used it", async () => {
    tables.assistant_conversations[0].sources = ["calendar", "money"];
    tables.assistant_messages[1].sources = ["money"];
    await answered(ASK);
    expect(mocks.loadContext.mock.calls.at(-1)![2]).toEqual(["calendar", "money"]);
    expect(sentHistory()).toContain("Odpowiedź 1");
    tables.assistant_settings[0].read_modules = ["calendar"];
    await answered(ASK);
    expect(mocks.loadContext.mock.calls.at(-1)![2]).toEqual(["calendar"]);
    expect(sentHistory()).not.toContain("Odpowiedź 1");
    expect(sentHistory()).toContain("Pierwsze");
    // The same when the module leaves the account
    tables.assistant_settings[0].read_modules = ["calendar", "money"];
    tables.profiles[0].modules = [];
    await answered(ASK);
    expect(mocks.loadContext.mock.calls.at(-1)![2]).toEqual(["calendar"]);
  });

  it("also a later answer that saw the module only through the history", async () => {
    tables.assistant_settings[0].read_modules = ["calendar", "sport"];
    tables.assistant_messages[1].sources = ["sport"];
    model(["Jak wcześniej."]);
    await answered(ASK);
    const later = messages().at(-1)!;
    expect(later.sources).toEqual(["calendar", "sport"]);
    expect((later.details as { counts: unknown }).counts).toEqual([["calendar", "23 bloki"]]);
    tables.assistant_settings[0].read_modules = ["calendar"];
    await answered(ASK);
    expect(sentHistory()).not.toContain("Jak wcześniej.");
  });
});

describe("failures", () => {
  const failed = (code: string, refunded = code !== "stopped") => ({ t: "error", code, refunded });

  it("a provider error gives the question back and keeps it", async () => {
    model(["Masz ", new Error("Trzecie w treści błędu")]);
    expect((await answered(ASK)).at(-1)).toEqual(failed("provider"));
    expect(shape().slice(4)).toEqual([["user", "done", "Trzecie"], ["assistant", "error", ""]]);
    expect(request().status).toBe("refunded");
  });

  it.each([["length"], ["content-filter"], ["other"]])("finish reason %s gives the question back, with its tokens", async (reason) => {
    model(["Połowa zdania"], { reason });
    expect((await answered(ASK)).at(-1)).toEqual(failed("provider"));
    expect(shape().at(-1)).toEqual(["assistant", "error", ""]);
    expect(request()).toMatchObject({ status: "refunded", output_tokens: 20 });
  });

  it("an answer without text is a failure", async () => {
    model(["[K1]\n>> Co jutro?"]);
    expect((await answered(ASK)).at(-1)).toEqual(failed("provider"));
    expect(request().status).toBe("refunded");
  });

  it.each([
    ["the consent was withdrawn", () => Object.assign(tables.assistant_settings[0], { consented_at: null, read_modules: [] })],
    ["its source was switched off", () => void (tables.assistant_settings[0].read_modules = ["habits"])],
    ["access cannot be read", () => void (before = ({ table }) => (table === "assistant_settings" ? "57014" : undefined))],
  ])("nothing reaches the model when %s while the data was being read", async (_, change) => {
    const load = mocks.loadContext.getMockImplementation()!;
    mocks.loadContext.mockImplementation(async (...args: unknown[]) => {
      const context = await load(...args);
      change();
      return context;
    });
    expect((await answered(ASK)).at(-1)).toEqual(failed("source"));
    expect(mocks.streamAnswer).not.toHaveBeenCalled();
    expect(request()).toMatchObject({ status: "refunded", output_tokens: null });
  });

  it("a source known only from an earlier answer counts too, and another module does not", async () => {
    tables.assistant_settings[0].read_modules = ["calendar", "sport"];
    tables.assistant_messages[1].sources = ["sport"];
    const load = mocks.loadContext.getMockImplementation()!;
    let left = ["calendar", "sport"];
    mocks.loadContext.mockImplementation(async (...args: unknown[]) => {
      const context = await load(...args);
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
    expect(mocks.streamAnswer).not.toHaveBeenCalled();
    expect(request().status).toBe("refunded");
  });

  it("the browser leaving does not stop the answer", async () => {
    let go = () => {};
    const gate = new Promise<void>((resolve) => (go = resolve));
    mocks.streamAnswer.mockImplementation(async function* () {
      await gate;
      yield { type: "text", text: "Masz czas." };
      yield FINISH;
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
    expect(request()).toMatchObject({ status: "done", model: "m", output_tokens: 20 });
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
    expect((await answered(ASK)).at(-1)).toEqual({ t: "error", code: "provider", refunded: true });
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
    model(["Połowa"], { reason: "length" });
    return (await answered(body)).at(-1);
  };
  const error = (refunded: boolean) => ({ t: "error", code: "provider", refunded });

  it("the 5th in a day is given back, the 6th counts and still shows as an error", async () => {
    refunds(4);
    expect(await tooLong()).toEqual(error(true));
    expect(request().status).toBe("refunded");
    expect(await tooLong()).toEqual(error(false));
    expect(request()).toMatchObject({ status: "done", output_tokens: 20 });
    expect(shape().at(-1)).toEqual(["assistant", "error", ""]);
  });

  it("the 2nd deep one is given back, the 3rd counts", async () => {
    tables.profiles[0].plan = "ultra";
    refunds(1, { kind: "deep" });
    expect(await tooLong({ ...ASK, deep: true })).toEqual(error(true));
    expect(await tooLong({ ...ASK, deep: true })).toEqual(error(false));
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
      expect(request()).toMatchObject({ status: "refunded", output_tokens: MAX_OUTPUT_TOKENS.normal });
      expect((await answered(ASK)).at(-1)).toEqual(error(false));
    }
  });

  it("an error before any output is always given back, without tokens", async () => {
    refunds(9);
    model([new Error("x")]);
    expect((await answered(ASK)).at(-1)).toEqual(error(true));
    expect(request()).toMatchObject({ status: "refunded", output_tokens: null });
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
    mocks.session.mockImplementation(async () => ({ ...(await session()), rpc: async () => ({ data: { question: 3, deep: 0, plan: 0, spent: 0 }, error: null }) }));
  });

  it("gives the account's own conversations and the usage, never stored", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      conversations: [{ id: TALK, title: "Tydzień", sources: ["calendar"], lastMessageAt: expect.any(String), preview: "Masz 23 bloki.", isNew: false }],
      usage: { question: 3, deep: 0, plan: 0, spent: 0, resetsOn: expect.stringMatching(/-01$/) },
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
