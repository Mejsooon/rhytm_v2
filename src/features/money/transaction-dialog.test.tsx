import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: {
    addTransaction: vi.fn(),
    updateTransaction: vi.fn(),
    discardTransaction: vi.fn(),
    addSubscription: vi.fn(),
    undoAddSubscription: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => actions);
vi.mock("./subscription-actions", () => actions);

import type { MoneyData } from "./model";
import { moneyData, tripMoneyData } from "./test-data";
import { TransactionDialog } from "./transaction-dialog";

beforeEach(() => {
  vi.clearAllMocks();
  for (const action of Object.values(actions)) action.mockResolvedValue({ ok: true, id: "new" });
});

const clickUndo = () => act(() => (toast.mock.lastCall![1] as { action: { onClick: () => Promise<void> } }).action.onClick());
const amount = () => screen.getByRole("textbox", { name: /Kwota|Cena za cykl/ });
const description = () => screen.getByRole("textbox", { name: /Opis|Nazwa subskrypcji/ });
const pick = (group: string, name: string) => within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name });
// Intl and formatMoney insert non-breaking spaces
const text = (el: HTMLElement) => el.textContent?.replace(/\s/g, " ");

// Adding has two steps: the amount and description, then the rest
async function toSecondStep(user: ReturnType<typeof userEvent.setup>, value: string, name?: string) {
  await user.type(amount(), value);
  if (name) await user.type(description(), name);
  await user.click(screen.getByRole("button", { name: "Dalej" }));
}

function openDialog(o: Partial<Parameters<typeof TransactionDialog>[0]> = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<TransactionDialog data={moneyData()} onClose={onClose} onSaved={onSaved} {...o} />);
  return { user: userEvent.setup(), onClose, onSaved };
}

