import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  openConversation: vi.fn(async () => ({ ok: true })),
  stopAnswer: vi.fn(),
  saveConsent: vi.fn(),
  rateAnswer: vi.fn(async () => ({ ok: true })),
  setConversationSources: vi.fn(async () => ({ ok: true })),
  deleteConversation: vi.fn(async () => ({ ok: true })),
}));
vi.mock("./actions", () => actions);
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (listener: () => void) => {
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  };
  return { usePathname: () => useSyncExternalStore(subscribe, () => window.location.pathname), useRouter: () => ({ refresh: vi.fn() }) };
});
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));

import type { Access } from "./access";
import { ChatScreen, LoadedConversation } from "./chat-screen";
import type { ChatData } from "./load-chat";
import type { AnswerDetails, AssistantUsage, Message } from "./load-conversations";

const access: Access = { enabled: true, hasSettings: true, plan: "free", consentedAt: "2026-12-01T00:00:00Z", consentVersion: 1, readModules: [], accountModules: ["projekty"], sources: ["calendar", "projects", "sleep"], changeModules: [] };
const usage: AssistantUsage = { question: 16, deep: 12, plan: 0, resetsOn: "2026-12-01" };
const message = (id: string, role: Message["role"], text: string, rest: Partial<Message> = {}): Message => ({
  id, role, text, status: "done", deep: false, sources: [], details: null, rating: null, createdAt: "2026-11-17T15:20:00Z", ...rest,
});
const details = (rest: Partial<AnswerDetails> = {}): AnswerDetails => ({ citations: {}, counts: [], suggestions: [], unverified: [], ...rest });
const TALK = [message("q1", "user", "Pierwsze"), message("a1", "assistant", "Raz"), message("q2", "user", "Drugie"), message("a2", "assistant", "Dwa", { details: details() })];

const post = vi.fn<(body: unknown) => Promise<Response>>();
// The clipboard stub of user-event is the one that the copy button uses
let user: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  vi.clearAllMocks();
  user = userEvent.setup();
  post.mockReturnValue(new Promise(() => {}));
  vi.stubGlobal("fetch", (_: string, init?: RequestInit) => (init?.method === "POST" ? post(JSON.parse(init.body as string)) : new Promise(() => {})));
});

function open(messages: Message[] | null, rest: Partial<ChatData> = {}) {
  window.history.replaceState(null, "", messages ? "/rozmowy/a" : "/rozmowy");
  const data: ChatData = {
    access,
    usage,
    conversations: messages ? [{ id: "a", title: "Drony", sources: ["sleep"], lastMessageAt: "2026-11-17T15:24:00Z", preview: "", isNew: false }] : [],
    clock: { timezone: "Europe/Warsaw", today: "2026-11-17", weekStart: "mon", clock: "24" },
    ...rest,
  };
  return render(<ChatScreen data={data}>{messages && <LoadedConversation conversation={{ id: "a", title: "Drony", sources: ["sleep"], messages, changes: [] }} />}</ChatScreen>);
}
const field = () => screen.getByRole("textbox", { name: "Wiadomość" });

