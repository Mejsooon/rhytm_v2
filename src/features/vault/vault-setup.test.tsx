import { Activity } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { toast, vault } = vi.hoisted(() => ({ toast: vi.fn(), vault: { setup: vi.fn() } }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./actions", () => ({}));
vi.mock("./vault-provider", () => ({ useVault: () => vault }));

import { VaultSetup } from "./vault-setup";

const GOOD = "Dobre-haslo-glowne-1";
beforeEach(() => {
  vi.resetAllMocks();
  vault.setup.mockResolvedValue({ ok: true });
});

const password = () => screen.getByLabelText("Hasło główne");
const repeated = () => screen.getByLabelText("Powtórz hasło");
const createButton = () => screen.getByRole("button", { name: "Utwórz sejf" });
function fill(a: string, b = a) {
  fireEvent.change(password(), { target: { value: a } });
  fireEvent.change(repeated(), { target: { value: b } });
}
const submit = () => act(async () => void fireEvent.click(createButton()));

it("password manager: the new password goes under a separate name, not under the account", () => {
  render(<VaultSetup />);
  for (const p of [password(), repeated()]) {
    expect(p).toHaveAttribute("type", "password");
    expect(p).toHaveAttribute("autocomplete", "new-password");
  }
  const username = password().closest("form")!.querySelector('input[autocomplete="username"]');
  expect(username).toHaveValue("Sejf rhytm (hasło główne)");
  expect(username).toHaveAttribute("readonly");
  expect(username).toHaveAttribute("hidden");
  expect(username).toHaveAttribute("aria-hidden", "true");
  expect(username).toHaveAttribute("tabindex", "-1");
});

it.each([
  ["long, only lower case", "bardzodlugiehaslozmalychliter"],
  ["no symbol, though with Polish letters", "Zażółćgęśląjaźń1"],
  ["no digit", "Dobre-haslo-glowne"],
  ["too short", "Dobre-has-1"],
])("%s: does not pass", async (_, value) => {
  render(<VaultSetup />);
  fill(value);
  fireEvent.click(screen.getByRole("checkbox"));
  expect(createButton()).toHaveAttribute("aria-disabled", "true");
  await submit();
  expect(vault.setup).not.toHaveBeenCalled();
  expect(password()).toHaveAttribute("aria-invalid", "true");
});

it("without consent or with a different repetition does not create a vault", async () => {
  render(<VaultSetup />);
  fill(GOOD, "");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  await submit();
  expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Powtórz hasło.", "Zaznacz, że rozumiesz."]);
  fill(GOOD);
  await submit();
  expect(screen.getByRole("alert")).toHaveTextContent("Zaznacz, że rozumiesz.");
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  fill(GOOD, `${GOOD}x`);
  expect(screen.getByText("Hasła się różnią.")).toBeInTheDocument();
  await submit();
  expect(vault.setup).not.toHaveBeenCalled();
});

it("everything met: one vault, empty fields, a message", async () => {
  render(<VaultSetup />);
  // An upper case letter counts even if it is a Polish one
  fill("źródło-Żabki-12");
  fireEvent.click(screen.getByRole("checkbox"));
  expect(createButton()).toHaveAttribute("aria-disabled", "false");
  fireEvent.click(createButton());
  await submit();
  expect(vault.setup).toHaveBeenCalledExactlyOnceWith("źródło-Żabki-12");
  expect(password()).toHaveValue("");
  expect(repeated()).toHaveValue("");
  expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf utworzony · hasła i notatki szyfrujemy w tej przeglądarce");
});

it("a creation error: a message instead of success", async () => {
  vault.setup.mockResolvedValue({ ok: false, message: "Nie udało się połączyć z sejfem. Spróbuj ponownie." });
  render(<VaultSetup />);
  fill(GOOD);
  fireEvent.click(screen.getByRole("checkbox"));
  await submit();
  expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się połączyć z sejfem. Spróbuj ponownie.");
  expect(toast).not.toHaveBeenCalled();
});

it("the vault was created elsewhere: the message is in a toast, because the card disappears", async () => {
  vault.setup.mockResolvedValue({ ok: false, reason: "exists", message: "Sejf już istnieje. Odblokuj go hasłem głównym." });
  render(<VaultSetup />);
  fill(GOOD);
  fireEvent.click(screen.getByRole("checkbox"));
  await submit();
  expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf już istnieje. Odblokuj go hasłem głównym.");
});

it("leaving the screen clears the fields and the consent", async () => {
  const tree = (mode: "visible" | "hidden") => (
    <Activity mode={mode}>
      <VaultSetup />
    </Activity>
  );
  const { rerender } = render(tree("visible"));
  fill(GOOD);
  fireEvent.click(screen.getByRole("checkbox"));
  await act(async () => rerender(tree("hidden")));
  expect(password()).toHaveValue("");
  expect(repeated()).toHaveValue("");
  await act(async () => rerender(tree("visible")));
  expect(password()).toHaveValue("");
  expect(screen.getByRole("checkbox")).not.toBeChecked();
});

it("\"Anuluj\" is there only with onCancel", () => {
  const onCancel = vi.fn();
  const { rerender } = render(<VaultSetup />);
  expect(screen.queryByRole("button", { name: "Anuluj" })).not.toBeInTheDocument();
  rerender(<VaultSetup onCancel={onCancel} />);
  fireEvent.click(screen.getByRole("button", { name: "Anuluj" }));
  expect(onCancel).toHaveBeenCalledOnce();
});
