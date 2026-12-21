import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ saveAddressForm: vi.fn(), saveConsent: vi.fn(), saveChangeModules: vi.fn(), saveWebSearch: vi.fn(), withdrawConsent: vi.fn(), deleteAllConversations: vi.fn(), saveTalkSwitch: vi.fn() }));
vi.mock("@/features/assistant/actions", () => actions);
vi.mock("sonner", () => ({ toast: vi.fn() }));
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }), usePathname: () => "/ustawienia/asystent" }));

import { AssistantTab } from "./assistant-tab";
import { SettingsTabs } from "./settings-tabs";

type Props = Parameters<typeof AssistantTab>[0];
const PROPS: Props = {
  plan: "free",
  usage: { question: 16, plan: 0, spent: 0, resetsOn: "2026-12-01" },
  offered: ["calendar", "sport", "habits", "money"],
  allowed: ["calendar", "money"],
  changes: ["calendar"],
  web: false,
  isOutdated: false,
  recent: [],
  clock: { timezone: "Europe/Warsaw", today: "2026-11-17", clock: "24" },
  addressForm: "neutral",
  talk: { habitReviewOn: true, returnsOn: true, memoryOn: true },
  memories: [],
  history: { count: 4, oldest: "2026-11-12" },
};
const NO_TALK = { habitReviewOn: false, returnsOn: false, memoryOn: false };
const tab = (rest: Partial<Props> = {}) => render(<AssistantTab {...PROPS} {...(rest.allowed === null && { talk: NO_TALK })} {...rest} />);
const toggle = (name: string) => screen.getByRole("switch", { name: `Może czytać: ${name}` });
const changeToggle = (name: string) => screen.getByRole("switch", { name: `Może zmieniać: ${name}` });
const click = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const saving = () => act(() => vi.advanceTimersByTimeAsync(600));
const dialog = () => screen.getByRole("alertdialog");

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  for (const action of Object.values(actions)) action.mockResolvedValue({ ok: true });
});
afterEach(() => vi.useRealTimers());

