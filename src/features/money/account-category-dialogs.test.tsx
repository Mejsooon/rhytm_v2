import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: {
    addTransaction: vi.fn(),
    saveAccount: vi.fn(),
    removeAccount: vi.fn(),
    undoAccount: vi.fn(),
    saveCategory: vi.fn(),
    undoCategory: vi.fn(),
    deleteCategory: vi.fn(),
    restoreCategory: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => actions);

import { AccountDialog } from "./account-dialog";
import { CategoryDialog } from "./category-dialog";
import { MonthView } from "./month-view";
import { moneyData } from "./test-data";
import { TransactionDialog } from "./transaction-dialog";

const UNDO = { id: "new", correction_id: null };
beforeEach(() => {
  vi.clearAllMocks();
  for (const action of Object.values(actions)) action.mockResolvedValue({ ok: true, id: "new", undo: UNDO });
});

const clickUndo = () => act(() => (toast.mock.lastCall![1] as { action: { onClick: () => Promise<void> } }).action.onClick());
// Intl and formatMoney insert non-breaking spaces
const plain = (s: string) => s.replace(/\s/g, " ");
const message = () => plain(toast.mock.lastCall![0] as string);
const account = (id: string) => moneyData().accounts.find((a) => a.id === id)!;
const category = (id: string) => moneyData().categories.find((c) => c.id === id)!;
const name = () => screen.getByRole("textbox", { name: "Nazwa" });
const limit = () => screen.getByRole("textbox", { name: "Limit miesięczny (opcjonalnie)" });
const click = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(screen.getByRole("button", { name }));

function openAccount(o: Partial<Parameters<typeof AccountDialog>[0]> = {}) {
  const onClose = vi.fn();
  const onCorrection = vi.fn();
  render(<AccountDialog data={moneyData()} onClose={onClose} onCorrection={onCorrection} {...o} />);
  return { user: userEvent.setup(), onClose, onCorrection };
}
function openCategory(o: Partial<Parameters<typeof CategoryDialog>[0]> = {}) {
  const onClose = vi.fn();
  render(<CategoryDialog data={moneyData()} onClose={onClose} {...o} />);
  return { user: userEvent.setup(), onClose };
}

