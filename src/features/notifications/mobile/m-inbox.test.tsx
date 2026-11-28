import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { loadInbox, markRead, push } = vi.hoisted(() => ({ loadInbox: vi.fn(), markRead: vi.fn(), push: vi.fn() }));
vi.mock("../inbox-actions", () => ({ markRead }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { MInbox, MInboxBell } from "./m-inbox";

const wpis = (id: string, title: string, createdAt: string, read: boolean) => ({ id, kind: "habit" as const, title, body: "Nawyki", url: `/nawyki/${id}`, createdAt, read });
const dwa = {
  timeZone: "Europe/Warsaw",
  items: [wpis("a", "Woda czeka", new Date().toISOString(), false), wpis("b", "Czytanie czeka", "2026-01-05T10:00:00Z", true)],
};

beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
  vi.stubGlobal("fetch", async () => ({ ok: true, json: () => loadInbox() }));
  markRead.mockResolvedValue({ ok: true });
  loadInbox.mockResolvedValue(dwa);
});
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("MInbox (CMNotifications)", () => {
  it("grupy, filtr „Nieprzeczytane” i „Odczytaj”", async () => {
    render(<MInbox />);
    expect(await screen.findByText("Woda czeka")).toBeInTheDocument();
    expect(screen.getByText("Dziś")).toBeInTheDocument();
    expect(screen.getByText("Wcześniej")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ustawienia powiadomień" })).toHaveAttribute("href", "/ustawienia/powiadomienia");
    await userEvent.click(screen.getByRole("button", { name: "Nieprzeczytane 1" }));
    expect(screen.queryByText("Czytanie czeka")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Odczytaj" }));
    expect(markRead).toHaveBeenCalledWith(["a"]);
    expect(screen.getByText("Wszystko przeczytane")).toBeInTheDocument();
  });

  it("stuknięcie oznacza i prowadzi na miejsce", async () => {
    render(<MInbox />);
    await userEvent.click(await screen.findByRole("button", { name: /Woda czeka/ }));
    expect(markRead).toHaveBeenCalledWith(["a"]);
    expect(push).toHaveBeenCalledWith("/nawyki/a");
  });

  it("pusto i błąd to różne komunikaty", async () => {
    loadInbox.mockResolvedValue({ timeZone: "Europe/Warsaw", items: [] });
    const { unmount } = render(<MInbox />);
    expect(await screen.findByText("Nie masz jeszcze powiadomień")).toBeInTheDocument();
    expect(screen.getByText("Przypomnienia o blokach, nawykach i odnowieniach pojawią się tutaj.")).toBeInTheDocument();
    unmount();
    vi.stubGlobal("fetch", async () => ({ ok: false }));
    render(<MInbox />);
    expect(await screen.findByText("Nie udało się wczytać powiadomień.")).toBeInTheDocument();
  });

  it("dzwonek na Dziś pokazuje liczbę nieprzeczytanych; od 800 px nie pyta serwera", async () => {
    const { unmount } = render(<MInboxBell />);
    const link = await screen.findByRole("link", { name: "Powiadomienia, 1 nieprzeczytane" });
    expect(link).toHaveAttribute("href", "/powiadomienia");
    unmount();
    loadInbox.mockClear();
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
    render(<MInboxBell />);
    expect(loadInbox).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Powiadomienia" })).toBeInTheDocument();
  });
});

describe("MInbox na szerokim ekranie", () => {
  it("strona /powiadomienia wczytuje dane także od 800 px", async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
    render(<MInbox />);
    expect(await screen.findByText("Woda czeka")).toBeInTheDocument();
  });
});