describe("what the assistant may read", () => {
  it("saves exactly the list that is on, in one save", async () => {
    tab();
    expect(screen.getByText("2 z 4 modułów")).toBeInTheDocument();
    fireEvent.click(toggle("Nawyki i sen"));
    fireEvent.click(toggle("Kalendarz i Dziś"));
    await saving();
    expect(actions.saveConsent).toHaveBeenCalledExactlyOnceWith(["habits", "money"], ["calendar", "money"], 6);
    // Everything off is still a consent, only without data
    fireEvent.click(toggle("Nawyki i sen"));
    fireEvent.click(toggle("Pieniądze"));
    await saving();
    expect(actions.saveConsent).toHaveBeenLastCalledWith([], ["habits", "money"], 6);
    expect(actions.withdrawConsent).not.toHaveBeenCalled();
  });

  it("a failed save goes back and says so", async () => {
    actions.saveConsent.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
    tab();
    fireEvent.click(toggle("Sport"));
    expect(toggle("Sport")).toBeChecked();
    await saving();
    expect(toggle("Sport")).not.toBeChecked();
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się zapisać.");
    // The reply could have been lost after all, or another window has changed it
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("without a consent it tells where the data goes, and the first switch is the consent", async () => {
    tab({ allowed: null, changes: [] });
    expect(screen.getByText(/trafiają do firmy Anthropic, .*na serwery w Stanach Zjednoczonych/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wycofaj zgodę" })).toBeNull();
    for (const s of screen.getAllByRole("switch")) expect(s).not.toBeChecked();
    fireEvent.click(toggle("Sport"));
    await saving();
    expect(actions.saveConsent).toHaveBeenCalledExactlyOnceWith(["sport"], null, 6);
  });

  it("on and straight off again without a consent stores none", async () => {
    tab({ allowed: null, changes: [] });
    fireEvent.click(toggle("Sport"));
    fireEvent.click(toggle("Sport"));
    await saving();
    expect(actions.saveConsent).not.toHaveBeenCalled();
    expect(actions.withdrawConsent).not.toHaveBeenCalled();
    expect(screen.getByText(/Włączając pierwszy moduł/)).toBeInTheDocument();
  });

  it("a withdrawal followed by a module on and off stays a withdrawal", async () => {
    tab();
    await click("Wycofaj zgodę");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Wycofaj zgodę" }));
    fireEvent.click(toggle("Sport"));
    fireEvent.click(toggle("Sport"));
    await saving();
    expect(actions.withdrawConsent).toHaveBeenCalledOnce();
    expect(actions.saveConsent).not.toHaveBeenCalled();
  });

  it("a withdrawal reaches the server also when a module is switched on right after it", async () => {
    tab();
    await click("Wycofaj zgodę");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Wycofaj zgodę" }));
    fireEvent.click(toggle("Sport"));
    await saving();
    expect(actions.withdrawConsent).toHaveBeenCalledOnce();
    expect(actions.saveConsent).toHaveBeenCalledExactlyOnceWith(["sport"], null, 6);
  });

  it("a failed withdrawal gives no new consent, and the next click tries it again", async () => {
    let reply!: (r: unknown) => void;
    actions.withdrawConsent.mockReturnValueOnce(new Promise((r) => (reply = r)));
    tab();
    await click("Wycofaj zgodę");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Wycofaj zgodę" }));
    await saving();
    fireEvent.click(toggle("Sport"));
    fireEvent.click(toggle("Sport"));
    await act(async () => reply({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." }));
    await saving();
    expect(actions.saveConsent).not.toHaveBeenCalled();
    expect(actions.withdrawConsent).toHaveBeenCalledTimes(2);
  });

  it("quick clicks during a save build on that save", async () => {
    let reply!: (r: unknown) => void;
    actions.saveConsent.mockReturnValueOnce(new Promise((r) => (reply = r)));
    tab();
    fireEvent.click(toggle("Sport"));
    await saving();
    fireEvent.click(toggle("Pieniądze"));
    fireEvent.click(toggle("Nawyki i sen"));
    await saving();
    expect(actions.saveConsent.mock.calls).toEqual([[["calendar", "sport", "money"], ["calendar", "money"], 6]]);
    await act(async () => reply({ ok: true }));
    expect(actions.saveConsent).toHaveBeenLastCalledWith(["calendar", "sport", "habits"], ["calendar", "sport", "money"], 6);
  });

  it("a click made before fresh data came says what the screen showed then", async () => {
    const { rerender } = tab();
    fireEvent.click(toggle("Pieniądze"));
    // The consent was withdrawn in another window
    rerender(<AssistantTab {...PROPS} allowed={null} />);
    await saving();
    expect(actions.saveConsent).toHaveBeenCalledExactlyOnceWith(["calendar"], ["calendar", "money"], 6);
  });

  it("withdrawing asks first, and a switch pressed just before it cannot give the consent back", async () => {
    tab();
    await click("Wycofaj zgodę");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Anuluj" }));
    await saving();
    expect(actions.withdrawConsent).not.toHaveBeenCalled();

    fireEvent.click(toggle("Sport"));
    await click("Wycofaj zgodę");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Wycofaj zgodę" }));
    await saving();
    expect(actions.withdrawConsent).toHaveBeenCalledOnce();
    expect(actions.saveConsent).not.toHaveBeenCalled();
    for (const s of screen.getAllByRole("switch", { name: /^(Może|Szukaj)/ })) expect(s).not.toBeChecked();
  });
});

describe("what the assistant may change", () => {
  it("only modules of the account, and only those it may read", async () => {
    tab();
    expect(screen.getAllByRole("switch", { name: /^Może zmieniać/ }).map((s) => s.getAttribute("aria-label"))).toEqual(["Kalendarz i Dziś", "Sport", "Nawyki i sen", "Pieniądze"].map((name) => `Może zmieniać: ${name}`));
    expect(screen.getByText("1 z 4")).toBeInTheDocument();
    expect(changeToggle("Sport")).toBeDisabled();
    expect(screen.getAllByText("Najpierw pozwól mu czytać te dane")).toHaveLength(2);
    fireEvent.click(changeToggle("Kalendarz i Dziś"));
    await saving();
    expect(actions.saveChangeModules).toHaveBeenCalledExactlyOnceWith([], ["calendar"]);
    expect(actions.saveConsent).not.toHaveBeenCalled();
  });

  it("reading and changing switched on one after the other: the consent goes first", async () => {
    tab();
    fireEvent.click(toggle("Sport"));
    fireEvent.click(changeToggle("Sport"));
    await saving();
    expect(actions.saveConsent).toHaveBeenCalledExactlyOnceWith(["calendar", "sport", "money"], ["calendar", "money"], 6);
    expect(actions.saveChangeModules).toHaveBeenCalledExactlyOnceWith(["calendar", "sport"], ["calendar"]);
    expect(actions.saveConsent.mock.invocationCallOrder[0]).toBeLessThan(actions.saveChangeModules.mock.invocationCallOrder[0]);
  });

  it("switching reading off ends changing, and reading on again does not bring it back", async () => {
    tab();
    fireEvent.click(toggle("Kalendarz i Dziś"));
    expect(changeToggle("Kalendarz i Dziś")).not.toBeChecked();
    fireEvent.click(toggle("Kalendarz i Dziś"));
    expect(changeToggle("Kalendarz i Dziś")).not.toBeChecked();
    await saving();
    expect(actions.saveChangeModules).toHaveBeenCalledExactlyOnceWith([], ["calendar"]);
  });

  it("a switch pressed during a save builds on that save", async () => {
    let reply!: (r: unknown) => void;
    actions.saveConsent.mockReturnValueOnce(new Promise((r) => (reply = r)));
    tab();
    fireEvent.click(toggle("Sport"));
    await saving();
    fireEvent.click(changeToggle("Sport"));
    await saving();
    expect(actions.saveChangeModules).not.toHaveBeenCalled();
    await act(async () => reply({ ok: true }));
    expect(actions.saveChangeModules).toHaveBeenCalledExactlyOnceWith(["calendar", "sport"], ["calendar"]);
  });

  it("after a refused consent nothing is allowed, and the screen goes back", async () => {
    actions.saveConsent.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
    tab();
    fireEvent.click(toggle("Sport"));
    fireEvent.click(changeToggle("Sport"));
    await saving();
    expect(actions.saveChangeModules).not.toHaveBeenCalled();
    expect(changeToggle("Sport")).not.toBeChecked();
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się zapisać.");
  });

  it("a failed withdrawal does not leave changing on next to a module switched on during it", async () => {
    let reply!: (r: unknown) => void;
    actions.withdrawConsent.mockReturnValueOnce(new Promise((r) => (reply = r)));
    tab();
    await click("Wycofaj zgodę");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Wycofaj zgodę" }));
    await saving();
    fireEvent.click(toggle("Sport"));
    await act(async () => reply({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." }));
    await saving();
    expect(actions.withdrawConsent).toHaveBeenCalledTimes(2);
    expect(actions.saveConsent).toHaveBeenCalledExactlyOnceWith(["sport"], null, 6);
    expect(changeToggle("Kalendarz i Dziś")).not.toBeChecked();
  });

  it("a withdrawal ends the changes too", async () => {
    tab();
    await click("Wycofaj zgodę");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Wycofaj zgodę" }));
    fireEvent.click(toggle("Sport"));
    fireEvent.click(changeToggle("Sport"));
    await saving();
    expect(actions.saveConsent).toHaveBeenCalledExactlyOnceWith(["sport"], null, 6);
    expect(actions.saveChangeModules).toHaveBeenCalledExactlyOnceWith(["sport"], []);
  });
});

describe("the web", () => {
  const web = () => screen.getByRole("switch", { name: "Szukaj w internecie" });

  it("is saved alone, with what the screen showed, and a failed save goes back", async () => {
    tab();
    expect(web()).not.toBeChecked();
    fireEvent.click(web());
    await saving();
    expect(actions.saveWebSearch).toHaveBeenCalledExactlyOnceWith(true, false);
    expect(actions.saveConsent).not.toHaveBeenCalled();
    actions.saveWebSearch.mockResolvedValue({ ok: false, message: "Zgody zmieniły się w innym oknie." });
    fireEvent.click(web());
    await saving();
    expect(actions.saveWebSearch).toHaveBeenLastCalledWith(false, true);
    expect(web()).toBeChecked();
    expect(screen.getByRole("alert")).toHaveTextContent("Zgody zmieniły się w innym oknie.");
  });

  it("needs a consent first, then goes after it, and starts off", async () => {
    tab({ allowed: null, changes: [] });
    expect(web()).toBeDisabled();
    fireEvent.click(toggle("Sport"));
    expect(web()).not.toBeChecked();
    fireEvent.click(web());
    await saving();
    expect(actions.saveConsent).toHaveBeenCalledExactlyOnceWith(["sport"], null, 6);
    expect(actions.saveWebSearch).toHaveBeenCalledExactlyOnceWith(true, false);
    expect(actions.saveConsent.mock.invocationCallOrder[0]).toBeLessThan(actions.saveWebSearch.mock.invocationCallOrder[0]);
  });

  it("a first consent alone saves nothing about it, and one that failed keeps it off", async () => {
    tab({ allowed: null, changes: [] });
    fireEvent.click(toggle("Sport"));
    await saving();
    expect(actions.saveWebSearch).not.toHaveBeenCalled();
    actions.saveConsent.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
    fireEvent.click(toggle("Pieniądze"));
    fireEvent.click(web());
    await saving();
    expect(actions.saveWebSearch).not.toHaveBeenCalled();
    expect(web()).not.toBeChecked();
  });

  it("on and straight off again is no error, and reading switched off leaves it", async () => {
    tab({ web: true });
    fireEvent.click(web());
    fireEvent.click(web());
    await saving();
    expect(actions.saveWebSearch).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(toggle("Pieniądze"));
    fireEvent.click(toggle("Kalendarz i Dziś"));
    await saving();
    expect(web()).toBeChecked();
    expect(actions.saveWebSearch).not.toHaveBeenCalled();
  });

  it("ends with the consent, also when a module is switched on right after", async () => {
    tab({ web: true });
    await click("Wycofaj zgodę");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Wycofaj zgodę" }));
    expect(web()).not.toBeChecked();
    fireEvent.click(toggle("Sport"));
    expect(web()).not.toBeChecked();
    await saving();
    expect(actions.withdrawConsent).toHaveBeenCalledOnce();
    expect(actions.saveWebSearch).not.toHaveBeenCalled();
  });

  it("an outdated consent says what is new and leaves everything off", () => {
    tab({ allowed: null, changes: [], isOutdated: true });
    expect(screen.getByText(/Nowe w zgodzie: .*Rozmowy i zmiany w planie zostają/)).toBeInTheDocument();
    for (const s of screen.getAllByRole("switch")) expect(s).not.toBeChecked();
  });

  it("an outdated consent can be withdrawn too", async () => {
    tab({ allowed: null, changes: [], isOutdated: true });
    await click("Wycofaj zgodę");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Wycofaj zgodę" }));
    await saving();
    expect(actions.withdrawConsent).toHaveBeenCalledOnce();
    expect(actions.saveConsent).not.toHaveBeenCalled();
  });
});

describe("the history", () => {
  it("deleting asks first, in place", async () => {
    tab();
    expect(screen.getByText(/^4 rozmowy, najstarsza z 12\.11\.2026/)).toBeInTheDocument();
    await click("Usuń historię");
    await click("Anuluj");
    expect(actions.deleteAllConversations).not.toHaveBeenCalled();
    await click("Usuń historię");
    await click("Usuń 4 rozmowy");
    expect(actions.deleteAllConversations).toHaveBeenCalledOnce();
  });

  it("an error stays on the screen, and an empty history has nothing to delete", async () => {
    actions.deleteAllConversations.mockRejectedValue(new Error("offline"));
    const { unmount } = tab({ history: { count: 1, oldest: "2026-11-12" } });
    await click("Usuń historię");
    await click("Usuń 1 rozmowę");
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się usunąć. Spróbuj ponownie.");
    unmount();
    tab({ history: { count: 0, oldest: null } });
    expect(screen.getByText("Brak zapisanych rozmów.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usuń historię" })).toBeNull();
  });
});

it("the form of address is saved, and a failed save goes back", async () => {
  tab();
  const pick = () => screen.getByRole("combobox", { name: "Jak się do Ciebie zwracać" });
  const choose = (name: string) => {
    fireEvent.keyDown(pick(), { key: "Enter" });
    fireEvent.keyDown(screen.getByRole("option", { name }), { key: "Enter" });
  };
  expect(pick()).toHaveTextContent("Bez form męskich i żeńskich");
  choose("Ona: zrobiłaś");
  await saving();
  expect(actions.saveAddressForm).toHaveBeenCalledExactlyOnceWith("f");
  actions.saveAddressForm.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
  choose("On: zrobiłeś");
  await saving();
  expect(pick()).toHaveTextContent("Ona: zrobiłaś");
  expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się zapisać.");
});

it("shows the questions and the cost of the month against the limits of the plan", () => {
  const { unmount } = tab({ usage: { ...PROPS.usage, spent: 0.424 } });
  expect(screen.getByText("/ 30 pytań w tym miesiącu").parentElement).toHaveTextContent("16");
  expect(screen.getByText("/ 3 USD zużycia w tym miesiącu").parentElement).toHaveTextContent("0,42");
  unmount();
  tab({ plan: "pro" });
  expect(screen.getByText("/ 300 pytań w tym miesiącu")).toBeInTheDocument();
  expect(screen.getByText("/ 10 USD zużycia w tym miesiącu")).toBeInTheDocument();
});

it("the tab shows only with the assistant", () => {
  const { rerender } = render(<SettingsTabs active="ogolne" />);
  expect(screen.queryByRole("link", { name: "Asystent" })).toBeNull();
  rerender(<SettingsTabs active="ogolne" assistant />);
  expect(screen.getByRole("link", { name: "Asystent" })).toHaveAttribute("href", "/ustawienia/asystent");
});
