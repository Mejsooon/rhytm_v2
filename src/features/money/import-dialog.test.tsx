import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), push: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: { loadKnown: vi.fn(), importStatement: vi.fn(), undoImport: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./import-actions", () => actions);

import { ImportDialog } from "./import-dialog";
import type { MoneyData } from "./model";
import { rowKey, type KnownTx } from "./statement";
import { moneyData } from "./test-data";

const FILE = [
  "Data,Opis,Kwota,Saldo",
  "2026-10-30,BIEDRONKA 12,-50.00,1",
  "2026-10-28,Stypendium,900.00,1",
  "2026-10-27,Na wakacje,-300.00,1",
  "2026-10-18,NETFLIX.COM,-43.00,1",
  "2026-10-17,ŻABKA,-10.00,1",
  "x,Stopka,,1",
].join("\n");
const known = (o: Partial<KnownTx>): KnownTx => ({
  kind: "expense", date: "2026-10-17", amount: 1000, description: "Żabka", accountId: "card", toAccountId: null, renewal: false, importKey: null, categoryId: "food", deleted: false, ...o,
});
const onClose = vi.fn();
const onFixBalance = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  actions.loadKnown.mockResolvedValue({
    ok: true,
    known: [known({}), known({ date: "2026-10-18", amount: 4300, description: "Netflix", accountId: "personal", renewal: true }), known({ date: "2026-09-01", description: "Biedronka 12" })],
  });
  actions.importStatement.mockResolvedValue({ ok: true, importId: "imp", count: 3 });
  actions.undoImport.mockResolvedValue({ ok: true });
});

async function load(content = FILE, o: Partial<MoneyData> = {}) {
  const user = userEvent.setup();
  render(<ImportDialog data={moneyData("2026-11", o)} onClose={onClose} onFixBalance={onFixBalance} />);
  await user.upload(screen.getByLabelText("Plik wyciągu"), new File([content], "historia.csv", { type: "text/csv" }));
  return user;
}
const next = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "Dalej" }));
const importButton = () => screen.getByRole("button", { name: /^Importuj \d/ });
const summary = () => screen.getByRole("group", { name: "Po imporcie" }).textContent!.replace(/\s/g, " ");

it("saves only the checked ones, with \"Cofnij\", \"Popraw saldo\" and a move to the month", async () => {
  const user = await load();
  await screen.findByText("historia.csv");
  await next(user);
  expect(actions.loadKnown).toHaveBeenCalledWith("2026-10-17", "2026-10-30");

  expect(await screen.findByRole("checkbox", { name: "Importuj: ŻABKA, 17.10" })).toHaveAccessibleDescription("już zapisana wcześniej");
  const netflix = screen.getByRole("checkbox", { name: "Importuj: NETFLIX.COM, 18.10" });
  expect(netflix).not.toBeChecked();
  expect(netflix).toHaveAccessibleDescription("już jest jako odnowienie z konta „Konto osobiste”");
  expect(screen.getByText("nieczytelna data")).toBeInTheDocument();
  // The category of the previous purchase with this description, without one "Inne"
  expect(screen.getByRole("combobox", { name: "Kategoria: BIEDRONKA 12, 30.10" })).toHaveDisplayValue("Jedzenie i zakupy");
  expect(screen.getByRole("combobox", { name: "Kategoria: Na wakacje, 27.10" })).toHaveDisplayValue("Inne");
  expect(screen.getByRole("combobox", { name: "Kategoria: Stypendium, 28.10" })).toHaveDisplayValue("Przychód");

  await user.selectOptions(screen.getByRole("combobox", { name: "Kategoria: Na wakacje, 27.10" }), "Przelew → Oszczędności");
  await user.dblClick(importButton());
  expect(actions.importStatement).toHaveBeenCalledTimes(1);
  const row = (date: string, amount: number, description: string, categoryId: string | null, transferAccountId: string | null) => ({
    date, amount, description, key: rowKey(date, amount, description), categoryId, transferAccountId,
  });
  expect(actions.importStatement).toHaveBeenCalledWith("card", [
    row("2026-10-30", -5000, "BIEDRONKA 12", "food", null),
    row("2026-10-28", 90000, "Stypendium", null, null),
    row("2026-10-27", -30000, "Na wakacje", null, "savings"),
  ], expect.stringMatching(/^[0-9a-f-]{36}$/));
  expect(onClose).toHaveBeenCalled();
  expect(router.push).toHaveBeenCalledWith("/pieniadze?miesiac=2026-10", { scroll: false });

  const [text, options] = toast.mock.lastCall as [string, { action: { onClick: () => void }; cancel: { onClick: () => Promise<void> } }];
  expect(text).toBe("Zaimportowano 3 transakcje");
  options.action.onClick();
  expect(onFixBalance).toHaveBeenCalledWith("card");
  await act(() => options.cancel.onClick());
  expect(actions.undoImport).toHaveBeenCalledWith(actions.importStatement.mock.calls[0][2]);
});

