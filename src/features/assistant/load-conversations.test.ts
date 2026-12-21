import { expect, it } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { loadConversation, loadConversations, loadUsage, toMessage } from "./load-conversations";

const ID = "c0000000-0000-4000-8000-000000000001";
const client = (tables: Record<string, ReturnType<typeof fakeTable>>) => ({ from: (name: string) => tables[name] ?? fakeTable({ data: [] }) }) as never;
const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString();

it("lists conversations with the last text and the mark of a new answer", async () => {
  const row = (id: string, messages: [string, string, string][], opened = 60) => ({
    id, title: id, sources: ["sleep"], last_message_at: ago(30), opened_at: ago(opened), assistant_messages: messages.map(([role, status, text]) => ({ role, status, text })),
  });
  const data = [
    row("new", [["assistant", "done", "Masz 5 bloków. [[K1]][[K2]]\n\nReszta wolna."], ["user", "done", "Ile?"]]),
    row("read", [["assistant", "done", "Tak."]], 10),
    row("failed", [["assistant", "error", ""], ["user", "done", "Ile [[K1]]?"]]),
    row("empty", []),
  ];
  const list = await loadConversations(client({ assistant_conversations: fakeTable({ data }) }), "u1");
  expect(list.map((c) => [c.id, c.preview, c.isNew])).toEqual([
    ["new", "Masz 5 bloków. Reszta wolna.", true],
    ["read", "Tak.", false],
    ["failed", "Ty: Ile [[K1]]?", false],
    ["empty", "", false],
  ]);
  await expect(loadConversations(client({ assistant_conversations: fakeTable({ error: { message: "x" } }) }), "u1")).rejects.toThrow();
});

it("an answer pending for over 3 minutes is an error, and damaged details do not break the conversation", async () => {
  const message = (status: string, created_at: string, details: unknown = {}) => ({ id: "m", role: "assistant", status, text: "", sources: [], details, rating: null, created_at });
  const details = { citations: {}, counts: [["sleep", "14 nocy"]], suggestions: [], unverified: ["7"] };
  const messages = fakeTable({ data: [message("pending", ago(170)), message("pending", ago(190)), message("done", ago(190), details), message("done", ago(190), { counts: 1 })] });
  const conversation = await loadConversation(client({ assistant_conversations: fakeTable({ single: { id: ID, title: "A", sources: [] } }), assistant_messages: messages, assistant_changes: fakeTable({ data: [] }) }), "u1", ID);
  expect(conversation!.messages.map((m) => m.status)).toEqual(["pending", "error", "done", "done"]);
  expect(conversation!.messages.map((m) => m.details)).toEqual([null, null, details, null]);
});

it("the card of an answer is read back, and a damaged one is left out", () => {
  const details = { citations: {}, counts: [], suggestions: [], unverified: [] };
  const row = (more: object) => ({ id: "m", role: "assistant", status: "done", text: "x", sources: [], details: { ...details, ...more }, rating: null, created_at: ago(1) });
  const change = { id: "c", card: { type: "choice", modules: ["calendar"], title: "Kiedy?", options: [] } };
  const link = { href: "/ustawienia/asystent", label: "Otwórz Ustawienia" };
  expect(toMessage(row({ change, link })).details).toEqual({ ...details, change, link });
  const ask = { title: "Co ma pierwszeństwo?", options: ["Fanaberia", "Po równo"] };
  expect(toMessage(row({ ask })).details).toEqual({ ...details, ask });
  expect(toMessage(row({ ask: { ...ask, options: ["Jedna"] } })).details).toEqual(details);
  expect(toMessage(row({ change: { id: 1 }, link: { href: "javascript:alert(1)", label: "x" } })).details).toEqual(details);
});

it("a card without a row is never done: soon after the answer it is awaited, later nothing has changed", async () => {
  const card = { type: "change", modules: ["calendar"], title: "Blok przesunięty", openTitle: "Przesunąć blok?", rows: [], link: { href: "/", label: "" } };
  const message = (id: string, created_at: string) => ({ id, role: "assistant", status: "done", text: "x", sources: [], details: { citations: {}, counts: [], suggestions: [], unverified: [], change: { id: `c-${id}`, card } }, rating: null, created_at });
  const stored = { id: "c-kept", kind: "request", state: "applied", card: { ...card, text: "Gotowe." }, ops: [{}], conversation_id: ID, message_id: "kept", created_at: ago(300), state_at: ago(300), applied_at: ago(300) };
  const tables = { assistant_conversations: fakeTable({ single: { id: ID, title: "A", sources: [] } }), assistant_messages: fakeTable({ data: [message("kept", ago(300)), message("lost", ago(300)), message("now", ago(5))] }) };
  const { changes } = (await loadConversation(client({ ...tables, assistant_changes: fakeTable({ data: [stored] }) }), "u1", ID))!;
  expect(changes.map((c) => [c.id, c.state, c.canUndo])).toEqual([["c-kept", "applied", true], ["c-lost", "failed", false], ["c-now", "applying", false]]);
  expect(changes[1].note).toContain("Nic się nie zmieniło.");
  // Without the cards a done change would look like a lost one
  await expect(loadConversation(client({ ...tables, assistant_changes: fakeTable({ error: { message: "x" } }) }), "u1", ID)).rejects.toThrow();
});

