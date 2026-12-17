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

const ACTIONS = ["Dodaj blok", "Zapisz bieg", "Zapisz trening na siłowni", "Zapisz sen", "Dodaj posiłek", "Nowy wyjazd", "Szybkie dodawanie", "Nowy nawyk", "Nowa strona"];
const field = () => screen.getByRole("combobox", { name: /Szukaj/ });
const options = () => screen.queryAllByRole("option").map((o) => o.textContent ?? "");
const scopeButton = (name: string) =>
  within(screen.getByRole("group", { name: "Zakres" })).getByRole("button", { name: new RegExp(`^${name}`) });
const waitForSearch = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });

async function openMenu() {
  render(<CommandMenu />);
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  // The context comes from the server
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
  it("empty field: context groups and quick actions", async () => {
    await openMenu();
    expect(loadSearchContext).toHaveBeenCalledTimes(1);
    for (const t of [...ACTIONS, "rhytm — kod", "Woda 2 l", "Pieniądze"]) {
      expect(options().some((o) => o.includes(t)), t).toBe(true);
    }
    expect(searchAll).not.toHaveBeenCalled();
  });

  it("the habits scope shows only habits and actions", async () => {
    await openMenu();
    fireEvent.click(scopeButton("Nawyki"));
    expect(scopeButton("Nawyki")).toHaveAttribute("aria-pressed", "true");
    expect(options()).toHaveLength(ACTIONS.length + 1);
    expect(options().some((o) => o.includes("Woda 2 l"))).toBe(true);
    expect(options().some((o) => o.includes("rhytm — kod"))).toBe(false);
  });

  it("learning scope: a search result opens the course panel", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [{ title: "Nauka", items: [{ title: "Sieci", meta: "Udemy · W trakcie", href: "/nauka/kursy?kurs=c1" }] }] });
    await openMenu();
    fireEvent.change(field(), { target: { value: "sieci" } });
    await waitForSearch();
    fireEvent.click(scopeButton("Nauka"));
    expect(options()).toHaveLength(1);
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/nauka/kursy?kurs=c1");
  });

  it("projects scope: a search result opens the task in its project", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [{ title: "Projekty", items: [{ title: "Makiety", meta: "zadanie · rhytm v3", href: "/projekty/p1?zadanie=z1" }] }] });
    await openMenu();
    fireEvent.change(field(), { target: { value: "makiety" } });
    await waitForSearch();
    fireEvent.click(scopeButton("Projekty"));
    expect(options()).toHaveLength(1);
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/projekty/p1?zadanie=z1");
  });

  it("food scope: a recipe opens its panel, and \"Dodaj posiłek\" opens the add dialog", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [{ title: "Odżywianie", items: [{ title: "Owsianka", meta: "Śniadanie · 10 min", href: "/odzywianie/przepisy?przepis=r1" }] }] });
    await openMenu();
    fireEvent.change(field(), { target: { value: "owsian" } });
    await waitForSearch();
    fireEvent.click(scopeButton("Odżywianie"));
    expect(options()).toHaveLength(1);
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/odzywianie/przepisy?przepis=r1");

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await act(async () => {});
    fireEvent.click(screen.getByRole("option", { name: /Dodaj posiłek/ }));
    expect(push).toHaveBeenCalledWith("/odzywianie?dodaj=1");
  });

  it("travel scope: a booking found by code opens the trip, and \"Nowy wyjazd\" opens the dialog on the list", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [{ title: "Podróże", items: [{ title: "Lot", meta: "rezerwacja · Lizbona · QX7R2M", href: "/podroze/w1" }] }] });
    await openMenu();
    fireEvent.change(field(), { target: { value: "qx7" } });
    await waitForSearch();
    fireEvent.click(scopeButton("Podróże"));
    expect(options()).toHaveLength(1);
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/podroze/w1");

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await act(async () => {});
    fireEvent.click(screen.getByRole("option", { name: /Nowy wyjazd/ }));
    expect(push).toHaveBeenCalledWith("/podroze?nowy=1");
  });

  it("a query of 2+ characters calls searchAll, and actions filtered by the query stay", async () => {
    await openMenu();
    fireEvent.change(field(), { target: { value: "czyt" } });
    await waitForSearch();
    expect(searchAll).toHaveBeenCalledWith("czyt");
    expect(options().some((o) => o.includes("Wieczorne czytanie"))).toBe(true);
    expect(options().some((o) => o.includes("Zapisz sen"))).toBe(false);
    expect(options().some((o) => o.includes("Woda 2 l"))).toBe(false);

    fireEvent.change(field(), { target: { value: "zapisz" } });
    await waitForSearch();
    expect(options().filter((o) => o.includes("Zapisz"))).toHaveLength(3);
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/sport?nowy=bieg");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("no results: the quick add link sends rhytm:quick-add with the query", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [] });
    const listener = vi.fn();
    window.addEventListener("rhytm:quick-add", listener);
    await openMenu();
    fireEvent.change(field(), { target: { value: "bieg 10 km" } });
    await waitForSearch();
    expect(screen.getByText(/Brak wyników/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Szybkiego dodawania/ }));
    window.removeEventListener("rhytm:quick-add", listener);
    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0][0] as CustomEvent).detail).toEqual({ text: "bieg 10 km" });
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("no results: Enter opens quick add with the query, and the message is outside the option list", async () => {
    searchAll.mockResolvedValue({ ok: true, groups: [] });
    const listener = vi.fn();
    window.addEventListener("rhytm:quick-add", listener);
    await openMenu();
    fireEvent.change(field(), { target: { value: "bieg 10 km" } });
    await waitForSearch();
    expect(within(screen.getByRole("listbox")).queryByText(/Brak wyników/)).toBeNull();
    fireEvent.keyDown(field(), { key: "Enter" });
    window.removeEventListener("rhytm:quick-add", listener);
    expect((listener.mock.calls[0]?.[0] as CustomEvent | undefined)?.detail).toEqual({ text: "bieg 10 km" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("search error: shows only the error message, without \"Brak wyników\"", async () => {
    searchAll.mockResolvedValue({ ok: false, message: "x" });
    await openMenu();
    fireEvent.change(field(), { target: { value: "bieg 10 km" } });
    await waitForSearch();
    expect(screen.getByText("Nie udało się wyszukać")).toBeInTheDocument();
    expect(screen.queryByText(/Brak wyników/)).toBeNull();
  });

  it("a context error does not block the actions", async () => {
    loadSearchContext.mockRejectedValue(new Error("sieć"));
    const listener = vi.fn();
    window.addEventListener("rhytm:new-page", listener);
    await openMenu();
    expect(options()).toHaveLength(ACTIONS.length);
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent?.includes("Nowa strona"))!);
    window.removeEventListener("rhytm:new-page", listener);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("openSearch(\"cal\") opens the dialog in the calendar scope; Ctrl+K still starts with everything", async () => {
    render(<CommandMenu />);
    act(() => openSearch("cal"));
    expect(scopeButton("Kalendarz")).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(scopeButton("Wszystko")).toHaveAttribute("aria-pressed", "true");
    await act(async () => {});
  });
});
