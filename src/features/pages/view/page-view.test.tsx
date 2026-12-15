import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { toast, akcje } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  akcje: Object.fromEntries(
    [
      "addColumn", "addOption", "copyRows", "deleteColumn", "deletePageRows", "fetchLinkTitles", "importRows", "insertRow", "purgePageRows", "reorderFields", "restoreColumn", "restorePageRows", "saveColumn", "saveRowBody",
      "saveTableSettings", "setRowValues", "signImages", "updatePage",
    ].map((n) => [n, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../actions", () => akcje);

import { pluginy, pusta, zakupy } from "../test-data";
import { PageView } from "./page-view";

// Cały ekran z wpisywaniem: przy równoległych testach 5 s bywa za mało
vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true, undo: {}, version: 1 });
  akcje.signImages.mockResolvedValue({ ok: true, urls: {} });
  akcje.addOption.mockImplementation(async (_id, option) => ({ ok: true, option }));
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
const pokaz = (data = zakupy(), openRow: string | null = null) => ({ user: userEvent.setup(), ...render(<PageView data={data} openRow={openRow} />) });
const przycisk = (name: string | RegExp) => screen.getByRole("button", { name });
const pole = (name: string) => screen.getByRole("textbox", { name });
const wiersz = (nazwa: string) => screen.queryByRole("button", { name: `Otwórz: ${nazwa}` });
const ustawienia = () => akcje.saveTableSettings.mock.calls.at(-1)?.[1];

it("Enter dodaje wiersz, a pusta i powtórzona nazwa są odrzucone", async () => {
  const { user } = pokaz();
  await user.type(pole("Nowy wiersz"), "{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("Wpisz nazwę wiersza.");
  await user.type(pole("Nowy wiersz"), "aparat{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("Taki wiersz już jest.");
  expect(akcje.insertRow).not.toHaveBeenCalled();
  await user.clear(pole("Nowy wiersz"));
  await user.type(pole("Nowy wiersz"), "Lampa{Enter}");
  expect(wiersz("Lampa")).toBeInTheDocument();
  expect(pole("Nowy wiersz")).toHaveValue("");
  expect(akcje.insertRow.mock.calls[0][1]).toMatchObject({ parentId: null, values: { name: "Lampa" } });
});

it("podwiersz z ikony przy wierszu: pole dostaje fokus, a kwota nadrzędnego jest sumą bez edycji", async () => {
  const { user } = pokaz();
  await user.click(przycisk("Dodaj podwiersz do: Remont mieszkania"));
  expect(pole("Nowy podwiersz w: Remont mieszkania")).toHaveFocus();
  await user.keyboard("Drzwi{Enter}");
  expect(wiersz("Drzwi")).toBeInTheDocument();
  expect(akcje.insertRow.mock.calls[0][1]).toMatchObject({ parentId: "a" });
  expect(screen.queryByRole("button", { name: /^Cena, Remont mieszkania/ })).not.toBeInTheDocument();
  expect(przycisk(/^Cena, Kuchnia: 9.800.zł/)).toBeInTheDocument();
});

it("liczba i data: zła wartość daje komunikat i nie zapisuje, dobra zapisuje się, Esc zostawia poprzednią", async () => {
  const { user } = pokaz(pluginy());
  await user.click(przycisk(/^Dodano, Context7/));
  await user.clear(pole("Dodano, Context7"));
  await user.type(pole("Dodano, Context7"), "31.02.2026{Enter}");
  expect(toast.error).toHaveBeenCalledWith("Datę wpisz jako dd.mm.rrrr.", expect.anything());
  await user.click(przycisk(/^Dodano, Context7: 20.10.2026/));
  await user.clear(pole("Dodano, Context7"));
  await user.type(pole("Dodano, Context7"), "01.12.2026{Escape}");
  expect(akcje.setRowValues).not.toHaveBeenCalled();
  expect(przycisk(/^Dodano, Context7: 20.10.2026/)).toHaveFocus();
  await user.click(przycisk(/^Dodano, Context7/));
  await user.clear(pole("Dodano, Context7"));
  await user.type(pole("Dodano, Context7"), "01.12.2026{Enter}");
  expect(Object.values(akcje.setRowValues.mock.calls[0][1])).toEqual([{ add: "2026-12-01" }]);
});

it("zły tekst w liczbie ma swój komunikat", async () => {
  const { user } = pokaz();
  await user.click(przycisk(/^Cena, Aparat/));
  await user.clear(pole("Cena, Aparat"));
  await user.type(pole("Cena, Aparat"), "dużo{Enter}");
  expect(toast.error).toHaveBeenCalledWith("To pole przyjmuje tylko liczby.", expect.anything());
  expect(akcje.setRowValues).not.toHaveBeenCalled();
});

it("nowa opcja z komórki powstaje po Enterze i od razu jest wybrana", async () => {
  const { user } = pokaz();
  await user.click(przycisk("Status, Aparat: Pomysł"));
  await user.type(pole("Szukaj albo utwórz status"), "Zamówione{Enter}");
  expect(przycisk("Status, Aparat: Zamówione")).toBeInTheDocument();
  expect(przycisk("Status, Rower gravel: Zbieram")).toBeInTheDocument();
});

it("zmiana typu kolumny mówi przed zapisem, ile pól będzie pustych", async () => {
  const { user } = pokaz();
  await user.click(przycisk("Edytuj kolumnę: Opis"));
  await user.click(przycisk("Typ: Tekst"));
  await user.click(screen.getByRole("radio", { name: "Data" }));
  expect(screen.getByText(/^Nie pasuje do nowego typu: 7 z 7/)).toBeInTheDocument();
  expect(akcje.saveColumn).not.toHaveBeenCalled();
  await user.click(przycisk("Zapisz"));
  expect(akcje.saveColumn.mock.calls[0][2]).toMatchObject({ type: "date" });
});

it("kolumna nazwy: bez zmiany typu, ukrycia i usunięcia; powtórzona nazwa kolumny nie zapisuje się", async () => {
  const { user } = pokaz();
  await user.click(przycisk("Edytuj kolumnę: Rzecz"));
  expect(screen.queryByRole("button", { name: "Usuń kolumnę" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Ukryj kolumnę" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Typ:/ })).not.toBeInTheDocument();
  await user.clear(pole("Nazwa edytowanej kolumny"));
  await user.type(pole("Nazwa edytowanej kolumny"), "opis{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("Taka kolumna już jest.");
  expect(akcje.saveColumn).not.toHaveBeenCalled();
});

it("szerokość kolumny zmieniają strzałki, a dwuklik przywraca domyślną", async () => {
  pokaz();
  const uchwyt = () => screen.getByRole("separator", { name: "Szerokość kolumny: Status" });
  fireEvent.keyDown(uchwyt(), { key: "ArrowRight" });
  fireEvent.keyDown(uchwyt(), { key: "ArrowRight" });
  expect(uchwyt()).toHaveAttribute("aria-valuenow", "182");
  await waitFor(() => expect(ustawienia()?.column_widths).toMatchObject({ st: 182 }));
  fireEvent.doubleClick(uchwyt());
  expect(uchwyt()).toHaveAttribute("aria-valuenow", "150");
});

it("nagłówek: ruch poniżej 6 px to klik, a przeciągnięcie przenosi kolumnę i nie otwiera okienka", async () => {
  pokaz();
  // Nagłówki po 100 px, jeden obok drugiego
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const i = this.tagName === "TH" ? [...this.parentElement!.children].indexOf(this) : -1;
    return (i < 0 ? { left: 0, right: 900, width: 900, top: 0, bottom: 40, height: 40 } : { left: i * 100, right: i * 100 + 100, width: 100, top: 0, bottom: 40, height: 40 }) as DOMRect;
  });
  const naglowek = przycisk("Edytuj kolumnę: Status");
  fireEvent.pointerDown(naglowek, { button: 0, clientX: 250 });
  fireEvent.pointerMove(window, { clientX: 253 });
  fireEvent.pointerUp(window);
  fireEvent.click(naglowek);
  expect(screen.getByRole("dialog", { name: "Kolumna „Status”" })).toBeInTheDocument();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });

  fireEvent.pointerDown(naglowek, { button: 0, clientX: 250 });
  fireEvent.pointerMove(window, { clientX: 60 });
  fireEvent.pointerUp(window);
  fireEvent.click(naglowek);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /^Edytuj kolumnę/ }).map((b) => b.textContent)).toEqual(["Rzecz", "Status", "Opis", "Cena", "Zebrane"]);
  vi.restoreAllMocks();
});

