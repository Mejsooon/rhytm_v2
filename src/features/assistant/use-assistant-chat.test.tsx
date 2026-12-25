import { ReadableStream } from "node:stream/web";
import { Activity, useState } from "react";
import { act, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toast, refresh, stopAnswer, openConversation, setConversationSources, rateAnswer, deleteConversation } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  setConversationSources: vi.fn(),
  rateAnswer: vi.fn(),
  deleteConversation: vi.fn(),
  refresh: vi.fn(),
  stopAnswer: vi.fn(),
  openConversation: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));
// Next updates usePathname after pushState and replaceState; here the next render reads the address
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname, useRouter: () => ({ refresh }) }));
vi.mock("./actions", () => ({ stopAnswer, openConversation, setConversationSources, rateAnswer, deleteConversation }));

import type { ChangeView } from "./changes/change-store";
import type { Conversation, ConversationSummary, Message } from "./load-conversations";
import { answerProblem } from "./chat-core";
import { useAssistantChat, type AssistantChat } from "./use-assistant-chat";
import type { SourceKey } from "./sources";
import type { AnswerEvent } from "./answer-store";

const USAGE = { question: 4, plan: 0, spent: 0, resetsOn: "2027-01-01" };
const details = { citations: {}, counts: [], suggestions: [], unverified: [] };
const message = (id: string, role: Message["role"], text: string, rest: Partial<Message> = {}): Message => ({
  id, role, text, status: "done", sources: [], details: role === "user" ? null : details, rating: null, createdAt: "2026-12-19T10:00:00Z", ...rest,
});
const talk = (id: string, messages = [message(`${id}-q`, "user", "Pytanie"), message(`${id}-a`, "assistant", "Odpowiedź")]): Conversation => ({ id, title: `Rozmowa ${id}`, sources: [], messages, changes: [], returns: [], memories: [] });
const entry = (id: string, rest: Partial<ConversationSummary> = {}): ConversationSummary => ({ id, title: `Rozmowa ${id}`, sources: [], lastMessageAt: "2026-12-19T10:00:00Z", preview: "Odpowiedź", isNew: false, ...rest });
const started = (conversationId: string, rest: object = {}): AnswerEvent => ({ t: "start", conversationId, title: `Rozmowa ${conversationId}`, userMessageId: "q1", messageId: "a1", used: 5, max: 30, ...rest });

// The server's side of one answer; bytes are sent as they are, so a test can cut them anywhere
function fakeStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  return {
    response: new Response(body as BodyInit, { headers: { "content-type": "application/x-ndjson; charset=utf-8" } }),
    bytes: (chunk: Uint8Array) => act(async () => controller.enqueue(chunk)),
    send: (...events: AnswerEvent[]) => act(async () => controller.enqueue(new TextEncoder().encode(events.map((e) => `${JSON.stringify(e)}\n`).join("")))),
    close: () => act(async () => controller.close()),
    fail: () => act(async () => controller.error(new TypeError("network"))),
  };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let post: ReturnType<typeof vi.fn<(body: Record<string, unknown>) => Promise<Response>>>;
let list: ReturnType<typeof vi.fn<() => Promise<Response>>>;
let get: ReturnType<typeof vi.fn<(id: string) => Promise<Response>>>;
const saved = (conversation: Conversation, usage = USAGE) => json({ conversation, usage });

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/rozmowy");
  stopAnswer.mockResolvedValue({ ok: true });
  openConversation.mockResolvedValue({ ok: true });
  post = vi.fn();
  get = vi.fn(async (id) => saved(talk(id)));
  list = vi.fn(async () => json({ conversations: [], usage: USAGE }));
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (init?.method === "POST" ? post(JSON.parse(init.body as string)) : url === "/api/rozmowy" ? list() : get(url.split("/").at(-1)!)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));
async function chatOn(path: string, conversations: ConversationSummary[] = []) {
  window.history.replaceState(null, "", path);
  const hook = renderHook((props: { conversations: ConversationSummary[]; usage: typeof USAGE }) => useAssistantChat({ ...props, today: "2026-12-19" }), { initialProps: { conversations, usage: USAGE } });
  await settle();
  return hook;
}
const texts = (chat: AssistantChat) => chat.conversation?.messages.map((m) => [m.role, m.status, m.text]);
const write = (hook: { result: { current: AssistantChat } }, text: string, options?: Parameters<AssistantChat["send"]>[0]) =>
  act(async () => {
    hook.result.current.setDraft(text);
    hook.result.current.send(options);
  });

describe("a new question", () => {
  it("shows at once, streams the answer and takes the address of its conversation", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy", [entry("old")]);
    act(() => void hook.result.current.setSources(["sleep"]));
    await write(hook, "  Jak spałem?  ");
    expect(post).toHaveBeenCalledWith({ kind: "new", text: "Jak spałem?", sources: ["sleep"] });
    expect(texts(hook.result.current)).toEqual([["user", "done", "Jak spałem?"], ["assistant", "pending", ""]]);
    expect(hook.result.current.draft.text).toBe("");
    expect(hook.result.current.running).toMatchObject({ conversationId: null });

    await stream.send(started("c1"));
    expect(window.location.pathname).toBe("/rozmowy/c1");
    expect(hook.result.current.openId).toBe("c1");
    expect(hook.result.current.usage.question).toBe(5);
    expect(hook.result.current.entries.map((e) => [e.id, e.preview])).toEqual([["c1", "Ty: Jak spałem?"], ["old", "Odpowiedź"]]);

    await stream.send({ t: "delta", text: "Spałeś 7 h" });
    expect(hook.result.current.conversation?.messages[1]).toMatchObject({ text: "Spałeś 7 h" });

    const final = message("a1", "assistant", "Spałeś 7 h [[K1]].");
    await stream.send({ t: "done", message: final });
    await stream.close();
    expect(hook.result.current.conversation?.messages[1]).toEqual(final);
    expect(hook.result.current.running).toBeNull();
    expect(hook.result.current.entries[0]).toMatchObject({ id: "c1", preview: "Spałeś 7 h.", isNew: false });
    expect(openConversation).toHaveBeenCalledExactlyOnceWith("c1");
    // The text came with the stream, so nothing is loaded for the new address
    expect(get).not.toHaveBeenCalled();
  });

  it("reads chunks cut anywhere, also inside a letter", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy");
    await write(hook, "x");
    const bytes = new TextEncoder().encode([started("c1"), { t: "delta", text: "Zażółć " }, { t: "delta", text: "gęślą 🦔" }].map((e) => JSON.stringify(e)).join("\n") + "\n");
    for (const byte of bytes) await stream.bytes(Uint8Array.of(byte));
    expect(hook.result.current.conversation?.messages[1].text).toBe("Zażółć gęślą 🦔");
  });

  it("only one answer runs at a time and an empty text is not sent", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy");
    await write(hook, "   ");
    expect(post).not.toHaveBeenCalled();
    await write(hook, "Pierwsze");
    await write(hook, "Drugie");
    expect(post).toHaveBeenCalledTimes(1);
    expect(hook.result.current.draft.text).toBe("Drugie");
  });

  it("the next question removes failed answers, as the server does", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    get.mockResolvedValue(saved(talk("a", [message("q", "user", "Pierwsze"), message("e", "assistant", "", { status: "error" })])));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    await write(hook, "Drugie");
    expect(post).toHaveBeenCalledWith({ kind: "new", conversationId: "a", text: "Drugie", sources: [] });
    expect(texts(hook.result.current)?.map((m) => m[2])).toEqual(["Pierwsze", "Drugie", ""]);
  });
});

