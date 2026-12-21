import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { saveConsent, saveAddressForm, openConversation, toast } = vi.hoisted(() => ({ saveConsent: vi.fn(), saveAddressForm: vi.fn(), openConversation: vi.fn(), toast: { error: vi.fn() } }));
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("./actions", () => ({ saveConsent, saveAddressForm, openConversation, stopAnswer: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname, useRouter: () => ({ refresh }) }));
const { startRecording } = vi.hoisted(() => ({ startRecording: vi.fn() }));
vi.mock("./voice/record", () => ({ startRecording }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));

import type { Access } from "./access";
import { ChatScreen, LoadedConversation } from "./chat-screen";
import type { ChatData } from "./load-chat";
import type { ConversationSummary } from "./load-conversations";
import { WEB_SEARCH } from "./sources";

const access: Access = { enabled: true, hasSettings: true, plan: "free", consentedAt: "2026-12-01T00:00:00Z", consentVersion: 7, readModules: [], accountModules: ["projekty", "pieniadze"], sources: [], changeModules: [], webSearch: false, addressForm: "neutral", returnsOn: true, habitReviewOn: true, memoryOn: true, lastCardOn: null };
const entry = (id: string, rest: Partial<ConversationSummary> = {}): ConversationSummary => ({ id, title: `Rozmowa ${id}`, sources: [], lastMessageAt: "2026-12-17T15:24:00Z", preview: "Tekst", isNew: false, ...rest });
const data = (rest: Partial<ChatData> = {}): ChatData => ({
  access,
  conversations: [],
  usage: { question: 0, plan: 0, spent: 0, resetsOn: "2027-01-01" },
  clock: { timezone: "Europe/Warsaw", today: "2026-12-17", weekStart: "mon", clock: "24" },
  voiceOn: false,
  ...rest,
});
const post = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/rozmowy");
  openConversation.mockResolvedValue({ ok: true });
  post.mockReturnValue(new Promise(() => {}));
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return post(JSON.parse(init.body as string));
    return Promise.resolve(new Response(JSON.stringify({ conversation: { id: url.split("/").at(-1), title: "Rozmowa a", sources: [], changes: [], returns: [], memories: [], messages: [] }, usage: data().usage })));
  });
});

