import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  addField: vi.fn(),
  addRow: vi.fn(),
  changeFieldType: vi.fn(),
  deleteField: vi.fn(),
  updateField: vi.fn(),
  deleteRow: vi.fn(),
  restoreRow: vi.fn(),
  saveTableSettings: vi.fn(),
  updateRow: vi.fn(),
  updateBlockContent: vi.fn(),
  reorderFields: vi.fn(),
  deleteRows: vi.fn(),
  restoreRows: vi.fn(),
  duplicateRows: vi.fn(),
  setRowsValue: vi.fn(),
  importCsvRows: vi.fn(),
}));
const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/subskrypcje",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/features/pages/actions", () => actions);
vi.mock("@/features/vault/vault-provider", () => ({ useVault: () => ({ status: "ladowanie" }) }));

import { stronaTestowa } from "@/features/pages/table/test-page";
import { SubscriptionsView } from "./subscriptions-view";

const DZIS = "2026-11-17";
const WIERSZE = [
  { Nazwa: "Netflix", "Kwota cykliczna": { amount: 43, cycle: "month" }, "Data odnowienia": "2026-11-18", Kategoria: "Rozrywka", Aktywna: true },
  { Nazwa: "iCloud+", "Kwota cykliczna": { amount: 4.99, cycle: "month" }, "Data odnowienia": "2026-12-15", Kategoria: "Chmura", Aktywna: true },
  { Nazwa: "Disney+", "Kwota cykliczna": { amount: 37.99, cycle: "month" }, "Data odnowienia": "2027-01-03", Kategoria: "Rozrywka", Aktywna: false },
];

function pokaz() {
  const d = stronaTestowa("subscriptions", "Subskrypcje", WIERSZE);
  render(<SubscriptionsView data={{ ...d, today: DZIS }} />);
  return d.blocks[0];
}

describe("SubscriptionsView (NWMain)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true });
    actions.addRow.mockImplementation(async (_b: string, values: Record<string, unknown>) => ({
      ok: true,
      row: { id: "srv-1", values, position: 99, deletedAt: null },
    }));
  });

  it("domyślnie Karty: liczby, grupy i kafelki; tabela ukryta", () => {
    pokaz();
    expect(screen.getByRole("region", { name: "Podsumowanie" })).toHaveTextContent("Miesięcznie47,99 zł");
    expect(screen.getByRole("region", { name: "Podsumowanie" })).toHaveTextContent("Najbliższe odnowienieNetflix · jutro");
    expect(within(screen.getByRole("region", { name: "Odnowienia w 7 dni" })).getByRole("article", { name: "Netflix" })).toHaveTextContent(
      "Odnowienie jutro",
    );
    expect(within(screen.getByRole("region", { name: "Wstrzymane" })).getByRole("article", { name: "Disney+" })).toHaveTextContent(
      "Wstrzymana, nie liczy się do sum",
    );
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("KPI jako karta z 4 kafelkami, a przełącznik „Odnowienia w kalendarzu” w wierszu zakładek", () => {
    pokaz();
    const kpi = screen.getByRole("region", { name: "Podsumowanie" });
    const kafelki = within(kpi).getAllByTestId("kafelek");
    expect(kafelki).toHaveLength(4);
    expect(kafelki[0]).toHaveTextContent("Miesięcznie47,99 zł");
    // bez plakietek (w KPI Subskrypcji jest tylko etykieta i wartość)
    expect(within(kpi).queryByText("aktywne")).toBeNull();
    const lista = screen.getByRole("tablist", { name: "Filtr subskrypcji" });
    expect(lista.parentElement).toContainElement(screen.getByRole("switch", { name: "Odnowienia w kalendarzu" }));
    expect(screen.getByRole("searchbox", { name: "Szukaj subskrypcji" })).toHaveClass("bg-white");
  });

  it("Wstrzymaj zapisuje Aktywna = nie i pokazuje toast z „Cofnij”", async () => {
    const b = pokaz();
    const aktywna = b.fields.find((f) => f.name === "Aktywna")!;
    await userEvent.click(screen.getByRole("button", { name: "Wstrzymaj Netflix" }));
    await waitFor(() => expect(actions.updateRow).toHaveBeenCalledWith("row-1", { [aktywna.id]: false }));
    expect(toast).toHaveBeenCalledWith("Wstrzymano „Netflix”", expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }));
    expect(within(screen.getByRole("region", { name: "Wstrzymane" })).getByRole("article", { name: "Netflix" })).toBeInTheDocument();
  });

  it("zakładki, szukajka i filtr kategorii zawężają kafelki", async () => {
    pokaz();
    await userEvent.click(screen.getByRole("tab", { name: /Wstrzymane/ }));
    expect(screen.getAllByRole("article").map((a) => a.getAttribute("aria-label"))).toEqual(["Disney+"]);
    await userEvent.click(screen.getByRole("tab", { name: /Wszystkie/ }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Szukaj subskrypcji" }), "xyz");
    expect(screen.getByText("Brak subskrypcji dla „xyz”.")).toBeInTheDocument();
    await userEvent.clear(screen.getByRole("searchbox", { name: "Szukaj subskrypcji" }));
    await userEvent.click(screen.getByRole("button", { name: /Filtruj/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Chmura" }));
    expect(screen.getAllByRole("article").map((a) => a.getAttribute("aria-label"))).toEqual(["iCloud+"]);
  });

  it("„Tabela” pokazuje pełną tabelę strony", async () => {
    pokaz();
    await userEvent.click(screen.getByRole("radio", { name: "Tabela" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("„Dodaj subskrypcję”: walidacja, potem wiersz z ceną, cyklem, kategorią i Aktywna = tak", async () => {
    const b = pokaz();
    const pole = (n: string) => b.fields.find((f) => f.name === n)!;
    await userEvent.click(screen.getAllByRole("button", { name: "Dodaj subskrypcję" })[0]);
    const okno = await screen.findByRole("dialog", { name: "Dodaj subskrypcję" });
    await userEvent.click(within(okno).getByRole("button", { name: "Dodaj" }));
    expect(within(okno).getByText("Podaj nazwę subskrypcji.")).toBeInTheDocument();
    await userEvent.type(within(okno).getByLabelText("Nazwa"), "Spotify");
    await userEvent.click(within(okno).getByRole("button", { name: "Dodaj" }));
    expect(within(okno).getByText("Podaj cenę większą od zera, np. 29,99.")).toBeInTheDocument();
    // Zapis wykładniczy to nie cena
    await userEvent.type(within(okno).getByLabelText("Cena (zł)"), "1e3");
    await userEvent.click(within(okno).getByRole("button", { name: "Dodaj" }));
    expect(within(okno).getByText("Podaj cenę większą od zera, np. 29,99.")).toBeInTheDocument();
    await userEvent.clear(within(okno).getByLabelText("Cena (zł)"));
    await userEvent.type(within(okno).getByLabelText("Cena (zł)"), "23,99");
    await userEvent.click(within(okno).getByRole("radio", { name: "Rocznie" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Chmura" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Dodaj" }));
    const chmura = pole("Kategoria").config.options!.find((o) => o.label === "Chmura")!.id;
    await waitFor(() =>
      expect(actions.addRow).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          [pole("Nazwa").id]: "Spotify",
          [pole("Kwota cykliczna").id]: { amount: 23.99, cycle: "year" },
          [pole("Kategoria").id]: chmura,
          [pole("Aktywna").id]: true,
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Dodaj subskrypcję" })).toBeNull());
  });
});
