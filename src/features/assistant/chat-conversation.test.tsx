import { ReadableStream } from "node:stream/web";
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
import type { AnswerEvent } from "./write-answer";

const access: Access = { enabled: true, hasSettings: true, plan: "free", consentedAt: "2026-12-01T00:00:00Z", consentVersion: 4, readModules: [], accountModules: ["projekty"], sources: ["calendar", "projects", "sleep"], changeModules: [], webSearch: false, addressForm: "neutral" };
const usage: AssistantUsage = { question: 16, deep: 12, plan: 0, spent: 0, resetsOn: "2026-12-01" };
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

  it("a page from the web: a badge and one line under the answer, both safe links that the app wrote", async () => {
    const url = "https://www.who.int/sen?x=1&y=2#a";
    const citations = { E1: { source: "who.int", text: "Sen dorosłych", url, date: "2026-05-04" }, E2: { source: "evil", text: "Zła", url: "javascript:alert(1)", date: null }, E3: { source: "a.org", text: "Niewskazana", url: "https://a.org", date: null } };
    open([message("q", "user", "Ile spać?"), message("a", "assistant", "Od 7 godzin. [[E1]] Tak. [[E1]] Nie. [[E2]]", { details: details({ citations, unverified: ["5"] }) })]);
    const thread = screen.getByRole("region", { name: "Wiadomości" });
    const links = within(thread).getAllByRole("link");
    expect(links.map((a) => a.textContent)).toEqual(["who.int", "who.int", "Sen dorosłych"].map((name) => `${name} (otwiera się w nowej karcie)`));
    for (const a of links) {
      expect(a.getAttribute("href")).toBe(url);
      expect(a).toHaveAttribute("target", "_blank");
      expect(a.getAttribute("rel")!.split(" ").sort()).toEqual(["nofollow", "noopener", "noreferrer"]);
    }
    expect(within(thread).getByRole("region", { name: "Źródła" })).toHaveTextContent("Sen dorosłych (otwiera się w nowej karcie) · who.int · 4.05.2026");
    expect(thread).toHaveTextContent("Tej liczby nie ma w Twoich danych ani we wskazanym źródle: 5.");
    await user.click(screen.getAllByRole("button", { name: "Kopiuj" }).at(-1)!);
    expect(await navigator.clipboard.readText()).toBe(`Od 7 godzin. Tak. Nie.\n\nŹródła:\nSen dorosłych, ${url}`);
  });

  it("shows what was asked on the web also over a failed answer", async () => {
    open([message("q", "user", "Ile spać?"), message("a", "assistant", "", { status: "error", details: details({ steps: [{ text: "Szukam: „ile snu”", seconds: 1 }] }) })]);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Sprawdzono 1 rzecz/ }));
    expect(screen.getByText("Szukam: „ile snu”")).toBeInTheDocument();
  });

  it("pages that the text does not point to are named as only found", () => {
    open([message("q", "user", "Ile spać?"), message("a", "assistant", "Różnie.", { details: details({ pages: [{ url: "https://a.org/x", title: "Sen", date: null }] }) })]);
    const found = screen.getByRole("region", { name: "Znalezione strony" });
    expect(found).toHaveTextContent("Asystent nie wskazał, co pochodzi z której strony.");
    expect(within(found).getByRole("link", { name: /^Sen/ })).toHaveAttribute("href", "https://a.org/x");
  });

  it("tells and unfolds what was used", async () => {
    open([message("q", "user", "Jak?"), message("a", "assistant", "Tak", { deep: true, details: details({ period: "18.10–16.11", counts: [["sleep", "30 nocy"], ["calendar", "96 bloków"]] }) })]);
    expect(screen.getByText("Mocniejszy model · 18.10–16.11")).toBeInTheDocument();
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
    expect(screen.getByText("Przygotowuję odpowiedź")).toBeInTheDocument();
  });

  it("a failed answer is asked for again from its button", async () => {
    open([message("q", "user", "Jak?"), message("a", "assistant", "", { status: "error" })]);
    await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ kind: "again", lastMessageId: "a" }));
    expect(field()).toHaveFocus();
  });

  it("draws bold, lists and tables with their citations as elements, and copies them as plain text", async () => {
    const citations = { K1: { source: "Sen", text: "14 nocy" } };
    open([message("q", "user", "Jak?"), message("a", "assistant", "Plan na **dwa dni**:\n- <b>sen</b> [[K1]]\n\n| Dzień | kcal |\n|---|---|\n| Pon. | 2100 [[K1]] |", { details: details({ citations }) })]);
    const thread = screen.getByRole("region", { name: "Wiadomości" });
    expect(within(thread).getByText("dwa dni").tagName).toBe("B");
    expect(within(within(thread).getByRole("listitem")).getByRole("button", { name: "Sen" })).toBeInTheDocument();
    expect(within(thread).getByRole("listitem")).toHaveTextContent("<b>sen</b>");
    const row = within(within(thread).getByRole("table")).getByRole("row", { name: /Pon/ });
    expect(within(row).getByRole("button", { name: "Sen" })).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Kopiuj" }).at(-1)!);
    expect(await navigator.clipboard.readText()).toBe("Plan na dwa dni:\n- <b>sen</b>\n\nDzień | kcal\nPon. | 2100");
  });
});

