import { Activity } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { toast, vaultActions } = vi.hoisted(() => ({ toast: vi.fn(), vaultActions: { getVault: vi.fn(), resetVault: vi.fn(), countSecrets: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => vaultActions);
vi.mock("./get-vault", () => vaultActions);
vi.mock("./crypto", async (original) => ({ ...(await original<typeof import("./crypto")>()), unwrapDataKey: vi.fn() }));

import { addFailure, MAX_TRIES } from "./attempts";
import { createVaultMaterial, unwrapDataKey, type VaultMaterial } from "./crypto";
import { VaultProvider } from "./vault-provider";
import { VaultUnlockCard } from "./vault-unlock-card";

const GOOD = "Dobre-haslo-1";
let material: VaultMaterial;
let key: CryptoKey;

beforeEach(async () => {
  if (!material) ({ material, key } = await createVaultMaterial(GOOD));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  vaultActions.getVault.mockResolvedValue({
    ok: true,
    userId: "u1",
    settings: { lockMin: 15, clearClipboard: true, askOnReveal: false },
    vault: { ...material, generation: 1, created_at: "2026-11-01T10:00:00Z", updated_at: "w1" },
  });
  vi.mocked(unwrapDataKey).mockImplementation(async (password) => (password === GOOD ? key : null));
}, 30_000);
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  localStorage.clear();
});

const card = (mode: "visible" | "hidden" = "visible") => (
  <VaultProvider>
    <Activity mode={mode}>
      <VaultUnlockCard count={22} />
    </Activity>
  </VaultProvider>
);
async function show() {
  const result = render(card());
  await act(async () => {});
  return result;
}
const field = () => screen.getByLabelText<HTMLInputElement>("Hasło główne");
const button = () => screen.getByRole("button", { name: "Odblokuj sejf" });
async function tryPassword(password: string) {
  fireEvent.change(field(), { target: { value: password } });
  await act(async () => void fireEvent.submit(field().closest("form")!));
}

it("the entry count and the lock time from the settings; an empty field does not ask the vault", async () => {
  await show();
  expect(screen.getByRole("dialog")).toHaveTextContent("22 wpisy");
  expect(screen.getByText("blokada po 15 min")).toBeInTheDocument();
  await tryPassword("");
  expect(screen.getByRole("alert")).toHaveTextContent("Wpisz hasło główne.");
  expect(unwrapDataKey).not.toHaveBeenCalled();
});

it("password manager: the master password goes under a separate name, not under the account", async () => {
  await show();
  expect(field()).toHaveAttribute("autocomplete", "current-password");
  const username = field().closest("form")!.querySelector('input[autocomplete="username"]');
  expect(username).toHaveValue("Sejf rhytm (hasło główne)");
  expect(username).toHaveAttribute("readonly");
  expect(username).toHaveAttribute("hidden");
  expect(username).toHaveAttribute("aria-hidden", "true");
  expect(username).toHaveAttribute("tabindex", "-1");
});

it("sending hides a revealed password", async () => {
  await show();
  fireEvent.click(screen.getByRole("button", { name: "Pokaż hasło" }));
  await tryPassword("zle");
  expect(field()).toHaveAttribute("type", "password");
});

it("a right password: an empty field, a message with the lock time", async () => {
  await show();
  await tryPassword(GOOD);
  expect(unwrapDataKey).toHaveBeenCalledExactlyOnceWith(GOOD, expect.anything());
  expect(field()).toHaveValue("");
  expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf odblokowany · blokada po 15 min bezczynności");
});

it("5 wrong passwords lock the card with a countdown; after 5 minutes it comes back by itself and accepts the password", async () => {
  await show();
  await tryPassword("zle");
  expect(screen.getByRole("alert")).toHaveTextContent("Nieprawidłowe hasło główne. Zostały 4 próby.");
  expect(screen.getByText("4 próby do blokady")).toBeInTheDocument();
  expect(field()).toHaveValue("");
  for (let i = 1; i < MAX_TRIES; i++) await tryPassword("zle");
  expect(screen.getByRole("alert")).toHaveTextContent("Sejf zablokowany na 5 min.");
  expect(button()).toBeDisabled();
  expect(screen.getByText("Spróbuj za 5:00")).toBeInTheDocument();

  await act(async () => void vi.advanceTimersByTime(61_000));
  expect(screen.getByText("Spróbuj za 3:59")).toBeInTheDocument();

  await act(async () => void vi.advanceTimersByTime(240_000));
  expect(button()).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByText("blokada po 15 min")).toBeInTheDocument();
  await tryPassword(GOOD);
  expect(toast).toHaveBeenCalledOnce();
});

it("the lock holds also after the card is opened again and does not check even a right password", async () => {
  for (let i = 0; i < MAX_TRIES; i++) addFailure("u1");
  await show();
  expect(button()).toBeDisabled();
  expect(screen.getByText("Spróbuj za 5:00")).toBeInTheDocument();
  await tryPassword(GOOD);
  expect(unwrapDataKey).not.toHaveBeenCalled();
  expect(toast).not.toHaveBeenCalled();
});

it("leaving the screen clears a typed and revealed password", async () => {
  const { rerender } = await show();
  fireEvent.change(field(), { target: { value: GOOD } });
  fireEvent.click(screen.getByRole("button", { name: "Pokaż hasło" }));
  expect(field()).toHaveAttribute("type", "text");
  await act(async () => rerender(card("hidden")));
  expect(field()).toHaveValue("");
  await act(async () => rerender(card()));
  expect(field()).toHaveValue("");
  expect(field()).toHaveAttribute("type", "password");
});