describe("outside Rozmowy", () => {
  const card: ChangeView["card"] = { type: "change", modules: ["calendar"], title: "Blok przesunięty", openTitle: "Przesunąć blok?", rows: [], link: { href: "/", label: "" } };
  const change = (id: string, state: ChangeView["state"]): ChangeView => ({ id, messageId: "a1", state, card, kind: "request", text: "", note: null, chosen: null, createdAt: "", appliedAt: null, canUndo: state === "applied", isExpired: false });
  const about = { module: "today", kind: "block", label: "Trening", text: "Trening 18:00" } as never;

  async function bubbleOn(path: string, onChange = vi.fn()) {
    window.history.replaceState(null, "", path);
    const replace = vi.spyOn(window.history, "replaceState");
    const push = vi.spyOn(window.history, "pushState");
    const conversations = [entry("x")];
    const hook = renderHook(() => useAssistantChat({ conversations, usage: USAGE, today: "2026-12-19", routed: false, onChange }));
    await settle();
    return { hook, replace, push, onChange };
  }

  it("a title that comes after the answer refreshes the page once, so Rozmowy shows it", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const { hook } = await bubbleOn("/dzis");
    await write(hook, "Co dalej?");
    await stream.send(started("c1"), { t: "done", message: message("a1", "assistant", "Tak") });
    refresh.mockClear();
    const spent = hook.result.current.usage.spent;
    await stream.send({ t: "title", title: "Plan dnia", usd: 0.01 });
    expect(refresh).toHaveBeenCalledOnce();
    expect(hook.result.current.usage.spent).toBeCloseTo(spent + 0.01, 8);
    expect(hook.result.current.entries.find((e) => e.id === "c1")?.title).toBe("Plan dnia");
  });

  it("a question starts a conversation without touching the address, and the path opens nothing", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const { hook, replace, push } = await bubbleOn("/rozmowy/x");
    expect(hook.result.current.openId).toBeNull();
    expect(get).not.toHaveBeenCalled();
    await write(hook, "Co dalej?");
    await stream.send(started("c1"));
    expect(hook.result.current.openId).toBe("c1");
    act(() => hook.result.current.openNew());
    expect(hook.result.current.openId).toBeNull();
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe("/rozmowy/x");
  });

  it("sends the place only with the first question of a new conversation", async () => {
    const first = fakeStream();
    const second = fakeStream();
    post.mockResolvedValueOnce(first.response).mockResolvedValueOnce(second.response);
    const { hook } = await bubbleOn("/dzis");
    act(() => hook.result.current.send("Co to jest?", about));
    expect(post).toHaveBeenLastCalledWith({ kind: "new", text: "Co to jest?", sources: [], about });
    await first.send(started("c1"), { t: "done", message: message("a1", "assistant", "Trening") });
    await first.close();
    act(() => hook.result.current.send("A jutro?", about));
    expect(post).toHaveBeenLastCalledWith({ kind: "new", conversationId: "c1", text: "A jutro?", sources: [] });
  });

  it("tells the screen underneath about a change made with the answer and about an undo", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const { hook, onChange } = await bubbleOn("/dzis");
    await write(hook, "Przesuń");
    await stream.send(started("c1"), { t: "done", message: message("a1", "assistant", "Gotowe"), change: change("k1", "applied") });
    expect(onChange).toHaveBeenCalledOnce();
    act(() => hook.result.current.putChanges(change("k1", "undone")));
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});

describe("cards of changes", () => {
  const card: ChangeView["card"] = { type: "change", modules: ["calendar"], title: "Blok przesunięty", openTitle: "Przesunąć blok?", rows: [], link: { href: "/", label: "" } };
  const change = (id: string, messageId: string, state: ChangeView["state"] = "applied"): ChangeView => ({ id, messageId, state, card, kind: "request", text: "", note: null, chosen: null, createdAt: "", appliedAt: null, canUndo: state === "applied", isExpired: false });

  it("a change carried out with the answer shows its card and refreshes the other screens", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    get.mockResolvedValue(saved({ ...talk("a"), changes: [change("c0", "a-a")] }));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    await write(hook, "Przesuń");
    // A click on an older card while the answer is being written
    act(() => hook.result.current.putChanges(change("c0", "a-a", "undone")));
    refresh.mockClear();
    await stream.send(started("a"), { t: "done", message: message("a1", "assistant", "Gotowe"), change: change("c1", "a1") });
    expect(hook.result.current.conversation?.changes.map((c) => [c.id, c.state])).toEqual([["c0", "undone"], ["c1", "applied"]]);
    expect(refresh).toHaveBeenCalledOnce();
    expect(hook.result.current.announcement).toBe("Asystent odpowiedział: Gotowe Blok przesunięty, zrobione");
  });

  it("refreshes the other screens when another window has changed a known card, and only then", async () => {
    const reply = (state: ChangeView["state"]) => get.mockImplementation(async () => saved({ ...talk("a"), changes: [change("c0", "a-a", state)] }));
    reply("applied");
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    await act(async () => window.dispatchEvent(new Event("focus")));
    await settle();
    expect(refresh).not.toHaveBeenCalled();
    reply("undone");
    await act(async () => window.dispatchEvent(new Event("focus")));
    await settle();
    expect(hook.result.current.conversation?.changes[0].state).toBe("undone");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("a refused question does not bring an undone card back", async () => {
    post.mockResolvedValue(json({ code: "busy" }, 409));
    get.mockResolvedValue(saved({ ...talk("a"), changes: [change("c0", "a-a")] }));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    act(() => {
      hook.result.current.setDraft("Dalej");
      hook.result.current.send();
      hook.result.current.putChanges(change("c0", "a-a", "undone"));
    });
    await settle();
    expect(hook.result.current.draft.text).toBe("Dalej");
    expect(hook.result.current.conversation?.changes[0].state).toBe("undone");
  });

  it("an edit that would repeat a change comes back as a new question with the reason", async () => {
    post.mockResolvedValue(json({ code: "changed" }, 409));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    act(() => hook.result.current.edit("a-q"));
    await write(hook, "Przesuń jutro");
    await settle();
    expect(hook.result.current.draft).toMatchObject({ text: "Przesuń jutro", editing: null });
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("kartę zmiany"));
  });
});

