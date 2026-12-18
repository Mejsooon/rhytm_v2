import * as React from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

// The vault reset dialog refreshes the page data with the router
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/hasla" }));

const { getVault, createVault, rewrapVaultAction, resetVault, countSecrets, saveVaultSettings } =
  vi.hoisted(() => ({
    saveVaultSettings: vi.fn(),
    getVault: vi.fn(),
    createVault: vi.fn(),
    rewrapVaultAction: vi.fn(),
    resetVault: vi.fn(),
    countSecrets: vi.fn(),
  }));

// Server actions are mocked, the cryptography (PBKDF2, AES-GCM) is real
vi.mock("@/features/vault/get-vault", () => ({ getVault }));
vi.mock("@/features/vault/actions", () => ({
  createVault,
  rewrapVault: rewrapVaultAction,
  resetVault,
  countSecrets,
  saveVaultSettings,
}));

// webCryptoAvailable wrapped in vi.fn, so that one test can force "unsupported"
vi.mock("@/features/vault/crypto", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@/features/vault/crypto")>();
  return {
    ...original,
    webCryptoAvailable: vi.fn(original.webCryptoAvailable),
  };
});

import {
  createVaultMaterial,
  unwrapDataKey,
  webCryptoAvailable,
  type VaultMaterial,
} from "@/features/vault/crypto";
import { useVault, VaultProvider } from "@/features/vault/vault-provider";
import { VaultCard } from "./vault-card";

const OLD_PASSWORD = "Stare-haslo-glowne-1";
const NEW_PASSWORD = "Nowe-haslo-glowne-22";
let material: VaultMaterial;

function withVault() {
  getVault.mockResolvedValue({
    ok: true,
    userId: "u1",
    vault: {
      ...material,
      generation: 1,
      created_at: "2026-11-21T10:00:00Z",
      updated_at: "2026-11-21T10:00:00Z",
    },
  });
}

// A small test component: unlocks the vault with the real unlock and the given password (the card has no unlock field
// of its own)
function Unlock({ password, label }: { password: string; label: string }) {
  const { unlock } = useVault();
  const [error, setError] = React.useState("");
  return (
    <>
      <button
        onClick={() =>
          void unlock(password).then((result) => setError(result.ok ? "" : result.message))
        }
      >
        {label}
      </button>
      <span data-testid={`blad-${label}`}>{error}</span>
    </>
  );
}

// Shows the provider status (separately, so that it is not repeated next to several buttons)
function ProviderStatus() {
  const { status } = useVault();
  return <span data-testid="status">{status}</span>;
}

async function mount() {
  render(
    <VaultProvider>
      <Unlock password={OLD_PASSWORD} label="test-odblokuj" />
      <ProviderStatus />
      <VaultCard />
    </VaultProvider>,
  );
  await act(async () => {});
  await act(async () => {});
}

beforeAll(async () => {
  material = (await createVaultMaterial(OLD_PASSWORD)).material;
}, 30000);

beforeEach(() => {
  countSecrets.mockResolvedValue({ ok: true, passwords: 3, notes: 0 });
});

afterEach(() => {
  vi.clearAllMocks();
  getVault.mockReset();
  createVault.mockReset();
  rewrapVaultAction.mockReset();
  resetVault.mockReset();
  localStorage.clear();
  // Restores the real webCryptoAvailable after the "unsupported" test
  vi.mocked(webCryptoAvailable).mockRestore();
});


