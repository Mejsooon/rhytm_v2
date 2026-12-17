import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { searchAll, loadSearchContext, push } = vi.hoisted(() => ({
  searchAll: vi.fn(),
  loadSearchContext: vi.fn(),
  push: vi.fn(),
}));
vi.mock("./actions", () => ({ searchAll }));
vi.mock("./context-actions", () => ({ loadSearchContext }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/dzis" }));

import { CommandMenu } from "./command-menu";
import { openSearch } from "./open-search";

const AKCJE = ["Dodaj blok", "Zapisz bieg", "Zapisz trening na siłowni", "Zapisz sen", "Dodaj posiłek", "Nowy wyjazd", "Szybkie dodawanie", "Nowy nawyk", "Nowa strona"];
const pole = () => screen.getByRole("combobox", { name: /Szukaj/ });
const opcje = () => screen.queryAllByRole("option").map((o) => o.textContent ?? "");
const zakres = (nazwa: string) =>
  within(screen.getByRole("group", { name: "Zakres" })).getByRole("button", { name: new RegExp(`^${nazwa}`) });
const czekaj = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });

async function otworz() {
  render(<CommandMenu />);
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  // kontekst przychodzi z serwera
  await act(async () => {});
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  sessionStorage.clear();
  loadSearchContext.mockResolvedValue({
    ok: true,
    groups: [
      { scope: "cal", title: "Kalendarz", items: [{ title: "rhytm — kod", meta: "dziś 10:00–12:30 · Projekty", href: "/kalendarz?widok=dzien&data=2026-11-26" }] },
      { scope: "hab", title: "Nawyki", items: [{ title: "Woda 2 l", meta: "codziennie · seria 12 dni", href: "/nawyki/h1" }] },
      { scope: "mod", title: "Moduły", items: [{ title: "Pieniądze", meta: "6 aktywnych subskrypcji · 128,96 zł / mies.", href: "/pieniadze" }] },
    ],
  });
  searchAll.mockResolvedValue({
    ok: true,
    groups: [{ title: "Nawyki i sen", items: [{ title: "Wieczorne czytanie", meta: "seria 3 dni", href: "/nawyki/h2" }] }],
  });
});
afterEach(() => vi.useRealTimers());

