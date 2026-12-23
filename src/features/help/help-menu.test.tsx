import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendFeedback, firstStepsCount, setFirstStepsHidden, push, toastError } = vi.hoisted(() => ({
  sendFeedback: vi.fn(),
  firstStepsCount: vi.fn(),
  setFirstStepsHidden: vi.fn(),
  push: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("./actions", () => ({ sendFeedback, firstStepsCount }));
vi.mock("@/features/today/actions", () => ({ setFirstStepsHidden }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }), usePathname: () => "/kalendarz" }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { HelpMenu, NEWS_STORAGE_KEY, NEWS } from "./help-menu";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  firstStepsCount.mockResolvedValue({ done: 1, total: 5 });
  setFirstStepsHidden.mockResolvedValue({ ok: true });
});

async function openFromMenu(item: string | RegExp) {
  const user = userEvent.setup();
  render(<HelpMenu email="a@example.com" />);
  await user.click(screen.getByRole("button", { name: "Pomoc i opinie" }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
  return user;
}

describe("HelpMenu", () => {
  it("bug report: attaches the screen and the version, and says thank you after sending", async () => {
    sendFeedback.mockResolvedValue({ ok: true });
    const user = await openFromMenu("Zgłoś błąd");
    const send = screen.getByRole("button", { name: "Wyślij" });
    expect(send).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Co się stało?" }), "Nic nie klika");
    await user.click(send);
    expect(sendFeedback).toHaveBeenCalledWith({
      kind: "bug",
      message: "Nic nie klika",
      contact: true,
      context: expect.objectContaining({ screen: "Kalendarz", version: "0.1.0" }),
    });
    expect(screen.getByText("Jeśli kontakt był zaznaczony, odpiszemy na a@example.com.")).toBeInTheDocument();
  });

  it("keeps the text when saving fails; an opinion carries no browser details", async () => {
    sendFeedback.mockResolvedValue({ ok: false, message: "Nie udało się wysłać. Spróbuj ponownie." });
    const user = await openFromMenu("Wyślij opinię");
    await user.type(screen.getByRole("textbox", { name: "Co by Ci pomogło?" }), "Tablica");
    await user.click(screen.getByRole("button", { name: "Wyślij" }));
    expect(sendFeedback).toHaveBeenCalledWith(expect.objectContaining({ kind: "idea", context: {} }));
    expect(toastError).toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Co by Ci pomogło?" })).toHaveValue("Tablica");
  });

  it("first steps show the count, bring the card back and lead to Today", async () => {
    await openFromMenu(/Pierwsze kroki\s*1 \/ 5/);
    expect(setFirstStepsHidden).toHaveBeenCalledWith(false);
    expect(push).toHaveBeenCalledWith("/dzis");
  });

  it("the desktop app adds its own shortcuts to the list", () => {
    vi.stubGlobal("rhytmDesktop", {});
    render(<HelpMenu email="a@example.com" />);
    fireEvent.keyDown(window, { key: "?" });
    vi.unstubAllGlobals();
    expect(screen.getByText("Ctrl ⇧ B")).toBeInTheDocument();
    expect(screen.getByText("Ctrl ⇧ R")).toBeInTheDocument();
  });

  it("\"?\" opens the shortcuts, but not from a text field", () => {
    render(
      <>
        <input aria-label="field" />
        <HelpMenu email="a@example.com" />
      </>,
    );
    fireEvent.keyDown(screen.getByRole("textbox", { name: "field" }), { key: "?" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window, { key: "?" });
    expect(screen.getByRole("dialog", { name: "Skróty klawiszowe" })).toBeInTheDocument();
    expect(screen.getByText("Ctrl K")).toBeInTheDocument();
    expect(screen.getByText("Ctrl ⇧ K")).toBeInTheDocument();
    expect(screen.getByText("Na macOS zamiast Ctrl użyj ⌘.")).toBeInTheDocument();
    expect(screen.queryByText("Ctrl ⇧ B")).toBeNull();
  });

  it("the shortcut list has D, W and M for the calendar", async () => {
    await openFromMenu(/Skróty klawiszowe/);
    expect(screen.getByText("Widok dnia / tygodnia / miesiąca (Kalendarz)")).toBeInTheDocument();
    expect(screen.getByText("D / W / M")).toBeInTheDocument();
  });

  it("news: shows the first entry of NEWS, and the badge disappears after opening", async () => {
    const user = userEvent.setup();
    render(<HelpMenu email="a@example.com" />);
    await user.click(screen.getByRole("button", { name: "Pomoc i opinie" }));
    expect(await screen.findByText("Nowe")).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: /Co nowego/ }));
    expect(screen.getByText(NEWS[0].title)).toBeInTheDocument();
    expect(localStorage.getItem(NEWS_STORAGE_KEY)).toBe(NEWS[0].date);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Pomoc i opinie" }));
    await screen.findByRole("menuitem", { name: /Skróty klawiszowe/ });
    expect(screen.queryByText("Nowe")).toBeNull();
  });
});