describe("AccountDialog", () => {
  it("changing the balance 412,65 → 400 shows a difference of −12,65", async () => {
    const undo = { ...UNDO, correction_id: "correction" };
    actions.saveAccount.mockResolvedValue({ ok: true, id: "card", undo });
    const { user, onClose, onCorrection } = openAccount({ account: account("card") });
    const balance = screen.getByRole("textbox", { name: "Saldo teraz" });
    expect(balance).toHaveValue("412,65");
    await user.clear(balance);
    await user.type(balance, "400");
    expect(plain(document.body.textContent!)).toContain("Różnica −12,65 zł zapisze się dziś jako korekta.");
    await click(user, "Zapisz zmiany");
    expect(actions.saveAccount).toHaveBeenCalledWith({ id: "card", name: "Karta", kind: "card", bank: "Revolut", isDefault: true, balance: 40000, startDate: null });
    expect(message()).toBe("Saldo „Karta”: 400,00 zł · korekta −12,65 zł");
    expect(onCorrection).toHaveBeenCalledWith("correction");
    expect(onClose).toHaveBeenCalledTimes(1);
    await clickUndo();
    expect(actions.undoAccount).toHaveBeenCalledWith(undo);
  });

  it("an unchanged balance is not sent, an empty one is an error, and a negative one is allowed", async () => {
    const { user } = openAccount({ account: account("card") });
    const balance = screen.getByRole("textbox", { name: "Saldo teraz" });
    await user.clear(balance);
    await click(user, "Zapisz zmiany");
    expect(screen.getByRole("alert")).toHaveTextContent("Wpisz kwotę, np. 1250,40.");
    expect(actions.saveAccount).not.toHaveBeenCalled();
    actions.saveAccount.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
    await user.type(balance, "412,65{Enter}");
    expect(actions.saveAccount).toHaveBeenLastCalledWith(expect.objectContaining({ balance: null }));
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się zapisać.");
    await user.clear(balance);
    await user.type(balance, "−50{Enter}");
    expect(actions.saveAccount).toHaveBeenLastCalledWith(expect.objectContaining({ balance: -5000 }));
  });

  it("a new account without a balance saves null", async () => {
    const { user } = openAccount();
    await user.type(name(), " karta ");
    await click(user, "Dodaj konto");
    expect(screen.getByRole("alert")).toHaveTextContent("Masz już konto o tej nazwie.");
    await user.clear(name());
    await user.type(name(), "Portfel");
    await user.click(screen.getByRole("radio", { name: "Gotówka" }));
    await click(user, "Dodaj konto");
    expect(actions.saveAccount).toHaveBeenCalledWith({ id: undefined, name: "Portfel", kind: "cash", bank: "", isDefault: false, balance: null, startDate: null });
    expect(message()).toBe("Dodano konto „Portfel”");
  });

  it("the first balance is saved with the chosen day, without a correction", async () => {
    const { user } = openAccount({ account: { ...account("card"), startDate: null, startSetAt: null, balance: null, balanceToday: null } });
    await user.type(screen.getByRole("textbox", { name: "Saldo" }), "1 250,40");
    await user.click(screen.getByRole("button", { name: /^Data:/ }));
    await click(user, "Wczoraj");
    await click(user, "Zapisz zmiany");
    expect(actions.saveAccount).toHaveBeenCalledWith(expect.objectContaining({ balance: 125040, startDate: "2026-11-16" }));
    expect(message()).toBe("Zapisano konto „Karta”");
  });

  it("in a closed month the balance is today's", () => {
    openAccount({ data: moneyData("2026-10"), account: moneyData("2026-10").accounts[1] });
    expect(screen.getByRole("textbox", { name: "Saldo dziś, 17.11" })).toHaveValue("412,65");
  });

  it("the default account cannot be switched off, others can be switched on", async () => {
    const { user } = openAccount({ account: account("card") });
    await user.click(screen.getByRole("switch", { name: "Konto domyślne" }));
    expect(screen.getByRole("switch", { name: "Konto domyślne" })).toBeChecked();
    await click(user, "Anuluj");
    openAccount({ account: account("personal") });
    const second = screen.getAllByRole("switch", { name: "Konto domyślne" }).at(-1)!;
    await user.click(second);
    expect(second).toBeChecked();
  });

  it("an account with transactions is archived, an empty one is deleted, and the last active one stays", async () => {
    actions.removeAccount.mockResolvedValue({ ok: true, undo: UNDO, archived: true });
    const { user, onClose } = openAccount({ account: account("card") });
    await click(user, "Archiwizuj");
    expect(actions.removeAccount).toHaveBeenCalledWith("card");
    expect(message()).toBe("Zarchiwizowano konto „Karta” · transakcje zostają");
    expect(onClose).toHaveBeenCalledTimes(1);
    await clickUndo();
    expect(actions.undoAccount).toHaveBeenCalledWith(UNDO);
  });

  it("an empty account has \"Usuń konto\", and the last active one has neither button", () => {
    openAccount({ account: { ...account("card"), hasTx: false } });
    expect(screen.getByRole("button", { name: "Usuń konto" })).toBeInTheDocument();
    const accounts = moneyData().accounts.map((a) => ({ ...a, archived: a.id !== "card" }));
    openAccount({ data: moneyData("2026-11", { accounts }), account: account("card") });
    expect(within(screen.getAllByRole("dialog").at(-1)!).queryByRole("button", { name: /Archiwizuj|Usuń/ })).toBeNull();
  });
});

