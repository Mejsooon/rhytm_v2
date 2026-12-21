import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ openConversation: vi.fn(), setReturn: vi.fn(), dropReturn: vi.fn(), waitForData: vi.fn(), forgetMemory: vi.fn() }));
const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("../actions", () => actions);
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));

import type { Access } from "../access";
import type { AnswerEvent } from "../answer-store";
import { ChatScreen, LoadedConversation } from "../chat-screen";
import type { AnswerDetails, Conversation, Message } from "../load-conversations";
import type { MemoryView } from "../memory/memory-store";
import type { StoredNotes } from "../simple/note-tools";
import { withStored } from "./note-saves";
import { returnDayOf } from "./return-dates";
import type { ReturnView } from "./return-store";

const NOW = "2026-11-17T15:20:00Z";
const OK = { ok: true };
const FAILED = { ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." };
const access: Access = { enabled: true, hasSettings: true, plan: "free", consentedAt: NOW, consentVersion: 6, readModules: [], accountModules: [], sources: [], changeModules: [], webSearch: false, addressForm: "neutral", returnsOn: true, habitReviewOn: true, memoryOn: true, lastCardOn: null };
const usage = { question: 1, plan: 0, spent: 0, resetsOn: "2026-12-01" };
const details = (rest: Partial<AnswerDetails> = {}): AnswerDetails => ({ citations: {}, counts: [], suggestions: [], unverified: [], ...rest });
const message = (id: string, role: Message["role"], text: string, rest: Partial<Message> = {}): Message => ({ id, role, text, status: "done", sources: [], details: role === "user" ? null : details(), rating: null, createdAt: NOW, ...rest });
const agreement = (rest: Partial<ReturnView> = {}): ReturnView => ({ id: "r1", conversationId: "a", messageId: "a1", kind: "agreement", text: "czwartek 8:00 na drony", dueOn: "2026-11-23", state: "waiting", createdAt: NOW, ...rest });
const memory = (id: string, text: string): MemoryView => ({ id, text, messageId: "a1", conversationId: "a", conversationTitle: "Drony", createdAt: NOW });
const need: AnswerDetails["need"] = { rows: [{ key: "nights", have: 3, need: 10 }, { key: "blocks", have: 6, need: 20 }], expectedOn: "2026-11-24" };

const get = vi.fn<() => Promise<Response>>();
const post = vi.fn<() => Promise<Response>>();
beforeEach(() => {
  vi.resetAllMocks();
  actions.openConversation.mockResolvedValue(OK);
  get.mockReturnValue(new Promise(() => {}));
  vi.stubGlobal("fetch", (_: string, init?: RequestInit) => (init?.method === "POST" ? post() : get()));
});

function open(rest: Partial<Conversation> = {}, accessRest: Partial<Access> = {}) {
  window.history.replaceState(null, "", "/rozmowy/a");
  const conversation: Conversation = { id: "a", title: "Drony", sources: [], messages: [message("q1", "user", "Zdążę?"), message("a1", "assistant", "Tak.")], changes: [], returns: [], memories: [], ...rest };
  const conversations = [{ id: "a", title: "Drony", sources: [], lastMessageAt: NOW, preview: "", isNew: false, returnsOn: returnDayOf(conversation.returns, "2026-11-17") }];
  render(
    <ChatScreen data={{ access: { ...access, ...accessRest }, usage, conversations, clock: { timezone: "Europe/Warsaw", today: "2026-11-17", weekStart: "mon", clock: "24" }, voiceOn: false }}>
      <LoadedConversation conversation={conversation} />
    </ChatScreen>,
  );
  return conversation;
}
const button = (name: string) => screen.getByRole("button", { name });
const thread = () => screen.getByRole("region", { name: "Wiadomości" });
const inList = (name: string) => within(screen.getByRole("complementary", { name: "Rozmowy" })).queryByRole("link", { name });

describe("the day of the return", () => {
  it("is set with the keyboard alone, at once, and the focus comes back to the flag", async () => {
    let reply!: (value: object) => void;
    actions.setReturn.mockReturnValue(new Promise((resolve) => (reply = resolve)));
    const user = userEvent.setup();
    open();
    act(() => button("Ustaw powrót").focus());
    await user.keyboard("{Enter}");
    expect(screen.getByRole("menu", { name: "Kiedy mam wrócić?" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Nie wracaj do tego" })).toBeNull();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(actions.setReturn).toHaveBeenCalledExactlyOnceWith("a", "2026-11-24");
    expect(button("Wrócę wt. 24.11")).toHaveFocus();
    expect(inList("Drony, 16:20, wrócę wt. 24.11")).toBeInTheDocument();
    await act(async () => reply(OK));
    expect(button("Wrócę wt. 24.11")).toBeInTheDocument();
  });

  it("changes, and the line of the agreement stays", async () => {
    actions.setReturn.mockResolvedValue(OK);
    open({ returns: [agreement()] });
    await userEvent.click(button("Wrócę pon. 23.11"));
    expect(screen.getByRole("menuitemradio", { name: "pon. 23.11 po weekendzie" })).toBeChecked();
    await userEvent.click(screen.getByRole("menuitemradio", { name: "wt. 1.12 za dwa tygodnie" }));
    expect(button("Wrócę wt. 1.12")).toBeInTheDocument();
    expect(within(thread()).getByRole("note")).toHaveTextContent("Ustalenie czwartek 8:00 na drony");
  });

  it("is dropped", async () => {
    actions.dropReturn.mockResolvedValue(OK);
    open({ returns: [agreement()] });
    await userEvent.click(button("Wrócę pon. 23.11"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Nie wracaj do tego" }));
    expect(actions.dropReturn).toHaveBeenCalledExactlyOnceWith("a");
    expect(button("Ustaw powrót")).toBeInTheDocument();
    expect(inList("Drony, 16:20")).toBeInTheDocument();
  });

  it.each([
    ["refused", () => Promise.resolve(FAILED)],
    ["offline", () => Promise.reject(new Error("offline"))],
  ])("comes back when the save fails: %s", async (_, reply) => {
    actions.dropReturn.mockImplementation(reply);
    actions.setReturn.mockImplementation(reply);
    open({ returns: [agreement()] });
    await userEvent.click(button("Wrócę pon. 23.11"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Nie wracaj do tego" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith(FAILED.message));
    await userEvent.click(button("Wrócę pon. 23.11"));
    await userEvent.click(screen.getByRole("menuitemradio", { name: /za tydzień/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
    expect(button("Wrócę pon. 23.11")).toBeInTheDocument();
    expect(inList("Drony, 16:20, wrócę pon. 23.11")).toBeInTheDocument();
  });

  it("is not shown with the returns switched off", () => {
    open({ returns: [agreement()] }, { returnsOn: false });
    expect(screen.queryByRole("button", { name: /Wrócę|Ustaw powrót/ })).toBeNull();
    expect(inList("Drony, 16:20")).toBeInTheDocument();
  });

  it("a prepared review has no line and no day, and its answer cannot be asked for again", () => {
    open({ messages: [message("a1", "assistant", "Przegląd.", { details: details({ self: true }) })], returns: [agreement({ kind: "review", state: "ready", dueOn: null })] });
    expect(button("Ustaw powrót")).toBeInTheDocument();
    expect(screen.queryByRole("note")).toBeNull();
    expect(button("Dobra odpowiedź")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Odpowiedz jeszcze raz" })).toBeNull();
  });
});

describe("what was remembered", () => {
  it("is forgotten one thing at a time", async () => {
    actions.forgetMemory.mockResolvedValue(OK);
    open({ memories: [memory("m1", "W środy rano rhytm"), memory("m2", "Ma psa")] });
    await userEvent.click(button("Zapomnij: Ma psa"));
    expect(actions.forgetMemory).toHaveBeenCalledExactlyOnceWith("m2");
    expect(thread()).toHaveTextContent("Zapomniane");
    expect(thread()).not.toHaveTextContent("Ma psa");
    expect(button("Zapomnij: W środy rano rhytm")).toBeInTheDocument();
  });

  it("a load that began before the click does not bring it back", async () => {
    actions.forgetMemory.mockResolvedValue(OK);
    const loaded = open({ memories: [memory("m1", "Ma psa")] });
    let reply!: (value: Response) => void;
    get.mockReturnValueOnce(new Promise((resolve) => (reply = resolve)));
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(get).toHaveBeenCalledOnce();
    await userEvent.click(button("Zapomnij: Ma psa"));
    await act(async () => reply(Response.json({ conversation: loaded, usage })));
    expect(thread()).toHaveTextContent("Zapomniane");
    expect(screen.queryByRole("button", { name: "Zapomnij: Ma psa" })).toBeNull();
  });

  it("without a reply reads the conversation again, because it may be deleted", async () => {
    actions.forgetMemory.mockRejectedValue(new Error("offline"));
    const loaded = open({ memories: [memory("m1", "Ma psa")] });
    get.mockResolvedValueOnce(Response.json({ conversation: { ...loaded, memories: [] }, usage }));
    await userEvent.click(button("Zapomnij: Ma psa"));
    await waitFor(() => expect(thread()).not.toHaveTextContent("Ma psa"));
    expect(toast.error).toHaveBeenCalledOnce();
  });

  it("comes back when forgetting fails, with the focus on its button", async () => {
    actions.forgetMemory.mockResolvedValue(FAILED);
    open({ memories: [memory("m1", "Ma psa")] });
    await userEvent.click(button("Zapomnij: Ma psa"));
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(FAILED.message);
    expect(button("Zapomnij: Ma psa")).toHaveFocus();
    expect(thread()).not.toHaveTextContent("Zapomniane");
  });
});

describe("the missing data", () => {
  const messages = (rest: Partial<NonNullable<AnswerDetails["need"]>> = {}) => [message("q1", "user", "Kiedy pracuje mi się najlepiej?"), message("a1", "assistant", "Jeszcze nie wiem.", { details: details({ need: { ...need, ...rest } }) })];
  const card = () => screen.getByRole("group", { name: "Czego mi brakuje" });

  it("shows how much there is, and waiting for it sets the flag", async () => {
    actions.waitForData.mockResolvedValue(OK);
    open({ messages: messages() });
    expect(within(card()).getByRole("progressbar", { name: "Noce" })).toHaveAttribute("aria-valuenow", "3");
    expect(card()).toHaveTextContent("W tym tempie uzbiera się do wt. 24.11.");
    await userEvent.click(button("Daj znać, gdy się uzbiera"));
    expect(actions.waitForData).toHaveBeenCalledExactlyOnceWith("a1");
    expect(button("Wrócę, gdy się uzbiera")).toBeInTheDocument();
    expect(inList("Drony, 16:20, wrócę, gdy się uzbiera")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Daj znać, gdy się uzbiera" })).toBeNull();
    expect(card()).toHaveFocus();
  });

  it("a failed save brings the button back", async () => {
    actions.waitForData.mockResolvedValue(FAILED);
    open({ messages: messages({ expectedOn: null }) });
    expect(card()).toHaveTextContent("W tym tempie jeszcze się nie uzbiera.");
    await userEvent.click(button("Daj znać, gdy się uzbiera"));
    expect(toast.error).toHaveBeenCalledOnce();
    expect(button("Daj znać, gdy się uzbiera")).toBeInTheDocument();
    expect(button("Ustaw powrót")).toBeInTheDocument();
  });

  it("cannot be waited for with the returns switched off, and a waiting one promises nothing", () => {
    open({ messages: messages(), returns: [agreement({ kind: "data", text: "", dueOn: null })] }, { returnsOn: false });
    expect(card()).not.toHaveTextContent("dam znać");
    expect(screen.queryByRole("button", { name: "Daj znać, gdy się uzbiera" })).toBeNull();
  });
});

it("an answer that a load has already brought adds nothing twice", () => {
  const done: StoredNotes = { droppedReturns: true, returns: [agreement({ id: "r2" })], memories: [memory("m1", "Ma psa")] };
  const notes = withStored({ returns: [agreement()], memories: [] }, done);
  expect(notes.returns.map((r) => [r.id, r.state])).toEqual([["r1", "dropped"], ["r2", "waiting"]]);
  expect(withStored(notes, done)).toEqual(notes);
});

describe("a new answer", () => {
  async function answer(kind: "new" | "again", done: Partial<Extract<AnswerEvent, { t: "done" }>>) {
    const [userMessageId, messageId] = kind === "new" ? ["q2", "a2"] : ["q1", "a2"];
    const events = [{ t: "start", conversationId: "a", title: "Drony", userMessageId, messageId, used: 2, max: 30 }, { t: "done", message: message(messageId, "assistant", "Dobrze."), ...done }];
    post.mockResolvedValue(new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""), { headers: { "content-type": "application/x-ndjson" } }));
    if (kind === "new") await userEvent.type(screen.getByRole("textbox", { name: "Wiadomość" }), "I co?{Enter}");
    else await userEvent.click(button("Odpowiedz jeszcze raz"));
    await within(thread()).findByText("Dobrze.");
  }

  it("brings a new agreement in place of the old one, and what it remembered and forgot", async () => {
    open({ returns: [agreement()], memories: [memory("m1", "Ma psa")] });
    await answer("new", { droppedReturns: true, returns: [agreement({ id: "r2", messageId: "a2", text: "bieg w piątek", dueOn: "2026-12-01" })], memories: [{ ...memory("m2", "Ma kota"), messageId: "a2" }], forgotten: ["m1"] });
    expect(button("Wrócę wt. 1.12")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Drony, .*, wrócę wt\. 1\.12$/ })).toBeInTheDocument();
    expect(screen.getAllByRole("note").at(-1)).toHaveTextContent("bieg w piątek");
    expect(button("Zapomnij: Ma kota")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Zapomnij: Ma psa" })).toBeNull();
  });

  it("without notes keeps the day", async () => {
    open({ returns: [agreement()] });
    await answer("new", {});
    expect(button("Wrócę pon. 23.11")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /, wrócę pon\. 23\.11$/ })).toBeInTheDocument();
  });

  it("a refusal takes the day away", async () => {
    open({ returns: [agreement()] });
    await answer("new", { droppedReturns: true });
    expect(button("Ustaw powrót")).toBeInTheDocument();
  });

  it("asked for again takes along the agreement of the old one", async () => {
    open({ returns: [agreement()] });
    await answer("again", {});
    expect(button("Ustaw powrót")).toBeInTheDocument();
    expect(screen.queryByRole("note")).toBeNull();
  });
});
