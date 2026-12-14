import { Activity } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { toast, vault } = vi.hoisted(() => ({ toast: vi.fn(), vault: { setup: vi.fn() } }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./actions", () => ({}));
vi.mock("./vault-provider", () => ({ useVault: () => vault }));

import { VaultSetup } from "./vault-setup";

const DOBRE = "Dobre-haslo-glowne-1";
beforeEach(() => {
  vi.resetAllMocks();
  vault.setup.mockResolvedValue({ ok: true });
});

const haslo = () => screen.getByLabelText("Hasło główne");
const powtorz = () => screen.getByLabelText("Powtórz hasło");
const utworz = () => screen.getByRole("button", { name: "Utwórz sejf" });
function wpisz(a: string, b = a) {
  fireEvent.change(haslo(), { target: { value: a } });
  fireEvent.change(powtorz(), { target: { value: b } });
}
const wyslij = () => act(async () => void fireEvent.click(utworz()));

it("menedżer haseł: nowe hasło pod osobną nazwą, nie pod kontem", () => {
  render(<VaultSetup />);
  for (const p of [haslo(), powtorz()]) {
    expect(p).toHaveAttribute("type", "password");
    expect(p).toHaveAttribute("autocomplete", "new-password");
  }
  const uzytkownik = haslo().closest("form")!.querySelector('input[autocomplete="username"]');
  expect(uzytkownik).toHaveValue("Sejf rhytm (hasło główne)");
  expect(uzytkownik).toHaveAttribute("readonly");
  expect(uzytkownik).toHaveAttribute("hidden");
  expect(uzytkownik).toHaveAttribute("aria-hidden", "true");
  expect(uzytkownik).toHaveAttribute("tabindex", "-1");
});

it.each([
  ["długie z samych małych liter", "bardzodlugiehaslozmalychliter"],
  ["bez symbolu, choć z polskimi znakami", "Zażółćgęśląjaźń1"],
  ["bez cyfry", "Dobre-haslo-glowne"],
  ["za krótkie", "Dobre-has-1"],
])("%s: nie przechodzi", async (_, h) => {
  render(<VaultSetup />);
  wpisz(h);
  fireEvent.click(screen.getByRole("checkbox"));
  expect(utworz()).toHaveAttribute("aria-disabled", "true");
  await wyslij();
  expect(vault.setup).not.toHaveBeenCalled();
  expect(haslo()).toHaveAttribute("aria-invalid", "true");
});

it("bez zgody albo z innym powtórzeniem nie tworzy sejfu", async () => {
  render(<VaultSetup />);
  wpisz(DOBRE, "");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  await wyslij();
  expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Powtórz hasło.", "Zaznacz, że rozumiesz."]);
  wpisz(DOBRE);
  await wyslij();
  expect(screen.getByRole("alert")).toHaveTextContent("Zaznacz, że rozumiesz.");
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  wpisz(DOBRE, `${DOBRE}x`);
  expect(screen.getByText("Hasła się różnią.")).toBeInTheDocument();
  await wyslij();
  expect(vault.setup).not.toHaveBeenCalled();
});

it("wszystko spełnione: jeden sejf, puste pola, komunikat", async () => {
  render(<VaultSetup />);
  // Wielka litera tylko polska też się liczy
  wpisz("źródło-Żabki-12");
  fireEvent.click(screen.getByRole("checkbox"));
  expect(utworz()).toHaveAttribute("aria-disabled", "false");
  fireEvent.click(utworz());
  await wyslij();
  expect(vault.setup).toHaveBeenCalledExactlyOnceWith("źródło-Żabki-12");
  expect(haslo()).toHaveValue("");
  expect(powtorz()).toHaveValue("");
  expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf utworzony · hasła i notatki szyfrujemy w tej przeglądarce");
});

it("błąd tworzenia: komunikat zamiast sukcesu", async () => {
  vault.setup.mockResolvedValue({ ok: false, message: "Nie udało się połączyć z sejfem. Spróbuj ponownie." });
  render(<VaultSetup />);
  wpisz(DOBRE);
  fireEvent.click(screen.getByRole("checkbox"));
  await wyslij();
  expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się połączyć z sejfem. Spróbuj ponownie.");
  expect(toast).not.toHaveBeenCalled();
});

it("sejf powstał gdzie indziej: komunikat w toaście, bo karta znika", async () => {
  vault.setup.mockResolvedValue({ ok: false, reason: "exists", message: "Sejf już istnieje. Odblokuj go hasłem głównym." });
  render(<VaultSetup />);
  wpisz(DOBRE);
  fireEvent.click(screen.getByRole("checkbox"));
  await wyslij();
  expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf już istnieje. Odblokuj go hasłem głównym.");
});

it("wyjście z ekranu czyści pola i zgodę", async () => {
  const ekran = (mode: "visible" | "hidden") => (
    <Activity mode={mode}>
      <VaultSetup />
    </Activity>
  );
  const { rerender } = render(ekran("visible"));
  wpisz(DOBRE);
  fireEvent.click(screen.getByRole("checkbox"));
  await act(async () => rerender(ekran("hidden")));
  expect(haslo()).toHaveValue("");
  expect(powtorz()).toHaveValue("");
  await act(async () => rerender(ekran("visible")));
  expect(haslo()).toHaveValue("");
  expect(screen.getByRole("checkbox")).not.toBeChecked();
});

it("„Anuluj” jest tylko z onCancel", () => {
  const onCancel = vi.fn();
  const { rerender } = render(<VaultSetup />);
  expect(screen.queryByRole("button", { name: "Anuluj" })).not.toBeInTheDocument();
  rerender(<VaultSetup onCancel={onCancel} />);
  fireEvent.click(screen.getByRole("button", { name: "Anuluj" }));
  expect(onCancel).toHaveBeenCalledOnce();
});