it("the balance after the import counts checked rows after the account's start day", async () => {
  const baseAccounts = moneyData().accounts;
  const user = await load(FILE, { accounts: baseAccounts.map((a) => (a.id === "card" ? { ...a, startDate: "2026-10-27" } : a.id === "personal" ? { ...a, startDate: null, balanceToday: null } : a)) });
  await next(user);
  // 412,65 − 50 + 900; −300 from the start day is already in the balance
  await waitFor(() => expect(summary()).toBe("Zaznaczone3 z 5Suma zaznaczonych550,00 złSaldo po imporcie1 262,65 zł"));
  await user.click(screen.getByRole("checkbox", { name: "Importuj: Stypendium, 28.10" }));
  await waitFor(() => expect(summary()).toBe("Zaznaczone2 z 5Suma zaznaczonych−350,00 złSaldo po imporcie362,65 zł"));

  await user.click(screen.getByRole("button", { name: "Wstecz" }));
  await user.click(screen.getByRole("radio", { name: "Konto osobiste" }));
  await next(user);
  await waitFor(() => expect(summary()).toMatch(/Saldo po imporcie—$/));
});

it("a bad file stays in the first step with a reason, and bad columns in the second", async () => {
  const user = await load("Nazwa,Cena\nNetflix,43");
  expect(await screen.findByRole("alert")).toHaveTextContent("Potrzebny jest wiersz nagłówka z datą i jedną kolumną kwoty. Układ plików tego banku może nie być obsługiwany.");
  await user.upload(screen.getByLabelText("Plik wyciągu"), new File([FILE], "historia.csv", { type: "text/csv" }));
  await user.selectOptions(await screen.findByRole("combobox", { name: "Kwota" }), "Opis");
  expect(screen.getByRole("alert")).toHaveTextContent("nieczytelna kwota");
  expect(screen.getByRole("button", { name: "Dalej" })).toBeDisabled();
});

it("a read error and a save error stay in the dialog", async () => {
  actions.loadKnown.mockResolvedValueOnce({ ok: false, message: "Brak sieci." });
  actions.importStatement.mockResolvedValue({ ok: false, message: "Wybierz aktywne konto." });
  const user = await load();
  await screen.findByText("historia.csv");
  await next(user);
  expect(await screen.findByRole("alert")).toHaveTextContent("Brak sieci.");
  await next(user);
  await user.click(await screen.findByRole("button", { name: /^Importuj 3/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Wybierz aktywne konto.");
  expect(onClose).not.toHaveBeenCalled();
});

it("saving again after a lost response uses the same id, and the server gives the count", async () => {
  actions.importStatement.mockRejectedValueOnce(new Error("sieć"));
  const user = await load();
  await screen.findByText("historia.csv");
  await next(user);
  await user.click(await screen.findByRole("button", { name: /^Importuj 3/ }));
  await screen.findByRole("alert");
  await user.click(screen.getByRole("checkbox", { name: "Importuj: Stypendium, 28.10" }));
  await user.click(importButton());
  const [first, second] = actions.importStatement.mock.calls;
  expect(second[2]).toBe(first[2]);
  expect(toast.mock.lastCall![0]).toBe("Zaimportowano 3 transakcje");
});

it("a date from another year has the year", async () => {
  const user = await load("Data,Opis,Kwota\n2025-12-30,Stary,-1.00\n2026-11-05,Nowy,-1.00");
  await screen.findByText("historia.csv");
  await next(user);
  expect(await screen.findByRole("row", { name: /30\.12\.2025/ })).toBeInTheDocument();
  expect(screen.getByRole("row", { name: /05\.11/ })).not.toHaveTextContent("2026");
});

it("a row similar to a manual entry and an upcoming renewal are unchecked but can be checked", async () => {
  actions.loadKnown.mockResolvedValue({ ok: true, known: [known({ date: "2026-11-14", amount: 4310, description: "Biedronka" })] });
  // Netflix from the mockup renews tomorrow, 18.11; the paused Disney+ and later renewals do not count
  const user = await load("Data,Opis,Kwota\n2026-11-15,JMP BIEDRONKA,-43.10\n2026-11-16,NETFLIX.COM,-43.00\n2026-11-17,DISNEY,-37.99");
  await screen.findByText("historia.csv");
  await next(user);
  const similar = await screen.findByRole("checkbox", { name: "Importuj: JMP BIEDRONKA, 15.11" });
  expect(similar).not.toBeChecked();
  expect(similar).toHaveAccessibleDescription("podobna do wpisu »Biedronka«");
  const netflix = screen.getByRole("checkbox", { name: "Importuj: NETFLIX.COM, 16.11" });
  expect(netflix).not.toBeChecked();
  expect(netflix).toHaveAccessibleDescription("zapisze się jako odnowienie 18.11");
  expect(screen.getByRole("checkbox", { name: "Importuj: DISNEY, 17.11" })).toBeChecked();
  await user.click(similar);
  await user.click(importButton());
  expect(actions.importStatement.mock.calls[0][1].map((r: { description: string }) => r.description)).toEqual(["JMP BIEDRONKA", "DISNEY"]);
});

it("a large file shows the first 200 rows but saves all", async () => {
  const user = await load(["Data,Opis,Kwota", ...Array.from({ length: 230 }, (_, i) => `2026-11-05,Zakup ${i},-1.00`)].join("\n"));
  await screen.findByText("historia.csv");
  await next(user);
  expect(await screen.findByRole("button", { name: "Pokaż wszystkie (230)" })).toBeInTheDocument();
  expect(screen.getAllByRole("checkbox")).toHaveLength(200);
  await user.click(importButton());
  expect(actions.importStatement.mock.calls[0][1]).toHaveLength(230);
});
