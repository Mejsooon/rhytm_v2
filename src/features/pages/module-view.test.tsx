import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  renamePage: vi.fn(),
  setPageIcon: vi.fn(),
  setModuleHidden: vi.fn(),
  setFavorite: vi.fn(),
  reorderPages: vi.fn(),
  deletePage: vi.fn(),
  restorePage: vi.fn(),
  countPageRows: vi.fn(),
  updateBlockContent: vi.fn(),
  addField: vi.fn(),
  addRow: vi.fn(),
  changeFieldType: vi.fn(),
  deleteField: vi.fn(),
  deleteRow: vi.fn(),
  reorderFields: vi.fn(),
  restoreRow: vi.fn(),
  updateField: vi.fn(),
  updateRow: vi.fn(),
  saveTableSettings: vi.fn(),
}));
const push = vi.hoisted(() => vi.fn());
const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/strony/p1",
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => actions);
vi.mock("@/features/vault/vault-provider", () => ({ useVault: () => ({ status: "ladowanie" }) }));

import { stronaTestowa } from "./table/test-page";
import { ModuleView } from "./module-view";

// Nagłówek telefonu (.m-head), ukryty od 800 px
function naglowekTelefonu() {
  return screen.getAllByRole("banner").find((h) => h.className.includes("min-[800px]:hidden"));
}