describe("the title", () => {
  it("a title event renames the conversation in the list", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    await write(hook, "Dalej?");
    await stream.send(started("a"), { t: "title", title: "Krótki tytuł", usd: 0 });
    expect(hook.result.current.conversation?.title).toBe("Krótki tytuł");
    expect(hook.result.current.entries.find((e) => e.id === "a")?.title).toBe("Krótki tytuł");
  });
});

describe("switching conversations", () => {
  it("the answer keeps arriving and then marks its entry", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy/a", [entry("a"), entry("b")]);
    await write(hook, "Dalej?");
    await stream.send(started("a"));
    await act(async () => hook.result.current.open("b"));
    expect(window.location.pathname).toBe("/rozmowy/b");
    expect(hook.result.current.conversation?.title).toBe("Rozmowa b");

    await stream.send({ t: "delta", text: "W tle" }, { t: "done", message: message("a1", "assistant", "W tle") });
    expect(hook.result.current.entries[0]).toMatchObject({ id: "a", isNew: true, preview: "W tle" });
    expect(openConversation).not.toHaveBeenCalled();

    await act(async () => hook.result.current.open("a"));
    expect(hook.result.current.conversation?.messages.at(-1)?.text).toBe("W tle");
    expect(hook.result.current.entries[0].isNew).toBe(false);
    expect(openConversation).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("a new conversation left before its start does not take the address back", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy", [entry("b")]);
    await write(hook, "Nowe");
    await act(async () => hook.result.current.open("b"));
    await stream.send(started("c1"));
    expect(window.location.pathname).toBe("/rozmowy/b");
    expect(hook.result.current.entries.map((e) => e.id)).toEqual(["c1", "b"]);
    act(() => hook.result.current.openNew());
    expect(hook.result.current.conversation).toBeNull();
  });

  it("leaving the screen does not stop the answer, and it comes back as new", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    let chat!: AssistantChat;
    let setVisible!: (v: boolean) => void;
    const conversations: ConversationSummary[] = [];
    function Probe() {
      chat = useAssistantChat({ conversations, usage: USAGE, today: "2026-12-19" });
      return null;
    }
    function Screen() {
      const [visible, set] = useState(true);
      setVisible = set;
      return (
        <Activity mode={visible ? "visible" : "hidden"}>
          <Probe />
        </Activity>
      );
    }
    render(<Screen />);
    await act(async () => {
      chat.setDraft("Pytanie");
      chat.send();
    });
    await act(async () => {
      window.history.replaceState(null, "", "/dzis");
      setVisible(false);
    });
    await stream.send(started("c1"), { t: "delta", text: "Gotowe" }, { t: "done", message: message("a1", "assistant", "Gotowe") });
    expect(window.location.pathname).toBe("/dzis");
    await act(async () => {
      window.history.replaceState(null, "", "/rozmowy");
      setVisible(true);
    });
    expect(chat.conversation).toBeNull();
    expect(chat.entries).toMatchObject([{ id: "c1", isNew: true, preview: "Gotowe" }]);
    expect(openConversation).not.toHaveBeenCalled();
  });

  it("coming back to a new conversation with a fresh list keeps the mark of the one that was left", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    window.history.replaceState(null, "", "/rozmowy");
    hook.rerender({ conversations: [entry("a", { isNew: true })], usage: USAGE });
    expect(hook.result.current.openId).toBeNull();
    expect(hook.result.current.entries[0].isNew).toBe(true);
  });

  it("opening clears the typed text of the conversation that was left", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a"), entry("b")]);
    act(() => hook.result.current.setDraft("niedokończone"));
    await act(async () => hook.result.current.open("b"));
    await act(async () => hook.result.current.open("a"));
    expect(hook.result.current.draft.text).toBe("");
  });

  it("a conversation deleted elsewhere leaves the list", async () => {
    get.mockResolvedValue(json({ code: "missing" }, 404));
    const hook = await chatOn("/rozmowy", [entry("a")]);
    await act(async () => hook.result.current.open("a"));
    expect(hook.result.current.entries).toEqual([]);
    expect(window.location.pathname).toBe("/rozmowy");
    expect(toast.error).toHaveBeenCalledWith("Tej rozmowy już nie ma.");
  });

  it.each([["still on the list", true], ["already gone from the list", false]])("deleted in another window while typing (%s): the text moves to a new conversation", async (_, listed) => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    act(() => hook.result.current.edit("a-q"));
    act(() => hook.result.current.setDraft("Mój tekst"));
    if (!listed) hook.rerender({ conversations: [], usage: USAGE });
    get.mockResolvedValue(json({ code: "missing" }, 404));
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(window.location.pathname).toBe("/rozmowy");
    expect(hook.result.current.conversation).toBeNull();
    expect(hook.result.current.draft).toEqual({ text: "Mój tekst", editing: null });
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Tej rozmowy już nie ma.");
  });

  it("deleted in another window before a question: the question moves to a new conversation", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    post.mockResolvedValue(json({ code: "missing" }, 404));
    get.mockImplementation(async () => json({ code: "missing" }, 404));
    await write(hook, "Dalej?");
    expect(window.location.pathname).toBe("/rozmowy");
    expect(hook.result.current.draft.text).toBe("Dalej?");
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Tej rozmowy już nie ma.");
  });

  it.each([
    ["is empty", "", "Dalej?"],
    ["has its own text", "Inne", "Inne"],
  ])("a question returned after leaving a deleted conversation goes to the new one when that %s", async (_, typed, expected) => {
    const hook = await chatOn("/rozmowy/a", [entry("a"), entry("b")]);
    let reply!: (r: Response) => void;
    post.mockReturnValue(new Promise((resolve) => (reply = resolve)));
    await write(hook, "Dalej?");
    await act(async () => hook.result.current.openNew());
    act(() => hook.result.current.setDraft(typed));
    get.mockImplementation(async () => json({ code: "missing" }, 404));
    await act(async () => reply(json({ code: "missing" }, 404)));
    expect(hook.result.current.openId).toBeNull();
    expect(hook.result.current.draft.text).toBe(expected);
  });

  it("the history deleted in the settings is not shown again under an old address", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    window.history.replaceState(null, "", "/rozmowy");
    hook.rerender({ conversations: [], usage: USAGE });
    get.mockImplementation(async () => json({ code: "missing" }, 404));
    const later = Date.now() + 60_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    window.history.replaceState(null, "", "/rozmowy/a");
    hook.rerender({ conversations: [], usage: USAGE });
    await settle();
    clock.mockRestore();
    expect(hook.result.current.conversation).toBeNull();
  });

  it("a failed load can be tried again", async () => {
    get.mockRejectedValueOnce(new TypeError("offline"));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    expect(hook.result.current.loadFailed).toBe(true);
    await act(async () => hook.result.current.reload());
    expect(hook.result.current.loadFailed).toBe(false);
    expect(hook.result.current.conversation?.messages).toHaveLength(2);
  });
});

