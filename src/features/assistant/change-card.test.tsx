import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const changes = vi.hoisted(() => ({ applyChange: vi.fn(), chooseChange: vi.fn(), declineChange: vi.fn(), redoChange: vi.fn(), refreshChange: vi.fn(), undoChange: vi.fn() }));
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("./changes/change-actions", () => changes);
vi.mock("./actions", () => ({ openConversation: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname, useRouter: () => ({ refresh }) }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));

import type { ChangeView } from "./changes/change-store";
import type { ChangeCard, ChoiceCard } from "./changes/decide";
import { ChatScreen, LoadedConversation } from "./chat-screen";
import type { AnswerDetails, Conversation, Message } from "./load-conversations";

const NOW = "2026-11-17T15:20:00Z";
const CARD: ChangeCard = { type: "change", modules: ["sport"], title: "Bieg przesunięty", openTitle: "Przesunąć bieg?", rows: [["Bieg regeneracyjny", "czw. 7:00", "jutro 7:30"]], link: { href: "/kalendarz", label: "Pokaż w Kalendarzu" } };
const CHOICE: ChoiceCard = {
  type: "choice", modules: ["calendar"], title: "Kiedy siłownia?",
  options: [{ label: "16:15, od razu po", note: null, text: "W piątek masz wolne.", card: CARD }, { label: "Zostaw 17:00", note: null, text: "Zostaje piątek 17:00.", card: null }],
};
const change = (o: Partial<ChangeView> = {}): ChangeView => ({ id: "c1", kind: "request", state: "applied", card: CARD, text: "Jutro masz wolne.", note: null, chosen: null, messageId: "a", createdAt: NOW, appliedAt: NOW, canUndo: true, isExpired: false, ...o });
const proposal = (o: Partial<ChangeView> = {}) => change({ kind: "proposal", state: "open", text: "Nic się jeszcze nie zmieniło.", appliedAt: null, canUndo: false, ...o });
const choice = (o: Partial<ChangeView> = {}) => proposal({ kind: "choice", card: CHOICE, ...o });

const usage = { question: 1, deep: 0, plan: 0, resetsOn: "2026-12-01" };
const get = vi.fn<() => Promise<Response>>();
const post = vi.fn<(body: object) => Promise<Response>>();
const details = (o: Partial<AnswerDetails> = {}): AnswerDetails => ({ citations: {}, counts: [], suggestions: [], unverified: [], ...o });
const message = (id: string, role: Message["role"], text: string, o: Partial<Message> = {}): Message => ({ id, role, text, status: "done", deep: false, sources: [], details: role === "user" ? null : details(), rating: null, createdAt: NOW, ...o });

function talk(list: ChangeView[], text = "Jutro masz wolne.", before: Message[] = []): Conversation {
  const { id, card } = list[0];
  return { id: "a", title: "Bieg", sources: [], messages: [...before, message("q", "user", "Przesuń bieg"), message("a", "assistant", text, { details: details({ change: { id, card } }) })], changes: list };
}
function open(conversation: Conversation) {
  window.history.replaceState(null, "", "/rozmowy/a");
  const access = { enabled: true, hasSettings: true, plan: "free", consentedAt: NOW, consentVersion: 1, readModules: [], accountModules: [], sources: [], changeModules: [] } as const;
  const data = { access: { ...access, readModules: [], accountModules: [], sources: [], changeModules: [] }, usage, conversations: [], clock: { timezone: "Europe/Warsaw", today: "2026-11-17", weekStart: "mon", clock: "24" } as const };
  return render(<ChatScreen data={data}><LoadedConversation conversation={conversation} /></ChatScreen>);
}
const card = (name = "Bieg przesunięty") => screen.getByRole("group", { name });
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => userEvent.click(button(name));

beforeEach(() => {
  vi.resetAllMocks();
  get.mockReturnValue(new Promise(() => {}));
  vi.stubGlobal("fetch", (_: string, init?: RequestInit) => (init?.method === "POST" ? post(JSON.parse(init.body as string)) : get()));
});