describe("CategoryDialog", () => {
  it("new: first free color, limit in whole zloty, a repeated name is an error", async () => {
    const { user } = openCategory();
    expect(screen.getByRole("radio", { name: "Kolor różowy" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Kolor zielony (już używany)" })).not.toBeChecked();
    await user.type(name(), "TRANSPORT{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Taka kategoria już jest.");
    await user.clear(name());
    await user.type(name(), "Zwierzęta");
    await user.type(limit(), "9,99{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Podaj kwotę od 10 zł albo zostaw puste.");
    expect(actions.saveCategory).not.toHaveBeenCalled();
    await user.clear(limit());
    await user.type(limit(), "120,60{Enter}");
    expect(actions.saveCategory).toHaveBeenCalledWith({ id: undefined, name: "Zwierzęta", color: "#be185d", limit: 12100 });
    expect(message()).toBe("Dodano kategorię „Zwierzęta”");
    await clickUndo();
    expect(actions.undoCategory).toHaveBeenCalledWith(UNDO);
  });

  it("\"Stałe płatności\": name locked, no \"Usuń\", an empty field stays automatic", async () => {
    const { user } = openCategory({ category: category("fixed") });
    expect(name()).toBeDisabled();
    expect(limit()).toHaveAttribute("placeholder", "automatyczny");
    expect(screen.queryByRole("button", { name: "Usuń" })).toBeNull();
    await click(user, "Zapisz zmiany");
    expect(actions.saveCategory).toHaveBeenCalledWith({ id: "fixed", name: "Stałe płatności", color: "#a16207", limit: null });
  });

  it("in a closed month shows the current month's limit and says when the change takes effect", () => {
    openCategory({ data: moneyData("2026-10"), category: category("food") });
    // October had 950
    expect(limit()).toHaveValue("1000");
    expect(limit()).toHaveAccessibleDescription(/Zmiana działa od listopada\.$/);
  });

  it("a category with transactions asks where to move them", async () => {
    actions.deleteCategory.mockResolvedValue({ ok: true, moved: ["t1", "t2"] });
    // In November Sport has no expenses, but it has some in earlier months
    const { user, onClose } = openCategory({ category: category("sport") });
    await click(user, "Usuń");
    expect(actions.deleteCategory).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Usunąć „Sport i zdrowie”?" })).toHaveAccessibleDescription("Ma 2 transakcje. Wybierz, dokąd je przenieść.");
    const targets = within(screen.getByRole("radiogroup", { name: "Przenieś do" }));
    expect(targets.getByRole("radio", { name: "Inne" })).toBeChecked();
    expect(targets.queryByRole("radio", { name: /Stałe|Sport/ })).toBeNull();
    await click(user, "Wróć");
    expect(onClose).not.toHaveBeenCalled();
    await click(user, "Usuń");
    await user.click(screen.getByRole("radio", { name: "Transport" }));
    await click(user, "Przenieś i usuń");
    expect(actions.deleteCategory).toHaveBeenCalledWith("sport", "trans");
    expect(message()).toBe("Usunięto „Sport i zdrowie” · 2 transakcje w „Transport”");
    await clickUndo();
    expect(actions.restoreCategory).toHaveBeenCalledWith("sport", ["t1", "t2"], "trans");
  });

  it("a category without transactions disappears at once", async () => {
    const empty = { id: "empty", name: "Zwierzęta", color: "#0e7490", system: null };
    actions.deleteCategory.mockResolvedValue({ ok: true, moved: [] });
    const { user, onClose } = openCategory({ data: moneyData("2026-11", { categories: [...moneyData().categories, empty] }), category: empty });
    await click(user, "Usuń");
    expect(actions.deleteCategory).toHaveBeenCalledWith("empty", "misc");
    expect(message()).toBe("Usunięto kategorię „Zwierzęta”");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a new category from the transaction dialog gets selected and the amount stays", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const dialog = (data: ReturnType<typeof moneyData>) => <TransactionDialog data={data} onClose={onClose} onSaved={vi.fn()} />;
    const { rerender } = render(dialog(moneyData()));
    await user.type(screen.getByRole("textbox", { name: "Kwota" }), "64,90");
    await user.type(screen.getByRole("textbox", { name: "Opis" }), "Karma");
    await click(user, "Dalej");
    await click(user, "+ Nowa");
    await user.keyboard("{Escape}");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "+ Nowa" })).toHaveFocus();
    await click(user, "+ Nowa");
    await user.type(name(), "Zwierzęta{Enter}");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^Zmień: 64,90/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Zwierzęta" })).toBeChecked();
    // "Cofnij" in the category toast does not close the transaction dialog
    const toasts = document.body.appendChild(document.createElement("div"));
    toasts.setAttribute("data-sonner-toaster", "");
    await userEvent.setup({ pointerEventsCheck: 0 }).click(toasts);
    toasts.remove();
    expect(onClose).not.toHaveBeenCalled();
    // After a data refresh it is not there twice
    const { categories } = moneyData();
    rerender(dialog(moneyData("2026-11", { categories: [...categories, { id: "new", name: "Zwierzęta", color: "#0e7490", system: null }] })));
    expect(screen.getByRole("radio", { name: "Zwierzęta" })).toBeChecked();
    await click(user, "Dodaj transakcję");
    expect(actions.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ amount: 6490, description: "Karma", categoryId: "new" }));
    // An undone category is gone from the data: the default one returns
    rerender(dialog(moneyData()));
    expect(screen.getByRole("radio", { name: "Jedzenie i zakupy" })).toBeChecked();
  });

  it("\"Podróże\": no limit, deleting or renaming; no other category can be moved there", async () => {
    const category = (id: string) => moneyData().categories.find((c) => c.id === id);
    // A limit from when it was a regular category does not come back with a color change
    const limits = [{ categoryId: "trip", month: "2026-10", amount: 50000 }];
    const { user } = openCategory({ data: moneyData("2026-11", { limits }), category: category("trip") });
    expect(name()).toBeDisabled();
    expect(screen.queryByRole("textbox", { name: /Limit/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Usuń" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(actions.saveCategory).toHaveBeenCalledWith({ id: "trip", name: "Podróże", color: "#0e7490", limit: null });
  });

  it("\"Podróże\" are not a target when deleting a category", async () => {
    const { user } = openCategory({ category: moneyData().categories.find((c) => c.id === "fun") });
    await user.click(screen.getByRole("button", { name: "Usuń" }));
    expect(screen.getByRole("radio", { name: "Inne" })).toBeChecked();
    expect(screen.queryByRole("radio", { name: "Podróże" })).toBeNull();
  });
});

it("a deleted category leaves the filter and does not return after \"Cofnij\"", async () => {
  const user = userEvent.setup();
  const { rerender } = render(<MonthView data={moneyData()} />);
  await user.click(screen.getByRole("button", { name: /^Transport · / }));
  expect(screen.getByRole("region", { name: /Transport · 2/ })).toBeInTheDocument();
  rerender(<MonthView data={moneyData("2026-11", { categories: moneyData().categories.filter((c) => c.id !== "trans") })} />);
  rerender(<MonthView data={moneyData()} />);
  expect(screen.getByRole("button", { name: /^Transport · / })).toHaveAttribute("aria-pressed", "false");
  expect(screen.queryByRole("button", { name: /^Usuń filtr/ })).toBeNull();
});

it("the account row and the category pencil open their dialogs", async () => {
  const user = userEvent.setup();
  render(<MonthView data={moneyData()} />);
  await click(user, "Konta");
  await user.click(screen.getByRole("button", { name: /^Karta, saldo/ }));
  expect(screen.getByRole("dialog", { name: "Konto „Karta”" })).toBeInTheDocument();
  // The block closed before the dialog, so focus goes back to its button
  await user.keyboard("{Escape}");
  expect(screen.getByRole("button", { name: "Konta" })).toHaveFocus();
  await click(user, "Edytuj kategorię: Rozrywka");
  expect(screen.getByRole("dialog", { name: "Kategoria „Rozrywka”" })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  await click(user, "Konta");
  await click(user, "Dodaj konto");
  expect(screen.getByRole("dialog", { name: "Nowe konto" })).toBeInTheDocument();
});
