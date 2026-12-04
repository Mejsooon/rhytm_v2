import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
      m.countSecrets.mockResolvedValue({ ok: true, count: n });
      const { unmount } = render(<VaultResetDialog open onOpenChange={() => {}} />);
      expect(await screen.findByText(tekst)).toBeInTheDocument();
      unmount();
    }
  });

  it("teksty z makiety", async () => {
    m.countSecrets.mockResolvedValue({ ok: true, count: 4 });
    render(<VaultResetDialog open onOpenChange={() => {}} />);
    const okno = await screen.findByRole("dialog", { name: "Zresetować sejf?" });
    expect(within(okno).getByText("Tej operacji nie da się cofnąć.")).toBeInTheDocument();
    expect(within(okno).getByText("Zostanie usunięte")).toBeInTheDocument();
    expect(within(okno).getByText("Zostaje")).toBeInTheDocument();
    expect(within(okno).getByText("Pola „Sekret” zostaną wyczyszczone, a potem ustawisz nowe hasło główne.")).toBeInTheDocument();
  });

  it("Zresetuj sejf w stopce obok Anuluj, nieaktywne do wpisania RESETUJ", async () => {
    const user = userEvent.setup();
    m.countSecrets.mockResolvedValue({ ok: true, count: 2 });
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
    m.countSecrets.mockResolvedValue({ ok: true, count: 2 });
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

  it("arkusz telefonu (CMVaultReset): opis pod tytułem, bez ✕, przyciski w dwóch kolumnach, etykieta słowa na czerwono", async () => {
    m.countSecrets.mockResolvedValue({ ok: true, count: 4 });
    render(<VaultResetDialog open onOpenChange={() => {}} />);
    const okno = await screen.findByRole("dialog", { name: "Zresetować sejf?" });
    expect(within(okno).getByText("Tej operacji nie da się cofnąć.")).toHaveClass("max-[799px]:block");
    expect(within(okno).getByRole("button", { name: "Zamknij" })).toHaveClass("max-[799px]:hidden");
    const stopka = within(okno).getByRole("button", { name: "Anuluj" }).parentElement!;
    expect(stopka).toHaveClass("max-[799px]:grid-cols-2");
    expect(within(okno).getByPlaceholderText("RESETUJ").closest("label")).toHaveClass("max-[799px]:text-destructive-foreground");
    // Liczba sekretów i „Zostaje” z kodu, w jednej karcie (S2VaultReset: siatka na webie, wiersze na telefonie)
    expect(await within(okno).findByText("4 sekrety")).toBeInTheDocument();
    expect(within(okno).getByText("serwisy, loginy, URL-e i kategorie")).toBeInTheDocument();
    expect(within(okno).getByText("4 sekrety").closest(".grid")).toHaveClass("grid-cols-[140px_1fr]");
  });

  describe("pełny ekran telefonu (MNVaultReset)", () => {
    beforeEach(() => {
      // Udajemy szerokość telefonu dla matchMedia (jsdom jej nie ma)
      window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    });
    afterEach(() => {
      delete (window as { matchMedia?: unknown }).matchMedia;
    });

    it("„Reset sejfu” z „Wstecz”, bez sekcji klucza; karta „Nie pamiętasz hasła głównego?” i pole USUŃ", async () => {
      const onOpenChange = vi.fn();
      const user = userEvent.setup();
      m.countSecrets.mockResolvedValue({ ok: true, count: 14 });
      render(<VaultResetDialog open onOpenChange={onOpenChange} />);
      expect(window.matchMedia).toHaveBeenCalledWith("(max-width: 799px)");
      const ekran = await screen.findByRole("dialog", { name: "Reset sejfu" });
      expect(screen.queryByRole("dialog", { name: "Zresetować sejf?" })).not.toBeInTheDocument();
      expect(within(ekran).queryByText(/klucz/i)).not.toBeInTheDocument();
      expect(within(ekran).getByText("Nie pamiętasz hasła głównego?")).toBeInTheDocument();
      expect(within(ekran).getByText("Możesz wyczyścić sejf i zacząć od nowa.", { exact: false })).toBeInTheDocument();
      expect(await within(ekran).findByText("14 sekretów zostanie usuniętych na zawsze.")).toBeInTheDocument();
      expect(within(ekran).getByPlaceholderText("USUŃ").closest("label")).toHaveTextContent("Wpisz USUŃ, żeby potwierdzić");
      await user.click(within(ekran).getByRole("button", { name: "Wstecz" }));
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it("odmiana: 1 sekret zostanie usunięty, 4 sekrety zostaną usunięte, 0 sekretów zostanie usuniętych", async () => {
      for (const [n, tekst] of [
        [1, "1 sekret zostanie usunięty na zawsze."],
        [4, "4 sekrety zostaną usunięte na zawsze."],
        [0, "0 sekretów zostanie usuniętych na zawsze."],
        [22, "22 sekrety zostaną usunięte na zawsze."],
      ] as const) {
        m.countSecrets.mockResolvedValue({ ok: true, count: n });
        const { unmount } = render(<VaultResetDialog open onOpenChange={() => {}} />);
        expect(await screen.findByText(tekst)).toBeInTheDocument();
        unmount();
      }
    });

    it("„Wyczyść sejf” nieaktywne bez USUŃ (także po RESETUJ), aktywne z USUŃ; woła reset, zamyka i odświeża", async () => {
      const user = userEvent.setup();
      const onOpenChange = vi.fn();
      m.countSecrets.mockResolvedValue({ ok: true, count: 2 });
      m.reset.mockResolvedValueOnce({ ok: false, message: "Nie udało się połączyć z sejfem. Spróbuj ponownie." });
      m.reset.mockResolvedValueOnce({ ok: true, cleared: 2 });
      render(<VaultResetDialog open onOpenChange={onOpenChange} />);
      const ekran = await screen.findByRole("dialog", { name: "Reset sejfu" });
      const przycisk = within(ekran).getByRole("button", { name: "Wyczyść sejf" });
      expect(przycisk).toHaveAttribute("aria-disabled", "true");
      await user.click(przycisk);
      expect(m.reset).not.toHaveBeenCalled();
      const pole = within(ekran).getByPlaceholderText("USUŃ");
      await user.type(pole, "RESETUJ");
      expect(przycisk).toHaveAttribute("aria-disabled", "true");
      await user.clear(pole);
      await user.type(pole, "USUN");
      expect(przycisk).toHaveAttribute("aria-disabled", "true");
      await user.clear(pole);
      await user.type(pole, "USUŃ");
      expect(przycisk).toHaveAttribute("aria-disabled", "false");
      await user.click(przycisk);
      expect(await within(ekran).findByRole("alert")).toHaveTextContent("Nie udało się połączyć z sejfem. Spróbuj ponownie.");
      expect(onOpenChange).not.toHaveBeenCalledWith(false);
      await user.click(przycisk);
      await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(m.reset).toHaveBeenCalledTimes(2);
      expect(m.refresh).toHaveBeenCalledTimes(1);
    });
  });
});