describe("a refused question", () => {
  it.each([
    [409, { code: "busy" }, "Poprzednia odpowiedź jeszcze się kończy. Spróbuj za chwilę."],
    [429, { code: "cost", spent: 3.02 }, "Limit zużycia asystenta na ten miesiąc jest wykorzystany."],
    [429, { code: "limit", used: 30, max: 30 }, "Limit pytań na ten miesiąc jest wykorzystany."],
    [403, { code: "consent" }, "Najpierw wybierz, co asystent może czytać."],
    [503, { code: "off" }, "Asystent jest teraz niedostępny. Spróbuj później."],
    [500, { code: "server" }, "Nie udało się wysłać wiadomości. Spróbuj ponownie."],
  ])("%i %o gives the text back", async (status, body, text) => {
    post.mockResolvedValue(json(body, status));
    const hook = await chatOn("/rozmowy");
    await write(hook, "Moje pytanie");
    expect(hook.result.current.conversation).toBeNull();
    expect(hook.result.current.draft.text).toBe("Moje pytanie");
    expect(hook.result.current.running).toBeNull();
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(text);
    expect(hook.result.current.usage.question).toBe("used" in body ? 30 : 4);
    expect(refresh).toHaveBeenCalledTimes(body.code === "consent" ? 1 : 0);
  });

  it("a signed out account gets its text back too", async () => {
    post.mockResolvedValue(new Response("<html>", { headers: { "content-type": "text/html" } }));
    const hook = await chatOn("/rozmowy");
    await write(hook, "Moje pytanie");
    expect(hook.result.current.draft.text).toBe("Moje pytanie");
    expect(toast.error).toHaveBeenCalledWith("Sesja wygasła. Zaloguj się ponownie.");
  });

  it("a refused edit restores the messages and stays an edit", async () => {
    post.mockResolvedValue(json({ code: "busy" }, 409));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    const before = texts(hook.result.current);
    act(() => hook.result.current.edit("a-q"));
    expect(hook.result.current.draft).toEqual({ text: "Pytanie", editing: "a-q" });
    await write(hook, "Lepsze pytanie");
    expect(post).toHaveBeenCalledWith({ kind: "edit", conversationId: "a", messageId: "a-q", text: "Lepsze pytanie", sources: [], lastMessageId: "a-a" });
    expect(texts(hook.result.current)).toEqual(before);
    expect(hook.result.current.draft).toEqual({ text: "Lepsze pytanie", editing: "a-q" });
  });
});

describe("a conversation that is not loaded", () => {
  it.each(["pending", "failed"])("with a %s load sends nothing and keeps the text", async (kind) => {
    if (kind === "pending") get.mockReturnValue(new Promise(() => {}));
    else get.mockRejectedValue(new TypeError("offline"));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    expect(hook.result.current.loadFailed).toBe(kind === "failed");
    await write(hook, "Moje pytanie");
    expect(post).not.toHaveBeenCalled();
    expect(hook.result.current.conversation).toBeNull();
    expect(hook.result.current.draft.text).toBe("Moje pytanie");
  });

  it("an unknown address leaves the 404 to the page", async () => {
    get.mockResolvedValue(json({ code: "missing" }, 404));
    await chatOn("/rozmowy/x", [entry("a")]);
    expect(toast.error).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe("/rozmowy/x");
  });
});

describe("a suggestion", () => {
  it("keeps the typed text, also when refused", async () => {
    post.mockResolvedValue(json({ code: "busy" }, 409));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    act(() => hook.result.current.setDraft("Moje"));
    await act(async () => hook.result.current.send("Podpowiedź"));
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ kind: "new", text: "Podpowiedź" }));
    expect(hook.result.current.draft).toEqual({ text: "Moje", editing: null });
  });

  it("refused with an empty field goes there as a new question, and never into an edit", async () => {
    post.mockImplementation(async () => json({ code: "busy" }, 409));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    await act(async () => hook.result.current.send("Podpowiedź"));
    expect(hook.result.current.draft).toEqual({ text: "Podpowiedź", editing: null });
    act(() => hook.result.current.edit("a-q"));
    act(() => hook.result.current.setDraft(""));
    await act(async () => hook.result.current.send("Podpowiedź"));
    expect(hook.result.current.draft).toEqual({ text: "", editing: "a-q" });
  });
});

describe("the note of a dictated text", () => {
  const dictate = (hook: { result: { current: AssistantChat } }, text = "Plecy.", seconds = 21) => act(() => hook.result.current.addVoice(text, seconds, 0));
  const send = (hook: { result: { current: AssistantChat } }, suggestion?: string) => act(async () => hook.result.current.send(suggestion));
  const notes = (chat: AssistantChat) => chat.conversation?.messages.map((m) => m.voice);

  it("goes with the question, shows at once and stays after the server has answered", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy");
    dictate(hook);
    dictate(hook, "I nogi.", 9);
    await send(hook);
    expect(post).toHaveBeenCalledWith({ kind: "new", text: "Plecy. I nogi.", sources: [], voice: 30 });
    expect(notes(hook.result.current)).toEqual([30, undefined]);
    await stream.send(started("c1"));
    expect(notes(hook.result.current)).toEqual([30, undefined]);
    expect(hook.result.current.draft).toEqual({ text: "", editing: null });
  });

  it("goes away when the field is emptied, and stays when the text is only changed", async () => {
    const hook = await chatOn("/rozmowy");
    dictate(hook);
    act(() => hook.result.current.setDraft("Plecy"));
    expect(hook.result.current.draft.voice).toBe(21);
    act(() => hook.result.current.setDraft(" "));
    act(() => hook.result.current.setDraft("Pisane"));
    expect(hook.result.current.draft.voice).toBeUndefined();
  });

  it("never gets longer than the server takes", async () => {
    post.mockReturnValue(new Promise(() => {}));
    const hook = await chatOn("/rozmowy");
    dictate(hook, "Długo", 3601);
    await send(hook);
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ voice: 3600 }));
  });

  it("comes back with the text of a refused question, together with what was dictated since", async () => {
    let refuse!: (response: Response) => void;
    post.mockReturnValue(new Promise((resolve) => (refuse = resolve)));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    dictate(hook);
    await send(hook);
    dictate(hook, "I nogi.", 9);
    await act(async () => refuse(json({ code: "busy" }, 409)));
    expect(hook.result.current.draft).toEqual({ text: "Plecy.\nI nogi.", editing: null, voice: 30 });
  });

  it("comes back also when the connection is lost", async () => {
    post.mockRejectedValue(new TypeError("offline"));
    list.mockRejectedValue(new TypeError("offline"));
    const hook = await chatOn("/rozmowy");
    dictate(hook);
    await send(hook);
    await settle();
    expect(hook.result.current.draft).toEqual({ text: "Plecy.", editing: null, voice: 21 });
  });

  it("moves with the text out of a conversation deleted elsewhere", async () => {
    post.mockResolvedValue(json({ code: "missing" }, 404));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    get.mockResolvedValue(json({ code: "missing" }, 404));
    dictate(hook);
    await send(hook);
    await settle();
    expect(hook.result.current.openId).toBeNull();
    expect(hook.result.current.draft).toEqual({ text: "Plecy.", editing: null, voice: 21 });
  });

  it("is not taken by a suggestion, and waits with its text", async () => {
    post.mockResolvedValue(json({ code: "busy" }, 409));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    dictate(hook);
    await send(hook, "Podpowiedź");
    expect(post).toHaveBeenCalledWith({ kind: "new", conversationId: "a", text: "Podpowiedź", sources: [] });
    expect(hook.result.current.draft).toEqual({ text: "Plecy.", editing: null, voice: 21 });
  });

  it("of an edited question stays as it was, also when something was dictated into it", async () => {
    post.mockReturnValue(new Promise(() => {}));
    get.mockResolvedValue(saved(talk("a", [message("a-q", "user", "Pytanie", { voice: 21 }), message("a-a", "assistant", "Odpowiedź")])));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    act(() => hook.result.current.edit("a-q"));
    dictate(hook, "I nogi.", 9);
    await send(hook);
    expect(post).toHaveBeenCalledWith({ kind: "edit", conversationId: "a", messageId: "a-q", text: "Pytanie I nogi.", sources: [], lastMessageId: "a-a" });
    expect(notes(hook.result.current)).toEqual([21, undefined]);
  });
});

