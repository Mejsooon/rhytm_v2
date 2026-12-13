import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ reset: vi.fn(), countSecrets: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock("./vault-provider", () => ({ useVault: () => ({ reset: m.reset }) }));
vi.mock("./actions", () => ({ countSecrets: m.countSecrets }));

import { VaultResetDialog } from "./vault-reset-dialog";

describe("VaultResetDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("odmiana: 1 sekret, 4 sekrety, 5 sekretów, 0 sekretów", async () => {
    for (const [n, tekst] of [[1, "1 sekret"], [4, "4 sekrety"], [5, "5 sekretów"], [0, "0 sekretów"], [22, "22 sekrety"]] as const) {
      m.countSecrets.mockResolvedValue({ ok: true, passwords: n, notes: 0 });
      const { unmount } = render(<VaultResetDialog open onOpenChange={() => {}} />);
      expect(await screen.findByText(tekst)).toBeInTheDocument();
      unmount();
    }
  });

  it("teksty z makiety", async () => {
    m.countSecrets.mockResolvedValue({ ok: true, passwords: 3, notes: 1 });
    render(<VaultResetDialog open onOpenChange={() => {}} />);
    const okno = await screen.findByRole("dialog", { name: "Zresetować sejf?" });
    expect(within(okno).getByText("Tej operacji nie da się cofnąć.")).toBeInTheDocument();
    expect(within(okno).getByText("Zostanie usunięte")).toBeInTheDocument();
    expect(within(okno).getByText("Zostaje")).toBeInTheDocument();
    expect(within(okno).getByText("Pola „Sekret” zostaną wyczyszczone, a potem ustawisz nowe hasło główne.")).toBeInTheDocument();
  });

  it("Zresetuj sejf w stopce obok Anuluj, nieaktywne do wpisania RESETUJ", async () => {
    const user = userEvent.setup();
    m.countSecrets.mockResolvedValue({ ok: true, passwords: 1, notes: 1 });
    render(<VaultResetDialog open onOpenChange={() => {}} />);
    const okno = await screen.findByRole("dialog");
    const przycisk = within(okno).getByRole("button", { name: "Zresetuj sejf" });
    expect(przycisk).toHaveAttribute("aria-disabled", "true");
    expect(within(okno).getByRole("button", { name: "Anuluj" }).parentElement).toBe(przycisk.parentElement);
    await user.click(przycisk);
    expect(m.reset).not.toHaveBeenCalled();
    await user.type(within(okno).getByPlaceholderText("RESETUJ"), "RESETUJ");
    expect(przycisk).toHaveAttribute("aria-disabled", "false");
  });

  it("udany reset zamyka okno; błąd pokazuje komunikat", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    m.countSecrets.mockResolvedValue({ ok: true, passwords: 1, notes: 1 });
    m.reset.mockResolvedValueOnce({ ok: false, message: "Nie udało się połączyć z sejfem. Spróbuj ponownie." });
    m.reset.mockResolvedValueOnce({ ok: true, cleared: 2 });
    render(<VaultResetDialog open onOpenChange={onOpenChange} />);
    const okno = await screen.findByRole("dialog");
    await user.type(within(okno).getByPlaceholderText("RESETUJ"), "resetuj");
    await user.click(within(okno).getByRole("button", { name: "Zresetuj sejf" }));
    expect(await within(okno).findByRole("alert")).toHaveTextContent("Nie udało się połączyć z sejfem. Spróbuj ponownie.");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(m.refresh).not.toHaveBeenCalled();
    await user.click(within(okno).getByRole("button", { name: "Zresetuj sejf" }));
    await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    // Dane strony z serwera odświeżone: tabela Haseł po ustawieniu nowego sejfu nie wraca do wierszy sprzed wejścia
    expect(m.refresh).toHaveBeenCalledTimes(1);
  });

  it("liczba sekretów i „Zostaje” w jednej karcie", async () => {
    m.countSecrets.mockResolvedValue({ ok: true, passwords: 3, notes: 1 });
    render(<VaultResetDialog open onOpenChange={() => {}} />);
    const okno = await screen.findByRole("dialog", { name: "Zresetować sejf?" });
    // Liczba sekretów i „Zostaje” z kodu, w jednej karcie (S2VaultReset: siatka)
    expect(await within(okno).findByText("4 sekrety")).toBeInTheDocument();
    expect(within(okno).getByText("serwisy, loginy, URL-e i kategorie")).toBeInTheDocument();
    expect(within(okno).getByText("4 sekrety").closest(".grid")).toHaveClass("grid-cols-[140px_1fr]");
  });
});