describe("CommandMenu", () => {
  it("puste pole: grupy kontekstu i Szybkie akcje", async () => {
    await otworz();
    expect(loadSearchContext).toHaveBeenCalledTimes(1);
    for (const t of [...AKCJE, "rhytm — kod", "Woda 2 l", "Pieniądze"]) {
      expect(opcje().some((o) => o.includes(t)), t).toBe(true);
    }
    expect(searchAll).not.toHaveBeenCalled();
  });

  it("zakres Nawyki pokazuje tylko nawyki i akcje", async () => {
    await otworz();
    fireEvent.click(zakres("Nawyki"));
    expect(zakres("Nawyki")).toHaveAttribute("aria-pressed", "true");
    expect(opcje()).toHaveLength(AKCJE.length + 1);
    expect(opcje().some((o) => o.includes("Woda 2 l"))).toBe(true);
    expect(opcje().some((o) => o.includes("rhytm — kod"))).toBe(false);
  });

  it("zakres Nauka: wynik wyszukiwania w grupie Nauka otwiera panel kursu", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [{ title: "Nauka", items: [{ title: "Sieci", meta: "Udemy · W trakcie", href: "/nauka/kursy?kurs=c1" }] }] });
    await otworz();
    fireEvent.change(pole(), { target: { value: "sieci" } });
    await czekaj();
    fireEvent.click(zakres("Nauka"));
    expect(opcje()).toHaveLength(1);
    fireEvent.keyDown(pole(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/nauka/kursy?kurs=c1");
  });

  it("zakres Projekty: wynik wyszukiwania otwiera zadanie w projekcie", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [{ title: "Projekty", items: [{ title: "Makiety", meta: "zadanie · rhytm v3", href: "/projekty/p1?zadanie=z1" }] }] });
    await otworz();
    fireEvent.change(pole(), { target: { value: "makiety" } });
    await czekaj();
    fireEvent.click(zakres("Projekty"));
    expect(opcje()).toHaveLength(1);
    fireEvent.keyDown(pole(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/projekty/p1?zadanie=z1");
  });

  it("zakres Odżywianie: przepis otwiera jego panel, a „Dodaj posiłek” okno dodawania", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [{ title: "Odżywianie", items: [{ title: "Owsianka", meta: "Śniadanie · 10 min", href: "/odzywianie/przepisy?przepis=r1" }] }] });
    await otworz();
    fireEvent.change(pole(), { target: { value: "owsian" } });
    await czekaj();
    fireEvent.click(zakres("Odżywianie"));
    expect(opcje()).toHaveLength(1);
    fireEvent.keyDown(pole(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/odzywianie/przepisy?przepis=r1");

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await act(async () => {});
    fireEvent.click(screen.getByRole("option", { name: /Dodaj posiłek/ }));
    expect(push).toHaveBeenCalledWith("/odzywianie?dodaj=1");
  });

  it("zakres Podróże: rezerwacja po kodzie otwiera wyjazd, a „Nowy wyjazd” okno na liście", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [{ title: "Podróże", items: [{ title: "Lot", meta: "rezerwacja · Lizbona · QX7R2M", href: "/podroze/w1" }] }] });
    await otworz();
    fireEvent.change(pole(), { target: { value: "qx7" } });
    await czekaj();
    fireEvent.click(zakres("Podróże"));
    expect(opcje()).toHaveLength(1);
    fireEvent.keyDown(pole(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/podroze/w1");

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await act(async () => {});
    fireEvent.click(screen.getByRole("option", { name: /Nowy wyjazd/ }));
    expect(push).toHaveBeenCalledWith("/podroze?nowy=1");
  });

  it("fraza 2+ znaków woła searchAll, akcje filtrowane frazą zostają", async () => {
    await otworz();
    fireEvent.change(pole(), { target: { value: "czyt" } });
    await czekaj();
    expect(searchAll).toHaveBeenCalledWith("czyt");
    expect(opcje().some((o) => o.includes("Wieczorne czytanie"))).toBe(true);
    // „Zapisz sen” nie pasuje do „czyt”, kontekst (Woda) znika
    expect(opcje().some((o) => o.includes("Zapisz sen"))).toBe(false);
    expect(opcje().some((o) => o.includes("Woda 2 l"))).toBe(false);

    fireEvent.change(pole(), { target: { value: "zapisz" } });
    await czekaj();
    expect(opcje().filter((o) => o.includes("Zapisz"))).toHaveLength(3);
    fireEvent.keyDown(pole(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/sport?nowy=bieg");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("brak wyników: odesłanie do Szybkiego dodawania otwiera okno (rhytm:quick-add z frazą)", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [] });
    const sluchacz = vi.fn();
    window.addEventListener("rhytm:quick-add", sluchacz);
    await otworz();
    fireEvent.change(pole(), { target: { value: "bieg 10 km" } });
    await czekaj();
    expect(screen.getByText(/Brak wyników/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Szybkiego dodawania/ }));
    window.removeEventListener("rhytm:quick-add", sluchacz);
    expect(sluchacz).toHaveBeenCalledTimes(1);
    expect((sluchacz.mock.calls[0][0] as CustomEvent).detail).toEqual({ text: "bieg 10 km" });
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("brak wyników: Enter otwiera Szybkie dodawanie z frazą, komunikat poza listą opcji", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [] });
    const sluchacz = vi.fn();
    window.addEventListener("rhytm:quick-add", sluchacz);
    await otworz();
    fireEvent.change(pole(), { target: { value: "bieg 10 km" } });
    await czekaj();
    expect(within(screen.getByRole("listbox")).queryByText(/Brak wyników/)).toBeNull();
    fireEvent.keyDown(pole(), { key: "Enter" });
    window.removeEventListener("rhytm:quick-add", sluchacz);
    expect((sluchacz.mock.calls[0]?.[0] as CustomEvent | undefined)?.detail).toEqual({ text: "bieg 10 km" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("błąd wyszukiwania: tylko komunikat błędu, bez „Brak wyników”", async () => {
    searchAll.mockResolvedValue({ ok: false, message: "x" });
    await otworz();
    fireEvent.change(pole(), { target: { value: "bieg 10 km" } });
    await czekaj();
    expect(screen.getByText("Nie udało się wyszukać")).toBeInTheDocument();
    expect(screen.queryByText(/Brak wyników/)).toBeNull();
  });

  it("błąd kontekstu nie blokuje akcji", async () => {
    loadSearchContext.mockRejectedValue(new Error("sieć"));
    const sluchacz = vi.fn();
    window.addEventListener("rhytm:new-page", sluchacz);
    await otworz();
    expect(opcje()).toHaveLength(AKCJE.length);
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent?.includes("Nowa strona"))!);
    window.removeEventListener("rhytm:new-page", sluchacz);
    expect(sluchacz).toHaveBeenCalledTimes(1);
  });

  it("openSearch(\"cal\") otwiera okno z zakresem „Kalendarz”; Ctrl+K dalej zaczyna od „Wszystko”", async () => {
    render(<CommandMenu />);
    act(() => openSearch("cal"));
    expect(zakres("Kalendarz")).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(zakres("Wszystko")).toHaveAttribute("aria-pressed", "true");
    await act(async () => {});
  });
});