describe("edit and again", () => {
  const four = () => talk("a", [message("q0", "user", "Raz"), message("a0", "assistant", "A"), message("q9", "user", "Dwa"), message("a9", "assistant", "B")]);

  it("an edit drops everything below the question", async () => {
    post.mockResolvedValue(fakeStream().response);
    get.mockImplementation(async () => saved(four()));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    act(() => hook.result.current.edit("q0"));
    await write(hook, "Raz, inaczej");
    expect(texts(hook.result.current)).toEqual([["user", "done", "Raz, inaczej"], ["assistant", "pending", ""]]);
    expect(hook.result.current.draft).toEqual({ text: "", editing: null });
  });

  it("again keeps the last question and replaces its answer", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    get.mockImplementation(async () => saved(four()));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    await act(async () => hook.result.current.again());
    expect(post).toHaveBeenCalledWith({ kind: "again", conversationId: "a", sources: [], lastMessageId: "a9" });
    await stream.send(started("a", { userMessageId: "q9" }), { t: "done", message: message("a1", "assistant", "C") });
    expect(texts(hook.result.current)?.map((m) => m[2])).toEqual(["Raz", "A", "Dwa", "C"]);
  });
});

describe("a broken connection", () => {
  it("after the start: loads the conversation and asks every 3 s until the answer ends", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy");
    await write(hook, "Pytanie");
    await stream.send(started("c1"), { t: "delta", text: "Poł" });
    const pending = talk("c1", [message("q1", "user", "Pytanie"), message("a1", "assistant", "", { status: "pending" })]);
    get.mockImplementation(async () => saved(pending));
    vi.useFakeTimers();
    await stream.fail();
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(get).toHaveBeenCalledTimes(1);
    expect(hook.result.current.running).toMatchObject({ conversationId: "c1", messageId: "a1" });
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(get).toHaveBeenCalledTimes(2);
    get.mockImplementation(async () => saved(talk("c1", [message("q1", "user", "Pytanie"), message("a1", "assistant", "Cała odpowiedź")])));
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(hook.result.current.running).toBeNull();
    expect(texts(hook.result.current)?.at(-1)).toEqual(["assistant", "done", "Cała odpowiedź"]);
    expect(hook.result.current.entries[0]).toMatchObject({ preview: "Cała odpowiedź", isNew: false });
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(get).toHaveBeenCalledTimes(3);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("before the reply: keeps the question that the server has stored", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    post.mockRejectedValue(new TypeError("network"));
    get.mockResolvedValue(saved(talk("a", [...talk("a").messages, message("q2", "user", "Dalej?"), message("a2", "assistant", "Tak")])));
    await write(hook, "Dalej?");
    expect(texts(hook.result.current)?.at(-1)).toEqual(["assistant", "done", "Tak"]);
    expect(hook.result.current.draft.text).toBe("");
    expect(hook.result.current.running).toBeNull();
  });

  it("before the reply: a question from another tab is not this one", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    post.mockRejectedValue(new TypeError("network"));
    get.mockResolvedValue(saved(talk("a", [...talk("a").messages, message("q2", "user", "Z innej karty"), message("a2", "assistant", "Tak")])));
    await write(hook, "Dalej?");
    expect(hook.result.current.draft.text).toBe("Dalej?");
  });

  it("before the reply: gives back the question that never arrived", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    post.mockRejectedValue(new TypeError("network"));
    await write(hook, "Dalej?");
    expect(hook.result.current.conversation?.messages).toHaveLength(2);
    expect(hook.result.current.draft.text).toBe("Dalej?");
    expect(toast.error).toHaveBeenCalledWith("Brak połączenia. Sprawdź internet i spróbuj ponownie.");
  });
});