describe("the steps of an answer", () => {
  const STEPS = [{ text: "Zastanawiam się, czego potrzebuję", seconds: 0.9 }, { text: "Sprawdzam Twój kalendarz", seconds: 0.4 }, { text: "Sprawdzam Twój sen", seconds: 0.3 }, { text: "Łączę to w całość", seconds: 4.6 }];
  async function askInStream() {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
    post.mockResolvedValue(new Response(body as BodyInit, { headers: { "content-type": "application/x-ndjson" } }));
    open(TALK);
    await user.type(field(), "Co jutro?{Enter}");
    return (...events: AnswerEvent[]) => act(async () => controller.enqueue(new TextEncoder().encode(events.map((e) => `${JSON.stringify(e)}\n`).join(""))));
  }
  const step = (id: string, text: string): AnswerEvent => ({ t: "step", id, text });
  const started: AnswerEvent = { t: "start", conversationId: "a", title: "Drony", userMessageId: "q3", messageId: "a3", used: 17, max: 30 };
  const lines = () => within(screen.getByRole("list", { name: "Co robi asystent" })).getAllByRole("listitem").map((li) => li.textContent);

  it("come one under another, are told to screen readers once, and fold when the text begins", async () => {
    const send = await askInStream();
    expect(lines()).toEqual(["Przygotowuję odpowiedź"]);
    const spoken = screen.getAllByRole("status")[0];
    await send(started, step("s1", STEPS[0].text));
    expect(lines()).toEqual([STEPS[0].text]);
    await send(step("s2", STEPS[1].text), step("s3", STEPS[2].text));
    expect(lines()).toEqual(STEPS.slice(0, 3).map((s) => s.text));
    expect(spoken).toHaveTextContent(/^Sprawdzam Twój kalendarz, Sprawdzam Twój sen$/);
    await send(step("s4", STEPS[3].text));
    // It takes long: the same line says what goes on now
    await send(step("s4", "Układam odpowiedź"));
    expect(lines().at(-1)).toBe("Układam odpowiedź");
    expect(lines()).toHaveLength(4);
    expect(spoken).toHaveTextContent(/^Układam odpowiedź$/);
    expect(screen.getByRole("button", { name: "Zatrzymaj odpowiedź" })).toBeEnabled();

    await send({ t: "delta", text: "Jutro " });
    expect(screen.queryByRole("list", { name: "Co robi asystent" })).toBeNull();
    expect(spoken).toBeEmptyDOMElement();
    expect(screen.getByRole("button", { name: "Sprawdzono 2 rzeczy" })).toHaveAttribute("aria-expanded", "false");
    // A tool used after the first words shows in the folded row
    await send(step("s5", "Liczę"));
    expect(screen.getByRole("button", { name: "Liczę" })).toBeInTheDocument();
    await send({ t: "done", message: message("a3", "assistant", "Jutro masz wolne.", { details: details({ steps: STEPS, counts: [["calendar", "23 bloki"]] }) }) });
    expect(screen.getByRole("button", { name: "Sprawdzono 2 rzeczy · 6 s" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Użyto/ })).toBeNull();
  });

  it("come back when the first words are taken back because a tool follows them", async () => {
    const send = await askInStream();
    await send(started, step("s1", STEPS[1].text), { t: "delta", text: "Zaraz sprawdzę." });
    expect(screen.queryByRole("list", { name: "Co robi asystent" })).toBeNull();
    await send({ t: "replace", text: "" }, step("s2", STEPS[3].text));
    expect(lines()).toEqual([STEPS[1].text, STEPS[3].text]);
    expect(screen.queryByText("Zaraz sprawdzę.")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Sprawdzono/ })).toBeNull();
    expect(screen.getAllByRole("status")[0]).toHaveTextContent(STEPS[3].text);
  });

  it("stay with a stored answer, in one row with the sources, and old answers have only the sources", async () => {
    open([message("q1", "user", "A"), message("a1", "assistant", "Raz", { details: details({ counts: [["sleep", "14 nocy"]] }) }), message("q2", "user", "B"), message("a2", "assistant", "Dwa", { details: details({ steps: STEPS, counts: [["calendar", "23 bloki"], ["sleep", "14 nocy"]] }) })]);
    expect(screen.getByRole("button", { name: "Użyto 1 źródła danych" })).toBeInTheDocument();
    const row = screen.getByRole("button", { name: "Sprawdzono 2 rzeczy · 6 s" });
    await user.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(within(screen.getByRole("list", { name: "Co było sprawdzane" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Zastanawiam się, czego potrzebuję0,9 s", "Sprawdzam Twój kalendarz0,4 s", "Sprawdzam Twój sen0,3 s", "Łączę to w całość4,6 s"]);
    expect(screen.getByText("Użyto 2 źródeł danych")).toBeInTheDocument();
    expect(screen.getByText("23 bloki")).toBeInTheDocument();
  });

  it("leave no words of work behind when the answer is stopped", async () => {
    const send = await askInStream();
    actions.stopAnswer.mockResolvedValue({ ok: true });
    await send(started, step("s1", STEPS[1].text));
    await user.click(screen.getByRole("button", { name: "Zatrzymaj odpowiedź" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Odpowiedź zatrzymana.");
    await send(step("s2", STEPS[3].text), { t: "delta", text: "Późno" });
    expect(screen.queryByText(STEPS[3].text)).toBeNull();
    expect(screen.getAllByRole("status")[0]).toBeEmptyDOMElement();
  });

  it("what was asked on the web stays after a stop and after the next question, with one button to try again", async () => {
    const send = await askInStream();
    actions.stopAnswer.mockResolvedValue({ ok: true });
    await send(started, step("s1", STEPS[1].text), step("s2", "Szukam: „ile snu”"));
    await user.click(screen.getByRole("button", { name: "Zatrzymaj odpowiedź" }));
    const row = () => screen.getByRole("button", { name: /^Sprawdzono 1 rzecz/ });
    await user.click(row());
    expect(screen.getByText("Szukam: „ile snu”")).toBeInTheDocument();
    await send({ t: "error", code: "stopped", refunded: false });
    expect(row()).toBeInTheDocument();
    post.mockReturnValue(new Promise(() => {}));
    await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(row()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Spróbuj ponownie" })).toBeNull();
  });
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

  it("the stronger model has its own counter next to the ordinary one and turns itself off", async () => {
    open(null, { access: { ...access, plan: "pro" }, usage: { ...usage, deep: 0 } });
    // Nothing used yet, so there is nothing to count
    expect(screen.getByRole("button", { name: "16 / 300" })).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Mocniejszy model" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);
    expect(screen.getByRole("button", { name: /^16 \/ 300, ?0 \/ 30 mocniejszych$/ })).toBeInTheDocument();
    await user.type(field(), "Cały miesiąc?{Enter}");
    expect(post).toHaveBeenCalledWith({ kind: "new", text: "Cały miesiąc?", sources: [], deep: true });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.getAllByText("Mocniejszy model")).toHaveLength(2);
  });

  it("with no stronger answers left the button is off and says why", () => {
    open(null, { access: { ...access, plan: "pro" }, usage: { ...usage, deep: 30 } });
    const toggle = screen.getByRole("button", { name: "Mocniejszy model" });
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute("title", "Mocniejsze odpowiedzi na ten miesiąc są wykorzystane. Kolejne od wtorku 1.12.");
    expect(screen.getByRole("button", { name: /^16 \/ 300, ?30 \/ 30 mocniejszych$/ })).toBeInTheDocument();
  });

  it("in Free the button only explains and leads to the plans", async () => {
    open(null);
    await user.click(screen.getByRole("button", { name: /Mocniejszy model/ }));
    const dialog = await screen.findByRole("dialog", { name: "Mocniejszy model" });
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
