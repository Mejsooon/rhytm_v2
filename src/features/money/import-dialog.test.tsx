import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), push: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: { loadKnown: vi.fn(), importStatement: vi.fn(), undoImport: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./import-actions", () => akcje);

import { ImportDialog } from "./import-dialog";
import type { MoneyData } from "./model";
import { rowKey, type KnownTx } from "./statement";
import { moneyData } from "./test-data";

const PLIK = [
  "Data,Opis,Kwota,Saldo",
  "2026-10-30,BIEDRONKA 12,-50.00,1",
  "2026-10-28,Stypendium,900.00,1",
  "2026-10-27,Na wakacje,-300.00,1",
  "2026-10-18,NETFLIX.COM,-43.00,1",
  "2026-10-17,ŻABKA,-10.00,1",
  "x,Stopka,,1",
].join("\n");
const znany = (o: Partial<KnownTx>): KnownTx => ({
  kind: "expense", date: "2026-10-17", amount: 1000, description: "Żabka", accountId: "karta", toAccountId: null, renewal: false, importKey: null, categoryId: "food", deleted: false, ...o,
});
const onClose = vi.fn();
const onFixBalance = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  akcje.loadKnown.mockResolvedValue({
    ok: true,
    known: [znany({}), znany({ date: "2026-10-18", amount: 4300, description: "Netflix", accountId: "osobiste", renewal: true }), znany({ date: "2026-09-01", description: "Biedronka 12" })],
  });
  akcje.importStatement.mockResolvedValue({ ok: true, importId: "imp", count: 3 });
  akcje.undoImport.mockResolvedValue({ ok: true });
});

async function wczytaj(tresc = PLIK, o: Partial<MoneyData> = {}) {
  const user = userEvent.setup();
  render(<ImportDialog data={moneyData("2026-11", o)} onClose={onClose} onFixBalance={onFixBalance} />);
  await user.upload(screen.getByLabelText("Plik wyciągu"), new File([tresc], "historia.csv", { type: "text/csv" }));
  return user;
}
const dalej = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "Dalej" }));
const importuj = () => screen.getByRole("button", { name: /^Importuj \d/ });
const liczby = () => screen.getByRole("group", { name: "Po imporcie" }).textContent!.replace(/\s/g, " ");

it("zapisuje tylko zaznaczone, z „Cofnij”, „Popraw saldo” i przejściem do miesiąca", async () => {
  const user = await wczytaj();
  await screen.findByText("historia.csv");
  await dalej(user);
  expect(akcje.loadKnown).toHaveBeenCalledWith("2026-10-17", "2026-10-30");

  expect(await screen.findByRole("checkbox", { name: "Importuj: ŻABKA, 17.10" })).toHaveAccessibleDescription("już zapisana wcześniej");
  const netflix = screen.getByRole("checkbox", { name: "Importuj: NETFLIX.COM, 18.10" });
  expect(netflix).not.toBeChecked();
  expect(netflix).toHaveAccessibleDescription("już jest jako odnowienie z konta „Konto osobiste”");
  expect(screen.getByText("nieczytelna data")).toBeInTheDocument();
  // Kategoria z poprzedniego zakupu o tym opisie, bez niego „Inne”
  expect(screen.getByRole("combobox", { name: "Kategoria: BIEDRONKA 12, 30.10" })).toHaveDisplayValue("Jedzenie i zakupy");
  expect(screen.getByRole("combobox", { name: "Kategoria: Na wakacje, 27.10" })).toHaveDisplayValue("Inne");
  expect(screen.getByRole("combobox", { name: "Kategoria: Stypendium, 28.10" })).toHaveDisplayValue("Przychód");

  await user.selectOptions(screen.getByRole("combobox", { name: "Kategoria: Na wakacje, 27.10" }), "Przelew → Oszczędności");
  await user.dblClick(importuj());
  expect(akcje.importStatement).toHaveBeenCalledTimes(1);
  const w = (date: string, amount: number, description: string, categoryId: string | null, transferAccountId: string | null) => ({
    date, amount, description, key: rowKey(date, amount, description), categoryId, transferAccountId,
  });
  expect(akcje.importStatement).toHaveBeenCalledWith("karta", [
    w("2026-10-30", -5000, "BIEDRONKA 12", "food", null),
    w("2026-10-28", 90000, "Stypendium", null, null),
    w("2026-10-27", -30000, "Na wakacje", null, "oszczednosci"),
  ], expect.stringMatching(/^[0-9a-f-]{36}$/));
  expect(onClose).toHaveBeenCalled();
  expect(router.push).toHaveBeenCalledWith("/pieniadze?miesiac=2026-10", { scroll: false });

  const [tekst, opcje] = toast.mock.lastCall as [string, { action: { onClick: () => void }; cancel: { onClick: () => Promise<void> } }];
  expect(tekst).toBe("Zaimportowano 3 transakcje");
  opcje.action.onClick();
  expect(onFixBalance).toHaveBeenCalledWith("karta");
  await act(() => opcje.cancel.onClick());
  expect(akcje.undoImport).toHaveBeenCalledWith(akcje.importStatement.mock.calls[0][2]);
});