describe("a connection lost before a new conversation starts", () => {
  it("opens the conversation that the server has stored", async () => {
    const hook = await chatOn("/rozmowy", [entry("old", { title: "Moje pytanie" })]);
    post.mockRejectedValue(new TypeError("network"));
    list.mockResolvedValue(json({ conversations: [entry("c1", { title: "Moje pytanie", isNew: true }), entry("old", { title: "Moje pytanie" })], usage: USAGE }));
    get.mockResolvedValue(saved(talk("c1", [message("q1", "user", "Moje pytanie", { createdAt: new Date().toISOString() }), message("a1", "assistant", "Tak")])));
    await write(hook, "Moje pytanie");
    expect(window.location.pathname).toBe("/rozmowy/c1");
    expect(texts(hook.result.current)?.at(-1)).toEqual(["assistant", "done", "Tak"]);
    expect(hook.result.current.draft.text).toBe("");
    expect(hook.result.current.running).toBeNull();
    expect(openConversation).toHaveBeenCalledExactlyOnceWith("c1");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("also when the stored conversation has already been renamed, behind a newer one of another window", async () => {
    const hook = await chatOn("/rozmowy");
    post.mockRejectedValue(new TypeError("network"));
    list.mockResolvedValue(json({ conversations: [entry("other"), entry("c1", { title: "Sen w grudniu" })], usage: USAGE }));
    const now = new Date().toISOString();
    get.mockImplementation(async (id) => saved(id === "c1" ? talk("c1", [message("q1", "user", "Moje pytanie", { createdAt: now }), message("a1", "assistant", "Tak")]) : talk(id)));
    await write(hook, "Moje pytanie");
    expect(hook.result.current.openId).toBe("c1");
    expect(texts(hook.result.current)?.at(-1)).toEqual(["assistant", "done", "Tak"]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("also when the stream ends before its first event, and the answer is still pending", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy");
    await write(hook, "Moje pytanie");
    list.mockResolvedValue(json({ conversations: [entry("c1", { title: "Moje pytanie" })], usage: USAGE }));
    get.mockImplementation(async () => saved(talk("c1", [message("q1", "user", "Moje pytanie", { createdAt: new Date().toISOString() }), message("a1", "assistant", "", { status: "pending" })])));
    await stream.close();
    await settle();
    expect(hook.result.current.openId).toBe("c1");
    expect(hook.result.current.running).toMatchObject({ conversationId: "c1", messageId: "a1" });
  });

  it("gives the text back when the same question was asked earlier in another window", async () => {
    const hook = await chatOn("/rozmowy");
    post.mockRejectedValue(new TypeError("network"));
    // The clock of this computer is an hour ahead of the server
    const server = Date.now() - 3_600_000;
    const dated = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json", date: new Date(server).toUTCString() } });
    list.mockImplementation(async () => dated({ conversations: [entry("c1", { title: "Moje pytanie" })], usage: USAGE }));
    const askedAt = (ms: number) => get.mockResolvedValue(saved(talk("c1", [message("q1", "user", "Moje pytanie", { createdAt: new Date(ms).toISOString() }), message("a1", "assistant", "Tak")])));
    askedAt(server - 60_000);
    await write(hook, "Moje pytanie");
    expect(hook.result.current.openId).toBeNull();
    expect(hook.result.current.draft.text).toBe("Moje pytanie");
    askedAt(server);
    await act(async () => hook.result.current.send());
    expect(hook.result.current.openId).toBe("c1");
  });

  it.each([
    ["only an older conversation has this question", [entry("old", { title: "Moje pytanie" })]],
    ["the new conversation has another question", [entry("c1", { title: "Moje pytanie" })]],
  ])("gives the text back when %s", async (_, conversations) => {
    const hook = await chatOn("/rozmowy", [entry("old", { title: "Moje pytanie" })]);
    post.mockRejectedValue(new TypeError("network"));
    list.mockResolvedValue(json({ conversations, usage: USAGE }));
    await write(hook, "Moje pytanie");
    expect(hook.result.current.draft.text).toBe("Moje pytanie");
    expect(window.location.pathname).toBe("/rozmowy");
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Brak połączenia. Sprawdź internet i spróbuj ponownie.");
  });
});

describe("sources, ratings and deleting", () => {
  it("a rating shows at once and is undone on an error", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    let reply!: (v: unknown) => void;
    rateAnswer.mockReturnValue(new Promise((resolve) => (reply = resolve)));
    act(() => void hook.result.current.rate("a-a", "up"));
    expect(hook.result.current.conversation?.messages[1].rating).toBe("up");
    await act(async () => reply({ ok: false, message: "Błąd" }));
    expect(hook.result.current.conversation?.messages[1].rating).toBeNull();
    expect(toast.error).toHaveBeenCalledWith("Błąd");
  });

  it("a rating during polling does not end the polling", async () => {
    vi.useFakeTimers();
    const waiting = talk("a", [message("q0", "user", "Raz"), message("a0", "assistant", "A"), message("q", "user", "Dwa"), message("a1", "assistant", "", { status: "pending" })]);
    get.mockImplementation(async () => saved(waiting));
    window.history.replaceState(null, "", "/rozmowy/a");
    const entries = [entry("a")];
    const hook = renderHook(() => useAssistantChat({ conversations: entries, usage: USAGE, today: "2026-12-19" }));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    let reply!: (r: Response) => void;
    get.mockReturnValueOnce(new Promise((resolve) => (reply = resolve)));
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    rateAnswer.mockResolvedValue({ ok: true });
    await act(async () => hook.result.current.rate("a0", "up"));
    await act(async () => reply(saved(waiting)));
    get.mockImplementation(async () => saved(talk("a")));
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(hook.result.current.running).toBeNull();
  });

  it("deleting leaves the address before the action runs, and an error brings the conversation back", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    let address = "";
    deleteConversation.mockImplementation(async () => {
      address = window.location.pathname;
      return { ok: false, message: "Nie udało się usunąć. Spróbuj ponownie." };
    });
    await act(async () => hook.result.current.remove("a"));
    expect(address).toBe("/rozmowy");
    expect(hook.result.current.entries.map((e) => e.id)).toEqual(["a"]);
    deleteConversation.mockResolvedValue({ ok: true });
    await act(async () => hook.result.current.remove("a"));
    expect(hook.result.current.entries).toEqual([]);
    expect(toast).toHaveBeenCalledWith("Rozmowa usunięta");
  });

  it("a question refused after its conversation was deleted does not bring it back", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    let reply!: (r: Response) => void;
    post.mockReturnValue(new Promise((resolve) => (reply = resolve)));
    deleteConversation.mockResolvedValue({ ok: true });
    await write(hook, "Dalej?");
    await act(async () => hook.result.current.remove("a"));
    await act(async () => reply(json({ code: "missing" }, 404)));
    expect(hook.result.current.running).toBeNull();
    expect(hook.result.current.entries).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("sources of a conversation", () => {
  const deferred = <T,>() => {
    let resolve!: (v: T) => void;
    return { promise: new Promise<T>((r) => (resolve = r)), reply: (v: T) => act(async () => resolve(v)) };
  };
  const server = (sources: SourceKey[]) => saved({ ...talk("a"), sources });
  async function open(allowed?: SourceKey[]) {
    get.mockImplementation(async () => server(["sleep", "money"]));
    window.history.replaceState(null, "", "/rozmowy/a");
    const list = [entry("a")];
    const hook = renderHook(() => useAssistantChat({ conversations: list, usage: USAGE, today: "2026-12-19", allowed }));
    await settle();
    return hook;
  }

  it.each(["send", "again", "edit"] as const)("%s sends the ones on the screen without waiting for their save", async (kind) => {
    const hook = await open(["sleep", "money"]);
    setConversationSources.mockReturnValue(new Promise(() => {}));
    await act(async () => void hook.result.current.setSources(["sleep"]));
    expect(setConversationSources).toHaveBeenCalledWith("a", ["sleep"]);
    expect(hook.result.current.entries[0].sources).toEqual(["sleep"]);
    post.mockResolvedValue(fakeStream().response);
    if (kind === "edit") act(() => hook.result.current.edit("a-q"));
    if (kind === "again") await act(async () => hook.result.current.again());
    else await write(hook, "Dalej?");
    expect(post).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ sources: ["sleep"] }));
  });

  it("one that may not be read now is not on the screen and is not sent", async () => {
    const hook = await open(["sleep"]);
    post.mockResolvedValue(fakeStream().response);
    await write(hook, "Dalej?");
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ sources: ["sleep"] }));
  });

  it("a lost reply to a save tells about it, and a removed source stays away", async () => {
    const hook = await open();
    setConversationSources.mockRejectedValue(new Error("offline"));
    await act(async () => hook.result.current.setSources(["sleep"]));
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Nie udało się zapisać. Spróbuj ponownie.");
    // The server still has both
    await act(async () => hook.result.current.reload());
    expect(hook.result.current.conversation?.sources).toEqual(["sleep"]);
    post.mockResolvedValue(fakeStream().response);
    await write(hook, "Dalej?");
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ sources: ["sleep"] }));
  });

  it("a load that began before a change, or before its save landed, does not undo it", async () => {
    const hook = await open();
    for (const startsBefore of [true, false]) {
      const [save, load] = [deferred<unknown>(), deferred<Response>()];
      setConversationSources.mockReturnValue(save.promise);
      get.mockReturnValueOnce(load.promise);
      const next: SourceKey[] = startsBefore ? ["sleep"] : ["money"];
      if (startsBefore) act(() => hook.result.current.reload());
      await act(async () => void hook.result.current.setSources(next));
      if (!startsBefore) act(() => hook.result.current.reload());
      await save.reply({ ok: true });
      await load.reply(server(["sleep", "money"]));
      expect(hook.result.current.conversation?.sources).toEqual(next);
    }
    // Everything is saved, so a later load counts again, for example after a change in another window
    await act(async () => hook.result.current.reload());
    expect(hook.result.current.conversation?.sources).toEqual(["sleep", "money"]);
  });

  it("cannot be changed while a new conversation has no id yet", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy");
    act(() => void hook.result.current.setSources(["sleep"]));
    await write(hook, "Pytanie");
    await act(async () => hook.result.current.setSources([]));
    expect(hook.result.current.conversation?.sources).toEqual(["sleep"]);
    expect(hook.result.current.newSources).toEqual(["sleep"]);
  });
});