it("Esc zamyka po jednej rzeczy: okienko, edycję komórki, panel, a na końcu zaznaczenie", async () => {
  const { user } = pokaz();
  await user.click(screen.getByRole("checkbox", { name: "Zaznacz: Aparat" }));
  const pasek = () => screen.queryByText("Zaznaczone: 1");
  expect(pasek()).toBeInTheDocument();
  await user.click(przycisk("Otwórz: Rower gravel"));
  const panel = () => screen.queryByRole("dialog", { name: "Wiersz: Rower gravel" });
  expect(panel()).toBeInTheDocument();

  await user.click(przycisk("Edytuj kolumnę: Opis"));
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog", { name: "Kolumna „Opis”" })).not.toBeInTheDocument();
  expect(panel()).toBeInTheDocument();

  await user.click(przycisk(/^Opis, Aparat/));
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("textbox", { name: "Opis, Aparat" })).not.toBeInTheDocument();
  expect(panel()).toBeInTheDocument();

  await user.keyboard("{Escape}");
  await waitFor(() => expect(panel()).not.toBeInTheDocument());
  expect(pasek()).toBeInTheDocument();
  await user.keyboard("{Escape}");
  expect(pasek()).not.toBeInTheDocument();
});

it("adres z ?wiersz= otwiera panel raz, a nieznane id nic nie robi", async () => {
  const { unmount } = pokaz(zakupy(), "a1");
  expect(await screen.findByRole("dialog", { name: "Wiersz: Kuchnia" })).toBeInTheDocument();
  // Podwiersz jest widoczny w tabeli
  expect(wiersz("Kuchnia")).toBeInTheDocument();
  unmount();
  pokaz(zakupy(), "nie-ma");
  await act(() => new Promise((r) => setTimeout(r, 20)));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("szukanie bez wyniku ma wyjście także na Tablicy", async () => {
  const { user } = pokaz();
  await user.click(within(screen.getByRole("group", { name: "Widok strony" })).getByRole("button", { name: "Tablica" }));
  await user.type(pole("Szukaj w tabeli"), "xyz");
  await user.click(await screen.findByRole("button", { name: "Wyczyść szukanie i filtry" }));
  expect(pole("Szukaj w tabeli")).toHaveValue("");
  expect(await screen.findByText("Aparat")).toBeInTheDocument();
});

it("nazwa i opis strony edytują się w miejscu, a pusta strona dodaje kolumnę jednym kliknięciem", async () => {
  const { user } = pokaz(pusta());
  await user.click(przycisk(/^Nazwa strony: Bez tytułu/));
  await user.type(pole("Nazwa strony"), "Prezenty{Enter}");
  expect(akcje.updatePage).toHaveBeenCalledWith("pusta", { title: "Prezenty" });
  await user.click(przycisk(/^Opis strony/));
  await user.type(pole("Opis strony"), "Dla rodziny{Escape}");
  expect(akcje.updatePage).toHaveBeenCalledTimes(1);
  await user.click(przycisk("Status"));
  expect(przycisk("Edytuj kolumnę: Status")).toBeInTheDocument();
  await user.click(przycisk("Zaimportuj CSV"));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

it("podwiersz dodany w panelu rozwija swój wiersz w tabeli", async () => {
  const { user } = pokaz();
  await user.click(przycisk("Otwórz: Aparat"));
  const panel = within(screen.getByRole("dialog", { name: "Wiersz: Aparat" }));
  await user.type(panel.getByPlaceholderText("Nowy podwiersz i Enter"), "Obiektyw{Enter}");
  expect(wiersz("Obiektyw")).toBeInTheDocument();
});

it("duża tabela rysuje tylko część wierszy, a wiersz z adresu zawsze", async () => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  const data = zakupy();
  const wzor = data.blocks[0].rows.find((r) => r.id === "c")!;
  data.blocks[0].rows = Array.from({ length: 1000 }, (_, i) => ({ ...wzor, id: `d${i}`, position: i, values: { ...wzor.values, name: `Rzecz ${i}` } }));
  pokaz(data, "d900");
  expect(wiersz("Rzecz 0")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /^Otwórz: / }).length).toBeLessThanOrEqual(200);
  expect(await screen.findByRole("button", { name: "Otwórz: Rzecz 900" })).toBeInTheDocument();
  expect(wiersz("Rzecz 0")).not.toBeInTheDocument();
  vi.unstubAllGlobals();
});
