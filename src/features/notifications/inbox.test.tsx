import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadInbox, markRead, push, toastError } = vi.hoisted(() => ({
  loadInbox: vi.fn(),
  markRead: vi.fn(),
  push: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("./inbox-actions", () => ({ markRead }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { SidebarStateProvider } from "@/components/shell/sidebar-state";
import { ICONS, NotificationBell } from "./inbox";

// The bell works only inside the app shell (sidebar provider)
const BellInShell = () => (
  <SidebarStateProvider initialCollapsed={false}>
    <NotificationBell />
  </SidebarStateProvider>
);

const item = (id: string, title: string, createdAt: string, read: boolean) => ({
  id,
  kind: "habit" as const,
  title,
  body: "Przypomnienie nawyku",
  url: `/nawyki/${id}`,
  createdAt,
  read,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", async () => ({ ok: true, json: () => loadInbox() }));
  markRead.mockResolvedValue({ ok: true });
  loadInbox.mockResolvedValue({
    timeZone: "Europe/Warsaw",
    items: [
      item("a", "Pora na: Woda", new Date().toISOString(), false),
      item("b", "Pora na: Czytanie", "2026-01-05T10:00:00Z", true),
    ],
  });
});

async function openBell() {
  const user = userEvent.setup();
  render(<BellInShell />);
  await user.click(await screen.findByRole("button", { name: "Powiadomienia, 1 nieprzeczytane" }));
  return user;
}

describe("NotificationBell", () => {
  it("groups items into today and earlier", async () => {
    await openBell();
    expect(screen.getByText("Dziś")).toBeInTheDocument();
    expect(screen.getByText("Wcześniej")).toBeInTheDocument();
    expect(screen.getByText("05.01")).toBeInTheDocument();
  });

  it("Escape and the close button close the window and the focus returns to the bell", async () => {
    const user = await openBell();
    const bell = () => screen.getByRole("button", { name: "Powiadomienia, 1 nieprzeczytane" });
    expect(screen.getByRole("dialog", { name: "Powiadomienia" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(bell()).toHaveFocus();

    await user.click(bell());
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Zamknij" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(bell()).toHaveFocus();
  });

  it("the unread tab shows only unread items", async () => {
    const user = await openBell();
    const tab = screen.getByRole("tab", { name: /Nieprzeczytane/ });
    expect(screen.getByRole("tab", { name: "Wszystkie" })).toHaveAttribute("aria-selected", "true");
    await user.click(tab);
    expect(tab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Pora na: Woda")).toBeInTheDocument();
    expect(screen.queryByText("Pora na: Czytanie")).toBeNull();
  });

  it("clicking an item marks it as read and goes to its url", async () => {
    const user = await openBell();
    await user.click(screen.getByRole("button", { name: /Pora na: Woda/ }));
    expect(markRead).toHaveBeenCalledWith(["a"]);
    expect(push).toHaveBeenCalledWith("/nawyki/a");
  });

  it("marking all as read clears the dot; an error brings the server state back", async () => {
    markRead.mockResolvedValue({ ok: false });
    const user = await openBell();
    await user.click(screen.getByRole("button", { name: "Oznacz wszystkie jako przeczytane" }));
    expect(markRead).toHaveBeenCalledWith(["a"]);
    expect(await screen.findByRole("img", { name: "nieprzeczytane" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalled();
  });

  it("without unread items there is no mark-all button and no counter", async () => {
    loadInbox.mockResolvedValue({
      timeZone: "Europe/Warsaw",
      items: [item("b", "Pora na: Czytanie", "2026-01-05T10:00:00Z", true)],
    });
    const user = userEvent.setup();
    render(<BellInShell />);
    await user.click(await screen.findByRole("button", { name: "Powiadomienia" }));
    await screen.findByText("Pora na: Czytanie");
    expect(screen.queryByRole("button", { name: /Oznacz wszystkie/ })).toBeNull();
    expect(screen.getByRole("tab", { name: "Nieprzeczytane" })).toBeInTheDocument();
  });

  it("empty list: says there are no notifications yet", async () => {
    loadInbox.mockResolvedValue({ timeZone: "Europe/Warsaw", items: [] });
    const user = userEvent.setup();
    render(<BellInShell />);
    await user.click(screen.getByRole("button", { name: "Powiadomienia" }));
    expect(await screen.findByText("Nie masz jeszcze powiadomień")).toBeInTheDocument();
  });

  it("everything read: the unread tab says so", async () => {
    loadInbox.mockResolvedValue({
      timeZone: "Europe/Warsaw",
      items: [item("b", "Pora na: Czytanie", "2026-01-05T10:00:00Z", true)],
    });
    const user = userEvent.setup();
    render(<BellInShell />);
    await user.click(await screen.findByRole("button", { name: "Powiadomienia" }));
    await user.click(await screen.findByRole("tab", { name: /Nieprzeczytane/ }));
    expect(screen.getByText("Wszystko przeczytane")).toBeInTheDocument();
  });

  it("no dot without unread items", async () => {
    loadInbox.mockResolvedValue({
      timeZone: "Europe/Warsaw",
      items: [item("b", "Pora na: Czytanie", "2026-01-05T10:00:00Z", true)],
    });
    render(<BellInShell />);
    await waitFor(() => expect(loadInbox).toHaveBeenCalled());
    await act(async () => {});
    const button = screen.getByRole("button", { name: "Powiadomienia" });
    expect(button.querySelector("span[aria-hidden]")).toBeNull();
  });

  it("renders nothing and asks no server outside the app shell", () => {
    const { container } = render(<NotificationBell />);
    expect(screen.queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(container).toBeEmptyDOMElement();
    expect(loadInbox).not.toHaveBeenCalled();
  });

  it("a streak has the habit icon (mockup: type habit)", () => {
    expect(ICONS.streak).toEqual(ICONS.habit);
  });

  it("an unknown kind does not break the list", async () => {
    loadInbox.mockResolvedValue({
      timeZone: "Europe/Warsaw",
      items: [{ ...item("n", "Coś nowego", new Date().toISOString(), false), kind: "future" }],
    });
    const user = userEvent.setup();
    render(<BellInShell />);
    await user.click(screen.getByRole("button", { name: "Powiadomienia" }));
    expect(await screen.findByText("Coś nowego")).toBeInTheDocument();
  });
});