describe("answers", () => {
  it("shows citations with their facts to the keyboard and never renders HTML", async () => {
    const citations = { K1: { source: "Sen", text: "14 nocy" }, K2: { source: "Sen", text: "średnio 7:05" } };
    open([message("q", "user", "<i>Jak?</i>"), message("a", "assistant", "Spałeś <img src=x onerror=alert(1)> dobrze. [[K1]] [[K2]] [[K9]]", { details: details({ citations, unverified: ["7:35"] }) })]);
    const thread = screen.getByRole("region", { name: "Wiadomości" });
    expect(thread).toHaveTextContent("<i>Jak?</i>");
    expect(thread).toHaveTextContent("Spałeś <img src=x onerror=alert(1)> dobrze.");
    expect(thread.querySelector("img, i:not([aria-hidden])")).toBeNull();
    expect(thread).not.toHaveTextContent("[[");
    expect(thread).toHaveTextContent("Tej liczby nie ma w Twoich danych: 7:35.");
    const badge = within(thread).getByRole("button", { name: "Sen" });
    act(() => badge.focus());
    await waitFor(() => expect(screen.getByRole("tooltip")).toHaveTextContent("Sen14 nocyśrednio 7:05"));
  });

  it("tells and unfolds what was used", async () => {
    open([message("q", "user", "Jak?"), message("a", "assistant", "Tak", { deep: true, details: details({ period: "18.10–16.11", counts: [["sleep", "30 nocy"], ["calendar", "96 bloków"]] }) })]);
    expect(screen.getByText("Głęboka analiza · 18.10–16.11 · 2 źródła")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Użyto 2 źródeł danych" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("96 bloków")).toBeInTheDocument();
  });

  it("copies without markers, rates, and repeats only the last answer", async () => {
    open([...TALK.slice(0, 3), message("a2", "assistant", "Dwa [[K1]].", { details: details() })], { access: { ...access, sources: ["calendar", "sleep"] } });
    expect(screen.getAllByRole("button", { name: "Odpowiedz jeszcze raz" })).toHaveLength(1);
    await user.click(screen.getAllByRole("button", { name: "Kopiuj" }).at(-1)!);
    expect(await navigator.clipboard.readText()).toBe("Dwa.");
    const good = screen.getAllByRole("button", { name: "Dobra odpowiedź" }).at(-1)!;
    await user.click(good);
    expect(actions.rateAnswer).toHaveBeenLastCalledWith("a2", "up");
    expect(good).toHaveAttribute("aria-pressed", "true");
    await user.click(good);
    expect(actions.rateAnswer).toHaveBeenLastCalledWith("a2", null);
    await user.click(screen.getByRole("button", { name: "Odpowiedz jeszcze raz" }));
    expect(post).toHaveBeenCalledWith({ kind: "again", conversationId: "a", sources: ["sleep"], deep: false, lastMessageId: "a2" });
    expect(field()).toHaveFocus();
    expect(screen.getByText("Czytam Sen…")).toBeInTheDocument();
  });
});

it("names only sources that may be read now while it is reading", async () => {
  open([message("q", "user", "Jak?"), message("a", "assistant", "", { status: "error" })], { access: { ...access, sources: [] } });
  await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
  expect(screen.getByText("Czytam rozmowę…")).toBeInTheDocument();
  expect(field()).toHaveFocus();
});

describe("the field", () => {
  it("edits a question, warns about later ones, and Esc leaves the edit", async () => {
    open(TALK);
    await user.click(screen.getAllByRole("button", { name: "Edytuj" })[0]);
    expect(field()).toHaveValue("Pierwsze");
    expect(field()).toHaveFocus();
    expect(screen.getByText(/także późniejsze wiadomości/)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(field()).toHaveValue("");
    expect(screen.queryByText(/Edytujesz/)).toBeNull();

    await user.click(screen.getAllByRole("button", { name: "Edytuj" })[1]);
    expect(screen.getByText("Edytujesz wiadomość. Odpowiedź powstanie od nowa.")).toBeInTheDocument();
    await user.type(field(), "!{Enter}");
    expect(post).toHaveBeenCalledWith({ kind: "edit", conversationId: "a", messageId: "q2", text: "Drugie!", sources: ["sleep"], deep: false, lastMessageId: "a2" });
  });

  it("the @ list works with the keyboard; sources without a consent lead to the settings", async () => {
    open(TALK);
    await user.type(field(), "Jak @");
    expect(field()).toHaveValue("Jak ");
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitemcheckbox", { name: /^Sen/ })).toBeChecked();
    // Money is not on this account at all; sport is, but without a consent
    expect(within(menu).queryByRole("menuitemcheckbox", { name: /Pieniądze/ })).toBeNull();
    expect(within(menu).getByRole("menuitem", { name: /Sport.*Włącz w Ustawieniach/ })).toHaveAttribute("href", "/ustawienia/asystent");
    await user.keyboard("{Home}{ArrowDown}{Enter}");
    expect(actions.setConversationSources).toHaveBeenCalledWith("a", ["sleep", "projects"]);
    await waitFor(() => expect(field()).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Usuń z rozmowy: Sen · 14 nocy" }));
    expect(actions.setConversationSources).toHaveBeenLastCalledWith("a", ["projects"]);

    await user.click(screen.getByRole("button", { name: "Dane" }));
    await screen.findByRole("menu");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(field()).toHaveFocus();
  });

  it("the sources cannot be changed between the first question and its start, nor before the conversation is loaded", async () => {
    open(null);
    await user.type(field(), "@");
    await user.click(await screen.findByRole("menuitemcheckbox", { name: /^Sen/ }));
    await user.type(field(), "Pytanie{Enter}");
    expect(screen.getByRole("button", { name: "Dane" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Usuń z rozmowy/ })).toBeDisabled();
    await user.type(field(), "@");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("says that the data is picked, until something is pinned", async () => {
    open(null);
    expect(screen.getByText("Dane: dobierane automatycznie")).toBeInTheDocument();
    await user.type(field(), "@");
    await user.click(await screen.findByRole("menuitemcheckbox", { name: /^Sen/ }));
    expect(screen.queryByText("Dane: dobierane automatycznie")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Usuń z rozmowy: Sen/ }));
    expect(screen.getByText("Dane: dobierane automatycznie")).toBeInTheDocument();
  });

  it("an e-mail address does not open the list", async () => {
    open(null);
    await user.type(field(), "jan@dom.pl");
    expect(field()).toHaveValue("jan@dom.pl");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("suggests only questions about allowed data and sends them without pinning one", async () => {
    open(null);
    const group = screen.getByRole("group", { name: "Podpowiedzi" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["Jak minął mi tydzień?", "Co odkładam najczęściej?", "Czy śpię lepiej, kiedy biegam rano?"]);
    await user.click(within(group).getByRole("button", { name: "Jak minął mi tydzień?" }));
    expect(post).toHaveBeenCalledWith({ kind: "new", text: "Jak minął mi tydzień?", sources: [], deep: false });
    expect(screen.queryByRole("group", { name: "Podpowiedzi" })).toBeNull();
  });

  it("a rejected question comes back to the field", async () => {
    post.mockResolvedValue(new Response(JSON.stringify({ code: "busy" }), { status: 409 }));
    open(TALK);
    await user.type(field(), "Trzecie{Enter}");
    await waitFor(() => expect(field()).toHaveValue("Trzecie"));
    expect(screen.getByRole("region", { name: "Wiadomości" })).not.toHaveTextContent("Trzecie");
  });

  it("counts characters near the limit and does not send a longer text", async () => {
    open(TALK);
    await user.click(field());
    await user.paste("a".repeat(1800));
    expect(screen.getByText("1800 / 2000 znaków")).toBeInTheDocument();
    await user.paste("a".repeat(201));
    expect(screen.getByRole("button", { name: "Wyślij" })).toBeDisabled();
    await user.keyboard("{Enter}");
    expect(post).not.toHaveBeenCalled();
    expect(field()).toHaveValue("a".repeat(2001));
  });

  it("waits for the conversation to load before it can send", async () => {
    window.history.replaceState(null, "", "/rozmowy/a");
    render(<ChatScreen data={{ access, usage, conversations: [], clock: { timezone: "Europe/Warsaw", today: "2026-11-17", weekStart: "mon", clock: "24" } }}>{null}</ChatScreen>);
    await user.type(field(), "Pytanie @{Enter}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("button", { name: "Wyślij" })).toBeDisabled();
    expect(field()).toHaveValue("Pytanie @");
  });
});

describe("limits", () => {
  it("a used up limit turns the field off, and the conversation can still be read", () => {
    open(TALK, { usage: { ...usage, question: 30 } });
    expect(field()).toBeDisabled();
    expect(field()).toHaveAttribute("placeholder", "Kolejne pytania od wtorku 1.12");
    expect(screen.getByText("Limit pytań na ten miesiąc wykorzystany")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Porównaj plany" })).toHaveAttribute("href", "/ustawienia/plan");
    expect(screen.getByText("Dwa")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Odpowiedz jeszcze raz" })).toBeNull();
  });

  it("on Ultra a deep question has its own counter and turns itself off", async () => {
    open(null, { access: { ...access, plan: "ultra" } });
    const toggle = screen.getByRole("button", { name: "Głęboka analiza" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);
    expect(screen.getByRole("button", { name: "12 / 100 analiz" })).toBeInTheDocument();
    await user.type(field(), "Cały miesiąc?{Enter}");
    expect(post).toHaveBeenCalledWith({ kind: "new", text: "Cały miesiąc?", sources: [], deep: true });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Porównuję dane z całego miesiąca…")).toBeInTheDocument();
  });

  it("on other plans the button only explains and leads to the plans", async () => {
    open(null);
    await user.click(screen.getByRole("button", { name: /Głęboka analiza/ }));
    const dialog = await screen.findByRole("dialog", { name: "Głęboka analiza" });
    expect(within(dialog).getByRole("link", { name: "Porównaj plany" })).toHaveAttribute("href", "/ustawienia/plan");
    await user.click(within(dialog).getByRole("button", { name: "Nie teraz" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("deleting", () => {
  it("a dialog left open goes away with its conversation", async () => {
    open(TALK);
    await user.click(screen.getByRole("button", { name: "Usuń rozmowę" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("„Drony” zniknie");
    // The browser's Back
    window.history.replaceState(null, "", "/rozmowy");
    act(() => void window.dispatchEvent(new PopStateEvent("popstate")));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(actions.deleteConversation).not.toHaveBeenCalled();
    window.history.replaceState(null, "", "/rozmowy/a");
    act(() => void window.dispatchEvent(new PopStateEvent("popstate")));
    await screen.findByText("Dwa");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("moves the focus to the field, or to a new conversation when the field is off", async () => {
    open(TALK, { usage: { ...usage, question: 30 } });
    await user.click(screen.getByRole("button", { name: "Usuń rozmowę" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń rozmowę" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Nowa rozmowa" })).toHaveFocus());
  });

  it("asks first", async () => {
    open(TALK);
    await user.click(screen.getByRole("button", { name: "Usuń rozmowę" }));
    const dialog = screen.getByRole("alertdialog", { name: "Usunąć rozmowę na zawsze?" });
    await user.click(within(dialog).getByRole("button", { name: "Anuluj" }));
    expect(actions.deleteConversation).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Usuń rozmowę" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń rozmowę" }));
    expect(actions.deleteConversation).toHaveBeenCalledExactlyOnceWith("a");
    expect(screen.getByText("O czym chcesz pomyśleć?")).toBeInTheDocument();
    expect(screen.getByText("Tu pojawią się Twoje rozmowy.")).toBeInTheDocument();
  });
});