describe("the same conversation in two windows", () => {
  const newer = () => saved(talk("a", [...talk("a").messages, message("q2", "user", "Z innego okna"), message("a2", "assistant", "Tak")]));

  it("loads it again when the window gets the focus back, but not over a running answer", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    get.mockClear();
    get.mockImplementation(async () => newer());
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(hook.result.current.conversation?.messages).toHaveLength(4);
    post.mockResolvedValue(fakeStream().response);
    await write(hook, "Dalej?");
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(get).toHaveBeenCalledTimes(1);
  });

  it.each(["again", "edit"] as const)("a refused %s shows what has changed and keeps the text", async (kind) => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    post.mockResolvedValue(json({ code: "stale" }, 409));
    get.mockImplementation(async () => newer());
    if (kind === "again") await act(async () => hook.result.current.again());
    else {
      act(() => hook.result.current.edit("a-q"));
      await write(hook, "Inaczej");
      expect(hook.result.current.draft).toEqual({ text: "Inaczej", editing: "a-q" });
    }
    expect(hook.result.current.conversation?.messages).toHaveLength(4);
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Ta rozmowa zmieniła się w innym oknie. Sprawdź i wyślij jeszcze raz.");
  });

  it("a refusal without a reload afterwards blames the connection", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    post.mockResolvedValue(json({ code: "stale" }, 409));
    get.mockRejectedValue(new TypeError("offline"));
    await act(async () => hook.result.current.again());
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Brak połączenia. Sprawdź internet i spróbuj ponownie.");
  });

  it("after a refusal loads again also when an older load is still on its way, and only then asks to send again", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    let replyOld!: (r: Response) => void;
    get.mockReturnValueOnce(new Promise((resolve) => (replyOld = resolve)));
    act(() => hook.result.current.reload());
    post.mockResolvedValue(json({ code: "stale" }, 409));
    get.mockImplementation(async () => newer());
    await act(async () => hook.result.current.again());
    expect(toast.error).not.toHaveBeenCalled();
    await act(async () => replyOld(saved(talk("a"))));
    expect(hook.result.current.conversation?.messages).toHaveLength(4);
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Ta rozmowa zmieniła się w innym oknie. Sprawdź i wyślij jeszcze raz.");
  });

  it("an answer to another question than the one repeated is loaded with its question", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    await act(async () => hook.result.current.again());
    get.mockImplementation(async () => newer());
    await stream.send(started("a", { userMessageId: "q2", messageId: "a2" }), { t: "done", message: message("a2", "assistant", "Tak") });
    await stream.close();
    expect(texts(hook.result.current)?.map((m) => m[2])).toEqual(["Pytanie", "Odpowiedź", "Z innego okna", "Tak"]);
  });
});

it("a finished answer is announced once, without markers", async () => {
  const stream = fakeStream();
  post.mockResolvedValue(stream.response);
  const heard: string[] = [];
  const list: ConversationSummary[] = [];
  const hook = renderHook(() => {
    const chat = useAssistantChat({ conversations: list, usage: USAGE, today: "2026-12-19" });
    if (chat.announcement && chat.announcement !== heard.at(-1)) heard.push(chat.announcement);
    return chat;
  });
  await write(hook, "Pytanie");
  await stream.send(started("c1"), { t: "delta", text: "Raz " }, { t: "delta", text: "dwa" });
  await stream.send({ t: "done", message: message("a1", "assistant", "Raz dwa [[K1]].") });
  await stream.close();
  expect(heard).toEqual(["Asystent odpowiedział: Raz dwa."]);
});

describe("an answer pending on load", () => {
  const pending = () => saved(talk("a", [message("q", "user", "Pytanie"), message("a1", "assistant", "", { status: "pending" })]));

  it("is asked for every 3 s, also after another conversation is opened", async () => {
    vi.useFakeTimers();
    get.mockImplementation(async () => pending());
    window.history.replaceState(null, "", "/rozmowy/a");
    const list = [entry("a"), entry("b")];
    const hook = renderHook(() => useAssistantChat({ conversations: list, usage: USAGE, today: "2026-12-19" }));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(hook.result.current.running).toMatchObject({ conversationId: "a", messageId: "a1" });
    get.mockImplementation(async (id) => saved(talk(id)));
    await act(async () => hook.result.current.open("b"));
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(hook.result.current.running).toBeNull();
    expect(hook.result.current.entries[0]).toMatchObject({ id: "a", isNew: true });
  });

  it("is given up after 3 minutes without an end", async () => {
    vi.useFakeTimers();
    get.mockImplementation(async () => pending());
    window.history.replaceState(null, "", "/rozmowy/a");
    const list = [entry("a")];
    const hook = renderHook(() => useAssistantChat({ conversations: list, usage: USAGE, today: "2026-12-19" }));
    await act(async () => vi.advanceTimersByTimeAsync(200_000));
    expect(hook.result.current.running).toBeNull();
    expect(hook.result.current.conversation?.messages.at(-1)?.status).toBe("error");
    const calls = get.mock.calls.length;
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(get).toHaveBeenCalledTimes(calls);
  });

  it("the conversation read with the page needs no second request", async () => {
    get.mockReturnValue(new Promise(() => {}));
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    act(() => hook.result.current.receive(talk("a")));
    expect(hook.result.current.conversation?.messages).toHaveLength(2);
  });
});

