import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: {
    unarchiveAccount: vi.fn(),
    undoAccount: vi.fn(),
    saveLimit: vi.fn(),
    undoLimit: vi.fn(),
    deleteTransactions: vi.fn(),
    discardTransaction: vi.fn(),
    restoreTransactions: vi.fn(),
    duplicateTransaction: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => actions);
vi.mock("./import-dialog", () => ({
  ImportDialog: ({ onFixBalance }: { onFixBalance: (id: string) => void }) => <button onClick={() => onFixBalance("card")}>Popraw saldo</button>,
}));

import { MonthView } from "./month-view";
import { moneyData, tripMoneyData } from "./test-data";
import { TransactionsTable } from "./transactions-table";

beforeEach(() => vi.clearAllMocks());

const clickUndo = () => act(() => (toast.mock.lastCall![1] as { action: { onClick: () => Promise<void> } }).action.onClick());

describe("MonthView", () => {
  it("the forward arrow is disabled in the current month", () => {
    const { rerender } = render(<MonthView data={moneyData()} />);
    expect(screen.getByRole("button", { name: "To bieżący miesiąc" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bieżący" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Poprzedni miesiąc: październik" })).toHaveAttribute("href", "/pieniadze?miesiac=2026-10");

    // In October both directions work, and the first month stops the back arrow
    rerender(<MonthView data={moneyData("2026-10")} />);
    expect(screen.getByRole("link", { name: "Następny miesiąc: listopad" })).toHaveAttribute("href", "/pieniadze");
    expect(screen.getByRole("link", { name: "Bieżący" })).toHaveAttribute("href", "/pieniadze");
    expect(screen.getByRole("link", { name: "Poprzedni miesiąc: wrzesień" })).toBeInTheDocument();
    rerender(<MonthView data={moneyData("2026-10", { firstMonth: "2026-10" })} />);
    expect(screen.getByRole("button", { name: "To pierwszy miesiąc z transakcjami" })).toBeDisabled();
  });

  it("\"Płatności\": upcoming ones in the current month, paid ones in a closed month, disabled without any", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<MonthView data={moneyData()} />);
    await user.click(screen.getByRole("button", { name: /^Płatności/ }));
    expect(screen.getByRole("dialog", { name: "Płatności" })).toHaveTextContent("Najbliższe płatności · 30 dni");
    expect(screen.getByRole("dialog", { name: "Płatności" })).toHaveTextContent("jutro · miesięcznie");
    await user.keyboard("{Escape}");
    rerender(<MonthView data={moneyData("2026-10")} />);
    await user.click(screen.getByRole("button", { name: /^Płatności/ }));
    const paid = screen.getByRole("dialog", { name: "Płatności" });
    expect(paid).toHaveTextContent("Opłacone płatności · październik");
    expect(paid).toHaveTextContent("z konta Karta");
    expect(paid).toHaveTextContent("razem 416,96 zł");
    await user.keyboard("{Escape}");
    rerender(<MonthView data={moneyData("2026-11", { subs: { ...moneyData().subs, subs: [] } })} />);
    expect(screen.getByRole("button", { name: /^Płatności/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Płatności/ })).toHaveAttribute("title", "Brak płatności w najbliższych 30 dniach");
  });

  it("a month with trips only has bars, and the daily limit does not change because of them", () => {
    const d = tripMoneyData();
    const travelId = d.categories.find((c) => c.system === "trip")!.id;
    render(<MonthView data={{ ...d, txs: d.txs.filter((t) => t.kind === "income" || t.categoryId === travelId) }} />);
    const chart = screen.getByRole("img", { name: /^Wydatki dziennie/ });
    expect(chart).toHaveAccessibleName(/14 listopada 1\s730,00\szł, 16 listopada 39,00\szł\./);
    expect(chart).toHaveAccessibleName(/Limit dzienny bez stałych: 57\s/);
  });

  it("without limits there is no limit line or pace", () => {
    const { rerender } = render(<MonthView data={moneyData("2026-10")} />);
    expect(screen.getByText(/poniżej limitów/)).toBeInTheDocument();
    rerender(<MonthView data={moneyData()} />);
    expect(screen.getByRole("img", { name: /^Wydatki dziennie/ })).toHaveAccessibleName(/Limit dzienny bez stałych: 57\s/);
    // The current month's pace is in the tile "Wydatki"
    expect(screen.getByRole("group", { name: "Wydatki w listopadzie" })).toHaveTextContent("zgodnie z planem");
    rerender(<MonthView data={moneyData("2026-11", { limits: [] })} />);
    expect(screen.getByRole("img", { name: /^Wydatki dziennie/ })).not.toHaveAccessibleName(/Limit/);
    expect(screen.queryByText(/niż zakłada plan|niż plan|ponad limit/)).toBeNull();
  });

  it("\"Popraw saldo\" after an import opens that account's dialog", async () => {
    const user = userEvent.setup();
    render(<MonthView data={moneyData()} />);
    await user.click(screen.getByRole("button", { name: "Importuj wyciąg" }));
    await user.click(screen.getByRole("button", { name: "Popraw saldo" }));
    expect(screen.getByRole("dialog", { name: "Konto „Karta”" })).toBeInTheDocument();
  });

  it("an archived account can be restored and undone", async () => {
    const user = userEvent.setup();
    const undo = { id: "savings" };
    actions.unarchiveAccount.mockResolvedValue({ ok: true, undo });
    actions.undoAccount.mockResolvedValue({ ok: true });
    const accounts = moneyData().accounts.map((a) => ({ ...a, archived: a.id === "savings" }));
    render(<MonthView data={moneyData("2026-11", { accounts })} />);
    await user.click(screen.getByRole("button", { name: "Konta" }));
    await user.click(screen.getByRole("button", { name: "Zarchiwizowane (1)" }));
    await user.click(screen.getByRole("button", { name: "Przywróć konto Oszczędności" }));
    expect(actions.unarchiveAccount).toHaveBeenCalledWith("savings");
    await clickUndo();
    expect(actions.undoAccount).toHaveBeenCalledWith(undo);
  });

  it("a click on a category filters, a second one clears", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<MonthView data={moneyData()} />);
    const transport = screen.getByRole("button", { name: /^Transport · / });
    await user.click(transport);
    const table = screen.getByRole("region", { name: /Transport · 2/ });
    expect(within(table).getByRole("tab", { name: "Wydatki" })).toHaveAttribute("aria-selected", "true");
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    await user.click(transport);
    expect(screen.getByRole("region", { name: /Transakcje · 16/ })).toBeInTheDocument();

    // The chip beside the heading clears the filter too
    await user.click(transport);
    // The pressed part of the stripe has the same name; the chip in the heading comes first
    await user.click(screen.getAllByRole("button", { name: "Usuń filtr: Transport" })[0]);
    expect(transport).toHaveAttribute("aria-pressed", "false");

    // Income has no category, so this tab clears the filter
    await user.click(transport);
    await user.click(screen.getByRole("tab", { name: "Przychody" }));
    expect(screen.getByRole("region", { name: /Transakcje · 2/ })).toBeInTheDocument();
    expect(transport).toHaveAttribute("aria-pressed", "false");

    // Changing the month clears the filters, also after coming back
    await user.type(screen.getByRole("textbox", { name: "Szukaj transakcji" }), "Biedronka");
    rerender(<MonthView data={moneyData("2026-10")} />);
    expect(screen.getByRole("region", { name: /Transakcje · 25/ })).toBeInTheDocument();
    rerender(<MonthView data={moneyData()} />);
    expect(screen.getByRole("region", { name: /Transakcje · 18/ })).toBeInTheDocument();
  });

  it("a new transaction starts from the filter's category, and \"Edytuj\" from the entry", async () => {
    const user = userEvent.setup();
    render(<MonthView data={moneyData()} />);
    await user.click(screen.getByRole("button", { name: /^Transport · / }));
    await user.click(screen.getByRole("button", { name: "Dodaj transakcję" }));
    await user.type(screen.getByRole("textbox", { name: "Kwota" }), "12");
    await user.type(screen.getByRole("textbox", { name: "Opis" }), "Bilet{Enter}");
    expect(screen.getByRole("radio", { name: "Transport" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Anuluj" }));
    await user.click(screen.getByRole("button", { name: "Akcje: Orlen" }));
    await user.click(screen.getByRole("menuitem", { name: "Edytuj" }));
    expect(screen.getByRole("dialog", { name: "Edytuj transakcję" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Kwota" })).toHaveValue("83,00");
    // Focus returns to the menu button although the menu item itself is gone
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Akcje: Orlen" })).toHaveFocus();
  });

  it("in an older month the limit cannot be clicked", () => {
    const { rerender } = render(<MonthView data={moneyData()} />);
    expect(screen.getByRole("button", { name: /^Limit Transport/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Ustaw limit: Inne" })).toBeEnabled();
    rerender(<MonthView data={moneyData("2026-10")} />);
    const budgets = screen.getByRole("region", { name: /Budżety kategorii/ });
    expect(within(budgets).queryByRole("button", { name: /limit/i })).toBeNull();
    expect(within(budgets).queryByRole("button", { name: /^Inne/ })).toBeNull();
  });

  it("limit: an error below 10 PLN, an empty field removes the limit, \"Cofnij\" restores the previous entry", async () => {
    const user = userEvent.setup();
    const before = { month: "2026-11", entry: { amount: 15000 } };
    actions.saveLimit.mockResolvedValue({ ok: true, before });
    actions.undoLimit.mockResolvedValue({ ok: true });
    render(<MonthView data={moneyData()} />);
    const limit = screen.getByRole("button", { name: /^Limit Rozrywka/ });
    await user.click(limit);
    const field = screen.getByRole("textbox", { name: "Limit miesięczny" });
    expect(field).toHaveValue("150");
    await user.clear(field);
    await user.type(field, "9,99{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Podaj kwotę od 10 zł.");
    expect(actions.saveLimit).not.toHaveBeenCalled();

    await user.clear(field);
    await user.type(field, "{Enter}");
    expect(actions.saveLimit).toHaveBeenCalledWith("fun", null);
    expect(screen.queryByRole("dialog")).toBeNull();
    await clickUndo();
    expect(actions.undoLimit).toHaveBeenCalledWith("fun", before);

    await user.click(limit);
    await user.clear(screen.getByRole("textbox", { name: "Limit miesięczny" }));
    await user.type(screen.getByRole("textbox", { name: "Limit miesięczny" }), "1 200,60{Enter}");
    expect(actions.saveLimit).toHaveBeenLastCalledWith("fun", 120100);
  });

  it("the automatic limit of fixed payments does not turn into a manual one after \"Zapisz\" alone", async () => {
    const user = userEvent.setup();
    actions.saveLimit.mockResolvedValue({ ok: true });
    render(<MonthView data={moneyData()} />);
    await user.click(screen.getByRole("button", { name: /^Limit Stałe płatności/ }));
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(actions.saveLimit).toHaveBeenCalledWith("fixed", null);
  });

  it("\"Usuń\" and \"Cofnij\" call delete and restore with the same id", async () => {
    const user = userEvent.setup();
    actions.deleteTransactions.mockResolvedValue({ ok: true });
    actions.restoreTransactions.mockResolvedValue({ ok: true });
    render(<MonthView data={moneyData()} />);
    await user.click(screen.getByRole("button", { name: "Akcje: Kino, Diuna" }));
    await user.click(screen.getByRole("menuitem", { name: "Usuń" }));
    expect(actions.deleteTransactions).toHaveBeenCalledWith(["2026-11-2"]);
    await clickUndo();
    expect(actions.restoreTransactions).toHaveBeenCalledWith(["2026-11-2"]);
  });

  it("\"Duplikuj na dziś\", and \"Cofnij\" deletes the copy, not the original", async () => {
    const user = userEvent.setup();
    actions.duplicateTransaction.mockResolvedValue({ ok: true, id: "copy" });
    actions.discardTransaction.mockResolvedValue({ ok: true });
    render(<MonthView data={moneyData()} />);
    await user.click(screen.getByRole("button", { name: "Akcje: Kino, Diuna" }));
    await user.click(screen.getByRole("menuitem", { name: "Duplikuj na dziś" }));
    expect(actions.duplicateTransaction).toHaveBeenCalledWith("2026-11-2");
    await clickUndo();
    expect(actions.discardTransaction).toHaveBeenCalledWith("copy");
  });

  it("a second choice before the server's response does not save twice", async () => {
    const user = userEvent.setup();
    actions.duplicateTransaction.mockReturnValue(new Promise(() => {}));
    actions.deleteTransactions.mockReturnValue(new Promise(() => {}));
    render(<MonthView data={moneyData()} />);
    for (const [row, item] of [["Kino, Diuna", "Duplikuj na dziś"], ["Lidl", "Usuń"]]) {
      for (let i = 0; i < 2; i++) {
        await user.click(screen.getByRole("button", { name: `Akcje: ${row}` }));
        await user.click(screen.getByRole("menuitem", { name: item }));
      }
    }
    expect(actions.duplicateTransaction).toHaveBeenCalledTimes(1);
    expect(actions.deleteTransactions).toHaveBeenCalledTimes(1);
  });

  it("\"Pokaż wszystkie\" reveals the remaining rows, and the sum skips transfers", async () => {
    const user = userEvent.setup();
    render(<MonthView data={moneyData("2026-10")} />);
    const table = screen.getByRole("region", { name: /Transakcje · 25/ });
    expect(within(table).getAllByRole("row")).toHaveLength(1 + 8);
    await user.click(within(table).getByRole("button", { name: "Pokaż wszystkie (25)" }));
    expect(within(table).getAllByRole("row")).toHaveLength(1 + 25);
    // Income minus expenses; two transfers (1 500 PLN) do not count
    expect(within(table).getByText(/suma widocznych/)).toHaveTextContent("suma widocznych: 177,14 zł");
  });

  it("going over the limit by less than one zloty shows cents", () => {
    const d = moneyData();
    render(<MonthView data={{ ...d, limits: [...d.limits.filter((l) => l.categoryId !== "fun"), { categoryId: "fun", month: "2026-11", amount: 16560 }] }} />);
    expect(screen.getByText(/ponad$/)).toHaveTextContent("+0,40 zł ponad");
  });

  it("a correction cannot be edited", async () => {
    const user = userEvent.setup();
    const d = moneyData();
    const correction = { ...d.txs[0], id: "correction", kind: "correction" as const, description: "Korekta salda", amount: -1265, categoryId: null };
    render(
      <TransactionsTable
        data={{ ...d, txs: [correction, ...d.txs] }}
        filter={{ kind: "all", categoryId: null, query: "", all: false }}
        onFilter={vi.fn()}
        highlightId={null}
        onHighlight={vi.fn()}
        onEdit={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Akcje: Biedronka" }));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Edytuj", "Duplikuj na dziś", "Usuń"]);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Akcje: Korekta salda" }));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Usuń"]);
    // A correction is not in the sum: 972,13 unchanged
    expect(screen.getByText(/suma widocznych/)).toHaveTextContent("972,13 zł");
  });

  it("trips have links in the table, in budgets and in upcoming payments, and \"Podróże\" have no limit", async () => {
    render(<MonthView data={tripMoneyData()} />);
    expect(within(screen.getByRole("row", { name: /Karta SIM/ })).getByRole("link", { name: "Lizbona" })).toHaveAttribute("href", "/podroze/lis");
    const budgets = screen.getByRole("region", { name: /Budżety kategorii/ });
    expect(within(budgets).getByRole("link", { name: /Lizbona 1\s769 z 3\s000\szł/ })).toHaveAttribute("href", "/podroze/lis");
    expect(within(budgets).queryByRole("button", { name: /limit:? Podróże/i })).toBeNull();
    await act(() => userEvent.setup().click(screen.getByRole("button", { name: /^Płatności/ })));
    const payments = screen.getByRole("dialog", { name: "Płatności" });
    expect(within(payments).getByRole("link", { name: "Lisboa Card" })).toHaveAttribute("href", "/podroze/lis");
    expect(payments).toHaveTextContent("za 23 dni · podróż");
  });

  it("deleting says \"znów do opłacenia\" only for a booking payment", async () => {
    const user = userEvent.setup();
    actions.deleteTransactions.mockResolvedValue({ ok: true });
    const d = tripMoneyData();
    render(<MonthView data={{ ...d, txs: [{ ...d.txs.find((t) => t.bookingId === "casa")!, id: "refund", description: "Zwrot", amount: -10000 }, ...d.txs] }} />);
    for (const [row, suffix] of [["Lot WAW ⇄ LIS · TAP", "· w wyjeździe znów do opłacenia"], ["Karta SIM", "(−39,00 zł)"], ["Zwrot", "(100,00 zł)"]]) {
      await user.click(screen.getByRole("button", { name: `Akcje: ${row}` }));
      // A refund cannot be duplicated
      expect(screen.queryByRole("menuitem", { name: "Duplikuj na dziś" }) === null).toBe(row === "Zwrot");
      await user.click(screen.getByRole("menuitem", { name: "Usuń" }));
      expect((toast.mock.lastCall![0] as string).replace(/\s/g, " ").endsWith(suffix)).toBe(true);
    }
    expect(screen.getByRole("row", { name: /^14\.11 Zwrot/ })).toHaveTextContent(/\+100,00/);
  });
});
