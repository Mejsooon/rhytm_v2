import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: {
    addTransaction: vi.fn(),
    updateTransaction: vi.fn(),
    deleteTransactions: vi.fn(),
    addSubscription: vi.fn(),
    undoAddSubscription: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => akcje);
vi.mock("./subscription-actions", () => akcje);

import type { MoneyData } from "./model";
import { moneyData, tripMoneyData } from "./test-data";
import { TransactionDialog } from "./transaction-dialog";

beforeEach(() => {
  vi.clearAllMocks();
  for (const akcja of Object.values(akcje)) akcja.mockResolvedValue({ ok: true, id: "nowa" });
});

// „Cofnij” z ostatniego komunikatu
const cofnij = () => act(() => (toast.mock.lastCall![1] as { action: { onClick: () => Promise<void> } }).action.onClick());
const kwota = () => screen.getByRole("textbox", { name: /Kwota|Cena za cykl/ });
const opis = () => screen.getByRole("textbox", { name: /Opis|Nazwa subskrypcji/ });
const wybierz = (grupa: string, nazwa: string) => within(screen.getByRole("radiogroup", { name: grupa })).getByRole("radio", { name: nazwa });
// Intl i formatZl wstawiają twarde spacje
const tekst = (el: HTMLElement) => el.textContent?.replace(/\s/g, " ");

function otworz(o: Partial<Parameters<typeof TransactionDialog>[0]> = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<TransactionDialog data={moneyData()} onClose={onClose} onSaved={onSaved} {...o} />);
  return { user: userEvent.setup(), onClose, onSaved };
}

