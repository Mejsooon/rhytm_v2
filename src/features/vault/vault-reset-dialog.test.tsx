import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ reset: vi.fn(), countSecrets: vi.fn(), refresh: vi.fn(), toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./vault-provider", () => ({ useVault: () => ({ reset: m.reset, userId: "u1" }) }));
vi.mock("./actions", () => ({ countSecrets: m.countSecrets }));

import { logAccess, readAccessLog } from "@/features/passwords/access-log";
import { VaultResetDialog } from "./vault-reset-dialog";

const close = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  logAccess("u1", "gh", "copied");
  logAccess("u2", "gh", "copied");
  m.countSecrets.mockResolvedValue({ ok: true, passwords: 22, notes: 1 });
  m.reset.mockResolvedValue({ ok: true, cleared: 23 });
});
async function show() {
  render(<VaultResetDialog open onOpenChange={close} />);
  await act(async () => {});
}
const fill = (value: string) => fireEvent.change(screen.getByLabelText("Wpisz RESETUJ, żeby potwierdzić"), { target: { value } });
const button = () => screen.getByRole("button", { name: "Zresetuj sejf" });

it("counts passwords and notes separately", async () => {
  await show();
  expect(screen.getByText("22 hasła i 1 notatka")).toBeInTheDocument();
});

it.each([
  ["a refusal", () => m.countSecrets.mockResolvedValue({ ok: false, message: "x" })],
  ["a network error", () => m.countSecrets.mockRejectedValue(new Error("siec"))],
])("%s while counting: \"—\", and the reset works", async (_, apply) => {
  apply();
  await show();
  expect(screen.getByText("—")).toBeInTheDocument();
  fill("RESETUJ");
  await act(async () => void fireEvent.click(button()));
  expect(m.reset).toHaveBeenCalledOnce();
});

it("without the word \"RESETUJ\" does nothing; a double click resets once", async () => {
  await show();
  fill("RESET");
  fireEvent.click(button());
  expect(m.reset).not.toHaveBeenCalled();
  fill(" resetuj ");
  await act(async () => {
    fireEvent.click(button());
    fireEvent.click(button());
  });
  expect(m.reset).toHaveBeenCalledOnce();
});

it("after the reset: this account's history is gone, the dialog closes, the data refreshes", async () => {
  await show();
  fill("RESETUJ");
  await act(async () => void fireEvent.click(button()));
  expect(readAccessLog("u1", "gh")).toEqual([]);
  expect(readAccessLog("u2", "gh")).toHaveLength(1);
  expect(m.toast).toHaveBeenCalledExactlyOnceWith("Sejf zresetowany · ustaw nowe hasło główne");
  expect(close).toHaveBeenCalledExactlyOnceWith(false);
  expect(m.refresh).toHaveBeenCalledOnce();
});

it("a failed reset: the dialog stays with an error, so does the history, and it can be retried", async () => {
  m.reset.mockResolvedValueOnce({ ok: false, message: "Nie udało się połączyć z sejfem. Spróbuj ponownie." });
  await show();
  fill("RESETUJ");
  await act(async () => void fireEvent.click(button()));
  expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się połączyć z sejfem. Spróbuj ponownie.");
  expect(readAccessLog("u1", "gh")).toHaveLength(1);
  expect(close).not.toHaveBeenCalled();
  expect(m.refresh).not.toHaveBeenCalled();
  await act(async () => void fireEvent.click(button()));
  expect(close).toHaveBeenCalledExactlyOnceWith(false);
});
