import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/wiecej/moduly", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/notifications/inbox-actions", () => ({ markRead: vi.fn() }));
const { addModule, reorderPages, setModuleHidden } = vi.hoisted(() => ({
  addModule: vi.fn(),
  reorderPages: vi.fn(),
  setModuleHidden: vi.fn(),
}));
vi.mock("@/features/pages/actions", () => ({ addModule, reorderPages, setModuleHidden }));
const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));

import type { PageSummary } from "@/features/pages/load-pages";
import { MModules } from "./m-modules";

function strona(id: string, title: string, reszta: Partial<PageSummary> = {}): PageSummary {
  return { id, title, icon: "lucide:book-open", favorite: false, hidden: false, templateKey: "books", position: 0, rowCount: 0, ...reszta };
}

// Projekty i Książki włączone, Strony WWW ukryte
const STRONY = [
  strona("p", "Projekty", { templateKey: "projects", position: 0 }),
  strona("b", "Książki", { templateKey: "books", position: 1 }),
  strona("w", "Strony WWW", { templateKey: "websites", hidden: true, position: 2 }),
];

describe("MModules", () => {
  beforeEach(() => {
    addModule.mockReset().mockResolvedValue({ ok: true, id: "x" });
    reorderPages.mockReset().mockResolvedValue({ ok: true });
    setModuleHidden.mockReset().mockResolvedValue({ ok: true });
    toast.error.mockReset();
  });

  it("nagłówek „Moduły” z „Wstecz” do /wiecej i opis modułów stałych", () => {
    render(<MModules pages={STRONY} />);
    expect(screen.getAllByRole("heading", { level: 1, name: "Moduły" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Wstecz" })).toHaveAttribute("href", "/wiecej");
    expect(screen.getByText(/Subskrypcje są zawsze/)).toBeInTheDocument();
  });

  it("włączone: Hasła (stałe, bez przełącznika i uchwytu) i moduły z przełącznikiem oraz uchwytem", () => {
    render(<MModules pages={STRONY} />);
    const wlaczone = screen.getByRole("list", { name: "Włączone moduły" });
    const wiersze = within(wlaczone).getAllByRole("listitem");
    expect(wiersze.map((w) => w.querySelector("b")?.textContent)).toEqual(["Hasła", "Projekty", "Książki"]);
    expect(within(wiersze[0]).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(wiersze[0]).queryByRole("button")).not.toBeInTheDocument();
    expect(within(wiersze[1]).getByRole("switch", { name: "Projekty" })).toHaveAttribute("aria-checked", "true");
    expect(within(wiersze[1]).getByRole("button", { name: "Zmień kolejność: Projekty" })).toBeInTheDocument();
    expect(wiersze[1]).toHaveTextContent("Studia, własne, klienci");
  });

  it("„Do dodania”: ukryte i brakujące moduły z katalogu z przyciskiem „Dodaj”", () => {
    render(<MModules pages={[STRONY[0]]} />);
    const doDodania = screen.getByRole("list", { name: "Do dodania" });
    const wiersze = within(doDodania).getAllByRole("listitem");
    expect(wiersze.map((w) => w.querySelector("b")?.textContent)).toEqual(["Książki", "Strony WWW"]);
    expect(within(wiersze[0]).getByRole("button", { name: "Dodaj: Książki" })).toBeInTheDocument();
  });

  it("wszystkie moduły włączone: bez sekcji „Do dodania”", () => {
    render(<MModules pages={STRONY.map((s) => ({ ...s, hidden: false }))} />);
    expect(screen.queryByRole("list", { name: "Do dodania" })).not.toBeInTheDocument();
  });

  it("przełącznik woła setModuleHidden(id, true)", async () => {
    render(<MModules pages={STRONY} />);
    await userEvent.click(screen.getByRole("switch", { name: "Książki" }));
    expect(setModuleHidden).toHaveBeenCalledWith("b", true);
  });

  it("błąd ukrycia: toast z komunikatem", async () => {
    setModuleHidden.mockResolvedValue({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
    render(<MModules pages={STRONY} />);
    await userEvent.click(screen.getByRole("switch", { name: "Książki" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie."));
  });

  it("„Dodaj” woła addModule i blokuje przyciski do odpowiedzi", async () => {
    let zakoncz: (v: unknown) => void = () => {};
    addModule.mockReturnValue(new Promise((r) => (zakoncz = r)));
    render(<MModules pages={STRONY} />);
    const dodaj = screen.getByRole("button", { name: "Dodaj: Strony WWW" });
    await userEvent.click(dodaj);
    expect(addModule).toHaveBeenCalledWith("websites");
    expect(dodaj).toBeDisabled();
    zakoncz({ ok: true, id: "w" });
    await waitFor(() => expect(dodaj).not.toBeDisabled());
  });

  it("strzałki na uchwycie zmieniają kolejność i wołają reorderPages z pełną listą (ukryte na końcu)", async () => {
    render(<MModules pages={STRONY} />);
    const uchwyt = screen.getByRole("button", { name: "Zmień kolejność: Książki" });
    fireEvent.keyDown(uchwyt, { key: "ArrowUp" });
    expect(reorderPages).toHaveBeenCalledWith(["b", "p", "w"]);
    const wiersze = within(screen.getByRole("list", { name: "Włączone moduły" })).getAllByRole("listitem");
    expect(wiersze.map((w) => w.querySelector("b")?.textContent)).toEqual(["Hasła", "Książki", "Projekty"]);
    // Na górze listy strzałka w górę nic nie robi
    reorderPages.mockClear();
    fireEvent.keyDown(screen.getByRole("button", { name: "Zmień kolejność: Książki" }), { key: "ArrowUp" });
    expect(reorderPages).not.toHaveBeenCalled();
  });

  it("przeciąganie w dół (ruch i puszczenie na oknie) przestawia moduł i zapisuje po puszczeniu", () => {
    render(<MModules pages={STRONY} />);
    const uchwyt = screen.getByRole("button", { name: "Zmień kolejność: Projekty" });
    fireEvent.pointerDown(uchwyt, { clientY: 100, pointerId: 1, button: 0 });
    // Przeciągany <li> zmienia miejsce w DOM i gubi capture — zdarzenia przychodzą na okno
    fireEvent.pointerMove(window, { clientY: 160, pointerId: 1 });
    const wiersze = within(screen.getByRole("list", { name: "Włączone moduły" })).getAllByRole("listitem");
    expect(wiersze.map((w) => w.querySelector("b")?.textContent)).toEqual(["Hasła", "Książki", "Projekty"]);
    expect(reorderPages).not.toHaveBeenCalled();
    fireEvent.pointerUp(window, { clientY: 160, pointerId: 1 });
    expect(reorderPages).toHaveBeenCalledWith(["b", "p", "w"]);
    // Po puszczeniu nasłuch odpięty: kolejny ruch nic nie zmienia
    fireEvent.pointerMove(window, { clientY: 400, pointerId: 1 });
    fireEvent.pointerUp(window, { clientY: 400, pointerId: 1 });
    expect(reorderPages).toHaveBeenCalledTimes(1);
  });

  it("przeciąganie prawym przyciskiem nic nie robi", () => {
    render(<MModules pages={STRONY} />);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Zmień kolejność: Projekty" }), { clientY: 100, button: 2 });
    fireEvent.pointerMove(window, { clientY: 160 });
    fireEvent.pointerUp(window, { clientY: 160 });
    expect(reorderPages).not.toHaveBeenCalled();
  });

  it("ukryte moduły zostają na swoich miejscach w zapisywanej kolejności (jak na webie)", () => {
    const strony = [
      strona("p", "Projekty", { templateKey: "projects", position: 0 }),
      strona("w", "Strony WWW", { templateKey: "websites", hidden: true, position: 1 }),
      strona("b", "Książki", { templateKey: "books", position: 2 }),
    ];
    render(<MModules pages={strony} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Zmień kolejność: Książki" }), { key: "ArrowUp" });
    expect(reorderPages).toHaveBeenCalledWith(["b", "w", "p"]);
  });

  it("błąd zapisu kolejności (odpowiedź albo wyjątek) cofa widok i pokazuje toast", async () => {
    const kolejnosc = () =>
      within(screen.getByRole("list", { name: "Włączone moduły" }))
        .getAllByRole("listitem")
        .map((w) => w.querySelector("b")?.textContent);
    reorderPages.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
    render(<MModules pages={STRONY} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Zmień kolejność: Książki" }), { key: "ArrowUp" });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie."));
    expect(kolejnosc()).toEqual(["Hasła", "Projekty", "Książki"]);

    reorderPages.mockRejectedValueOnce(new Error("sieć"));
    fireEvent.keyDown(screen.getByRole("button", { name: "Zmień kolejność: Książki" }), { key: "ArrowUp" });
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
    expect(kolejnosc()).toEqual(["Hasła", "Projekty", "Książki"]);
  });

  it("na webie ta sama treść w wąskiej kolumnie", () => {
    const { container } = render(<MModules pages={STRONY} />);
    expect(container.querySelector("[data-kolumna]")).toHaveClass("max-w-[480px]", "mx-auto");
  });
});