describe("first run", () => {
  const first = data({ access: { ...access, consentedAt: null, consentVersion: null } });
  const readSwitches = () => screen.getAllByRole("switch", { name: /^Może czytać/ });

  it("offers only modules of the account, nothing chosen, and saves exactly the chosen ones", async () => {
    const user = userEvent.setup();
    saveConsent.mockResolvedValue({ ok: true });
    const { rerender } = render(<ChatScreen data={first}>{null}</ChatScreen>);
    const switches = readSwitches();
    expect(switches.map((s) => s.getAttribute("aria-label"))).toEqual(["Kalendarz i Dziś", "Projekty", "Sport", "Nawyki i sen", "Pieniądze"].map((name) => `Może czytać: ${name}`));
    for (const s of switches) expect(s).not.toBeChecked();
    expect(screen.queryByRole("textbox", { name: "Wiadomość" })).toBeNull();

    await user.click(screen.getByRole("switch", { name: /Pieniądze/ }));
    await user.click(screen.getByRole("switch", { name: /Nawyki/ }));
    expect(screen.getByText("Co może czytać · 2 z 5")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Zacznij" }));
    expect(saveConsent).toHaveBeenCalledExactlyOnceWith(["habits", "money"], null, 7, false, false);

    // The action refreshes the layout; nothing is pinned, the server picks
    rerender(<ChatScreen data={data({ access: { ...access, readModules: ["habits", "money"], sources: ["sleep", "habits", "money"] } })}>{null}</ChatScreen>);
    await user.type(screen.getByRole("textbox", { name: "Wiadomość" }), "Jak spałem?{Enter}");
    expect(post).toHaveBeenCalledWith({ kind: "new", text: "Jak spałem?", sources: [] });
  });

  it("all at once, back to none, and a start without data", async () => {
    const user = userEvent.setup();
    saveConsent.mockResolvedValue({ ok: true });
    render(<ChatScreen data={first}>{null}</ChatScreen>);
    await user.click(screen.getByRole("button", { name: "Zaznacz wszystkie" }));
    for (const s of readSwitches()) expect(s).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Odznacz wszystkie" }));
    await user.click(screen.getByRole("button", { name: "Zacznij bez danych" }));
    expect(saveConsent).toHaveBeenCalledExactlyOnceWith([], null, 7, false, false);
  });

  it("changes are off until asked for, and end with the last module that can be changed", async () => {
    const user = userEvent.setup();
    saveConsent.mockResolvedValue({ ok: true });
    render(<ChatScreen data={first}>{null}</ChatScreen>);
    const changes = screen.getByRole("switch", { name: "Zmieniaj plan na moją prośbę" });
    const calendar = screen.getByRole("switch", { name: /Kalendarz/ });
    expect(changes).toBeDisabled();
    await user.click(calendar);
    expect(changes).toBeEnabled();
    expect(changes).not.toBeChecked();
    await user.click(changes);
    await user.click(calendar);
    await user.click(calendar);
    expect(changes).not.toBeChecked();
    await user.click(changes);
    await user.click(screen.getByRole("switch", { name: /Pieniądze/ }));
    await user.click(screen.getByRole("button", { name: "Zacznij" }));
    expect(saveConsent).toHaveBeenCalledExactlyOnceWith(["calendar", "money"], null, 7, true, false);
  });

  it("the web is off until asked for, also without any module, and is saved with the consent", async () => {
    const user = userEvent.setup();
    saveConsent.mockResolvedValue({ ok: true });
    render(<ChatScreen data={first}>{null}</ChatScreen>);
    const web = screen.getByRole("switch", { name: "Szukaj w internecie" });
    expect(web).not.toBeChecked();
    expect(web).toHaveAccessibleDescription(WEB_SEARCH.description);
    await user.click(screen.getByRole("button", { name: "Zaznacz wszystkie" }));
    expect(web).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Odznacz wszystkie" }));
    await user.click(web);
    await user.click(screen.getByRole("button", { name: "Zacznij bez danych" }));
    expect(saveConsent).toHaveBeenCalledExactlyOnceWith([], null, 7, false, true);
  });

  it("the form of address is asked for too, neutral unless changed, and saved before the consent", async () => {
    const user = userEvent.setup();
    saveConsent.mockResolvedValue({ ok: true });
    saveAddressForm.mockResolvedValue({ ok: true });
    const { unmount } = render(<ChatScreen data={first}>{null}</ChatScreen>);
    expect(screen.getByRole("combobox", { name: "Jak się do Ciebie zwracać" })).toHaveTextContent("Bez form męskich i żeńskich");
    await user.click(screen.getByRole("button", { name: "Zacznij bez danych" }));
    expect(saveAddressForm).not.toHaveBeenCalled();
    unmount();
    // Chosen earlier in the settings
    render(<ChatScreen data={data({ access: { ...access, consentVersion: 1, addressForm: "m" } })}>{null}</ChatScreen>);
    const pick = screen.getByRole("combobox", { name: "Jak się do Ciebie zwracać" });
    expect(pick).toHaveTextContent("On: zrobiłeś");
    fireEvent.keyDown(pick, { key: "Enter" });
    fireEvent.keyDown(screen.getByRole("option", { name: "Ona: zrobiłaś" }), { key: "Enter" });
    await user.click(screen.getByRole("button", { name: "Zacznij bez danych" }));
    expect(saveAddressForm).toHaveBeenCalledExactlyOnceWith("f");
    expect(saveAddressForm.mock.invocationCallOrder[0]).toBeLessThan(saveConsent.mock.invocationCallOrder[1]);
  });

  it("a consent to the text before is asked for again: it says what is new, and nothing is chosen in advance", () => {
    render(<ChatScreen data={data({ access: { ...access, consentVersion: 1, readModules: ["calendar", "habits"] } })}>{null}</ChatScreen>);
    expect(screen.getByRole("heading", { name: "Zgoda ma nową treść" })).toBeInTheDocument();
    expect(screen.getByText(/szukanie w internecie, waga, przepisy i produkty w Odżywianiu oraz cele.*Rozmowy i zmiany w planie zostają/)).toBeInTheDocument();
    for (const s of screen.getAllByRole("switch")) expect(s).not.toBeChecked();
    expect(screen.queryByRole("textbox", { name: "Wiadomość" })).toBeNull();
  });

  it("declining leads to the today screen and saves nothing", async () => {
    const user = userEvent.setup();
    render(<ChatScreen data={first}>{null}</ChatScreen>);
    await user.click(screen.getAllByRole("switch")[0]);
    expect(screen.getByRole("link", { name: "Nie teraz" })).toHaveAttribute("href", "/dzis");
    expect(saveConsent).not.toHaveBeenCalled();
  });

  it("a failed save keeps the choices", async () => {
    const user = userEvent.setup();
    saveConsent.mockResolvedValue({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
    render(<ChatScreen data={first}>{null}</ChatScreen>);
    await user.click(screen.getAllByRole("switch")[0]);
    await user.click(screen.getByRole("button", { name: "Zacznij" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie."));
    expect(screen.getAllByRole("switch")[0]).toBeChecked();
    // Another window could have given the consent
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("an older consent has to be given again, and old conversations stay readable", () => {
    window.history.replaceState(null, "", "/rozmowy/a");
    render(
      <ChatScreen data={{ ...first, conversations: [entry("a")] }}>
        <LoadedConversation conversation={{ id: "a", title: "Rozmowa a", sources: [], changes: [], returns: [], memories: [], messages: [{ id: "q", role: "user", status: "done", text: "Dawne pytanie", sources: [], details: null, rating: null, createdAt: "2026-12-01T00:00:00Z" }] }} />
      </ChatScreen>,
    );
    expect(screen.getByText("Dawne pytanie")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Wiadomość" })).toBeNull();
  });
});

describe("a consent refused in an open conversation", () => {
  it("keeps the text, hides the retry and offers the form in place", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/rozmowy/a");
    const open = (
      <LoadedConversation
        conversation={{
          id: "a",
          title: "Rozmowa a",
          sources: [],
          changes: [],
          returns: [],
          memories: [],
          messages: [
            { id: "q", role: "user", status: "done", text: "Pytanie", sources: [], details: null, rating: null, createdAt: "2026-12-17T10:00:00Z" },
            { id: "e", role: "assistant", status: "error", text: "", sources: [], details: null, rating: null, createdAt: "2026-12-17T10:00:00Z" },
          ],
        }}
      />
    );
    post.mockResolvedValue(new Response(JSON.stringify({ code: "consent" }), { status: 403 }));
    const { rerender } = render(<ChatScreen data={data({ conversations: [entry("a")] })}>{open}</ChatScreen>);
    expect(screen.getByRole("button", { name: "Spróbuj ponownie" })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Wiadomość" }), "Moje pytanie{Enter}");

    const without = data({ conversations: [entry("a")], access: { ...access, consentedAt: null } });
    rerender(<ChatScreen data={without}>{open}</ChatScreen>);
    expect(screen.queryByRole("button", { name: "Spróbuj ponownie" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Wybierz" }));
    saveConsent.mockResolvedValue({ ok: true });
    await user.click(screen.getByRole("button", { name: "Zacznij bez danych" }));
    rerender(<ChatScreen data={data({ conversations: [entry("a")] })}>{open}</ChatScreen>);
    expect(window.location.pathname).toBe("/rozmowy/a");
    expect(screen.getByRole("textbox", { name: "Wiadomość" })).toHaveValue("Moje pytanie");
  });
});

it("a used up cost of the month turns the field off, with questions still left, and says when it comes back", () => {
  const { rerender } = render(<ChatScreen data={data({ usage: { ...data().usage, question: 4, spent: 2.99 } })}>{null}</ChatScreen>);
  expect(screen.getByRole("textbox", { name: "Wiadomość" })).toBeEnabled();
  rerender(<ChatScreen data={data({ conversations: [], usage: { ...data().usage, question: 4, spent: 3.01 } })}>{null}</ChatScreen>);
  expect(screen.getByRole("textbox", { name: "Wiadomość" })).toBeDisabled();
  expect(screen.getByText("Limit zużycia na ten miesiąc wykorzystany").parentElement).toHaveTextContent("Kolejne pytania od piątku 1.01.");
});

describe("the list", () => {
  it("names the time and a new answer, opens on click and marks the open one", async () => {
    const user = userEvent.setup();
    render(<ChatScreen data={data({ conversations: [entry("a", { isNew: true }), entry("b", { lastMessageAt: "2026-12-14T10:00:00Z" })] })}>{null}</ChatScreen>);
    const list = screen.getByRole("complementary", { name: "Rozmowy" });
    expect(within(list).getByRole("link", { name: "Rozmowa b, pon." })).not.toHaveAttribute("aria-current");
    await user.click(within(list).getByRole("link", { name: "Rozmowa a, 16:24, nowa odpowiedź" }));
    expect(window.location.pathname).toBe("/rozmowy/a");
    expect(within(list).getByRole("link", { name: "Rozmowa a, 16:24" })).toHaveAttribute("aria-current", "page");
    expect(openConversation).toHaveBeenCalledExactlyOnceWith("a");

    await user.click(screen.getByRole("button", { name: "Nowa rozmowa" }));
    expect(window.location.pathname).toBe("/rozmowy");
    expect(screen.getByRole("textbox", { name: "Wiadomość" })).toHaveFocus();
  });

  it("tells an empty list from a search without results", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ChatScreen data={data()}>{null}</ChatScreen>);
    expect(screen.getByText("Tu pojawią się Twoje rozmowy.")).toBeInTheDocument();
    unmount();
    render(<ChatScreen data={data({ conversations: [entry("a")] })}>{null}</ChatScreen>);
    await user.type(screen.getByRole("textbox", { name: "Szukaj w rozmowach" }), "sen");
    expect(screen.getByText("Brak rozmów z „sen”.")).toBeInTheDocument();
  });
});

describe("a voice message", () => {
  const field = () => screen.getByRole("textbox", { name: "Wiadomość" });
  const microphone = () => screen.getByRole("button", { name: "Nagraj głosówkę" });
  const recording = { level: () => 0, finish: vi.fn(), cancel: vi.fn() };
  beforeEach(() => {
    startRecording.mockResolvedValue(recording);
    recording.finish.mockResolvedValue(new Uint8Array([1]));
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ text: "Podciąganie cztery serie.", usd: 0.5 })));
  });

  it("has no microphone until the voice is on", () => {
    const { rerender } = render(<ChatScreen data={data()}>{null}</ChatScreen>);
    expect(screen.queryByRole("button", { name: "Nagraj głosówkę" })).toBeNull();
    rerender(<ChatScreen data={data({ voiceOn: true })}>{null}</ChatScreen>);
    expect(microphone()).toBeEnabled();
    rerender(<ChatScreen data={data({ voiceOn: true, usage: { ...data().usage, spent: 3.01 } })}>{null}</ChatScreen>);
    expect(microphone()).toBeDisabled();
  });

  it("joins what was typed, can be corrected before sending, and adds its cost", async () => {
    const user = userEvent.setup();
    render(<ChatScreen data={data({ voiceOn: true })}>{null}</ChatScreen>);
    await user.type(field(), "Wczoraj plecy.");
    await user.click(microphone());
    const done = await screen.findByRole("button", { name: "Gotowe" });
    expect(done).toHaveFocus();
    expect(screen.queryByRole("textbox", { name: "Wiadomość" })).toBeNull();
    await user.click(done);
    await waitFor(() => expect(field()).toHaveValue("Wczoraj plecy. Podciąganie cztery serie."));
    expect(field()).toHaveFocus();
    await user.hover(screen.getByRole("button", { name: /^0 \/ / }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("0,50 z 3 USD zużycia");
    expect(post).not.toHaveBeenCalled();
  });

  it("cancelled, keeps the typed text and gives the focus back to the microphone", async () => {
    const user = userEvent.setup();
    render(<ChatScreen data={data({ voiceOn: true })}>{null}</ChatScreen>);
    await user.type(field(), "Moje");
    await user.click(microphone());
    await screen.findByRole("button", { name: "Gotowe" });
    // Escape works also after a click beside the buttons
    await user.click(screen.getByText(/^Do 2 minut/));
    await user.keyboard("{Escape}");
    expect(recording.cancel).toHaveBeenCalled();
    expect(microphone()).toHaveFocus();
    expect(field()).toHaveValue("Moje");
  });

  it("cannot be crossed by a suggestion, which would start an answer", async () => {
    const user = userEvent.setup();
    render(<ChatScreen data={data({ voiceOn: true, access: { ...access, sources: ["calendar"] } })}>{null}</ChatScreen>);
    expect(screen.getByRole("group", { name: "Podpowiedzi" })).toBeInTheDocument();
    await user.click(microphone());
    await screen.findByRole("button", { name: "Gotowe" });
    expect(screen.queryByRole("group", { name: "Podpowiedzi" })).toBeNull();
  });

  describe("in an open conversation", () => {
    const question = { id: "q", role: "user" as const, status: "done" as const, text: "Dawne pytanie", sources: [], details: null, rating: null, createdAt: "2026-12-17T10:00:00Z" };
    const open = () => {
      window.history.replaceState(null, "", "/rozmowy/a");
      render(
        <ChatScreen data={data({ voiceOn: true, conversations: [entry("a")] })}>
          <LoadedConversation conversation={{ id: "a", title: "Rozmowa a", sources: [], changes: [], returns: [], memories: [], messages: [question, { ...question, id: "e", role: "assistant", text: "Odpowiedź" }] }} />
        </ChatScreen>,
      );
    };

    it("nothing beside it ends a recording: neither an answer nor an edit can start or be left", async () => {
      const user = userEvent.setup();
      open();
      const again = () => screen.queryByRole("button", { name: "Odpowiedz jeszcze raz" });
      const edit = () => screen.getByRole("button", { name: "Edytuj" });
      expect(again()).toBeInTheDocument();
      await user.click(microphone());
      await screen.findByRole("button", { name: "Gotowe" });
      expect(again()).toBeNull();
      expect(edit()).toBeDisabled();
      await user.keyboard("{Escape}");
      expect(again()).toBeInTheDocument();

      await user.click(edit());
      await user.click(microphone());
      const done = await screen.findByRole("button", { name: "Gotowe" });
      expect(screen.getAllByRole("button", { name: "Anuluj" })).toEqual([within(screen.getByRole("group", { name: "Nagrywanie" })).getByRole("button", { name: "Anuluj" })]);
      await user.click(done);
      await waitFor(() => expect(field()).toHaveValue("Dawne pytanie Podciąganie cztery serie."));
    });

    it("a used up limit turns the microphone off for good, and says why", async () => {
      const user = userEvent.setup();
      const text = "Limit głosówek na ten miesiąc wykorzystany. Dalej możesz pisać.";
      open();
      vi.stubGlobal("fetch", (url: string) => (url.endsWith("glosowka") ? Promise.resolve(Response.json({ code: "limit" }, { status: 429 })) : new Promise(() => {})));
      await user.click(microphone());
      await user.click(await screen.findByRole("button", { name: "Gotowe" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(text);
      expect(microphone()).toBeDisabled();
      expect(field()).toHaveFocus();
      await user.click(screen.getByRole("button", { name: "Nowa rozmowa" }));
      expect(microphone()).toBeDisabled();
      expect(microphone()).toHaveAccessibleDescription(text);
    });

    it("a sent question drops a recording that failed", async () => {
      const user = userEvent.setup();
      open();
      vi.stubGlobal("fetch", (url: string) => (url.endsWith("glosowka") ? Promise.reject(new TypeError("offline")) : new Promise(() => {})));
      await user.click(microphone());
      await user.click(await screen.findByRole("button", { name: "Gotowe" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zamienić nagrania na tekst.");
      await user.type(field(), "Napiszę sam{Enter}");
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });
});
