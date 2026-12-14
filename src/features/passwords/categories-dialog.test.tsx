import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje, vault } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn(), getToasts: () => [] }),
  akcje: { saveCategory: vi.fn(), deleteCategory: vi.fn(), undoDeleteCategory: vi.fn() },
  vault: { status: "odblokowany" },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./category-actions", () => akcje);
vi.mock("@/features/vault/vault-provider", () => ({ useVault: () => ({ ...vault }) }));

import { CategoriesDialog } from "./categories-dialog";
import type { Entry, PasswordsData } from "./model";

const UNDO = { id: "u" };
const wpis = (id: string, categoryId: string): Entry => ({
  id,
  version: "v",
  service: id,
  login: "l",
  url: "",
  categoryId,
  password: null,
  note: null,
  changed: "2026-10-02",
  tfa: false,
});
const dane = (o: Partial<PasswordsData> = {}): PasswordsData => ({
  blockId: "b",
  fields: { service: "", login: "", password: "", url: "", category: "", note: "", changed: "", tfa: "" },
  categories: [
    { id: "praca", name: "Praca" },
    { id: "dom", name: "Prywatne" },
    { id: "puste", name: "Puste" },
  ],
  defaultCategoryId: "dom",
  entries: [wpis("a", "praca"), wpis("b", "praca"), wpis("c", "dom")],
  lastAddedCategoryId: null,
  today: "2026-11-17",
  timezone: "Europe/Warsaw",
  ...o,
});

const przycisk = (nazwa: string | RegExp) => screen.getByRole("button", { name: nazwa });
const teksty = () => toast.mock.calls.map((c) => c[0]);
const pokaz = (o: Partial<PasswordsData> = {}) => render(<CategoriesDialog data={dane(o)} onClose={vi.fn()} />);

beforeEach(() => {
  vi.resetAllMocks();
  vault.status = "odblokowany";
  akcje.saveCategory.mockResolvedValue({ ok: true, id: "nowa" });
  akcje.deleteCategory.mockResolvedValue({ ok: true, undo: UNDO });
  akcje.undoDeleteCategory.mockResolvedValue({ ok: true });
});

describe("Kategorie", () => {
  it("pusta kategoria znika od razu, a „Cofnij” woła cofnięcie z danymi z usunięcia", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(przycisk("Usuń kategorię: Puste"));
    expect(akcje.deleteCategory).toHaveBeenCalledExactlyOnceWith("puste", null);
    expect(teksty()).toEqual(["Usunięto kategorię „Puste”"]);
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(akcje.undoDeleteCategory).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("kategoria z hasłami pyta o cel (domyślnie „Prywatne”) i wysyła wybrany", async () => {
    const user = userEvent.setup();
    pokaz({ categories: [...dane().categories, { id: "bank", name: "Bankowość" }] });
    await user.click(przycisk("Usuń kategorię: Praca"));
    const pytanie = within(screen.getByRole("dialog", { name: "Usunąć „Praca”?" }));
    expect(pytanie.getByText("Ma 2 hasła. Wybierz, dokąd je przenieść.")).toBeInTheDocument();
    expect(pytanie.getByRole("radio", { name: "Prywatne" })).toBeChecked();
    await user.click(pytanie.getByRole("button", { name: "Wróć" }));
    expect(akcje.deleteCategory).not.toHaveBeenCalled();

    await user.click(przycisk("Usuń kategorię: Praca"));
    await user.click(screen.getByRole("radio", { name: "Bankowość" }));
    await user.click(przycisk("Przenieś i usuń"));
    expect(akcje.deleteCategory).toHaveBeenCalledExactlyOnceWith("praca", "bank");
    expect(teksty()).toEqual(["Usunięto kategorię „Praca” · 2 hasła w „Bankowość”"]);
  });

  it("„Cofnij” dodania usuwa nową kategorię, a zmiany nazwy przywraca poprzednią", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(przycisk("Nowa kategoria"));
    await user.type(screen.getByRole("textbox", { name: "Nowa kategoria" }), "Bankowość{Enter}");
    expect(teksty()).toEqual(["Dodano kategorię „Bankowość”"]);
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(akcje.deleteCategory).toHaveBeenCalledExactlyOnceWith("nowa", null);

    akcje.saveCategory.mockResolvedValue({ ok: true, id: "puste", before: { id: "puste", name: "Puste" } });
    await user.click(przycisk("Edytuj kategorię: Puste"));
    const nazwa = screen.getByRole("textbox", { name: "Nazwa kategorii" });
    await user.clear(nazwa);
    await user.type(nazwa, "Pełne{Enter}");
    expect(akcje.saveCategory).toHaveBeenLastCalledWith({ id: "puste", name: "Pełne" });
    expect(teksty().at(-1)).toBe("Zapisano kategorię „Pełne”");
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(akcje.saveCategory).toHaveBeenLastCalledWith({ id: "puste", name: "Puste" });
  });

  it("nieudane usunięcie: błąd i świeże dane", async () => {
    akcje.deleteCategory.mockResolvedValue({ ok: false, message: "Ta kategoria ma hasła. Wybierz, dokąd je przenieść." });
    const user = userEvent.setup();
    pokaz();
    await user.click(przycisk("Usuń kategorię: Puste"));
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Ta kategoria ma hasła. Wybierz, dokąd je przenieść.");
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("powtórzona nazwa zostaje w formularzu, a jedyna kategoria nie ma kosza", async () => {
    const user = userEvent.setup();
    const { unmount } = pokaz();
    await user.click(przycisk("Edytuj kategorię: Puste"));
    await user.clear(screen.getByRole("textbox", { name: "Nazwa kategorii" }));
    await user.type(screen.getByRole("textbox", { name: "Nazwa kategorii" }), "PRACA{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Taka kategoria już jest.");
    expect(akcje.saveCategory).not.toHaveBeenCalled();
    unmount();

    pokaz({ categories: [{ id: "dom", name: "Prywatne" }] });
    expect(screen.queryByRole("button", { name: /^Usuń kategorię/ })).not.toBeInTheDocument();
  });
});
