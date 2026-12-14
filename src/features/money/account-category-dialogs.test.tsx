import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: {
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
vi.mock("./actions", () => akcje);

import { AccountDialog } from "./account-dialog";
import { CategoryDialog } from "./category-dialog";
import { MonthView } from "./month-view";
import { moneyData } from "./test-data";
import { TransactionDialog } from "./transaction-dialog";

const UNDO = { id: "nowa", correction_id: null };
beforeEach(() => {
  vi.clearAllMocks();
  for (const akcja of Object.values(akcje)) akcja.mockResolvedValue({ ok: true, id: "nowa", undo: UNDO });
});

// „Cofnij” z ostatniego komunikatu
const cofnij = () => act(() => (toast.mock.lastCall![1] as { action: { onClick: () => Promise<void> } }).action.onClick());
// Intl i formatZl wstawiają twarde spacje
const zwykle = (s: string) => s.replace(/\s/g, " ");
const komunikat = () => zwykle(toast.mock.lastCall![0] as string);
const konto = (id: string) => moneyData().accounts.find((a) => a.id === id)!;
const kategoria = (id: string) => moneyData().categories.find((c) => c.id === id)!;
const nazwa = () => screen.getByRole("textbox", { name: "Nazwa" });
const limit = () => screen.getByRole("textbox", { name: "Limit miesięczny (opcjonalnie)" });
const klik = (user: ReturnType<typeof userEvent.setup>, nazwa: string) => user.click(screen.getByRole("button", { name: nazwa }));

function otworzKonto(o: Partial<Parameters<typeof AccountDialog>[0]> = {}) {
  const onClose = vi.fn();
  const onCorrection = vi.fn();
  render(<AccountDialog data={moneyData()} onClose={onClose} onCorrection={onCorrection} {...o} />);
  return { user: userEvent.setup(), onClose, onCorrection };
}
function otworzKategorie(o: Partial<Parameters<typeof CategoryDialog>[0]> = {}) {
  const onClose = vi.fn();
  render(<CategoryDialog data={moneyData()} onClose={onClose} {...o} />);
  return { user: userEvent.setup(), onClose };
}

describe("AccountDialog", () => {
  it("zmiana salda 412,65 → 400 pokazuje różnicę −12,65", async () => {
    const undo = { ...UNDO, correction_id: "korekta" };
    akcje.saveAccount.mockResolvedValue({ ok: true, id: "karta", undo });
    const { user, onClose, onCorrection } = otworzKonto({ account: konto("karta") });
    const saldo = screen.getByRole("textbox", { name: "Saldo teraz" });
    expect(saldo).toHaveValue("412,65");
    await user.clear(saldo);
    await user.type(saldo, "400");
    expect(zwykle(document.body.textContent!)).toContain("Różnica −12,65 zł zapisze się dziś jako korekta.");
    await klik(user, "Zapisz zmiany");
    expect(akcje.saveAccount).toHaveBeenCalledWith({ id: "karta", name: "Karta", kind: "card", bank: "Revolut", isDefault: true, balance: 40000, startDate: null });
    expect(komunikat()).toBe("Saldo „Karta”: 400,00 zł · korekta −12,65 zł");
    expect(onCorrection).toHaveBeenCalledWith("korekta");
    expect(onClose).toHaveBeenCalledTimes(1);
    await cofnij();
    expect(akcje.undoAccount).toHaveBeenCalledWith(undo);
  });

  it("niezmienione saldo się nie wysyła, puste to błąd, a ujemne jest dozwolone", async () => {
    const { user } = otworzKonto({ account: konto("karta") });
    const saldo = screen.getByRole("textbox", { name: "Saldo teraz" });
    await user.clear(saldo);
    await klik(user, "Zapisz zmiany");
    expect(screen.getByRole("alert")).toHaveTextContent("Wpisz kwotę, np. 1250,40.");
    expect(akcje.saveAccount).not.toHaveBeenCalled();
    akcje.saveAccount.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
    await user.type(saldo, "412,65{Enter}");
    expect(akcje.saveAccount).toHaveBeenLastCalledWith(expect.objectContaining({ balance: null }));
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się zapisać.");
    await user.clear(saldo);
    await user.type(saldo, "−50{Enter}");
    expect(akcje.saveAccount).toHaveBeenLastCalledWith(expect.objectContaining({ balance: -5000 }));
  });

  it("nowe konto bez salda zapisuje null", async () => {
    const { user } = otworzKonto();
    await user.type(nazwa(), " karta ");
    await klik(user, "Dodaj konto");
    expect(screen.getByRole("alert")).toHaveTextContent("Masz już konto o tej nazwie.");
    await user.clear(nazwa());
    await user.type(nazwa(), "Portfel");
    await user.click(screen.getByRole("radio", { name: "Gotówka" }));
    await klik(user, "Dodaj konto");
    expect(akcje.saveAccount).toHaveBeenCalledWith({ id: undefined, name: "Portfel", kind: "cash", bank: "", isDefault: false, balance: null, startDate: null });
    expect(komunikat()).toBe("Dodano konto „Portfel”");
  });

  it("pierwsze saldo zapisuje się z wybranym dniem, bez korekty", async () => {
    const { user } = otworzKonto({ account: { ...konto("karta"), startDate: null, startSetAt: null, balance: null, balanceToday: null } });
    await user.type(screen.getByRole("textbox", { name: "Saldo" }), "1 250,40");
    await user.click(screen.getByRole("button", { name: /^Data:/ }));
    await klik(user, "Wczoraj");
    await klik(user, "Zapisz zmiany");
    expect(akcje.saveAccount).toHaveBeenCalledWith(expect.objectContaining({ balance: 125040, startDate: "2026-11-16" }));
    expect(komunikat()).toBe("Zapisano konto „Karta”");
  });

  it("w zamkniętym miesiącu saldo jest dzisiejsze", () => {
    otworzKonto({ data: moneyData("2026-10"), account: moneyData("2026-10").accounts[1] });
    expect(screen.getByRole("textbox", { name: "Saldo dziś, 17.11" })).toHaveValue("412,65");
  });

  it("konta domyślnego nie da się wyłączyć, inne można włączyć", async () => {
    const { user } = otworzKonto({ account: konto("karta") });
    await user.click(screen.getByRole("switch", { name: "Konto domyślne" }));
    expect(screen.getByRole("switch", { name: "Konto domyślne" })).toBeChecked();
    await klik(user, "Anuluj");
    otworzKonto({ account: konto("osobiste") });
    const drugie = screen.getAllByRole("switch", { name: "Konto domyślne" }).at(-1)!;
    await user.click(drugie);
    expect(drugie).toBeChecked();
  });

  it("konto z transakcjami się archiwizuje, puste usuwa, a ostatnie aktywne zostaje", async () => {
    akcje.removeAccount.mockResolvedValue({ ok: true, undo: UNDO, archived: true });
    const { user, onClose } = otworzKonto({ account: konto("karta") });
    await klik(user, "Archiwizuj");
    expect(akcje.removeAccount).toHaveBeenCalledWith("karta");
    expect(komunikat()).toBe("Zarchiwizowano konto „Karta” · transakcje zostają");
    expect(onClose).toHaveBeenCalledTimes(1);
    await cofnij();
    expect(akcje.undoAccount).toHaveBeenCalledWith(UNDO);
  });

  it("puste konto ma „Usuń konto”, a ostatnie aktywne nie ma żadnego z tych przycisków", () => {
    otworzKonto({ account: { ...konto("karta"), hasTx: false } });
    expect(screen.getByRole("button", { name: "Usuń konto" })).toBeInTheDocument();
    const accounts = moneyData().accounts.map((a) => ({ ...a, archived: a.id !== "karta" }));
    otworzKonto({ data: moneyData("2026-11", { accounts }), account: konto("karta") });
    expect(within(screen.getAllByRole("dialog").at(-1)!).queryByRole("button", { name: /Archiwizuj|Usuń/ })).toBeNull();
  });
});

describe("CategoryDialog", () => {
  it("nowa: pierwszy wolny kolor, limit w pełnych złotych, powtórzona nazwa to błąd", async () => {
    const { user } = otworzKategorie();
    expect(screen.getByRole("radio", { name: "Kolor malinowy" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Kolor zielony (już używany)" })).not.toBeChecked();
    await user.type(nazwa(), "TRANSPORT{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Taka kategoria już jest.");
    await user.clear(nazwa());
    await user.type(nazwa(), "Zwierzęta");
    await user.type(limit(), "9,99{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Podaj kwotę od 10 zł albo zostaw puste.");
    expect(akcje.saveCategory).not.toHaveBeenCalled();
    await user.clear(limit());
    await user.type(limit(), "120,60{Enter}");
    expect(akcje.saveCategory).toHaveBeenCalledWith({ id: undefined, name: "Zwierzęta", color: "#be185d", limit: 12100 });
    expect(komunikat()).toBe("Dodano kategorię „Zwierzęta”");
    await cofnij();
    expect(akcje.undoCategory).toHaveBeenCalledWith(UNDO);
  });

  it("„Stałe płatności”: nazwa zablokowana, bez „Usuń”, puste pole zostaje automatyczne", async () => {
    const { user } = otworzKategorie({ category: kategoria("fixed") });
    expect(nazwa()).toBeDisabled();
    expect(limit()).toHaveAttribute("placeholder", "automatyczny");
    expect(screen.queryByRole("button", { name: "Usuń" })).toBeNull();
    await klik(user, "Zapisz zmiany");
    expect(akcje.saveCategory).toHaveBeenCalledWith({ id: "fixed", name: "Stałe płatności", color: "#a16207", limit: null });
  });

  it("w zamkniętym miesiącu pokazuje limit bieżącego i mówi, od kiedy działa zmiana", () => {
    otworzKategorie({ data: moneyData("2026-10"), category: kategoria("food") });
    // W październiku było 950
    expect(limit()).toHaveValue("1000");
    expect(limit()).toHaveAccessibleDescription(/Zmiana działa od listopada\.$/);
  });

  it("kategoria z transakcjami pyta, dokąd je przenieść", async () => {
    akcje.deleteCategory.mockResolvedValue({ ok: true, moved: ["t1", "t2"] });
    // W listopadzie Sport nie ma wydatków, ale ma je w starszych miesiącach
    const { user, onClose } = otworzKategorie({ category: kategoria("sport") });
    await klik(user, "Usuń");
    expect(akcje.deleteCategory).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Usunąć „Sport i zdrowie”?" })).toHaveAccessibleDescription("Ma 2 transakcje. Wybierz, dokąd je przenieść.");
    const cele = within(screen.getByRole("radiogroup", { name: "Przenieś do" }));
    expect(cele.getByRole("radio", { name: "Inne" })).toBeChecked();
    expect(cele.queryByRole("radio", { name: /Stałe|Sport/ })).toBeNull();
    // „Wróć” nie zamyka okna
    await klik(user, "Wróć");
    expect(onClose).not.toHaveBeenCalled();
    await klik(user, "Usuń");
    await user.click(screen.getByRole("radio", { name: "Transport" }));
    await klik(user, "Przenieś i usuń");
    expect(akcje.deleteCategory).toHaveBeenCalledWith("sport", "trans");
    expect(komunikat()).toBe("Usunięto „Sport i zdrowie” · 2 transakcje w „Transport”");
    await cofnij();
    expect(akcje.restoreCategory).toHaveBeenCalledWith("sport", ["t1", "t2"], "trans");
  });

  it("kategoria bez transakcji znika od razu", async () => {
    const pusta = { id: "pusta", name: "Zwierzęta", color: "#0e7490", system: null };
    akcje.deleteCategory.mockResolvedValue({ ok: true, moved: [] });
    const { user, onClose } = otworzKategorie({ data: moneyData("2026-11", { categories: [...moneyData().categories, pusta] }), category: pusta });
    await klik(user, "Usuń");
    expect(akcje.deleteCategory).toHaveBeenCalledWith("pusta", "misc");
    expect(komunikat()).toBe("Usunięto kategorię „Zwierzęta”");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("nowa kategoria z okna transakcji zostaje wybrana, a kwota nie znika", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const okno = (data: ReturnType<typeof moneyData>) => <TransactionDialog data={data} onClose={onClose} onSaved={vi.fn()} />;
    const { rerender } = render(okno(moneyData()));
    await user.type(screen.getByRole("textbox", { name: "Kwota" }), "64,90");
    await user.type(screen.getByRole("textbox", { name: "Opis" }), "Karma");
    await klik(user, "+ Nowa");
    // Esc zamyka tylko górne okno i oddaje fokus
    await user.keyboard("{Escape}");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "+ Nowa" })).toHaveFocus();
    await klik(user, "+ Nowa");
    await user.type(nazwa(), "Zwierzęta{Enter}");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Kwota" })).toHaveValue("64,90");
    expect(screen.getByRole("radio", { name: "Zwierzęta" })).toBeChecked();
    // „Cofnij” w komunikacie o kategorii nie zamyka okna transakcji
    const komunikaty = document.body.appendChild(document.createElement("div"));
    komunikaty.setAttribute("data-sonner-toaster", "");
    await userEvent.setup({ pointerEventsCheck: 0 }).click(komunikaty);
    komunikaty.remove();
    expect(onClose).not.toHaveBeenCalled();
    // Po odświeżeniu danych nie ma jej dwa razy
    const { categories } = moneyData();
    rerender(okno(moneyData("2026-11", { categories: [...categories, { id: "nowa", name: "Zwierzęta", color: "#0e7490", system: null }] })));
    expect(screen.getByRole("radio", { name: "Zwierzęta" })).toBeChecked();
    await klik(user, "Dodaj transakcję");
    expect(akcje.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ amount: 6490, description: "Karma", categoryId: "nowa" }));
    // Cofnięta kategoria znika z danych: wraca domyślna
    rerender(okno(moneyData()));
    expect(screen.getByRole("radio", { name: "Jedzenie i zakupy" })).toBeChecked();
  });

  it("Podróże: bez limitu, usuwania i zmiany nazwy; nie można do nich przenieść innej kategorii", async () => {
    const kategoria = (id: string) => moneyData().categories.find((c) => c.id === id);
    // Limit z czasów, gdy była to zwykła kategoria, nie wraca przy zmianie koloru
    const limits = [{ categoryId: "trip", month: "2026-10", amount: 50000 }];
    const { user } = otworzKategorie({ data: moneyData("2026-11", { limits }), category: kategoria("trip") });
    expect(nazwa()).toBeDisabled();
    expect(screen.queryByRole("textbox", { name: /Limit/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Usuń" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(akcje.saveCategory).toHaveBeenCalledWith({ id: "trip", name: "Podróże", color: "#0e7490", limit: null });
  });

  it("przy usuwaniu kategorii „Podróże” nie są celem", async () => {
    const { user } = otworzKategorie({ category: moneyData().categories.find((c) => c.id === "fun") });
    await user.click(screen.getByRole("button", { name: "Usuń" }));
    expect(screen.getByRole("radio", { name: "Inne" })).toBeChecked();
    expect(screen.queryByRole("radio", { name: "Podróże" })).toBeNull();
  });
});

it("usunięta kategoria znika z filtra i nie wraca po Cofnij", async () => {
  const user = userEvent.setup();
  const { rerender } = render(<MonthView data={moneyData()} />);
  await user.click(screen.getByRole("button", { name: /^Transport/ }));
  expect(screen.getByRole("region", { name: /Transport · 2/ })).toBeInTheDocument();
  rerender(<MonthView data={moneyData("2026-11", { categories: moneyData().categories.filter((c) => c.id !== "trans") })} />);
  rerender(<MonthView data={moneyData()} />);
  expect(screen.getByRole("button", { name: /^Transport/ })).toHaveAttribute("aria-pressed", "false");
});

it("wiersz konta i ołówek kategorii otwierają swoje okna", async () => {
  const user = userEvent.setup();
  render(<MonthView data={moneyData()} />);
  await user.click(screen.getByRole("button", { name: /^Karta, saldo/ }));
  expect(screen.getByRole("dialog", { name: "Konto „Karta”" })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  await klik(user, "Edytuj kategorię: Rozrywka");
  expect(screen.getByRole("dialog", { name: "Kategoria „Rozrywka”" })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  await klik(user, "Dodaj konto");
  expect(screen.getByRole("dialog", { name: "Nowe konto" })).toBeInTheDocument();
});
