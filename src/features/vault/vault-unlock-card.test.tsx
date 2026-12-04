import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Okno resetu sejfu odświeża dane strony routerem
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/hasla" }));

const vault = vi.hoisted(() => ({ unlock: vi.fn(), settings: undefined as unknown }));
vi.mock("./vault-provider", () => ({ useVault: () => ({ status: "zablokowany", unlock: vault.unlock, settings: vault.settings }) }));
vi.mock("./actions", () => ({ countSecrets: vi.fn().mockResolvedValue({ ok: true, count: 1 }) }));

import { VaultUnlockCard } from "./vault-unlock-card";

describe("VaultUnlockCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("teksty z makiety, pole current-password", () => {
    render(<VaultUnlockCard />);
    expect(screen.getByText("Hasło główne sejfu, nie hasło do konta.")).toBeInTheDocument();
    expect(screen.getByText("Blokada po 5 min bezczynności.")).toBeInTheDocument();
    const pole = screen.getByLabelText("Hasło główne");
    expect(pole).toHaveAttribute("type", "password");
    expect(pole).toHaveAttribute("autocomplete", "current-password");
    // Ukryta nazwa użytkownika: menedżer haseł zapisuje hasło główne pod osobnym wpisem, nie pod kontem
    const uzytkownik = pole.closest("form")!.querySelector('input[autocomplete="username"]');
    expect(uzytkownik).not.toBeNull();
    expect(uzytkownik).toHaveValue("Sejf rhytm (hasło główne)");
    expect(uzytkownik).toHaveAttribute("readonly");
    expect(uzytkownik).toHaveAttribute("hidden");
    expect(uzytkownik).toHaveAttribute("aria-hidden", "true");
    expect(uzytkownik).toHaveAttribute("tabindex", "-1");
  });

  it("okno dialogowe z nazwą „Odblokuj sejf”, pole hasła ma fokus", () => {
    render(<VaultUnlockCard />);
    const okno = screen.getByRole("dialog", { name: "Odblokuj sejf" });
    expect(okno).not.toHaveAttribute("aria-modal");
    expect(screen.getByLabelText("Hasło główne")).toHaveFocus();
  });

  it("puste hasło: Wpisz hasło główne., bez wywołania unlock", async () => {
    const user = userEvent.setup();
    render(<VaultUnlockCard />);
    await user.click(screen.getByRole("button", { name: "Odblokuj" }));
    expect(screen.getByText("Wpisz hasło główne.")).toBeInTheDocument();
    expect(screen.getByLabelText("Hasło główne")).toHaveAttribute("aria-invalid", "true");
    expect(vault.unlock).not.toHaveBeenCalled();
  });

  it("złe hasło: komunikat z providera pod polem, pole wyczyszczone", async () => {
    const user = userEvent.setup();
    vault.unlock.mockResolvedValue({ ok: false, message: "Nieprawidłowe hasło główne." });
    render(<VaultUnlockCard />);
    const pole = screen.getByLabelText("Hasło główne");
    await user.type(pole, "zle-haslo{Enter}");
    expect(vault.unlock).toHaveBeenCalledWith("zle-haslo");
    expect(await screen.findByText("Nieprawidłowe hasło główne.")).toBeInTheDocument();
    await waitFor(() => expect(pole).toHaveValue(""));
    expect(pole).toHaveAttribute("aria-describedby");
  });

  describe("ekran telefonu (MNVault)", () => {
    afterEach(() => {
      delete (window as { matchMedia?: unknown }).matchMedia;
    });

    it("teksty z makiety bez Face ID, pole current-password, link do resetu, czas blokady z ustawień", () => {
      render(<VaultUnlockCard ekran />);
      expect(screen.getByRole("heading", { level: 1, name: "Sejf jest zablokowany" })).toBeInTheDocument();
      expect(screen.getByText("Zaszyfrowane na tym urządzeniu. Nawet my ich nie widzimy.")).toBeInTheDocument();
      expect(screen.getByText("Sejf zablokuje się sam po 5 min bezczynności.")).toBeInTheDocument();
      const pole = screen.getByLabelText("Hasło główne");
      expect(pole).toHaveAttribute("type", "password");
      // Fokus po „Zablokuj sejf” ląduje w polu hasła (przycisk znika razem z listą)
      expect(pole).toHaveFocus();
      expect(pole).toHaveAttribute("autocomplete", "current-password");
      expect(pole.closest("form")!.querySelector('input[autocomplete="username"]')).toHaveAttribute("hidden");
      expect(screen.queryByText(/Face ID|biometri/i)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Odblokuj" })).toHaveAttribute("type", "submit");
      expect(screen.getByRole("button", { name: "Nie pamiętasz hasła głównego?" })).toBeInTheDocument();
    });

    it("czas blokady: 1 h z ustawień sejfu", () => {
      vault.settings = { lockMin: 60, clearClipboard: true, askOnReveal: false };
      render(<VaultUnlockCard ekran />);
      expect(screen.getByText("Sejf zablokuje się sam po 1 h bezczynności.")).toBeInTheDocument();
      vault.settings = undefined;
    });

    it("puste hasło: alert „Wpisz hasło główne.”, bez wywołania unlock", async () => {
      const user = userEvent.setup();
      render(<VaultUnlockCard ekran />);
      await user.click(screen.getByRole("button", { name: "Odblokuj" }));
      expect(screen.getByRole("alert")).toHaveTextContent("Wpisz hasło główne.");
      expect(screen.getByLabelText("Hasło główne")).toHaveAttribute("aria-invalid", "true");
      expect(vault.unlock).not.toHaveBeenCalled();
    });

    it("„Odblokuj” woła unlock i czyści pole; złe hasło pokazuje dotychczasowy komunikat", async () => {
      const user = userEvent.setup();
      vault.unlock.mockResolvedValue({ ok: false, message: "Nieprawidłowe hasło główne." });
      render(<VaultUnlockCard ekran />);
      const pole = screen.getByLabelText("Hasło główne");
      await user.type(pole, "zle-haslo");
      await user.click(screen.getByRole("button", { name: "Odblokuj" }));
      expect(vault.unlock).toHaveBeenCalledWith("zle-haslo");
      expect(await screen.findByRole("alert")).toHaveTextContent("Nieprawidłowe hasło główne.");
      await waitFor(() => expect(pole).toHaveValue(""));
    });

    it("„Nie pamiętasz hasła głównego?” otwiera pełny ekran „Reset sejfu”", async () => {
      window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
      const user = userEvent.setup();
      render(<VaultUnlockCard ekran />);
      await user.click(screen.getByRole("button", { name: "Nie pamiętasz hasła głównego?" }));
      expect(await screen.findByRole("dialog", { name: "Reset sejfu" })).toBeInTheDocument();
    });
  });
});