describe("TransactionDialog", () => {
  it("an empty amount and description show errors and save nothing", async () => {
    const { user, onClose } = openDialog();
    await user.click(screen.getByRole("button", { name: "Dalej" }));
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
      "Wpisz kwotę większą od zera, np. 24,50.",
      "Dodaj krótki opis, np. nazwę sklepu.",
    ]);
    expect(amount()).toHaveFocus();
    await user.type(amount(), "0{Enter}");
    expect(screen.getByRole("dialog", { name: "Ile i na co?" })).toBeInTheDocument();
    expect(actions.addTransaction).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("the second step keeps the first one's choices, and its crumb goes back", async () => {
    const { user } = openDialog();
    await toSecondStep(user, "64,90", "Rossmann");
    expect(screen.getByRole("dialog", { name: "Gdzie to zapisać?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Zmień: 64,90/ }));
    expect(amount()).toHaveValue("64,90");
    expect(description()).toHaveValue("Rossmann");
  });

  it("two quick clicks save once", async () => {
    let respond: (result: { ok: true; id: string }) => void = () => {};
    actions.addTransaction.mockReturnValue(new Promise((r) => (respond = r)));
    const { user, onClose, onSaved } = openDialog();
    await user.type(amount(), "64,90");
    // Enter and two clicks before the server's response
    await user.type(description(), "Rossmann{Enter}");
    await user.dblClick(screen.getByRole("button", { name: "Dodaj transakcję" }));
    expect(actions.addTransaction).toHaveBeenCalledTimes(1);
    expect(actions.addTransaction).toHaveBeenCalledWith({
      kind: "expense",
      amount: 6490,
      date: "2026-11-17",
      description: "Rossmann",
      categoryId: "food",
      incomeOther: false,
      accountId: "card",
      toAccountId: null,
      tripId: null,
    });
    await act(async () => respond({ ok: true, id: "new" }));
    expect(onSaved).toHaveBeenCalledWith("new");
    expect(onClose).toHaveBeenCalledTimes(1);
    await clickUndo();
    expect(actions.discardTransaction).toHaveBeenCalledWith("new");
  });

  it("preview: 64,90 for \"Jedzenie\" → 437 PLN of 1 000 PLN, 563,20 will be left", async () => {
    const { user } = openDialog();
    await toSecondStep(user, "64,90", "Rossmann");
    expect(text(screen.getByRole("group", { name: "Budżet po zapisie" }))).toBe(
      "Budżet: Jedzenie i zakupy437 zł / 1 000 złZostanie 563,20 zł do końca miesiąca.",
    );
    // The automatic limit of fixed payments grows with the expense: only the renewals to the end of the month are left
    await user.click(pick("Kategoria", "Stałe płatności"));
    expect(text(screen.getByRole("group", { name: "Budżet po zapisie" }))).toContain("Zostanie 72,99 zł");
    await user.click(pick("Kategoria", "Inne"));
    expect(screen.queryByRole("group", { name: "Budżet po zapisie" })).toBeNull();
  });

  it("an edit counts the budget without the edited entry", () => {
    const lidl = moneyData().txs.find((t) => t.description === "Lidl")!;
    openDialog({ edit: lidl });
    expect(text(screen.getByRole("group", { name: "Budżet po zapisie" }))).toContain("Zostanie 628,10 zł");
  });

  it("the target account is never the same as the source", async () => {
    const { user } = openDialog();
    await user.click(pick("Rodzaj", "Przelew"));
    await toSecondStep(user, "7000");
    expect(screen.getByRole("dialog", { name: "Między którymi kontami?" })).toBeInTheDocument();
    expect(pick("Na konto", "Oszczędności")).toBeChecked();
    // Choosing the target account as the source swaps them
    await user.click(pick("Z konta", "Oszczędności"));
    expect(pick("Na konto", "Karta")).toBeChecked();
    expect(within(screen.getByRole("radiogroup", { name: "Na konto" })).queryByRole("radio", { name: "Oszczędności" })).toBeNull();
    expect(text(screen.getByRole("group", { name: "Salda po przelewie" }))).toBe(
      "Oszczędności6 200,00 zł → −800,00 złKarta412,65 zł → 7 412,65 złNa koncie „Oszczędności” zejdziesz poniżej zera. Możesz zapisać mimo to.",
    );
    await user.click(screen.getByRole("button", { name: "Zapisz przelew" }));
    expect(actions.addTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "transfer", accountId: "savings", toAccountId: "card", description: "" }),
    );
  });

  it("no transfer with one active account, and an archived account cannot be chosen", () => {
    const accounts = moneyData().accounts.map((a) => ({ ...a, archived: a.id !== "card" }));
    openDialog({ data: moneyData("2026-11", { accounts }) });
    expect(screen.queryByRole("radio", { name: "Przelew" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Konto osobiste" })).toBeNull();
  });

  it("a transfer before the account's start day does not move its balance", async () => {
    const accounts: MoneyData["accounts"] = moneyData().accounts.map((a) => (a.id === "card" ? { ...a, startDate: "2026-11-17" } : a));
    const { user } = openDialog({ data: moneyData("2026-11", { accounts }) });
    await user.click(pick("Rodzaj", "Przelew"));
    await toSecondStep(user, "100");
    await user.click(screen.getByRole("radio", { name: "Wczoraj" }));
    expect(screen.getByText("Sprzed salda startowego konta „Karta”, więc nie zmieni jego stanu.")).toBeInTheDocument();
    expect(text(screen.getByRole("group", { name: "Salda po przelewie" }))).toContain("Karta412,65 zł → 412,65 złOszczędności6 200,00 zł → 6 300,00 zł");
  });

  it("\"Cofnij\" after an edit sends the previous values", async () => {
    const lidl = moneyData().txs.find((t) => t.description === "Lidl")!;
    const before = { kind: "expense", amount: 14270, date: "2026-11-14", description: "Lidl", categoryId: "food", incomeOther: false, accountId: "card", toAccountId: null, tripId: null };
    actions.updateTransaction.mockResolvedValue({ ok: true, before });
    const { user, onSaved } = openDialog({ edit: lidl });
    await user.clear(amount());
    await user.type(amount(), "150{Enter}");
    expect(actions.updateTransaction).toHaveBeenCalledWith(lidl.id, { ...before, amount: 15000 });
    expect(onSaved).not.toHaveBeenCalled();
    await clickUndo();
    expect(actions.updateTransaction).toHaveBeenLastCalledWith(lidl.id, before);
  });

  it("a fixed payment saves a subscription, and \"Cofnij\" deletes it", async () => {
    const { user, onSaved } = openDialog();
    await user.click(pick("Rodzaj", "Stała płatność"));
    await toSecondStep(user, "120", "HBO Max");
    expect(screen.getByRole("dialog", { name: "Kiedy następna płatność?" })).toBeInTheDocument();
    await user.click(pick("Cykl", "Rocznie"));
    expect(text(screen.getByRole("group", { name: "Stałe koszty po dodaniu" }))).toContain("po dodaniu +10,00 zł");
    await user.click(screen.getByRole("radio", { name: "17.12" }));
    await user.click(screen.getByRole("button", { name: "Dodaj subskrypcję" }));
    expect(actions.addSubscription).toHaveBeenCalledWith({
      name: "HBO Max",
      price: 12000,
      cycle: "year",
      next: "2026-12-17",
      kindId: null,
      remind: true,
      accountId: "card",
    });
    expect(onSaved).not.toHaveBeenCalled();
    await clickUndo();
    expect(actions.undoAddSubscription).toHaveBeenCalledWith("new");
  });

  it("tomorrow cannot be chosen, and an entry in another month says where it went", async () => {
    const { user } = openDialog();
    // Enter in the first step goes to the second
    await user.type(amount(), "10");
    await user.type(description(), "Kawa{Enter}");
    await user.click(screen.getByRole("button", { name: /^Data:/ }));
    expect(screen.getByRole("button", { name: /18 listopada/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /previous|poprzedni/i }));
    await user.click(screen.getByRole("button", { name: /30 października/ }));
    await user.click(screen.getByRole("button", { name: "Dodaj transakcję" }));
    expect(actions.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-10-30" }));
    expect((toast.mock.lastCall![0] as string).replace(/\s/g, " ")).toBe("Wydatek 10,00 zł · Kawa · zapisano w październiku");
  });

  it("another year shows in the date, the budget and the toast", async () => {
    const lidl = { ...moneyData().txs.find((t) => t.description === "Lidl")!, date: "2025-10-17" };
    const limits = [{ categoryId: "food", month: "2025-01", amount: 90000 }];
    const { user } = openDialog({ data: moneyData("2026-11", { limits }), edit: lidl });
    expect(screen.getByRole("button", { name: "Data: pt. 17.10.2025" })).toBeInTheDocument();
    expect(text(screen.getByRole("group", { name: "Budżet po zapisie" }))).toContain("Budżet, październik 2025: ");
    // The automatic limit of fixed payments in a closed month is the expenses alone, so there is no preview
    await user.click(pick("Kategoria", "Stałe płatności"));
    expect(screen.queryByRole("group", { name: "Budżet po zapisie" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(toast.mock.lastCall![0]).toBe("Zapisano „Lidl” · zapisano w październiku 2025");
  });

  it("editing an entry already contained in the opening balance does not move the balance", () => {
    const start = { startDate: "2026-11-17", startSetAt: "2026-11-17T12:00:00.5+00:00" };
    const accounts = moneyData().accounts.map((a) => (a.id === "card" ? { ...a, ...start } : a));
    const transfer = { ...moneyData().txs[0], kind: "transfer" as const, categoryId: null, accountId: "personal", toAccountId: "card", amount: 10000 };
    const cardBalance = (o: object) => {
      const { unmount } = render(<TransactionDialog data={moneyData("2026-11", { accounts })} edit={{ ...transfer, ...o }} onClose={vi.fn()} onSaved={vi.fn()} />);
      const result = text(screen.getByRole("group", { name: "Salda po przelewie" }));
      unmount();
      return result;
    };
    // Added before the balance was set, or imported: the balance already contains it
    expect(cardBalance({ createdAt: "2026-11-17T12:00:00.4+00:00" })).toContain("Karta412,65 zł → 412,65 zł");
    expect(cardBalance({ createdAt: "2026-11-17T12:00:01+00:00", imported: true })).toContain("Karta412,65 zł → 412,65 zł");
    expect(cardBalance({ createdAt: "2026-11-17T12:00:00.51+00:00" })).toContain("Karta312,65 zł → 412,65 zł");
  });

  it("a server error stays in the dialog and lets you save again", async () => {
    actions.addTransaction.mockResolvedValueOnce({ ok: false, message: "Wybierz aktywne konto." });
    const { user, onClose } = openDialog({ data: moneyData("2026-10") });
    await toSecondStep(user, "10", "Kawa");
    await user.click(screen.getByRole("button", { name: "Dodaj transakcję" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Wybierz aktywne konto.");
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Dodaj transakcję" }));
    expect(actions.addTransaction).toHaveBeenLastCalledWith(expect.objectContaining({ date: "2026-10-31" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("\"Podróże\": choosing a trip and a preview of its budget instead of the month's limit", async () => {
    const { user } = openDialog({ data: tripMoneyData() });
    await toSecondStep(user, "231", "Obiad");
    expect(screen.queryByRole("radiogroup", { name: "Wyjazd" })).toBeNull();
    await user.click(pick("Kategoria", "Podróże"));
    const trips = within(screen.getByRole("radiogroup", { name: "Wyjazd" })).getAllByRole("radio");
    expect(trips.map((trip) => trip.textContent)).toEqual(["Lizbona", "Tatry", "Gdańsk", "bez wyjazdu"]);
    expect(trips[0]).toBeChecked();
    const preview = () => text(screen.getByRole("group", { name: "Budżet po zapisie" }));
    expect(preview()).toBe("Budżet wyjazdu: Lizbona2 000 zł / 3 000 złW budżecie wyjazdu zostanie 1 000,00 zł. Bez wpływu na limity miesiąca.");
    await user.click(trips[2]);
    expect(preview()).toContain("Ponad budżet wyjazdu o 191,00 zł.");
    await user.click(screen.getByRole("button", { name: "Dodaj transakcję" }));
    expect(actions.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ categoryId: "trip", tripId: "gdn" }));
  });

  it("\"bez wyjazdu\" saves \"Podróże\" without a preview", async () => {
    const { user } = openDialog({ data: tripMoneyData(), categoryId: "trip" });
    await toSecondStep(user, "10", "Mapa");
    await user.click(pick("Wyjazd", "bez wyjazdu"));
    expect(screen.queryByRole("group", { name: "Budżet po zapisie" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Dodaj transakcję" }));
    expect(actions.addTransaction).toHaveBeenLastCalledWith(expect.objectContaining({ categoryId: "trip", tripId: null }));
  });

  it("a trip from over a year ago shows only for the entry that has it", () => {
    const data = tripMoneyData();
    const trips = [{ ...data.trips[0], id: "old", title: "Rzym", start: "2025-05-01", end: "2025-05-04" }, ...data.trips];
    const sim = data.txs.find((t) => t.description === "Karta SIM")!;
    const { unmount } = render(<TransactionDialog data={{ ...data, trips }} edit={sim} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.queryByRole("radio", { name: "Rzym" })).toBeNull();
    unmount();
    openDialog({ data: { ...data, trips }, edit: { ...sim, tripId: "old" } });
    expect(pick("Wyjazd", "Rzym")).toBeChecked();
  });

  it("editing a refund shows the amount without the minus and saves it with the minus", async () => {
    const data = tripMoneyData();
    const refund = { ...data.txs.find((t) => t.description === "Casa Alfama, zaliczka")!, amount: -10000 };
    const { user } = openDialog({ data, edit: refund });
    expect(amount()).toHaveValue("100,00");
    // The kind, category and trip are fixed
    expect(screen.queryByRole("radiogroup", { name: "Rodzaj" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Transport" })).toBeNull();
    expect(within(screen.getByRole("radiogroup", { name: "Wyjazd" })).getAllByRole("radio")).toHaveLength(1);
    await user.clear(amount());
    await user.type(amount(), "150{Enter}");
    expect(actions.updateTransaction).toHaveBeenCalledWith(refund.id, expect.objectContaining({ kind: "expense", amount: -15000, categoryId: "trip", tripId: "lis" }));
  });
});