it("the newest of more than a thousand cards is read too", async () => {
  const row = (id: string) => ({ id, kind: "request", state: "applied", card: {}, ops: [{}], message_id: null, created_at: ago(1), state_at: ago(1), applied_at: ago(1) });
  const cards = fakeTable({ pages: [Array.from({ length: 1000 }, (_, i) => row(`${i}`)), [row("newest")]] });
  const { changes } = (await loadConversation(client({ assistant_conversations: fakeTable({ single: { id: ID, title: "A", sources: [] } }), assistant_messages: fakeTable({ data: [] }), assistant_changes: cards }), "u1", ID))!;
  expect([changes.length, changes.at(-1)!.id]).toEqual([1001, "newest"]);
});

it("tells when the assistant comes back, and what was agreed and remembered in the conversation", async () => {
  const conversation = (id: string) => ({ id, title: id, sources: [], last_message_at: ago(30), opened_at: ago(10), assistant_messages: [] });
  const open = fakeTable({ data: [
    { conversation_id: "day", kind: "agreement", state: "waiting", due_on: "2026-11-23" }, { conversation_id: "data", kind: "data", state: "waiting", due_on: null },
    // Prepared by the assistant itself, so there is no day to come back
    { conversation_id: "review", kind: "review", state: "ready", due_on: null },
  ] });
  const list = await loadConversations(client({ assistant_conversations: fakeTable({ data: [conversation("day"), conversation("data"), conversation("review"), conversation("none")] }), assistant_returns: open }), "u1");
  expect(list.map((c) => c.returnsOn)).toEqual(["2026-11-23", "data", undefined, undefined]);
  expect(open.in).toHaveBeenCalledWith("state", ["waiting", "ready"]);

  const tables = {
    assistant_conversations: fakeTable({ single: { id: ID, title: "A", sources: [] } }),
    assistant_returns: fakeTable({ data: [{ id: "r", conversation_id: ID, message_id: "m", kind: "agreement", text: "bieg", due_on: "2026-11-23", state: "done", created_at: "2026-11-17" }] }),
    assistant_memories: fakeTable({ data: [{ id: "n", text: "Ma psa", message_id: "m", conversation_id: ID, created_at: "2026-11-17", assistant_conversations: { title: "A" } }] }),
  };
  expect(await loadConversation(client(tables), "u1", ID)).toMatchObject({
    returns: [{ id: "r", conversationId: ID, messageId: "m", kind: "agreement", text: "bieg", dueOn: "2026-11-23", state: "done", createdAt: "2026-11-17" }],
    memories: [{ id: "n", text: "Ma psa", messageId: "m", conversationId: ID, conversationTitle: "A", createdAt: "2026-11-17" }],
  });
  for (const table of [tables.assistant_returns, tables.assistant_memories]) expect(table.eq.mock.calls).toEqual(expect.arrayContaining([["user_id", "u1"], ["conversation_id", ID]]));
});

it("missing data is read back, and damaged ones are left out", () => {
  const details = { citations: {}, counts: [], suggestions: [], unverified: [] };
  const read = (more: object) => toMessage({ id: "m", role: "assistant", status: "done", text: "x", sources: [], details: { ...details, ...more }, rating: null, created_at: ago(1) }).details;
  const need = { rows: [{ key: "nights", have: 3, need: 10 }], expectedOn: null };
  expect(read({ need, self: true })).toEqual({ ...details, need, self: true });
  expect(read({ need: { rows: [{ key: "steps" }] }, self: 1 })).toEqual(details);
});

it("the length of a dictation is read only from the user's messages, and a damaged one is left out", () => {
  const read = (role: string, voice: unknown) => toMessage({ id: "m", role, status: "done", text: "x", sources: [], details: { voice } as never, rating: null, created_at: ago(1) });
  expect(read("user", 21).voice).toBe(21);
  expect(read("assistant", 21)).not.toHaveProperty("voice");
  for (const bad of [0, 3601, 1.5, "21", null]) expect(read("user", bad)).not.toHaveProperty("voice");
});

it("no conversation for a bad or unknown id", async () => {
  expect(await loadConversation(client({}), "u1", "x")).toBeNull();
  expect(await loadConversation(client({ assistant_conversations: fakeTable({ single: null }), assistant_messages: fakeTable({ data: [] }), assistant_changes: fakeTable({ data: [] }) }), "u1", ID)).toBeNull();
});

it("usage renews on the first day of the next month in Polish time", async () => {
  const supabase = { rpc: async () => ({ data: { question: 3, deep: 1, plan: 0, spent: 0 }, error: null }) } as never;
  expect(await loadUsage(supabase, new Date("2026-12-19T10:00:00Z"))).toEqual({ question: 3, plan: 0, spent: 0, resetsOn: "2027-01-01" });
  expect((await loadUsage(supabase, new Date("2026-11-30T23:30:00Z"))).resetsOn).toBe("2027-01-01");
  await expect(loadUsage({ rpc: async () => ({ data: null, error: { message: "x" } }) } as never)).rejects.toThrow();
});