describe("VaultCard", () => {
  const status = (text: string) => waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent(text), { timeout: 10000 });
  const click = (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) => user.click(screen.getByRole("button", { name }));
  async function fill(user: ReturnType<typeof userEvent.setup>, current: string, next: string) {
    const dialogOpen = within(screen.getByRole("dialog"));
    await user.clear(dialogOpen.getByLabelText("Obecne hasło główne"));
    await user.type(dialogOpen.getByLabelText("Obecne hasło główne"), current);
    for (const field of ["Nowe hasło główne", "Powtórz"]) {
      await user.clear(dialogOpen.getByLabelText(field));
      await user.type(dialogOpen.getByLabelText(field), next);
    }
    await user.click(dialogOpen.getByRole("button", { name: "Zmień hasło główne" }));
  }

  it("lock and clipboard: saved at once, an error reverts the choice", async () => {
    withVault();
    const user = userEvent.setup();
    await mount();
    const clipboard = screen.getByRole("switch", { name: "Czyść schowek" });
    saveVaultSettings.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
    await user.click(clipboard);
    await waitFor(() => expect(clipboard).toBeChecked());
    expect(screen.getByText("Nie udało się zapisać.")).toBeInTheDocument();
    saveVaultSettings.mockResolvedValueOnce({ ok: true });
    await user.click(clipboard);
    expect(saveVaultSettings).toHaveBeenLastCalledWith({ clearClipboard: false });
    await waitFor(() => expect(clipboard).not.toBeChecked());
  });

  it("turning off the question on reveal requires an unlocked vault", async () => {
    withVault();
    const user = userEvent.setup();
    await mount();
    const ask = screen.getByRole("switch", { name: "Pytaj o hasło przy podglądzie" });
    saveVaultSettings.mockResolvedValue({ ok: true });
    await user.click(ask);
    await waitFor(() => expect(ask).toBeChecked());
    await user.click(ask);
    expect(screen.getByText("Odblokuj sejf, żeby to wyłączyć.")).toBeInTheDocument();
    expect(ask).toBeChecked();
    expect(saveVaultSettings).toHaveBeenCalledTimes(1);
  });

  it("leaving the settings closes the master password dialog", async () => {
    withVault();
    const user = userEvent.setup();
    const Route = ({ mode }: { mode: "visible" | "hidden" }) => (
      <VaultProvider>
        <React.Activity mode={mode}>
          <VaultCard />
        </React.Activity>
      </VaultProvider>
    );
    const { rerender } = render(<Route mode="visible" />);
    await user.click(await screen.findByRole("button", { name: "Zmień hasło główne…" }));
    await user.type(screen.getByLabelText("Obecne hasło główne"), OLD_PASSWORD);
    rerender(<Route mode="hidden" />);
    await act(async () => {});
    rerender(<Route mode="visible" />);
    await act(async () => {});
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await click(user, "Zmień hasło główne…");
    expect(screen.getByLabelText("Obecne hasło główne")).toHaveValue("");
  });

  it("leaving the settings closes the master password question", async () => {
    const user = userEvent.setup();
    withVault();
    getVault.mockResolvedValue({ ...(await getVault()), settings: { lockMin: 5, clearClipboard: true, askOnReveal: true } });
    const tree = (mode: "visible" | "hidden") => (
      <VaultProvider>
        <Unlock password={OLD_PASSWORD} label="test-odblokuj" />
        <React.Activity mode={mode}>
          <VaultCard />
        </React.Activity>
      </VaultProvider>
    );
    const { rerender } = render(tree("visible"));
    await user.click(screen.getByRole("button", { name: "test-odblokuj" }));
    await screen.findByText("Sejf odblokowany");
    await user.click(screen.getByRole("switch", { name: "Pytaj o hasło przy podglądzie" }));
    expect(screen.getByRole("dialog", { name: "Potwierdź hasłem głównym" })).toBeInTheDocument();
    await act(async () => rerender(tree("hidden")));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(saveVaultSettings).not.toHaveBeenCalled();
  }, 30000);

  it("without a vault: \"Ustaw sejf\" opens creation, and the other cards are not there", async () => {
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    const user = userEvent.setup();
    await mount();
    expect(screen.queryByTestId("vault-password-card")).not.toBeInTheDocument();
    await click(user, "Ustaw sejf");
    expect(screen.queryByTestId("vault-card")).not.toBeInTheDocument();
  });

  it("password change: a too weak one does not go out, a wrong current one returns at the field, after a good one the old one no longer unlocks", async () => {
    withVault();
    rewrapVaultAction.mockResolvedValue({ ok: true, updated_at: "2026-11-21T11:00:00Z" });
    const user = userEvent.setup();
    await mount();
    await click(user, "Zmień hasło główne…");
    await fill(user, OLD_PASSWORD, "aaaaaaaaaaaaa");
    expect(screen.getByRole("dialog")).toHaveTextContent("Za słabe. Potrzebne co najmniej „Mocne”.");
    await fill(user, "Zle-haslo-glowne-9", NEW_PASSWORD);
    await waitFor(() => expect(screen.getByLabelText("Obecne hasło główne")).toHaveAccessibleDescription(/Nieprawidłowe hasło główne\. Zostały 4 próby/), { timeout: 10000 });
    expect(rewrapVaultAction).not.toHaveBeenCalled();
    await fill(user, OLD_PASSWORD, NEW_PASSWORD);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), { timeout: 10000 });
    expect(screen.getByText("Hasło główne zmienione. Odblokuj sejf nowym hasłem.")).toBeInTheDocument();
    // The new password does not leave the browser, and only it opens the saved material
    expect(JSON.stringify(rewrapVaultAction.mock.calls)).not.toContain(NEW_PASSWORD);
    const savedRef = rewrapVaultAction.mock.calls[0][0] as VaultMaterial;
    expect(await unwrapDataKey(OLD_PASSWORD, savedRef)).toBeNull();
    expect(await unwrapDataKey(NEW_PASSWORD, savedRef)).not.toBeNull();
  }, 40000);

  it("a reset after typing \"RESETUJ\" returns to \"Ustaw sejf\", not to the creation form", async () => {
    withVault();
    resetVault.mockResolvedValue({ ok: true, cleared: 3 });
    const user = userEvent.setup();
    await mount();
    await click(user, "Zresetuj sejf…");
    const dialogOpen = within(screen.getByRole("alertdialog"));
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    await user.type(dialogOpen.getByRole("textbox"), "RESETUJ");
    await user.click(dialogOpen.getByRole("button", { name: /Zresetuj/ }));
    expect(await screen.findByRole("button", { name: "Ustaw sejf" })).toBeInTheDocument();
  });

  it("\"Zablokuj teraz\" is there only with the vault open and closes it", async () => {
    withVault();
    const user = userEvent.setup();
    await mount();
    expect(screen.queryByRole("button", { name: "Zablokuj teraz" })).not.toBeInTheDocument();
    await click(user, "test-odblokuj");
    await status("unlocked");
    await click(user, "Zablokuj teraz");
    await status("locked");
  });

  it("an unsupported browser: an alert without forms", async () => {
    vi.mocked(webCryptoAvailable).mockReturnValue(false);
    withVault();
    await mount();
    expect(screen.getByRole("alert")).toHaveTextContent("Sejf wymaga nowoczesnej przeglądarki");
    expect(screen.queryByTestId("vault-password-card")).not.toBeInTheDocument();
  });
});
