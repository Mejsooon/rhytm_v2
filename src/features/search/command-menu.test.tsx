import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { searchAll, push } = vi.hoisted(() => ({ searchAll: vi.fn(), push: vi.fn() }));
vi.mock("./actions", () => ({ searchAll }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/dzis" }));

import { CommandMenu } from "./command-menu";
import { openSearch } from "./open-search";

const pole = () => screen.getByRole("combobox", { name: "Szukaj" });
const wybrana = () => screen.getByRole("option", { selected: true });
const klawisz = (key: string) => fireEvent.keyDown(pole(), { key });
const czekaj = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });

function otworz() {
  render(<CommandMenu />);
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  searchAll.mockResolvedValue({
    ok: true,
    groups: [{ title: "Moduły", items: [{ title: "Subskrypcje", meta: "13 wierszy", href: "/strony/s1" }] }],
  });
});
afterEach(() => vi.useRealTimers());

describe("CommandMenu", () => {
  it("Ctrl+K otwiera okno z akcjami; strzałki i Enter otwierają akcję", () => {
    otworz();
    expect(wybrana()).toHaveTextContent("Szybko dodaj…");
    klawisz("ArrowDown");
    expect(wybrana()).toHaveTextContent("Nowy blok");
    klawisz("Enter");
    expect(push).toHaveBeenCalledWith("/dzis?szybko=blok");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("„Dodaj moduł” zamyka okno i wysyła zdarzenie otwarcia menu „+”, bez nawigacji", () => {
    const sluchacz = vi.fn();
    window.addEventListener("rhytm:dodaj-modul", sluchacz);
    otworz();
    fireEvent.change(pole(), { target: { value: "Dodaj moduł" } });
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent?.includes("Dodaj moduł"))!);
    window.removeEventListener("rhytm:dodaj-modul", sluchacz);
    expect(sluchacz).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("na webie wybrana opcja jest zielona, a trafienie w tytule ma zielone tło", async () => {
    otworz();
    fireEvent.change(pole(), { target: { value: "sub" } });
    await czekaj();
    expect(wybrana()).toHaveClass("min-[800px]:bg-[#e9f1eb]", "min-[800px]:shadow-[inset_2px_0_0_#3f7350]");
    expect(wybrana().querySelector("b")).toHaveClass("min-[800px]:bg-[#e3ede5]", "min-[800px]:text-brand-foreground");
  });

  it("Enter przed odpowiedzią serwera nic nie otwiera; potem otwiera wynik i zapamiętuje go", async () => {
    otworz();
    fireEvent.change(pole(), { target: { value: "sub" } });
    klawisz("Enter");
    expect(push).not.toHaveBeenCalled();
    await czekaj();
    expect(wybrana()).toHaveTextContent("Subskrypcje");
    klawisz("Enter");
    expect(push).toHaveBeenCalledWith("/strony/s1");

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.getByText("Ostatnio")).toBeInTheDocument();
    expect(wybrana()).toHaveTextContent("Subskrypcje");
  });

  it("bez trafień: „Brak wyników” i „Szybko dodaj” z wpisanym tekstem", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [] });
    otworz();
    fireEvent.change(pole(), { target: { value: "bieg 10 km" } });
    await czekaj();
    expect(screen.getByText("Brak wyników")).toBeInTheDocument();
    klawisz("Enter");
    expect(push).toHaveBeenCalledWith("/dzis?szybko=dodaj");
    expect(sessionStorage.getItem("rhytm_szybko")).toBe("bieg 10 km");
  });
  it("zakres „Sport” zostawia tylko grupę Sport; liczniki i liczby w nagłówkach z istniejącego wyniku", async () => {
    searchAll.mockResolvedValue({
      ok: true,
      groups: [
        { title: "Moduły", items: [{ title: "Sporty zimowe", meta: "moduł", href: "/strony/s1" }] },
        {
          title: "Sport",
          items: [
            { title: "Bieg 10 km", meta: "dziś", href: "/sport" },
            { title: "Sport siłowy", meta: "szablon", href: "/sport" },
          ],
        },
      ],
    });
    otworz();
    fireEvent.change(pole(), { target: { value: "spo" } });
    await czekaj();
    expect(searchAll).toHaveBeenCalledTimes(1);

    const grupa = screen.getByRole("group", { name: "Zakres wyszukiwania" });
    const wszystko = within(grupa).getByRole("button", { name: /^Wszystko/ });
    expect(wszystko).toHaveAttribute("aria-pressed", "true");
    expect(wszystko).toHaveTextContent(String(screen.getAllByRole("option").length));
    expect(within(grupa).getByRole("button", { name: /^Sport/ })).toHaveTextContent("Sport2");
    // Nagłówek grupy Sport pokazuje liczbę pozycji
    expect(screen.getByText("Sport", { selector: "[role=presentation]" })).toHaveTextContent("Sport2");

    fireEvent.click(within(grupa).getByRole("button", { name: /^Sport/ }));
    expect(within(grupa).getByRole("button", { name: /^Sport/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("option")).toHaveLength(2);
    expect(screen.queryByText("Moduły")).toBeNull();
    expect(searchAll).toHaveBeenCalledTimes(1);
  });

  it("pusta fraza: każdy zakres ma wiersze, a licznik chipa = długość listy", () => {
    otworz();
    for (const [nazwa, oczekiwane] of [
      ["Strony", ["Subskrypcje", "Hasła", "Kosz"]],
      ["Sport", ["Sport"]],
      ["Nawyki", ["Nawyki i sen", "Archiwum nawyków"]],
      ["Kalendarz", ["Kalendarz"]],
      ["Akcje", null],
    ] as const) {
      const chip = within(screen.getByRole("group", { name: "Zakres wyszukiwania" })).getByRole("button", { name: new RegExp(`^${nazwa}`) });
      fireEvent.click(chip);
      const opcje = screen.getAllByRole("option");
      expect(screen.queryByText("Brak wyników")).toBeNull();
      expect(chip).toHaveTextContent(String(opcje.length));
      if (oczekiwane) for (const t of oczekiwane) expect(screen.getAllByRole("option").some((o) => o.textContent?.includes(t))).toBe(true);
    }
    expect(screen.getAllByRole("option")).toHaveLength(7);
    expect(screen.getByText("hasła nie są przeszukiwane")).toBeInTheDocument();
  });

  it("openSearch(\"cal\") otwiera okno z zakresem „Kalendarz”; Ctrl+K dalej zaczyna od „Wszystko”", () => {
    render(<CommandMenu />);
    act(() => openSearch("cal"));
    const zakresy = () => within(screen.getByRole("group", { name: "Zakres wyszukiwania" }));
    expect(zakresy().getByRole("button", { name: /^Kalendarz/ })).toHaveAttribute("aria-pressed", "true");
    expect(zakresy().getByRole("button", { name: /^Wszystko/ })).toHaveAttribute("aria-pressed", "false");
    // Zamknięcie i Ctrl+K: zakres wraca do „Wszystko”
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(zakresy().getByRole("button", { name: /^Wszystko/ })).toHaveAttribute("aria-pressed", "true");
    // Nieznany zakres w zdarzeniu = „Wszystko”
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    act(() => openSearch("toString"));
    expect(zakresy().getByRole("button", { name: /^Wszystko/ })).toHaveAttribute("aria-pressed", "true");
  });
});