describe("stop", () => {
  it("shows the stopped answer at once and ignores the rest of the text", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy");
    await write(hook, "Pytanie");
    await stream.send(started("c1"), { t: "delta", text: "Poł" });
    await act(async () => hook.result.current.stop());
    expect(stopAnswer).toHaveBeenCalledExactlyOnceWith("a1");
    await stream.send({ t: "delta", text: "owa" }, { t: "error", code: "stopped", refunded: false });
    const last = hook.result.current.conversation!.messages[1];
    expect(last).toMatchObject({ status: "stopped", text: "" });
    expect(answerProblem(last)).toBe("Odpowiedź zatrzymana.");
    expect(hook.result.current.running).toBeNull();
    expect(hook.result.current.usage.question).toBe(5);
  });

  it("pressed before the start waits for the message id", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy");
    await write(hook, "Pytanie");
    await act(async () => hook.result.current.stop());
    expect(stopAnswer).not.toHaveBeenCalled();
    await stream.send(started("c1"));
    expect(stopAnswer).toHaveBeenCalledExactlyOnceWith("a1");
    expect(hook.result.current.conversation?.messages[1].status).toBe("stopped");
  });

  it("too late: the finished answer stays", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy");
    await write(hook, "Pytanie");
    await stream.send(started("c1"));
    stopAnswer.mockResolvedValue({ ok: false, message: "Ta odpowiedź jest już zakończona." });
    get.mockResolvedValue(saved(talk("c1", [message("q1", "user", "Pytanie"), message("a1", "assistant", "Gotowa")])));
    await act(async () => hook.result.current.stop());
    expect(texts(hook.result.current)?.at(-1)).toEqual(["assistant", "done", "Gotowa"]);
  });
});

describe("a late stop while polling", () => {
  it("loads again after the dropped poll", async () => {
    vi.useFakeTimers();
    const waiting = talk("a", [message("q", "user", "Pytanie"), message("a1", "assistant", "", { status: "pending" })]);
    const ready = talk("a", [message("q", "user", "Pytanie"), message("a1", "assistant", "Gotowa")]);
    get.mockImplementation(async () => saved(waiting));
    window.history.replaceState(null, "", "/rozmowy/a");
    const entries = [entry("a")];
    const hook = renderHook(() => useAssistantChat({ conversations: entries, usage: USAGE, today: "2026-12-19" }));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    let reply!: (r: Response) => void;
    get.mockReturnValueOnce(new Promise((resolve) => (reply = resolve)));
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    stopAnswer.mockResolvedValue({ ok: false, message: "Ta odpowiedź jest już zakończona." });
    await act(async () => hook.result.current.stop());
    get.mockImplementation(async () => saved(ready));
    await act(async () => reply(saved(ready)));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(texts(hook.result.current)?.at(-1)).toEqual(["assistant", "done", "Gotowa"]);
  });
});

describe("a failed answer", () => {
  it.each([
    ["provider", true, 4, "Nie udało się połączyć z modelem. Twoja wiadomość została, a pytanie nie odjęło się od limitu pytań."],
    ["provider", false, 5, "Nie udało się połączyć z modelem. Twoja wiadomość została. Pytanie policzyło się do limitu."],
    ["source", true, 4, "Nie udało się wczytać danych. Twoja wiadomość została, a pytanie nie odjęło się od limitu pytań."],
  ] as const)("%s, refunded %s", async (code, refunded, used, text) => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy");
    await write(hook, "Pytanie");
    await stream.send(started("c1"), { t: "delta", text: "Poł" }, { t: "error", code, refunded, usd: 0.1 });
    // Paid for, also when the question is given back
    expect(hook.result.current.usage.spent).toBeCloseTo(0.1);
    const last = hook.result.current.conversation!.messages[1];
    expect(last).toMatchObject({ status: "error", text: "" });
    expect(answerProblem(last)).toBe(text);
    expect(hook.result.current.usage.question).toBe(used);
    expect(hook.result.current.running).toBeNull();
    expect(hook.result.current.entries[0].isNew).toBe(false);
  });

  it("after a reload says only what is known", () => {
    expect(answerProblem(message("a", "assistant", "", { status: "error" }))).toBe("Nie udało się dokończyć odpowiedzi. Twoja wiadomość została.");
    expect(answerProblem(message("a", "assistant", "Tekst"))).toBeNull();
  });
});

describe("fresh data from the server", () => {
  it("replaces the list and the counter, and the open conversation is not new", async () => {
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    hook.rerender({ conversations: [entry("b", { isNew: true }), entry("a", { isNew: true })], usage: { ...USAGE, question: 9 } });
    expect(hook.result.current.entries.map((e) => [e.id, e.isNew])).toEqual([["b", true], ["a", false]]);
    expect(hook.result.current.usage.question).toBe(9);
  });
});

describe("a made plan", () => {
  it("is asked for in a new conversation, and what was typed stays in the old one", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    act(() => hook.result.current.setDraft("Niedokończone"));
    act(() => hook.result.current.startPlan("Ułóż mi następny tydzień", ["calendar", "projects"]));
    hook.rerender({ conversations: [], usage: USAGE });
    expect(post).toHaveBeenCalledExactlyOnceWith({ kind: "new", text: "Ułóż mi następny tydzień", sources: ["calendar", "projects"] });
    expect(window.location.pathname).toBe("/rozmowy");
    expect(texts(hook.result.current)).toEqual([["user", "done", "Ułóż mi następny tydzień"], ["assistant", "pending", ""]]);
    expect(hook.result.current.draft.text).toBe("");

    await stream.send(started("c1"));
    expect(window.location.pathname).toBe("/rozmowy/c1");
    act(() => hook.result.current.open("a"));
    expect(hook.result.current.draft.text).toBe("Niedokończone");
  });

  it("leaves a text typed in the new conversation in the field", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy");
    act(() => hook.result.current.setDraft("Później"));
    act(() => hook.result.current.startPlan("Ułóż mi następny tydzień", []));
    expect(hook.result.current.draft.text).toBe("Później");
    await stream.send(started("c1"));
    expect(hook.result.current.draft.text).toBe("Później");
  });

  it("does nothing while another answer is running", async () => {
    post.mockResolvedValue(fakeStream().response);
    const hook = await chatOn("/rozmowy/a", [entry("a")]);
    await write(hook, "Pytanie");
    act(() => hook.result.current.startPlan("Ułóż mi następny tydzień", ["calendar"]));
    expect(post).toHaveBeenCalledTimes(1);
    expect(hook.result.current.openId).toBe("a");
  });

  it("is counted when the answer says so", async () => {
    const stream = fakeStream();
    post.mockResolvedValue(stream.response);
    const hook = await chatOn("/rozmowy");
    await write(hook, "Ułóż mi tydzień");
    await stream.send(started("c1"), { t: "done", message: message("a1", "assistant", "Gotowe."), planned: true });
    expect(hook.result.current.usage.plan).toBe(1);
    post.mockResolvedValue(fakeStream().response);
    await write(hook, "Zostaw wolny piątek");
    expect(hook.result.current.usage.plan).toBe(1);
  });
});
