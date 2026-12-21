import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const changes = vi.hoisted(() => ({ applyChange: vi.fn(), applyFill: vi.fn(), applyMenu: vi.fn(), chooseChange: vi.fn(), declineChange: vi.fn(), redoChange: vi.fn(), refreshChange: vi.fn(), undoChange: vi.fn() }));
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("./changes/change-actions", () => changes);
vi.mock("./actions", () => ({ openConversation: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname, useRouter: () => ({ refresh }) }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));

import type { ChangeView } from "./changes/change-store";
import type { ChangeCard, ChoiceCard } from "./changes/cards";
import type { FillCard } from "./changes/fill";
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

const usage = { question: 1, plan: 0, spent: 0, resetsOn: "2026-12-01" };
const get = vi.fn<() => Promise<Response>>();
const post = vi.fn<(body: object) => Promise<Response>>();
const details = (o: Partial<AnswerDetails> = {}): AnswerDetails => ({ citations: {}, counts: [], suggestions: [], unverified: [], ...o });
const message = (id: string, role: Message["role"], text: string, o: Partial<Message> = {}): Message => ({ id, role, text, status: "done", sources: [], details: role === "user" ? null : details(), rating: null, createdAt: NOW, ...o });

function talk(list: ChangeView[], text = "Jutro masz wolne.", before: Message[] = []): Conversation {
  const { id, card } = list[0];
  return { id: "a", title: "Bieg", sources: [], messages: [...before, message("q", "user", "Przesuń bieg"), message("a", "assistant", text, { details: details({ change: { id, card } }) })], changes: list, returns: [], memories: [] };
}
function screenOf(conversation: Conversation) {
  const access = { enabled: true, hasSettings: true, plan: "free", consentedAt: NOW, consentVersion: 7, readModules: [], accountModules: [], sources: [], changeModules: [], webSearch: false, addressForm: "neutral" as const, returnsOn: true, habitReviewOn: true, memoryOn: true, lastCardOn: null } as const;
  const data = { access: { ...access, readModules: [], accountModules: [], sources: [], changeModules: [], webSearch: false, addressForm: "neutral" as const }, usage, conversations: [], clock: { timezone: "Europe/Warsaw", today: "2026-11-17", weekStart: "mon", clock: "24" } as const, voiceOn: false };
  return <ChatScreen data={data}><LoadedConversation conversation={conversation} /></ChatScreen>;
}
function open(conversation: Conversation) {
  window.history.replaceState(null, "", "/rozmowy/a");
  return render(screenOf(conversation));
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

  it("a workout with a row for every exercise is still one change", () => {
    const rows: ChangeCard["rows"] = [["Klatka", "", "dziś, zrobiony"], ["Dipy", "", "4 × 8"]];
    open(talk([change({ card: { ...CARD, title: "Trening zapisany", rows, count: 1 }, state: "undone", canUndo: false })]));
    expect(card("Trening zapisany")).toHaveTextContent("Dipy4 × 8");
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

  it("keeps the answer of the agent, whose cards have no sentence of their own, also after undoing and when copied", async () => {
    const user = userEvent.setup();
    const answer = "Bieg jest jutro o 18:00. Sen trwał średnio 7 h.";
    changes.undoChange.mockResolvedValue({ ok: true, change: change({ text: "", state: "undone", canUndo: false }) });
    open(talk([change({ text: "" })], answer));
    expect(screen.getByText(answer)).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Kopiuj" }).at(-1)!);
    expect(await navigator.clipboard.readText()).toBe(answer);
    await user.click(button("Cofnij"));
    expect(card()).toHaveTextContent("cofnięte");
    expect(screen.getByText(answer)).toBeInTheDocument();
  });

  it("does not keep the reason why it first failed", () => {
    const reason = "Zmiany w tym module są wyłączone. Włączysz je w Ustawieniach. Nic się nie zmieniło.";
    const { unmount } = open(talk([change({ text: "", state: "open", appliedAt: null, canUndo: false })], reason));
    expect(screen.getByText(reason)).toBeInTheDocument();
    unmount();
    open(talk([change({ text: "" })], reason));
    expect(card()).toHaveTextContent("zrobione");
    expect(screen.queryByText(reason)).toBeNull();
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
    expect(card("Przesunąć bieg?")).toHaveTextContent("nic nie zmieniłem");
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

describe("a card of a deletion", () => {
  const DELETION: ChangeCard = { ...CARD, title: "Blok usunięty", openTitle: "Usunąć blok?", rows: [["Czytanie", "czw. 21:30", "w Koszu"]] };

  it("offers to keep or to move to the bin and waits for a choice", async () => {
    changes.declineChange.mockResolvedValue({ ok: true, change: proposal({ state: "declined", card: DELETION }) });
    open(talk([proposal({ card: DELETION })]));
    expect(card("Usunąć blok?")).toHaveTextContent("czekam na wybór");
    expect(screen.queryByRole("button", { name: "Zastosuj" })).toBeNull();
    expect(button("Przenieś do Kosza")).toBeEnabled();
    await click("Nie usuwaj");
    expect(button("Jednak usuń")).toBeEnabled();
  });

  it("an ordinary open card says that nothing has changed yet", () => {
    open(talk([proposal()]));
    expect(card("Przesunąć bieg?")).toHaveTextContent("nic jeszcze nie zmieniłem");
    expect(button("Nie teraz")).toBeEnabled();
    expect(button("Zastosuj")).toBeEnabled();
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

describe("the card to fill in", () => {
  beforeEach(() => void changes.applyFill.mockResolvedValue({ ok: false, message: "x", change: null }));
  const fill = (card: Partial<FillCard>, o: Partial<ChangeView> = {}) => proposal({ text: "", card: { type: "fill", gap: "due", modules: ["projects"], title: "Uzupełnij terminy", total: 2, rows: [], ...card }, ...o });
  const dates = (o: Partial<ChangeView> = {}) =>
    fill({ rows: [{ label: "Umowa", detail: "Fanaberia · bez terminu", min: "2026-11-17", suggested: { value: "2026-11-30", label: "termin projektu: pon. 30.11" } }, { label: "Makieta", detail: "Fanaberia · bez terminu", min: "2026-11-25" }] }, o);
  const saved = change({ kind: "proposal", isFilled: true, card: { ...CARD, title: "Terminy zapisane", openTitle: "Uzupełnij terminy", rows: [["Umowa", "bez terminu", "pon. 30.11"]] } });
  const picker = (name: string) => screen.getByRole("button", { name: new RegExp(`^Termin: ${name}`) });

  it("a hint is shown but not chosen; only what was picked is sent, once, and then it is the usual card", async () => {
    let reply!: (value: object) => void;
    changes.applyFill.mockReturnValue(new Promise((resolve) => (reply = resolve)));
    open(talk([dates()], "Kilka zadań nie ma terminu."));
    expect(card("Uzupełnij terminy")).toHaveTextContent("czekam na Ciebie");
    expect(button("Zapisz (0)")).toBeDisabled();
    await click("termin projektu: pon. 30.11, wybierz dla: Umowa");
    expect(picker("Umowa")).toHaveAccessibleName(/wybrany 30\.11\.2026/);
    const save = button("Zapisz (1)");
    act(() => {
      save.click();
      save.click();
    });
    expect(changes.applyFill).toHaveBeenCalledExactlyOnceWith("c1", [{ row: 0, value: "2026-11-30" }]);
    expect(picker("Makieta")).toBeDisabled();
    expect(card("Uzupełnij terminy")).not.toHaveTextContent("zapisane");
    await act(async () => reply({ ok: true, change: saved }));
    expect(card("Terminy zapisane")).toHaveFocus();
    expect(card("Terminy zapisane")).toHaveTextContent("zapisane");
    expect(button("Cofnij")).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Odpowiedz jeszcze raz" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edytuj" })).toBeNull();
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toContain("Terminy zapisane");
  });

  it("one date for all skips a row where it is too early, and a date can be cleared", async () => {
    open(talk([dates()]));
    await click("Ustaw wszystkie puste na jeden dzień");
    await click("20");
    expect(button("Zapisz (1)")).toBeEnabled();
    await click("Ustaw wszystkie puste na jeden dzień");
    await click("26");
    expect(button("Zapisz (2)")).toBeEnabled();
    // What was already chosen stays
    expect(picker("Umowa")).toHaveAccessibleName(/wybrany 20\.11\.2026/);
    await userEvent.click(picker("Umowa"));
    await click("Wyczyść");
    expect(button("Zapisz (1)")).toBeEnabled();
  });

  it("what was chosen stays after a failed save and after new data of the page", async () => {
    const message = "Nie udało się zapisać zmiany. Wszystko jest tak, jak było.";
    changes.applyFill.mockResolvedValue({ ok: false, message, change: dates({ state: "failed", note: message }) });
    const conversation = talk([dates()]);
    const { rerender } = open(conversation);
    await click("termin projektu: pon. 30.11, wybierz dla: Umowa");
    await click("Zapisz (1)");
    expect(within(card("Uzupełnij terminy")).getByRole("alert")).toHaveTextContent(message);
    expect(button("Zapisz (1)")).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Cofnij" })).toBeNull();
    rerender(screenOf(talk([dates({ state: "failed", note: message })])));
    expect(button("Zapisz (1)")).toBeEnabled();
  });

  it("putting it off hides the fields, and they can come back", async () => {
    changes.declineChange.mockResolvedValue({ ok: true, change: dates({ state: "declined" }) });
    open(talk([dates()]));
    await click("Nie teraz");
    expect(changes.declineChange).toHaveBeenCalledExactlyOnceWith("c1");
    expect(card("Uzupełnij terminy")).toHaveTextContent("nic nie zmieniłem");
    expect(screen.queryByRole("button", { name: /^Termin:/ })).toBeNull();
    await click("Jednak uzupełnij");
    expect(picker("Umowa")).toBeEnabled();
  });

  it("blocks take one of three decisions, a second click takes it back", async () => {
    open(talk([fill({ gap: "blocks", modules: ["calendar"], title: "Potwierdź bloki", rows: [{ label: "Nauka", date: "2026-11-16", detail: "8:00–9:00" }] })]));
    const group = screen.getByRole("radiogroup", { name: "Nauka, wczoraj, 8:00–9:00" });
    await userEvent.click(within(group).getByRole("radio", { name: "Niezrobione" }));
    expect(button("Zapisz (1)")).toBeEnabled();
    await userEvent.click(within(group).getByRole("radio", { name: "Niezrobione" }));
    expect(button("Zapisz (0)")).toBeDisabled();
    await userEvent.click(within(group).getByRole("radio", { name: "Częściowo" }));
    await click("Zapisz (1)");
    expect(changes.applyFill).toHaveBeenCalledWith("c1", [{ row: 0, value: "partial" }]);
  });

  it("habits are ticked with the keyboard", async () => {
    open(talk([fill({ gap: "habits", modules: ["habits"], title: "Odhacz nawyki", rows: [{ label: "Medytacja", date: "2026-11-17", detail: "" }, { label: "Medytacja", date: "2026-11-15", detail: "" }] })]));
    screen.getByRole("checkbox", { name: "Odhacz: Medytacja, dziś" }).focus();
    expect(screen.getByRole("checkbox", { name: "Odhacz: Medytacja, niedz. 15.11" })).not.toBeChecked();
    await userEvent.keyboard(" ");
    await click("Zapisz (1)");
    expect(changes.applyFill).toHaveBeenCalledWith("c1", [{ row: 0, value: true }]);
  });

  it("a night needs both hours, and half of one holds the save back", async () => {
    open(talk([fill({ gap: "nights", modules: ["habits"], title: "Uzupełnij sen", rows: [{ label: "Noc z niedzieli na poniedziałek", detail: "15/16.11" }, { label: "Noc z soboty na niedzielę", detail: "14/15.11" }] })]));
    const input = (name: RegExp) => screen.getByRole("textbox", { name });
    await userEvent.type(input(/Zaśnięcie: .*15\/16/), "23:30");
    await userEvent.type(input(/Pobudka: .*15\/16/), "7:00");
    expect(button("Zapisz (1)")).toBeEnabled();
    await userEvent.type(input(/Zaśnięcie: .*14\/15/), "1:0");
    expect(button("Zapisz (1)")).toBeDisabled();
    expect(card("Uzupełnij sen")).toHaveTextContent("Wpisz obie godziny");
    await userEvent.clear(input(/Zaśnięcie: .*14\/15/));
    await click("Zapisz (1)");
    expect(changes.applyFill).toHaveBeenCalledWith("c1", [{ row: 0, value: { sleptAt: "23:30", wokeAt: "07:00" } }]);
  });

  it("has no fields after 30 days, and its question can be asked again", () => {
    open(talk([dates({ isExpired: true })]));
    expect(within(card("Uzupełnij terminy")).queryByRole("button")).toBeNull();
    expect(button("Odpowiedz jeszcze raz")).toBeInTheDocument();
  });
});

describe("a meal plan", () => {
  const day = (date: string, kcal: number, other: string) => ({ date, training: null, need: 2000, fixed: [], variants: [{ kcal, dishes: [["Owsianka", 1.5], ["Makaron", 1]] as [string, number][] }, { kcal: 2040, dishes: [["Owsianka", 1.5], [other, 1.25]] as [string, number][] }] });
  const MENU = { card: { unchecked: [], uncounted: [], guessed: [], newProducts: [], days: [day("2026-11-23", 1900, "Zupa"), day("2026-11-24", 2000, "Tarta")] }, picks: null };
  const SAVED: ChangeCard = { type: "change", modules: ["food"], title: "Jadłospis dodany", openTitle: "Jadłospis 23–24.11", rows: [["Jadłospis 23–24.11", "", "2 dni"]], link: { href: "/odzywianie/plan", label: "Pokaż w Odżywianiu" } };
  const menu = (o: Partial<ChangeView> = {}) => proposal({ card: SAVED, menu: MENU, ...o });

  it("sends what was unticked and which dinner was chosen, and only with the button", async () => {
    open(talk([menu()]));
    const box = card("Jadłospis 23–24.11");
    expect(box).toHaveTextContent("szkic");
    expect(box).toHaveTextContent("1\u00a0900 / 2\u00a0000 kcal".replaceAll("\u00a0", " "));
    await click("Zamień kolację: pon. 23.11 · bez treningu");
    expect(box).toHaveTextContent("Owsianka ×1,5, Zupa ×1,25");
    await userEvent.click(screen.getByRole("checkbox", { name: "Pomiń: wt. 24.11 · bez treningu" }));
    expect(changes.applyMenu).not.toHaveBeenCalled();
    changes.applyMenu.mockResolvedValue({ ok: true, change: menu({ state: "applied", canUndo: true, appliedAt: NOW, menu: { ...MENU, picks: { off: [1], swaps: { "0": 1 } } } }) });
    await click("Dodaj wybrane (1)");
    expect(changes.applyMenu).toHaveBeenCalledExactlyOnceWith("c1", { off: [1], swaps: { "0": 1 } });
    expect(box).toHaveTextContent("dodane: 1 dzień");
    expect(screen.getByRole("link", { name: "Pokaż w Odżywianiu" })).toHaveAttribute("href", "/odzywianie/plan?tydzien=1");
    expect(screen.getByRole("checkbox", { name: /23\.11/ })).toBeDisabled();
    changes.undoChange.mockResolvedValue({ ok: true, change: menu({ state: "undone", appliedAt: NOW }) });
    await click("Cofnij wszystko");
    await click("Wróć do szkicu");
    expect(button("Dodaj wybrane (1)")).toBeEnabled();
  });

  it("an older plan is put aside when there is a newer one, and an unchecked exclusion is named", async () => {
    const older = message("a0", "assistant", "Starszy", { details: details({ change: { id: "c0", card: SAVED } }) });
    const newer = menu({ menu: { ...MENU, card: { ...MENU.card, unchecked: ["lukrecja"] } } });
    open({ ...talk([newer], "Nowszy", [older]), changes: [menu({ id: "c0", messageId: "a0" }), newer] });
    const [first, second] = screen.getAllByRole("group", { name: "Jadłospis 23–24.11" });
    expect(within(first).queryByRole("button", { name: /^Dodaj wybrane/ })).toBeNull();
    expect(within(first).getByRole("button", { name: "Wróć do szkicu" })).toBeEnabled();
    expect(within(second).getByRole("button", { name: "Dodaj wybrane (2)" })).toBeEnabled();
    expect(second).toHaveTextContent("obejrzyj skład: lukrecja");
  });

  it("cannot be saved without any day, and tells why a save was refused", async () => {
    open(talk([menu()]));
    for (const box of screen.getAllByRole("checkbox")) await userEvent.click(box);
    expect(button("Dodaj wybrane (0)")).toBeDisabled();
    await userEvent.click(screen.getAllByRole("checkbox")[0]);
    changes.applyMenu.mockResolvedValue({ ok: false, message: "Te posiłki są już w planie.", change: menu() });
    await click("Dodaj wybrane (1)");
    expect(screen.getByRole("alert")).toHaveTextContent("Te posiłki są już w planie.");
    expect(button("Dodaj wybrane (1)")).toBeEnabled();
  });
});

it.each(["open", "failed"] as const)("an older draft (%s) is put aside only by a newer one of the same kind", async (state) => {
  const slots = [{ date: "2026-11-23", startMin: 600, durationMin: 60 }];
  const week = (id: string, messageId: string, o: Partial<ChangeView> = {}) => proposal({ id, messageId, ...o, plan: { card: { kind: "week", days: ["2026-11-23"], fixed: [0], items: [{ name: "Kod", detail: "", slots }] }, picks: null } });
  const training = (id: string, messageId: string, sport: "run" | "gym") => proposal({ id, messageId, plan: { card: { kind: "training", sport, unit: "km", from: "2026-11-23", fixed: [0, 0, 0, 0], items: [{ name: "Bieg", detail: "", week: 1, load: 5, slots }] }, picks: null } });
  const list = [week("w1", "m1", { state }), training("t1", "m2", "run"), training("t2", "m3", "gym"), week("w2", "a")];
  const answers = ["m1", "m2", "m3"].map((id, i) => message(id, "assistant", "Szkic", { details: details({ change: { id: list[i].id, card: CARD } }) }));
  open({ ...talk([list[3]], "Nowszy", answers), changes: list });
  const [older, newer] = screen.getAllByRole("group", { name: "Tydzień 23.11" });
  expect(older).toHaveTextContent("niżej jest nowszy");
  expect(within(older).queryByRole("button", { name: /^Dodaj wybrane/ })).toBeNull();
  expect(within(newer).getByRole("button", { name: "Dodaj wybrane (1)" })).toBeEnabled();
  for (const name of ["Bieganie 23.11–20.12", "Siłownia 23.11–20.12"]) expect(within(card(name)).getByRole("button", { name: "Dodaj wybrane (1)" })).toBeEnabled();
  await userEvent.click(within(older).getByRole("button", { name: "Wróć do szkicu" }));
  expect(within(older).getByRole("button", { name: "Dodaj wybrane (1)" })).toBeEnabled();
  await userEvent.click(within(older).getByRole("button", { name: "Nie teraz" }));
  expect(older).toHaveTextContent("niżej jest nowszy");
});
