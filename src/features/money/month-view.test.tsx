import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: {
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
vi.mock("./actions", () => akcje);
vi.mock("./import-dialog", () => ({
  ImportDialog: ({ onFixBalance }: { onFixBalance: (id: string) => void }) => <button onClick={() => onFixBalance("karta")}>Popraw saldo</button>,
}));

import { MonthView } from "./month-view";
import { moneyData, tripMoneyData } from "./test-data";
import { TransactionsTable } from "./transactions-table";

beforeEach(() => vi.clearAllMocks());

// „Cofnij” z ostatniego komunikatu
const cofnij = () => act(() => (toast.mock.lastCall![1] as { action: { onClick: () => Promise<void> } }).action.onClick());

describe("MonthView", () => {
  it("strzałka w przód jest zablokowana w bieżącym miesiącu", () => {
    const { rerender } = render(<MonthView data={moneyData()} />);
    expect(screen.getByRole("button", { name: "To bieżący miesiąc" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bieżący" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Poprzedni miesiąc: październik" })).toHaveAttribute("href", "/pieniadze?miesiac=2026-10");

    // W październiku obie strony działają, a pierwszy miesiąc zatrzymuje strzałkę wstecz
    rerender(<MonthView data={moneyData("2026-10")} />);
    expect(screen.getByRole("link", { name: "Następny miesiąc: listopad" })).toHaveAttribute("href", "/pieniadze");
    expect(screen.getByRole("link", { name: "Bieżący" })).toHaveAttribute("href", "/pieniadze");
    expect(screen.getByRole("link", { name: "Poprzedni miesiąc: wrzesień" })).toBeInTheDocument();
    rerender(<MonthView data={moneyData("2026-10", { firstMonth: "2026-10" })} />);
    expect(screen.getByRole("button", { name: "To pierwszy miesiąc z transakcjami" })).toBeDisabled();
  });

  it("zamknięty miesiąc pokazuje opłacone płatności zamiast najbliższych", () => {
    const { rerender } = render(<MonthView data={moneyData()} />);
    expect(screen.getByRole("region", { name: /Najbliższe płatności/ })).toHaveTextContent("jutro · miesięcznie");
    rerender(<MonthView data={moneyData("2026-10")} />);
    const oplacone = screen.getByRole("region", { name: /Opłacone płatności · październik/ });
    expect(oplacone).toHaveTextContent("z konta Karta");
    expect(oplacone).toHaveTextContent("razem 416,96 zł");
    expect(screen.queryByRole("region", { name: /Najbliższe płatności/ })).toBeNull();
  });

  it("ostatniego dnia miesiąca ostrzeżenie o limicie nie mówi „zostało 0 dni”", () => {
    render(<MonthView data={moneyData("2026-11", { today: "2026-11-30" })} />);
    const panel = screen.getByText(/Kliknij kwotę limitu/);
    expect(panel).toHaveTextContent("dziś ostatni dzień miesiąca.");
    expect(panel).not.toHaveTextContent("0 dni");
  });

  it("miesiąc z samymi podróżami ma słupki, a limit dzienny się od nich nie zmienia", () => {
    const d = tripMoneyData();
    const podroze = d.categories.find((c) => c.system === "trip")!.id;
    render(<MonthView data={{ ...d, txs: d.txs.filter((t) => t.kind === "income" || t.categoryId === podroze) }} />);
    const wykres = screen.getByRole("img", { name: /^Wydatki dziennie/ });
    expect(wykres).toHaveAccessibleName(/14 listopada 1\s730,00\szł, 16 listopada 39,00\szł\./);
    expect(wykres).toHaveAccessibleName(/Limit dzienny bez stałych: 57\s/);
  });

  it("bez limitów nie ma linii limitu ani tempa", () => {
    const { rerender } = render(<MonthView data={moneyData()} />);
    expect(screen.getByRole("img", { name: /^Wydatki dziennie/ })).toHaveAccessibleName(/Limit dzienny bez stałych: 57\s/);
    expect(screen.getByText(/mniej niż zakłada plan/)).toBeInTheDocument();
    rerender(<MonthView data={moneyData("2026-11", { limits: [] })} />);
    expect(screen.getByRole("img", { name: /^Wydatki dziennie/ })).not.toHaveAccessibleName(/Limit/);
    expect(screen.queryByText(/niż zakłada plan|niż plan|ponad limit/)).toBeNull();
  });

  it("„Popraw saldo” po imporcie otwiera okno tego konta", async () => {
    const user = userEvent.setup();
    render(<MonthView data={moneyData()} />);
    await user.click(screen.getByRole("button", { name: "Importuj wyciąg" }));
    await user.click(screen.getByRole("button", { name: "Popraw saldo" }));
    expect(screen.getByRole("dialog", { name: "Konto „Karta”" })).toBeInTheDocument();
  });

  it("konto z archiwum można przywrócić i cofnąć", async () => {
    const user = userEvent.setup();
    const undo = { id: "oszczednosci" };
    akcje.unarchiveAccount.mockResolvedValue({ ok: true, undo });
    akcje.undoAccount.mockResolvedValue({ ok: true });
    const accounts = moneyData().accounts.map((a) => ({ ...a, archived: a.id === "oszczednosci" }));
    render(<MonthView data={moneyData("2026-11", { accounts })} />);
    await user.click(screen.getByRole("button", { name: "Zarchiwizowane (1)" }));
    await user.click(screen.getByRole("button", { name: "Przywróć konto Oszczędności" }));
    expect(akcje.unarchiveAccount).toHaveBeenCalledWith("oszczednosci");
    await cofnij();
    expect(akcje.undoAccount).toHaveBeenCalledWith(undo);
  });

  it("klik w kategorię filtruje, drugi zdejmuje", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<MonthView data={moneyData()} />);
    const transport = screen.getByRole("button", { name: /^Transport/ });
    await user.click(transport);
    const tabela = screen.getByRole("region", { name: /Transport · 2/ });
    expect(within(tabela).getByRole("tab", { name: "Wydatki" })).toHaveAttribute("aria-selected", "true");
    expect(within(tabela).getAllByRole("row")).toHaveLength(3);
    await user.click(transport);
    expect(screen.getByRole("region", { name: /Transakcje · 16/ })).toBeInTheDocument();

    // Przychód nie ma kategorii, więc ta zakładka zdejmuje filtr
    await user.click(transport);
    await user.click(screen.getByRole("tab", { name: "Przychody" }));
    expect(screen.getByRole("region", { name: /Transakcje · 2/ })).toBeInTheDocument();
    expect(transport).toHaveAttribute("aria-pressed", "false");

    // Zmiana miesiąca czyści filtry, także po powrocie
    await user.type(screen.getByRole("textbox", { name: "Szukaj transakcji" }), "Biedronka");
    rerender(<MonthView data={moneyData("2026-10")} />);
    expect(screen.getByRole("region", { name: /Transakcje · 25/ })).toBeInTheDocument();
    rerender(<MonthView data={moneyData()} />);
    expect(screen.getByRole("region", { name: /Transakcje · 18/ })).toBeInTheDocument();
  });

  it("nowa transakcja zaczyna od kategorii z filtra, a „Edytuj” od wpisu", async () => {
    const user = userEvent.setup();
    render(<MonthView data={moneyData()} />);
    await user.click(screen.getByRole("button", { name: /^Transport/ }));
    await user.click(screen.getByRole("button", { name: "Dodaj transakcję" }));
    expect(screen.getByRole("radio", { name: "Transport" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Anuluj" }));
    await user.click(screen.getByRole("button", { name: "Akcje: Orlen" }));
    await user.click(screen.getByRole("menuitem", { name: "Edytuj" }));
    expect(screen.getByRole("dialog", { name: "Edytuj transakcję" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Kwota" })).toHaveValue("83,00");
    // Fokus wraca do przycisku menu, choć sama pozycja menu już zniknęła
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Akcje: Orlen" })).toHaveFocus();
  });

  it("w starszym miesiącu limitu nie da się kliknąć", () => {
    const { rerender } = render(<MonthView data={moneyData()} />);
    expect(screen.getByRole("button", { name: /^Limit Transport/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Ustaw limit: Inne" })).toBeEnabled();
    rerender(<MonthView data={moneyData("2026-10")} />);
    const budzety = screen.getByRole("region", { name: /Budżety kategorii/ });
    expect(within(budzety).queryByRole("button", { name: /limit/i })).toBeNull();
    expect(within(budzety).queryByRole("button", { name: /^Inne/ })).toBeNull();
  });

  it("limit: poniżej 10 zł błąd, puste pole znosi limit, Cofnij przywraca poprzedni wpis", async () => {
    const user = userEvent.setup();
    const before = { month: "2026-11", entry: { amount: 15000 } };
    akcje.saveLimit.mockResolvedValue({ ok: true, before });
    akcje.undoLimit.mockResolvedValue({ ok: true });
    render(<MonthView data={moneyData()} />);
    const limit = screen.getByRole("button", { name: /^Limit Rozrywka/ });
    await user.click(limit);
    const pole = screen.getByRole("textbox", { name: "Limit miesięczny" });
    expect(pole).toHaveValue("150");
    await user.clear(pole);
    await user.type(pole, "9,99{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Podaj kwotę od 10 zł.");
    expect(akcje.saveLimit).not.toHaveBeenCalled();

    await user.clear(pole);
    await user.type(pole, "{Enter}");
    expect(akcje.saveLimit).toHaveBeenCalledWith("fun", null);
    expect(screen.queryByRole("dialog")).toBeNull();
    await cofnij();
    expect(akcje.undoLimit).toHaveBeenCalledWith("fun", before);

    await user.click(limit);
    await user.clear(screen.getByRole("textbox", { name: "Limit miesięczny" }));
    await user.type(screen.getByRole("textbox", { name: "Limit miesięczny" }), "1 200,60{Enter}");
    expect(akcje.saveLimit).toHaveBeenLastCalledWith("fun", 120100);
  });

  it("automatyczny limit stałych płatności nie zamienia się w ręczny po samym „Zapisz”", async () => {
    const user = userEvent.setup();
    akcje.saveLimit.mockResolvedValue({ ok: true });
    render(<MonthView data={moneyData()} />);
    await user.click(screen.getByRole("button", { name: /^Limit Stałe płatności/ }));
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(akcje.saveLimit).toHaveBeenCalledWith("fixed", null);
  });

  it("Usuń i Cofnij wołają delete i restore tego samego id", async () => {
    const user = userEvent.setup();
    akcje.deleteTransactions.mockResolvedValue({ ok: true });
    akcje.restoreTransactions.mockResolvedValue({ ok: true });
    render(<MonthView data={moneyData()} />);
    await user.click(screen.getByRole("button", { name: "Akcje: Kino, Diuna" }));
    await user.click(screen.getByRole("menuitem", { name: "Usuń" }));
    expect(akcje.deleteTransactions).toHaveBeenCalledWith(["2026-11-2"]);
    await cofnij();
    expect(akcje.restoreTransactions).toHaveBeenCalledWith(["2026-11-2"]);
  });

  it("Duplikuj na dziś i Cofnij usuwa kopię, nie oryginał", async () => {
    const user = userEvent.setup();
    akcje.duplicateTransaction.mockResolvedValue({ ok: true, id: "kopia" });
    akcje.discardTransaction.mockResolvedValue({ ok: true });
    render(<MonthView data={moneyData()} />);
    await user.click(screen.getByRole("button", { name: "Akcje: Kino, Diuna" }));
    await user.click(screen.getByRole("menuitem", { name: "Duplikuj na dziś" }));
    expect(akcje.duplicateTransaction).toHaveBeenCalledWith("2026-11-2");
    await cofnij();
    expect(akcje.discardTransaction).toHaveBeenCalledWith("kopia");
  });

  it("drugi wybór przed odpowiedzią serwera nie zapisuje drugi raz", async () => {
    const user = userEvent.setup();
    akcje.duplicateTransaction.mockReturnValue(new Promise(() => {}));
    akcje.deleteTransactions.mockReturnValue(new Promise(() => {}));
    render(<MonthView data={moneyData()} />);
    for (const [wiersz, pozycja] of [["Kino, Diuna", "Duplikuj na dziś"], ["Lidl", "Usuń"]]) {
      for (let i = 0; i < 2; i++) {
        await user.click(screen.getByRole("button", { name: `Akcje: ${wiersz}` }));
        await user.click(screen.getByRole("menuitem", { name: pozycja }));
      }
    }
    expect(akcje.duplicateTransaction).toHaveBeenCalledTimes(1);
    expect(akcje.deleteTransactions).toHaveBeenCalledTimes(1);
  });

  it("„Pokaż wszystkie” odsłania resztę wierszy, a suma pomija przelewy", async () => {
    const user = userEvent.setup();
    render(<MonthView data={moneyData("2026-10")} />);
    const tabela = screen.getByRole("region", { name: /Transakcje · 25/ });
    expect(within(tabela).getAllByRole("row")).toHaveLength(1 + 8);
    await user.click(within(tabela).getByRole("button", { name: "Pokaż wszystkie (25)" }));
    expect(within(tabela).getAllByRole("row")).toHaveLength(1 + 25);
    // Przychody minus wydatki; dwa przelewy (1 500 zł) się nie liczą
    expect(within(tabela).getByText(/suma widocznych/)).toHaveTextContent("suma widocznych: 177,14 zł");
  });

  it("przekroczenie limitu poniżej złotówki ma grosze", () => {
    const d = moneyData();
    render(<MonthView data={{ ...d, limits: [...d.limits.filter((l) => l.categoryId !== "fun"), { categoryId: "fun", month: "2026-11", amount: 16560 }] }} />);
    expect(screen.getByText(/ponad$/)).toHaveTextContent("+0,40 zł ponad");
  });

  it("korekty nie da się edytować", async () => {
    const user = userEvent.setup();
    const d = moneyData();
    const korekta = { ...d.txs[0], id: "korekta", kind: "correction" as const, description: "Korekta salda", amount: -1265, categoryId: null };
    render(
      <TransactionsTable
        data={{ ...d, txs: [korekta, ...d.txs] }}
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
    // Korekta nie wchodzi do sumy: 972,13 bez zmian
    expect(screen.getByText(/suma widocznych/)).toHaveTextContent("972,13 zł");
  });

  it("wyjazdy mają linki w tabeli, w Budżetach i w najbliższych płatnościach, a Podróże nie mają limitu", () => {
    render(<MonthView data={tripMoneyData()} />);
    expect(within(screen.getByRole("row", { name: /Karta SIM/ })).getByRole("link", { name: "Lizbona" })).toHaveAttribute("href", "/podroze/lis");
    const budzety = screen.getByRole("region", { name: /Budżety kategorii/ });
    expect(within(budzety).getByRole("link", { name: /Lizbona 1\s769 z 3\s000\szł/ })).toHaveAttribute("href", "/podroze/lis");
    expect(within(budzety).queryByRole("button", { name: /limit:? Podróże/i })).toBeNull();
    const platnosci = screen.getByRole("region", { name: /Najbliższe płatności/ });
    expect(within(platnosci).getByRole("link", { name: "Lisboa Card" })).toHaveAttribute("href", "/podroze/lis");
    expect(platnosci).toHaveTextContent("za 23 dni · podróż");
  });

  it("usunięcie mówi „znów do opłacenia” tylko przy płatności rezerwacji", async () => {
    const user = userEvent.setup();
    akcje.deleteTransactions.mockResolvedValue({ ok: true });
    const d = tripMoneyData();
    render(<MonthView data={{ ...d, txs: [{ ...d.txs.find((t) => t.bookingId === "casa")!, id: "zwrot", description: "Zwrot", amount: -10000 }, ...d.txs] }} />);
    for (const [wiersz, koniec] of [["Lot WAW ⇄ LIS · TAP", "· w wyjeździe znów do opłacenia"], ["Karta SIM", "(−39,00 zł)"], ["Zwrot", "(100,00 zł)"]]) {
      await user.click(screen.getByRole("button", { name: `Akcje: ${wiersz}` }));
      // Zwrotu nie da się powielić
      expect(screen.queryByRole("menuitem", { name: "Duplikuj na dziś" }) === null).toBe(wiersz === "Zwrot");
      await user.click(screen.getByRole("menuitem", { name: "Usuń" }));
      expect((toast.mock.lastCall![0] as string).replace(/\s/g, " ").endsWith(koniec)).toBe(true);
    }
    expect(screen.getByRole("row", { name: /^14\.11 Zwrot/ })).toHaveTextContent(/\+100,00/);
  });
});
