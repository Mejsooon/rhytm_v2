import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ saveConsent: vi.fn(), withdrawConsent: vi.fn(), deleteAllConversations: vi.fn() }));
vi.mock("@/features/assistant/actions", () => actions);
vi.mock("sonner", () => ({ toast: vi.fn() }));

import { AssistantTab } from "./assistant-tab";
import { SettingsTabs } from "./settings-tabs";

type Props = Parameters<typeof AssistantTab>[0];
const PROPS: Props = {
  plan: "free",
  usage: { question: 16, deep: 0, plan: 0, resetsOn: "2026-12-01" },
  offered: ["calendar", "sport", "habits", "money"],
  allowed: ["calendar", "money"],
  history: { count: 4, oldest: "2026-11-12" },
};
const tab = (rest: Partial<Props> = {}) => render(<AssistantTab {...PROPS} {...rest} />);
const toggle = (name: string) => screen.getByRole("switch", { name: `Może czytać: ${name}` });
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
    expect(actions.saveConsent).toHaveBeenCalledExactlyOnceWith(["habits", "money"]);
    // Everything off is still a consent, only without data
    fireEvent.click(toggle("Nawyki i sen"));
    fireEvent.click(toggle("Pieniądze"));
    await saving();
    expect(actions.saveConsent).toHaveBeenLastCalledWith([]);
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
  });

  it("without a consent it tells where the data goes, and the first switch is the consent", async () => {
    tab({ allowed: null });
    expect(screen.getByText(/trafiają do modelu Claude na serwerach Amazon albo Google w Unii Europejskiej/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wycofaj zgodę" })).toBeNull();
    for (const s of screen.getAllByRole("switch")) expect(s).not.toBeChecked();
    fireEvent.click(toggle("Sport"));
    await saving();
    expect(actions.saveConsent).toHaveBeenCalledExactlyOnceWith(["sport"]);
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
    for (const s of screen.getAllByRole("switch")) expect(s).not.toBeChecked();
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

it("deep analyses are counted only on Ultra", () => {
  const { unmount } = tab();
  expect(screen.getByText("/ 30 pytań w tym miesiącu")).toBeInTheDocument();
  expect(screen.queryByText(/głębokich analiz w tym miesiącu/)).toBeNull();
  unmount();
  tab({ plan: "ultra", usage: { ...PROPS.usage, deep: 12 } });
  expect(screen.getByText("/ 100 głębokich analiz w tym miesiącu")).toBeInTheDocument();
});

it("the tab shows only with the assistant", () => {
  const { rerender } = render(<SettingsTabs active="ogolne" />);
  expect(screen.queryByRole("link", { name: "Asystent" })).toBeNull();
  rerender(<SettingsTabs active="ogolne" assistant />);
  expect(screen.getByRole("link", { name: "Asystent" })).toHaveAttribute("href", "/ustawienia/asystent");
});