describe("ModuleView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true });
  });

  it("Książki: tytuł, opis szablonu, tabela i „Dodaj książkę”; bez edytora bloków", () => {
    render(<ModuleView data={stronaTestowa("books", "Książki", [{ Tytuł: "Diuna", Status: "Czytam" }])} />);
    expect(screen.getByRole("textbox", { name: "Nazwa strony" })).toHaveValue("Książki");
    expect(screen.getByText("Twoje książki: czytane, przeczytane i na później.")).toBeInTheDocument();
    expect(screen.getAllByRole("table").length).toBeGreaterThan(0);
    const web = screen.getAllByRole("banner")[0];
    expect(within(web).getByRole("button", { name: "Dodaj książkę" })).toBeInTheDocument();
    expect(web.textContent).toContain("Moduły");
    expect(screen.queryByRole("combobox", { name: "Nowy blok" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Nowy blok" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Usuń blok" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Szablony" })).toBeNull();
    expect(screen.queryByText("Dodaj stronę")).toBeNull();
    expect(screen.queryByText("albo zacznij od:")).toBeNull();
  });

  it("„Dodaj książkę” dodaje wiersz do tabeli", async () => {
    const user = userEvent.setup();
    actions.addRow.mockImplementation(async (_b: string, values: Record<string, unknown>) => ({
      ok: true,
      row: { id: "srv-w", values, position: 9, deletedAt: null },
    }));
    render(<ModuleView data={stronaTestowa("books", "Książki", [])} />);
    await user.click(within(screen.getAllByRole("banner")[0]).getByRole("button", { name: "Dodaj książkę" }));
    await waitFor(() => expect(actions.addRow).toHaveBeenCalledWith("blok-1", expect.any(Object)));
  });

  it("menu tabeli nie ma „Usuń tabelę”", async () => {
    const user = userEvent.setup();
    render(<ModuleView data={stronaTestowa("books", "Książki", [])} />);
    await user.click(screen.getByRole("button", { name: "Menu tabeli" }));
    const menu = await screen.findByRole("menu", { name: "Menu tabeli" });
    expect(within(menu).queryByRole("menuitem", { name: "Usuń tabelę" })).toBeNull();
  });

  it("tytuł zapisuje się po utracie fokusu, a błąd przywraca poprzedni", async () => {
    const user = userEvent.setup();
    render(<ModuleView data={stronaTestowa("projects", "Projekty", [])} />);
    const pole = screen.getByRole("textbox", { name: "Nazwa strony" });
    await user.type(pole, "!");
    await user.tab();
    await waitFor(() => expect(actions.renamePage).toHaveBeenCalledWith("p1", "Projekty!"));

    actions.renamePage.mockResolvedValue({ ok: false, message: "x" });
    await user.type(pole, "?");
    await user.tab();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(pole).toHaveValue("Projekty!");
  });

  // Wszystkie moduły z katalogu mają własne ekrany telefonu; ogólny nagłówek został tylko tabeli bez szablonu
  it("telefon: nagłówek z „Wstecz” do /wiecej i menu modułu", async () => {
    const user = userEvent.setup();
    render(<ModuleView data={stronaTestowa(null, "Moja tabela", [{ Nazwa: "Rhytm" }])} />);
    const naglowek = naglowekTelefonu()!;
    expect(within(naglowek).getByRole("link", { name: "Wstecz" })).toHaveAttribute("href", "/wiecej");
    await user.click(within(naglowek).getByRole("button", { name: "Więcej" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("Zmień nazwę")).toBeInTheDocument();
  });

  it("Subskrypcje na telefonie dalej mają ekran MSubs (bez nagłówka modułu)", () => {
    render(
      <ModuleView
        data={stronaTestowa("subscriptions", "Subskrypcje", [
          { Nazwa: "Netflix", "Kwota cykliczna": { amount: 43, cycle: "month" }, "Data odnowienia": "2026-11-21", Kategoria: "Rozrywka", Aktywna: true },
        ])}
      />,
    );
    expect(screen.getByRole("radiogroup", { name: "Okres" })).toBeInTheDocument();
    expect(screen.getByText("Miesięcznie")).toBeInTheDocument();
    expect(naglowekTelefonu()).toBeUndefined();
  });

  it("Książki na telefonie mają ekran MBooks (bez nagłówka modułu)", () => {
    render(<ModuleView data={stronaTestowa("books", "Książki", [{ Tytuł: "Diuna", Status: "Czytam" }])} />);
    expect(screen.getByRole("searchbox", { name: "Szukaj w książkach" })).toBeInTheDocument();
    expect(screen.getByText("1 książka · 0 przeczytanych w 2026")).toBeInTheDocument();
    expect(naglowekTelefonu()).toBeUndefined();
  });

  it("Projekty na telefonie mają ekran MProjects (bez nagłówka modułu)", () => {
    render(<ModuleView data={stronaTestowa("projects", "Projekty", [{ Nazwa: "Rhytm", Status: "W toku" }])} />);
    expect(screen.getByRole("searchbox", { name: "Szukaj w projektach" })).toBeInTheDocument();
    // Ten sam tekst ma stopka tabeli webu
    expect(screen.getAllByText("1 projekt · 1 w toku").length).toBeGreaterThan(0);
    expect(screen.getByRole("radio", { name: "Tablica" })).toBeInTheDocument();
    expect(naglowekTelefonu()).toBeUndefined();
  });

  it("Strony WWW na telefonie mają ekran MWebsites (bez nagłówka modułu)", () => {
    render(<ModuleView data={stronaTestowa("websites", "Strony WWW", [{ Nazwa: "Rhytm", Status: "Na żywo" }])} />);
    expect(screen.getByRole("searchbox", { name: "Szukaj stron" })).toBeInTheDocument();
    // Ten sam tekst ma stopka tabeli webu
    expect(screen.getAllByText("1 strona · 1 na żywo").length).toBeGreaterThan(0);
    expect(naglowekTelefonu()).toBeUndefined();
  });

  it("ukryty moduł otwarty po adresie wygląda jak zwykły", () => {
    const d = stronaTestowa("websites", "Strony WWW", []);
    render(<ModuleView data={{ ...d, page: { ...d.page, hidden: true } }} />);
    expect(screen.getByRole("textbox", { name: "Nazwa strony" })).toHaveValue("Strony WWW");
    expect(within(screen.getAllByRole("banner")[0]).getByRole("button", { name: "Dodaj stronę" })).toBeInTheDocument();
  });

  it("telefon, Książki: „Więcej” otwiera menu tabeli; „Ukryj moduł” ukrywa i wraca na ekran główny", async () => {
    const user = userEvent.setup();
    render(<ModuleView data={stronaTestowa("books", "Książki", [{ Tytuł: "Diuna", Status: "Czytam" }])} />);
    await user.click(screen.getByRole("button", { name: "Więcej" }));
    const menu = await screen.findByRole("dialog", { name: "Książki" });
    expect(within(menu).getByRole("button", { name: /^Sortuj/ })).toBeInTheDocument();
    await user.click(within(menu).getByRole("button", { name: /^Ukryj moduł/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(actions.setModuleHidden).toHaveBeenCalledWith("p1", true);
    expect(toast).toHaveBeenCalledWith("Moduł ukryty. Wróci w Więcej → Moduły.");
  });

  it("telefon, Książki: błąd ukrycia pokazuje toast błędu i zostaje na stronie", async () => {
    const user = userEvent.setup();
    actions.setModuleHidden.mockResolvedValue({ ok: false, message: "Nie udało się" });
    render(<ModuleView data={stronaTestowa("books", "Książki", [])} />);
    await user.click(screen.getByRole("button", { name: "Więcej" }));
    await user.click(await screen.findByRole("button", { name: /^Ukryj moduł/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nie udało się"));
    expect(push).not.toHaveBeenCalled();
  });

  it("telefon, Książki: dwa szybkie stuknięcia „Ukryj moduł” ukrywają raz", async () => {
    const user = userEvent.setup();
    let koniec: (v: { ok: true }) => void = () => {};
    actions.setModuleHidden.mockImplementation(() => new Promise((r) => (koniec = r)));
    render(<ModuleView data={stronaTestowa("books", "Książki", [])} />);
    await user.click(screen.getByRole("button", { name: "Więcej" }));
    const ukryj = await screen.findByRole("button", { name: /^Ukryj moduł/ });
    await user.click(ukryj);
    await user.click(ukryj);
    koniec({ ok: true });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(actions.setModuleHidden).toHaveBeenCalledTimes(1);
  });

  it("telefon: ukryty moduł otwarty po adresie nie ma „Ukryj moduł”", async () => {
    const user = userEvent.setup();
    const d = stronaTestowa("books", "Książki", []);
    render(<ModuleView data={{ ...d, page: { ...d.page, hidden: true } }} />);
    await user.click(screen.getByRole("button", { name: "Więcej" }));
    await screen.findByRole("dialog", { name: "Książki" });
    expect(screen.queryByRole("button", { name: /^Ukryj moduł/ })).toBeNull();
  });

  it("telefon, Książki: „Nazwa, ikona i usunięcie strony” otwiera menu strony", async () => {
    const user = userEvent.setup();
    render(<ModuleView data={stronaTestowa("books", "Książki", [])} />);
    await user.click(screen.getByRole("button", { name: "Więcej" }));
    await user.click(await screen.findByRole("button", { name: "Nazwa, ikona i usunięcie strony" }));
    const menu = await screen.findByRole("menu", { name: "Strona Książki" });
    expect(within(menu).getByText("Zmień nazwę")).toBeInTheDocument();
    expect(within(menu).getByText("Usuń stronę")).toBeInTheDocument();
  });

  it("telefon, Subskrypcje: menu tabeli bez „Ukryj moduł” (strona systemowa)", async () => {
    const user = userEvent.setup();
    const d = stronaTestowa("subscriptions", "Subskrypcje", []);
    render(<ModuleView data={{ ...d, page: { ...d.page, isSystem: true } }} />);
    await user.click(screen.getByRole("button", { name: "Więcej" }));
    await screen.findByRole("dialog", { name: "Subskrypcje" });
    expect(screen.queryByRole("button", { name: /^Ukryj moduł/ })).toBeNull();
  });
});
