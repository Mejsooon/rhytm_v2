import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ reset: vi.fn(), countSecrets: vi.fn(), refresh: vi.fn(), toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./vault-provider", () => ({ useVault: () => ({ reset: m.reset, userId: "u1" }) }));
vi.mock("./actions", () => ({ countSecrets: m.countSecrets }));

import { logAccess, readAccessLog } from "@/features/passwords/access-log";
import { VaultResetDialog } from "./vault-reset-dialog";

const zamknij = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  logAccess("u1", "gh", "copied");
  logAccess("u2", "gh", "copied");
  m.countSecrets.mockResolvedValue({ ok: true, passwords: 22, notes: 1 });
  m.reset.mockResolvedValue({ ok: true, cleared: 23 });
});
async function pokaz() {
  render(<VaultResetDialog open onOpenChange={zamknij} />);
  await act(async () => {});
}
const wpisz = (value: string) => fireEvent.change(screen.getByLabelText("Wpisz RESETUJ, żeby potwierdzić"), { target: { value } });
const przycisk = () => screen.getByRole("button", { name: "Zresetuj sejf" });

it("liczy osobno hasła i notatki", async () => {
  await pokaz();
  expect(screen.getByText("22 hasła i 1 notatka")).toBeInTheDocument();
});

it.each([
  ["odmowa", () => m.countSecrets.mockResolvedValue({ ok: false, message: "x" })],
  ["błąd sieci", () => m.countSecrets.mockRejectedValue(new Error("siec"))],
])("%s przy liczeniu: „—”, a reset działa", async (_, ustaw) => {
  ustaw();
  await pokaz();
  expect(screen.getByText("—")).toBeInTheDocument();
  wpisz("RESETUJ");
  await act(async () => void fireEvent.click(przycisk()));
  expect(m.reset).toHaveBeenCalledOnce();
});

it("bez słowa RESETUJ nic nie robi; podwójny klik resetuje raz", async () => {
  await pokaz();
  wpisz("RESET");
  fireEvent.click(przycisk());
  expect(m.reset).not.toHaveBeenCalled();
  wpisz(" resetuj ");
  await act(async () => {
    fireEvent.click(przycisk());
    fireEvent.click(przycisk());
  });
  expect(m.reset).toHaveBeenCalledOnce();
});

it("po resecie: historia tego konta znika, okno się zamyka, dane się odświeżają", async () => {
  await pokaz();
  wpisz("RESETUJ");
  await act(async () => void fireEvent.click(przycisk()));
  expect(readAccessLog("u1", "gh")).toEqual([]);
  expect(readAccessLog("u2", "gh")).toHaveLength(1);
  expect(m.toast).toHaveBeenCalledExactlyOnceWith("Sejf zresetowany · ustaw nowe hasło główne");
  expect(zamknij).toHaveBeenCalledExactlyOnceWith(false);
  expect(m.refresh).toHaveBeenCalledOnce();
});

it("nieudany reset: okno zostaje z błędem, historia też, można ponowić", async () => {
  m.reset.mockResolvedValueOnce({ ok: false, message: "Nie udało się połączyć z sejfem. Spróbuj ponownie." });
  await pokaz();
  wpisz("RESETUJ");
  await act(async () => void fireEvent.click(przycisk()));
  expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się połączyć z sejfem. Spróbuj ponownie.");
  expect(readAccessLog("u1", "gh")).toHaveLength(1);
  expect(zamknij).not.toHaveBeenCalled();
  expect(m.refresh).not.toHaveBeenCalled();
  await act(async () => void fireEvent.click(przycisk()));
  expect(zamknij).toHaveBeenCalledExactlyOnceWith(false);
});