describe("TransactionDialog", () => {
  it("pusta kwota i opis pokazują błędy, nic nie zapisują", async () => {
    const { user, onClose } = otworz();
    await user.click(screen.getByRole("button", { name: "Dodaj transakcję" }));
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
      "Wpisz kwotę większą od zera, np. 24,50.",
      "Dodaj krótki opis, np. nazwę sklepu.",
    ]);
    expect(kwota()).toHaveFocus();
    await user.type(kwota(), "0{Enter}");
    expect(akcje.addTransaction).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("dwa szybkie kliknięcia zapisują raz", async () => {
    let odpowiedz: (w: { ok: true; id: string }) => void = () => {};
    akcje.addTransaction.mockReturnValue(new Promise((r) => (odpowiedz = r)));
    const { user, onClose, onSaved } = otworz();
    await user.type(kwota(), "64,90");
    // Enter i dwa kliknięcia przed odpowiedzią serwera
    await user.type(opis(), "Rossmann{Enter}");
    await user.dblClick(screen.getByRole("button", { name: "Dodaj transakcję" }));
    expect(akcje.addTransaction).toHaveBeenCalledTimes(1);
    expect(akcje.addTransaction).toHaveBeenCalledWith({
      kind: "expense",
      amount: 6490,
      date: "2026-11-17",
      description: "Rossmann",
      categoryId: "food",
      incomeOther: false,
      accountId: "karta",
      toAccountId: null,
      tripId: null,
    });
    await act(async () => odpowiedz({ ok: true, id: "nowa" }));
    expect(onSaved).toHaveBeenCalledWith("nowa");
    expect(onClose).toHaveBeenCalledTimes(1);
    await cofnij();
    expect(akcje.deleteTransactions).toHaveBeenCalledWith(["nowa"]);
  });

  it("podgląd: 64,90 do Jedzenia → 437 zł z 1 000 zł, zostanie 563,20", async () => {
    const { user } = otworz();
    await user.type(kwota(), "64,90");
    expect(tekst(screen.getByRole("group", { name: "Budżet po zapisie" }))).toBe(
      "Budżet: Jedzenie i zakupy437 zł / 1 000 złZostanie 563,20 zł do końca miesiąca.",
    );
    // Automatyczny limit „Stałych” rośnie razem z wydatkiem: zostają same odnowienia do końca miesiąca
    await user.click(wybierz("Kategoria", "Stałe płatności"));
    expect(tekst(screen.getByRole("group", { name: "Budżet po zapisie" }))).toContain("Zostanie 72,99 zł");
    // Kategoria bez limitu nie ma podglądu
    await user.click(wybierz("Kategoria", "Inne"));
    expect(screen.queryByRole("group", { name: "Budżet po zapisie" })).toBeNull();
  });

  it("edycja liczy budżet bez edytowanego wpisu", () => {
    const lidl = moneyData().txs.find((t) => t.description === "Lidl")!;
    otworz({ edit: lidl });
    expect(tekst(screen.getByRole("group", { name: "Budżet po zapisie" }))).toContain("Zostanie 628,10 zł");
  });

  it("konto docelowe nigdy nie jest tym samym, co źródłowe", async () => {
    const { user } = otworz();
    await user.click(wybierz("Rodzaj", "Przelew"));
    expect(wybierz("Na konto", "Oszczędności")).toBeChecked();
    // Wybór konta docelowego jako źródła zamienia je miejscami
    await user.click(wybierz("Z konta", "Oszczędności"));
    expect(wybierz("Na konto", "Karta")).toBeChecked();
    expect(within(screen.getByRole("radiogroup", { name: "Na konto" })).queryByRole("radio", { name: "Oszczędności" })).toBeNull();
    await user.type(kwota(), "7000");
    expect(tekst(screen.getByRole("group", { name: "Salda po przelewie" }))).toBe(
      "Oszczędności6 200,00 zł → −800,00 złKarta412,65 zł → 7 412,65 złNa koncie „Oszczędności” zejdziesz poniżej zera. Możesz zapisać mimo to.",
    );
    await user.click(screen.getByRole("button", { name: "Zapisz przelew" }));
    expect(akcje.addTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "transfer", accountId: "oszczednosci", toAccountId: "karta", description: "" }),
    );
  });

  it("przelewu nie ma przy jednym aktywnym koncie, a konto z archiwum nie jest do wyboru", () => {
    const accounts = moneyData().accounts.map((a) => ({ ...a, archived: a.id !== "karta" }));
    otworz({ data: moneyData("2026-11", { accounts }) });
    expect(screen.queryByRole("radio", { name: "Przelew" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Konto osobiste" })).toBeNull();
  });

  it("przelew sprzed dnia startu konta nie rusza jego salda", async () => {
    const accounts: MoneyData["accounts"] = moneyData().accounts.map((a) => (a.id === "karta" ? { ...a, startDate: "2026-11-17" } : a));
    const { user } = otworz({ data: moneyData("2026-11", { accounts }) });
    await user.click(wybierz("Rodzaj", "Przelew"));
    await user.type(kwota(), "100");
    await user.click(screen.getByRole("radio", { name: "Wczoraj" }));
    expect(screen.getByText("Sprzed salda startowego konta „Karta”, więc nie zmieni jego stanu.")).toBeInTheDocument();
    expect(tekst(screen.getByRole("group", { name: "Salda po przelewie" }))).toContain("Karta412,65 zł → 412,65 złOszczędności6 200,00 zł → 6 300,00 zł");
  });

  it("Cofnij po edycji wysyła poprzednie wartości", async () => {
    const lidl = moneyData().txs.find((t) => t.description === "Lidl")!;
    const before = { kind: "expense", amount: 14270, date: "2026-11-14", description: "Lidl", categoryId: "food", incomeOther: false, accountId: "karta", toAccountId: null, tripId: null };
    akcje.updateTransaction.mockResolvedValue({ ok: true, before });
    const { user, onSaved } = otworz({ edit: lidl });
    await user.clear(kwota());
    await user.type(kwota(), "150{Enter}");
    expect(akcje.updateTransaction).toHaveBeenCalledWith(lidl.id, { ...before, amount: 15000 });
    expect(onSaved).not.toHaveBeenCalled();
    await cofnij();
    expect(akcje.updateTransaction).toHaveBeenLastCalledWith(lidl.id, before);
  });

  it("stała płatność zapisuje subskrypcję, a Cofnij ją usuwa", async () => {
    const { user, onSaved } = otworz();
    await user.click(wybierz("Rodzaj", "Stała płatność"));
    await user.type(kwota(), "120");
    await user.type(opis(), "HBO Max");
    await user.click(wybierz("Cykl", "Rocznie"));
    expect(tekst(screen.getByRole("group", { name: "Stałe koszty po dodaniu" }))).toContain("po dodaniu +10,00 zł");
    await user.click(screen.getByRole("radio", { name: "17.12" }));
    await user.click(screen.getByRole("button", { name: "Dodaj subskrypcję" }));
    expect(akcje.addSubscription).toHaveBeenCalledWith({
      name: "HBO Max",
      price: 12000,
      cycle: "year",
      next: "2026-12-17",
      kindId: null,
      remind: true,
      accountId: "karta",
    });
    expect(onSaved).not.toHaveBeenCalled();
    await cofnij();
    expect(akcje.undoAddSubscription).toHaveBeenCalledWith("nowa");
  });

  it("jutra nie da się wybrać, a wpis w innym miesiącu mówi, gdzie trafił", async () => {
    const { user } = otworz();
    await user.click(screen.getByRole("button", { name: /^Data:/ }));
    // Jutra nie da się wybrać
    expect(screen.getByRole("button", { name: /18 listopada/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /previous|poprzedni/i }));
    await user.click(screen.getByRole("button", { name: /30 października/ }));
    await user.type(kwota(), "10");
    await user.type(opis(), "Kawa{Enter}");
    expect(akcje.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-10-30" }));
    expect((toast.mock.lastCall![0] as string).replace(/\s/g, " ")).toBe("Wydatek 10,00 zł · Kawa · zapisano w październiku");
  });

  it("inny rok widać w dacie, budżecie i komunikacie", async () => {
    const lidl = { ...moneyData().txs.find((t) => t.description === "Lidl")!, date: "2025-10-17" };
    const limits = [{ categoryId: "food", month: "2025-01", amount: 90000 }];
    const { user } = otworz({ data: moneyData("2026-11", { limits }), edit: lidl });
    expect(screen.getByRole("button", { name: "Data: pt. 17.10.2025" })).toBeInTheDocument();
    expect(tekst(screen.getByRole("group", { name: "Budżet po zapisie" }))).toContain("Budżet, październik 2025: ");
    // Automatyczny limit „Stałych” w zamkniętym miesiącu to same wydatki, więc podglądu nie ma
    await user.click(wybierz("Kategoria", "Stałe płatności"));
    expect(screen.queryByRole("group", { name: "Budżet po zapisie" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(toast.mock.lastCall![0]).toBe("Zapisano „Lidl” · zapisano w październiku 2025");
  });

  it("edycja wpisu już zawartego w saldzie startowym nie rusza salda", () => {
    const start = { startDate: "2026-11-17", startSetAt: "2026-11-17T12:00:00.5+00:00" };
    const accounts = moneyData().accounts.map((a) => (a.id === "karta" ? { ...a, ...start } : a));
    const przelew = { ...moneyData().txs[0], kind: "transfer" as const, categoryId: null, accountId: "osobiste", toAccountId: "karta", amount: 10000 };
    const saldoKarty = (o: object) => {
      const { unmount } = render(<TransactionDialog data={moneyData("2026-11", { accounts })} edit={{ ...przelew, ...o }} onClose={vi.fn()} onSaved={vi.fn()} />);
      const wynik = tekst(screen.getByRole("group", { name: "Salda po przelewie" }));
      unmount();
      return wynik;
    };
    // Dopisany przed ustawieniem salda albo z importu: saldo już go zawiera
    expect(saldoKarty({ createdAt: "2026-11-17T12:00:00.4+00:00" })).toContain("Karta412,65 zł → 412,65 zł");
    expect(saldoKarty({ createdAt: "2026-11-17T12:00:01+00:00", imported: true })).toContain("Karta412,65 zł → 412,65 zł");
    expect(saldoKarty({ createdAt: "2026-11-17T12:00:00.51+00:00" })).toContain("Karta312,65 zł → 412,65 zł");
  });

  it("błąd serwera zostaje w oknie i pozwala zapisać jeszcze raz", async () => {
    akcje.addTransaction.mockResolvedValueOnce({ ok: false, message: "Wybierz aktywne konto." });
    const { user, onClose } = otworz({ data: moneyData("2026-10") });
    await user.type(kwota(), "10");
    await user.type(opis(), "Kawa{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Wybierz aktywne konto.");
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Dodaj transakcję" }));
    expect(akcje.addTransaction).toHaveBeenLastCalledWith(expect.objectContaining({ date: "2026-10-31" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Podróże: wybór wyjazdu i podgląd jego budżetu zamiast limitu miesiąca", async () => {
    const { user } = otworz({ data: tripMoneyData() });
    expect(screen.queryByRole("radiogroup", { name: "Wyjazd" })).toBeNull();
    await user.click(wybierz("Kategoria", "Podróże"));
    const wyjazdy = within(screen.getByRole("radiogroup", { name: "Wyjazd" })).getAllByRole("radio");
    expect(wyjazdy.map((w) => w.textContent)).toEqual(["Lizbona", "Tatry", "Gdańsk", "bez wyjazdu"]);
    expect(wyjazdy[0]).toBeChecked();
    await user.type(kwota(), "231");
    const podglad = () => tekst(screen.getByRole("group", { name: "Budżet po zapisie" }));
    expect(podglad()).toBe("Budżet wyjazdu: Lizbona2 000 zł / 3 000 złW budżecie wyjazdu zostanie 1 000,00 zł. Bez wpływu na limity miesiąca.");
    await user.click(wyjazdy[2]);
    expect(podglad()).toContain("Ponad budżet wyjazdu o 191,00 zł.");
    await user.type(opis(), "Obiad{Enter}");
    expect(akcje.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ categoryId: "trip", tripId: "gdn" }));
  });

  it("„bez wyjazdu” zapisuje Podróże bez podglądu", async () => {
    const { user } = otworz({ data: tripMoneyData(), categoryId: "trip" });
    await user.click(wybierz("Wyjazd", "bez wyjazdu"));
    expect(screen.queryByRole("group", { name: "Budżet po zapisie" })).toBeNull();
    await user.type(kwota(), "10");
    await user.type(opis(), "Mapa{Enter}");
    expect(akcje.addTransaction).toHaveBeenLastCalledWith(expect.objectContaining({ categoryId: "trip", tripId: null }));
  });

  it("wyjazd sprzed ponad roku widać tylko przy wpisie, który go ma", () => {
    const dane = tripMoneyData();
    const trips = [{ ...dane.trips[0], id: "stary", title: "Rzym", start: "2025-05-01", end: "2025-05-04" }, ...dane.trips];
    const sim = dane.txs.find((t) => t.description === "Karta SIM")!;
    const { unmount } = render(<TransactionDialog data={{ ...dane, trips }} edit={sim} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.queryByRole("radio", { name: "Rzym" })).toBeNull();
    unmount();
    otworz({ data: { ...dane, trips }, edit: { ...sim, tripId: "stary" } });
    expect(wybierz("Wyjazd", "Rzym")).toBeChecked();
  });

  it("edycja zwrotu pokazuje kwotę bez minusa, a zapisuje z minusem", async () => {
    const dane = tripMoneyData();
    const zwrot = { ...dane.txs.find((t) => t.description === "Casa Alfama, zaliczka")!, amount: -10000 };
    const { user } = otworz({ data: dane, edit: zwrot });
    expect(kwota()).toHaveValue("100,00");
    // Rodzaj, kategoria i wyjazd są stałe
    expect(screen.queryByRole("radiogroup", { name: "Rodzaj" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Transport" })).toBeNull();
    expect(within(screen.getByRole("radiogroup", { name: "Wyjazd" })).getAllByRole("radio")).toHaveLength(1);
    await user.clear(kwota());
    await user.type(kwota(), "150{Enter}");
    expect(akcje.updateTransaction).toHaveBeenCalledWith(zwrot.id, expect.objectContaining({ kind: "expense", amount: -15000, categoryId: "trip", tripId: "lis" }));
  });
});
