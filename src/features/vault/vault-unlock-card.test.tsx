import { Activity } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { toast, sejf } = vi.hoisted(() => ({ toast: vi.fn(), sejf: { getVault: vi.fn(), resetVault: vi.fn(), countSecrets: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => sejf);
vi.mock("./get-vault", () => sejf);
vi.mock("./crypto", async (oryginal) => ({ ...(await oryginal<typeof import("./crypto")>()), unwrapDataKey: vi.fn() }));

import { addFailure, MAX_TRIES } from "./attempts";
import { createVaultMaterial, unwrapDataKey, type VaultMaterial } from "./crypto";
import { VaultProvider } from "./vault-provider";
import { VaultUnlockCard } from "./vault-unlock-card";

const DOBRE = "Dobre-haslo-1";
let material: VaultMaterial;
let klucz: CryptoKey;

beforeEach(async () => {
  if (!material) ({ material, key: klucz } = await createVaultMaterial(DOBRE));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  sejf.getVault.mockResolvedValue({
    ok: true,
    userId: "u1",
    settings: { lockMin: 15, clearClipboard: true, askOnReveal: false },
    vault: { ...material, generation: 1, created_at: "2026-11-01T10:00:00Z", updated_at: "w1" },
  });
  vi.mocked(unwrapDataKey).mockImplementation(async (h) => (h === DOBRE ? klucz : null));
}, 30_000);
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  localStorage.clear();
});

const karta = (mode: "visible" | "hidden" = "visible") => (
  <VaultProvider>
    <Activity mode={mode}>
      <VaultUnlockCard count={22} />
    </Activity>
  </VaultProvider>
);
async function pokaz() {
  const w = render(karta());
  await act(async () => {});
  return w;
}
const pole = () => screen.getByLabelText<HTMLInputElement>("Hasło główne");
const przycisk = () => screen.getByRole("button", { name: "Odblokuj sejf" });
async function sprobuj(haslo: string) {
  fireEvent.change(pole(), { target: { value: haslo } });
  await act(async () => void fireEvent.submit(pole().closest("form")!));
}

it("liczba wpisów i czas blokady z Ustawień; puste pole nie pyta sejfu", async () => {
  await pokaz();
  expect(screen.getByRole("dialog")).toHaveTextContent("22 wpisy");
  expect(screen.getByText("blokada po 15 min")).toBeInTheDocument();
  await sprobuj("");
  expect(screen.getByRole("alert")).toHaveTextContent("Wpisz hasło główne.");
  expect(unwrapDataKey).not.toHaveBeenCalled();
});

it("menedżer haseł: hasło główne pod osobną nazwą, nie pod kontem", async () => {
  await pokaz();
  expect(pole()).toHaveAttribute("autocomplete", "current-password");
  const uzytkownik = pole().closest("form")!.querySelector('input[autocomplete="username"]');
  expect(uzytkownik).toHaveValue("Sejf rhytm (hasło główne)");
  expect(uzytkownik).toHaveAttribute("readonly");
  expect(uzytkownik).toHaveAttribute("hidden");
  expect(uzytkownik).toHaveAttribute("aria-hidden", "true");
  expect(uzytkownik).toHaveAttribute("tabindex", "-1");
});

it("wysłanie chowa odsłonięte hasło", async () => {
  await pokaz();
  fireEvent.click(screen.getByRole("button", { name: "Pokaż hasło" }));
  await sprobuj("zle");
  expect(pole()).toHaveAttribute("type", "password");
});

it("dobre hasło: pole puste, komunikat z czasem blokady", async () => {
  await pokaz();
  await sprobuj(DOBRE);
  expect(unwrapDataKey).toHaveBeenCalledExactlyOnceWith(DOBRE, expect.anything());
  expect(pole()).toHaveValue("");
  expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf odblokowany · blokada po 15 min bezczynności");
});

it("5 złych haseł blokuje kartę z odliczaniem; po 5 minutach sama wraca i przyjmuje hasło", async () => {
  await pokaz();
  await sprobuj("zle");
  expect(screen.getByRole("alert")).toHaveTextContent("Nieprawidłowe hasło główne. Zostały 4 próby.");
  expect(screen.getByText("4 próby do blokady")).toBeInTheDocument();
  expect(pole()).toHaveValue("");
  for (let i = 1; i < MAX_TRIES; i++) await sprobuj("zle");
  expect(screen.getByRole("alert")).toHaveTextContent("Sejf zablokowany na 5 min.");
  expect(przycisk()).toBeDisabled();
  expect(screen.getByText("Spróbuj za 5:00")).toBeInTheDocument();

  await act(async () => void vi.advanceTimersByTime(61_000));
  expect(screen.getByText("Spróbuj za 3:59")).toBeInTheDocument();

  await act(async () => void vi.advanceTimersByTime(240_000));
  expect(przycisk()).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByText("blokada po 15 min")).toBeInTheDocument();
  await sprobuj(DOBRE);
  expect(toast).toHaveBeenCalledOnce();
});

it("blokada trwa także po ponownym otwarciu karty i nie sprawdza nawet dobrego hasła", async () => {
  for (let i = 0; i < MAX_TRIES; i++) addFailure("u1");
  await pokaz();
  expect(przycisk()).toBeDisabled();
  expect(screen.getByText("Spróbuj za 5:00")).toBeInTheDocument();
  await sprobuj(DOBRE);
  expect(unwrapDataKey).not.toHaveBeenCalled();
  expect(toast).not.toHaveBeenCalled();
});

it("wyjście z ekranu czyści wpisane i odsłonięte hasło", async () => {
  const { rerender } = await pokaz();
  fireEvent.change(pole(), { target: { value: DOBRE } });
  fireEvent.click(screen.getByRole("button", { name: "Pokaż hasło" }));
  expect(pole()).toHaveAttribute("type", "text");
  await act(async () => rerender(karta("hidden")));
  expect(pole()).toHaveValue("");
  await act(async () => rerender(karta()));
  expect(pole()).toHaveValue("");
  expect(pole()).toHaveAttribute("type", "password");
});
