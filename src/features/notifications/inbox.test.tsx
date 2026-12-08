import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadInbox, markRead, push, toastError } = vi.hoisted(() => ({
  // Odpowiedź GET /api/powiadomienia
  loadInbox: vi.fn(),
  markRead: vi.fn(),
  push: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("./inbox-actions", () => ({ markRead }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { SidebarStateProvider } from "@/components/shell/sidebar-state";
import { IKONY, NotificationBell } from "./inbox";

// Dzwonek działa tylko w powłoce aplikacji (provider paska)
const Dzwonek = () => (
  <SidebarStateProvider initialCollapsed={false}>
    <NotificationBell />
  </SidebarStateProvider>
);

const wpis = (id: string, title: string, createdAt: string, read: boolean) => ({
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
      wpis("a", "Pora na: Woda", new Date().toISOString(), false),
      wpis("b", "Pora na: Czytanie", "2026-01-05T10:00:00Z", true),
    ],
  });
});

async function otworz() {
  const user = userEvent.setup();
  render(<Dzwonek />);
  await user.click(await screen.findByRole("button", { name: "Powiadomienia, 1 nieprzeczytane" }));
  return user;
}

describe("NotificationBell", () => {
  it("grupuje na Dziś i Wcześniej; filtr pokazuje tylko nieprzeczytane", async () => {
    const user = await otworz();
    expect(screen.getByText("Dziś")).toBeInTheDocument();
    expect(screen.getByText("Wcześniej")).toBeInTheDocument();
    expect(screen.getByText("05.01")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Nieprzeczytane/ }));
    expect(screen.queryByText("Pora na: Czytanie")).toBeNull();
  });

  it("klik oznacza jako przeczytane i otwiera miejsce", async () => {
    const user = await otworz();
    await user.click(screen.getByRole("button", { name: /Pora na: Woda/ }));
    expect(markRead).toHaveBeenCalledWith(["a"]);
    expect(push).toHaveBeenCalledWith("/nawyki/a");
  });

  it("„Oznacz wszystkie” czyści kropkę; przy błędzie wraca stan z serwera", async () => {
    markRead.mockResolvedValue({ ok: false });
    const user = await otworz();
    await user.click(screen.getByRole("button", { name: "Oznacz wszystkie jako przeczytane" }));
    expect(markRead).toHaveBeenCalledWith(["a"]);
    expect(await screen.findByRole("img", { name: "nieprzeczytane" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalled();
  });

  it("pusta lista ma własny komunikat", async () => {
    loadInbox.mockResolvedValue({ timeZone: "Europe/Warsaw", items: [] });
    const user = userEvent.setup();
    render(<Dzwonek />);
    await user.click(screen.getByRole("button", { name: "Powiadomienia" }));
    expect(await screen.findByText("Nie masz jeszcze powiadomień")).toBeInTheDocument();
  });

  it("przycisk 34 px, kropka nieprzeczytanych w kolorze makiety", async () => {
    render(<Dzwonek />);
    const przycisk = await screen.findByRole("button", { name: "Powiadomienia, 1 nieprzeczytane" });
    expect(przycisk).toHaveClass("size-[34px]");
    expect(przycisk.querySelector("span[aria-hidden]")).toHaveClass("bg-[#c2410c]");
  });

  it("bez nieprzeczytanych nie ma kropki", async () => {
    loadInbox.mockResolvedValue({
      timeZone: "Europe/Warsaw",
      items: [wpis("b", "Pora na: Czytanie", "2026-01-05T10:00:00Z", true)],
    });
    render(<Dzwonek />);
    await waitFor(() => expect(loadInbox).toHaveBeenCalled());
    await act(async () => {});
    const przycisk = screen.getByRole("button", { name: "Powiadomienia" });
    expect(przycisk.querySelector("span[aria-hidden]")).toBeNull();
  });

  it("poza powłoką (bez providera paska) nie renderuje nic i nie pyta serwera", () => {
    const { container } = render(<NotificationBell />);
    expect(screen.queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(container).toBeEmptyDOMElement();
    expect(loadInbox).not.toHaveBeenCalled();
  });

  it("seria ma ikonę nawyku (makieta: type habit)", () => {
    expect(IKONY.streak).toEqual(IKONY.habit);
  });

  it("pusty stan wspomina o nowych rekordach", async () => {
    loadInbox.mockResolvedValue({ timeZone: "Europe/Warsaw", items: [] });
    const user = userEvent.setup();
    render(<Dzwonek />);
    await user.click(screen.getByRole("button", { name: "Powiadomienia" }));
    expect(
      await screen.findByText("Tu zobaczysz przypomnienia o blokach, nawykach, odnowieniach subskrypcji i nowe rekordy."),
    ).toBeInTheDocument();
  });

  it("rekord ma zieloną ikonę, nieznany rodzaj nie wywraca listy", async () => {
    loadInbox.mockResolvedValue({
      timeZone: "Europe/Warsaw",
      items: [
        { ...wpis("r", "Nowy rekord: ławka", new Date().toISOString(), false), kind: "record" },
        { ...wpis("n", "Coś nowego", new Date().toISOString(), false), kind: "przyszly" },
      ],
    });
    const user = userEvent.setup();
    render(<Dzwonek />);
    await user.click(screen.getByRole("button", { name: "Powiadomienia" }));
    const rekord = (await screen.findByText("Nowy rekord: ławka")).closest("button")!;
    expect(rekord.querySelector("span[aria-hidden]")!.className).toContain("bg-[#f0fdf4]");
    expect(screen.getByText("Coś nowego")).toBeInTheDocument();
  });
});