describe("a change that was carried out", () => {
  it("undoes once, keeps the focus on the card, tells the result and offers to bring it back", async () => {
    let reply!: (value: object) => void;
    changes.undoChange.mockReturnValue(new Promise((resolve) => (reply = resolve)));
    open(talk([change()]));
    expect(card()).toHaveTextContent("zrobione");
    expect(screen.getByRole("link", { name: "Pokaż w Kalendarzu" })).toHaveAttribute("href", "/kalendarz");
    const undo = button("Cofnij");
    act(() => {
      undo.click();
      undo.click();
    });
    expect(changes.undoChange).toHaveBeenCalledExactlyOnceWith("c1");
    expect(undo).toBeDisabled();
    expect(card()).toHaveFocus();
    expect(card()).not.toHaveTextContent("cofnięte");

    await act(async () => reply({ ok: true, change: change({ state: "undone", canUndo: false }) }));
    expect(card()).toHaveTextContent("cofnięte");
    expect(card()).toHaveFocus();
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toContain("Cofnięte");
    expect(screen.queryByRole("link", { name: "Pokaż w Kalendarzu" })).toBeNull();
    // The other screens still show the old plan
    expect(refresh).toHaveBeenCalled();

    changes.redoChange.mockResolvedValue({ ok: true, change: change() });
    await click("Przywróć zmianę");
    expect(card()).toHaveTextContent("zrobione");
  });

  it("asks in place when something was changed later, and goes on only after a second click", async () => {
    const message = "Po tej zmianie mogły dojść następne: „Bieg” ma inną godzinę.";
    changes.undoChange.mockResolvedValue({ ok: false, message, conflict: "„Bieg” ma inną godzinę", change: change() });
    open(talk([change()]));
    await click("Cofnij");
    expect(within(card()).getByRole("alert")).toHaveTextContent(message);
    await click("Zostaw");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(card()).toHaveFocus();
    expect(changes.undoChange).toHaveBeenCalledTimes(1);

    await click("Cofnij");
    changes.undoChange.mockResolvedValue({ ok: true, change: change({ state: "undone", canUndo: false }) });
    await click("Cofnij mimo to");
    expect(changes.undoChange).toHaveBeenLastCalledWith("c1", { force: true });
    expect(card()).toHaveTextContent("cofnięte");
  });

  it("says why it cannot be undone, and a lost reply is not taken for either result", async () => {
    changes.undoChange.mockResolvedValueOnce({ ok: false, message: "Nie da się cofnąć. Ten bieg jest już zrobiony.", change: change() });
    open(talk([change()]));
    await click("Cofnij");
    expect(within(card()).getByRole("alert")).toHaveTextContent("Ten bieg jest już zrobiony.");
    expect(screen.queryByRole("button", { name: "Cofnij mimo to" })).toBeNull();

    changes.undoChange.mockRejectedValueOnce(new TypeError("network"));
    get.mockResolvedValue(new Response(JSON.stringify({ conversation: talk([change({ state: "undone", canUndo: false })]), usage })));
    await click("Cofnij");
    // The database knows
    await waitFor(() => expect(card()).toHaveTextContent("cofnięte"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("has no button after 30 days", () => {
    open(talk([change({ canUndo: false, isExpired: true })]));
    expect(within(card()).queryByRole("button")).toBeNull();
  });

  it("cannot be asked for a second time", () => {
    open(talk([change()], "Jutro masz wolne.", [message("q0", "user", "Wcześniej"), message("a0", "assistant", "Tak")]));
    expect(screen.queryByRole("button", { name: "Edytuj" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Odpowiedz jeszcze raz" })).toBeNull();
  });
});

describe("a change that did not happen", () => {
  it("a failed one is never called done; with something left it can be undone", () => {
    open(talk([change({ state: "failed", note: "W planie zostało: „Bieg”." })]));
    expect(card("Przesunąć bieg?")).toHaveTextContent("nie udało się");
    expect(card("Przesunąć bieg?")).toHaveTextContent("W planie zostało: „Bieg”.");
    expect(screen.queryByText("zrobione")).toBeNull();
    expect(button("Cofnij")).toBeEnabled();
  });

  it("one that is being carried out elsewhere has no buttons and shows its end", async () => {
    vi.useFakeTimers();
    try {
      open(talk([change({ state: "applying", appliedAt: null, canUndo: false })]));
      expect(within(card("Przesunąć bieg?")).queryByRole("button")).toBeNull();
      changes.refreshChange.mockResolvedValue({ ok: true, change: change() });
      get.mockImplementation(async () => new Response(JSON.stringify({ conversation: talk([change()]), usage })));
      await act(() => vi.advanceTimersByTimeAsync(5100));
      expect(card()).toHaveTextContent("zrobione");
      await act(() => vi.advanceTimersByTimeAsync(20000));
      expect(changes.refreshChange).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a proposal", () => {
  it("is put aside and applied after all; the old sentence about nothing changed goes away", async () => {
    changes.declineChange.mockResolvedValue({ ok: true, change: proposal({ state: "declined" }) });
    changes.applyChange.mockResolvedValue({ ok: true, change: proposal({ state: "applied", appliedAt: NOW, canUndo: true }) });
    open(talk([proposal()], "Będzie spokojniej. Nic się jeszcze nie zmieniło."));
    await click("Nie teraz");
    expect(card("Przesunąć bieg?")).toHaveTextContent("nic się nie zmieniło");
    await click("Jednak zastosuj");
    expect(card()).toHaveTextContent("zastosowane");
    expect(screen.queryByText(/Nic się jeszcze nie zmieniło/)).toBeNull();
    expect(screen.getByText("Będzie spokojniej.")).toBeInTheDocument();
  });

  it("stays open with the reason when it could not be applied", async () => {
    const note = "W piątek o 7:30 masz już „Fryzjer”. Nic się nie zmieniło.";
    changes.applyChange.mockResolvedValue({ ok: false, message: note, change: proposal({ note }) });
    open(talk([proposal()], "Będzie spokojniej."));
    await click("Zastosuj");
    expect(screen.getAllByText(note)).toHaveLength(1);
    expect(button("Zastosuj")).toBeEnabled();
    expect(screen.queryByText("zastosowane")).toBeNull();
  });
});

describe("the sentence over a card after a later click", () => {
  it("a request that failed at first is told again when it is applied", async () => {
    changes.applyChange.mockResolvedValue({ ok: true, change: change() });
    open(talk([change({ state: "open", appliedAt: null, canUndo: false })], "Ten termin jest zajęty. Nic się nie zmieniło."));
    await click("Zastosuj");
    expect(card()).toHaveTextContent("zrobione");
    expect(screen.queryByText(/Nic się nie zmieniło/)).toBeNull();
    expect(screen.getByText("Jutro masz wolne.")).toBeInTheDocument();
  });

  it("drops what is no longer true also from the middle", () => {
    const text = "Przed usunięciem zawsze pytam. Nic się jeszcze nie zmieniło. Najpierw ta jedna zmiana, reszta czeka.";
    open(talk([choice({ state: "applied", chosen: 0, text }), change({ id: "c2" })], text));
    expect(screen.getByText("Przed usunięciem zawsze pytam. Najpierw ta jedna zmiana, reszta czeka.")).toBeInTheDocument();
  });
});

describe("a choice", () => {
  it("an option becomes the user's words with its own card, also after a reload", async () => {
    const answered = choice({ state: "applied", chosen: 0 });
    const made = change({ id: "c2", text: "W piątek masz wolne." });
    changes.chooseChange.mockResolvedValue({ ok: true, change: answered, made });
    const { unmount } = open(talk([choice()]));
    await click("16:15, od razu po");
    expect(changes.chooseChange).toHaveBeenCalledExactlyOnceWith("c1", 0);
    // Also said aloud: the sentence does not name the thing
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toContain("W piątek masz wolne. Bieg przesunięty, zrobione");
    const check = () => {
      expect(card("Kiedy siłownia?")).toHaveTextContent("wybrane");
      expect(within(card("Kiedy siłownia?")).queryByRole("button")).toBeNull();
      expect(screen.getByRole("region", { name: "Wiadomości" })).toHaveTextContent("16:15, od razu poW piątek masz wolne.");
      expect(within(card()).getByRole("button", { name: "Cofnij" })).toBeEnabled();
    };
    check();
    unmount();
    open(talk([answered, made]));
    check();
  });

  it("leaving things as they are makes no card", async () => {
    changes.chooseChange.mockResolvedValue({ ok: true, change: choice({ state: "declined", chosen: 1 }) });
    open(talk([choice()]));
    await click("Zostaw 17:00");
    expect(screen.getByRole("region", { name: "Wiadomości" })).toHaveTextContent("Zostaw 17:00Zostaje piątek 17:00.");
    expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["Kiedy siłownia?"]);
  });

  it("an option that came to nothing leaves the choice open and says why", async () => {
    const note = "Ten termin jest już zajęty.";
    changes.chooseChange.mockResolvedValue({ ok: false, message: note, change: choice({ note }) });
    open(talk([choice()]));
    await click("16:15, od razu po");
    expect(within(card("Kiedy siłownia?")).getByRole("alert")).toHaveTextContent(note);
    expect(card("Kiedy siłownia?")).toHaveTextContent("czekam na wybór");
    expect(button("16:15, od razu po")).toBeEnabled();
  });
});

it("a refused change leads to the settings", () => {
  const conversation = talk([change()]);
  conversation.changes = [];
  conversation.messages[1].details = details({ link: { href: "/ustawienia/asystent", label: "Otwórz Ustawienia" } });
  open(conversation);
  expect(screen.getByRole("link", { name: "Otwórz Ustawienia" })).toHaveAttribute("href", "/ustawienia/asystent");
});