it("saldo po imporcie liczy zaznaczone wiersze po dniu startu konta", async () => {
  const baza = moneyData().accounts;
  const user = await wczytaj(PLIK, { accounts: baza.map((a) => (a.id === "karta" ? { ...a, startDate: "2026-10-27" } : a.id === "osobiste" ? { ...a, startDate: null, balanceToday: null } : a)) });
  await dalej(user);
  // 412,65 − 50 + 900; −300 z dnia startu jest już w saldzie
  await waitFor(() => expect(liczby()).toBe("Zaznaczone3 z 5Suma zaznaczonych550,00 złSaldo po imporcie1 262,65 zł"));
  await user.click(screen.getByRole("checkbox", { name: "Importuj: Stypendium, 28.10" }));
  await waitFor(() => expect(liczby()).toBe("Zaznaczone2 z 5Suma zaznaczonych−350,00 złSaldo po imporcie362,65 zł"));

  await user.click(screen.getByRole("button", { name: "Wstecz" }));
  await user.click(screen.getByRole("radio", { name: "Konto osobiste" }));
  await dalej(user);
  await waitFor(() => expect(liczby()).toMatch(/Saldo po imporcie—$/));
});

it("zły plik zostaje w pierwszym kroku z powodem, a złe kolumny w drugim", async () => {
  const user = await wczytaj("Nazwa,Cena\nNetflix,43");
  expect(await screen.findByRole("alert")).toHaveTextContent("Potrzebny jest wiersz nagłówka z datą i jedną kolumną kwoty. Układ plików tego banku może nie być obsługiwany.");
  await user.upload(screen.getByLabelText("Plik wyciągu"), new File([PLIK], "historia.csv", { type: "text/csv" }));
  await user.selectOptions(await screen.findByRole("combobox", { name: "Kwota" }), "Opis");
  expect(screen.getByRole("alert")).toHaveTextContent("nieczytelna kwota");
  expect(screen.getByRole("button", { name: "Dalej" })).toBeDisabled();
});

it("błąd odczytu i błąd zapisu zostają w oknie", async () => {
  akcje.loadKnown.mockResolvedValueOnce({ ok: false, message: "Brak sieci." });
  akcje.importStatement.mockResolvedValue({ ok: false, message: "Wybierz aktywne konto." });
  const user = await wczytaj();
  await screen.findByText("historia.csv");
  await dalej(user);
  expect(await screen.findByRole("alert")).toHaveTextContent("Brak sieci.");
  await dalej(user);
  await user.click(await screen.findByRole("button", { name: /^Importuj 3/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Wybierz aktywne konto.");
  expect(onClose).not.toHaveBeenCalled();
});

it("ponowny zapis po zgubionej odpowiedzi idzie z tym samym identyfikatorem, a liczbę podaje serwer", async () => {
  akcje.importStatement.mockRejectedValueOnce(new Error("sieć"));
  const user = await wczytaj();
  await screen.findByText("historia.csv");
  await dalej(user);
  await user.click(await screen.findByRole("button", { name: /^Importuj 3/ }));
  await screen.findByRole("alert");
  await user.click(screen.getByRole("checkbox", { name: "Importuj: Stypendium, 28.10" }));
  await user.click(importuj());
  const [pierwszy, drugi] = akcje.importStatement.mock.calls;
  expect(drugi[2]).toBe(pierwszy[2]);
  expect(toast.mock.lastCall![0]).toBe("Zaimportowano 3 transakcje");
});

it("data z innego roku ma rok", async () => {
  const user = await wczytaj("Data,Opis,Kwota\n2025-12-30,Stary,-1.00\n2026-11-05,Nowy,-1.00");
  await screen.findByText("historia.csv");
  await dalej(user);
  expect(await screen.findByRole("row", { name: /30\.12\.2025/ })).toBeInTheDocument();
  expect(screen.getByRole("row", { name: /05\.11/ })).not.toHaveTextContent("2026");
});

it("podobna do ręcznej i nadchodzące odnowienie są odznaczone, ale da się je zaznaczyć", async () => {
  akcje.loadKnown.mockResolvedValue({ ok: true, known: [znany({ date: "2026-11-14", amount: 4310, description: "Biedronka" })] });
  // Netflix z makiety odnawia się jutro, 18.11, wstrzymane Disney+ i dalsze odnowienia się nie liczą
  const user = await wczytaj("Data,Opis,Kwota\n2026-11-15,JMP BIEDRONKA,-43.10\n2026-11-16,NETFLIX.COM,-43.00\n2026-11-17,DISNEY,-37.99");
  await screen.findByText("historia.csv");
  await dalej(user);
  const podobna = await screen.findByRole("checkbox", { name: "Importuj: JMP BIEDRONKA, 15.11" });
  expect(podobna).not.toBeChecked();
  expect(podobna).toHaveAccessibleDescription("podobna do wpisu »Biedronka«");
  const netflix = screen.getByRole("checkbox", { name: "Importuj: NETFLIX.COM, 16.11" });
  expect(netflix).not.toBeChecked();
  expect(netflix).toHaveAccessibleDescription("zapisze się jako odnowienie 18.11");
  expect(screen.getByRole("checkbox", { name: "Importuj: DISNEY, 17.11" })).toBeChecked();
  await user.click(podobna);
  await user.click(importuj());
  expect(akcje.importStatement.mock.calls[0][1].map((w: { description: string }) => w.description)).toEqual(["JMP BIEDRONKA", "DISNEY"]);
});

it("duży plik pokazuje pierwsze 200 wierszy, ale zapisuje wszystkie", async () => {
  const user = await wczytaj(["Data,Opis,Kwota", ...Array.from({ length: 230 }, (_, i) => `2026-11-05,Zakup ${i},-1.00`)].join("\n"));
  await screen.findByText("historia.csv");
  await dalej(user);
  expect(await screen.findByRole("button", { name: "Pokaż wszystkie (230)" })).toBeInTheDocument();
  expect(screen.getAllByRole("checkbox")).toHaveLength(200);
  await user.click(importuj());
  expect(akcje.importStatement.mock.calls[0][1]).toHaveLength(230);
});
