import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: {
    addBook: vi.fn(), updateBook: vi.fn(), patchBook: vi.fn(), finishBook: vi.fn(), undoBook: vi.fn(), deleteBook: vi.fn(),
    restoreBook: vi.fn(), setBookGoal: vi.fn(), saveGenre: vi.fn(), deleteGenre: vi.fn(), restoreGenre: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./book-actions", () => akcje);

import { BookDialog } from "./book-dialog";
import { BooksView } from "./books-view";
import { FillGenresDialog, GenresDialog } from "./genres-dialog";
import { GATUNKI, ksiazka, KSIAZKI, learnData } from "./test-data";

beforeEach(() => {
  vi.clearAllMocks();
  for (const akcja of Object.values(akcje)) akcja.mockResolvedValue({ ok: true });
});

const onClose = vi.fn();
const pole = (name: string | RegExp) => screen.getByRole("textbox", { name });
const przycisk = (name: string) => screen.getByRole("button", { name });
const cofnij = () => act(async () => toast.mock.calls.at(-1)![1].action.onClick());

describe("„Skończone!”", () => {
  it("„Skończyłem” zapisuje ocenę i dzisiejszą datę, a „Cofnij” oddaje stronę i status", async () => {
    const user = userEvent.setup();
    const undo = { id: "b1", title: "Atomic Habits", status: "now", pages: 320, page: 142 };
    akcje.finishBook.mockResolvedValue({ ok: true, undo });
    render(<BooksView data={learnData()} />);
    await user.click(within(within(screen.getByRole("region", { name: /Czytam teraz/ })).getByRole("article", { name: "Atomic Habits" })).getByRole("button", { name: "Skończyłem" }));
    await user.click(screen.getByRole("dialog").querySelector('[aria-label="4 z 5"]')!);
    await user.click(przycisk("Zapisz jako przeczytaną"));
    expect(akcje.finishBook).toHaveBeenCalledExactlyOnceWith("b1", { rating: 4, finishedOn: "2026-11-17", note: "" });
    expect(toast).toHaveBeenCalledWith("Przeczytana: „Atomic Habits” · wyzwanie 7 z 12", expect.anything());
    expect(screen.queryByRole("dialog")).toBeNull();

    await cofnij();
    expect(akcje.undoBook).toHaveBeenCalledExactlyOnceWith(undo);
    expect(router.refresh).toHaveBeenCalled();
  });

  it("nie kasuje oceny i notatki z pierwszego czytania", async () => {
    const user = userEvent.setup();
    render(<BookDialog data={learnData()} mode={{ kind: "finish", book: ksiazka({ rating: 5, note: "Super", status: "now" }) }} onClose={onClose} />);
    await user.click(przycisk("Zapisz jako przeczytaną"));
    expect(akcje.finishBook).toHaveBeenCalledWith("x", { rating: 5, finishedOn: "2026-11-17", note: "Super" });
  });

  it("dnia z przyszłości nie da się wybrać, a błąd serwera zostawia okno z danymi", async () => {
    const user = userEvent.setup();
    akcje.finishBook.mockResolvedValue({ ok: false, message: "Brak sieci" });
    render(<BookDialog data={learnData()} mode={{ kind: "finish", book: KSIAZKI[0] }} onClose={onClose} />);
    await user.click(przycisk("Data: wt. 17.11"));
    const dni = within(await screen.findByRole("dialog", { name: "Wybierz datę" }));
    expect(dni.getByRole("button", { name: /18 listopada/ })).toBeDisabled();
    await user.click(dni.getByRole("button", { name: /16 listopada/ }));
    await user.click(przycisk("Zapisz jako przeczytaną"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Brak sieci");
    expect(przycisk("Data: pon. 16.11")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("dodaj i edytuj", () => {
  it("bez tytułu, stron i daty skończenia nic nie zapisuje", async () => {
    const user = userEvent.setup();
    render(<BookDialog data={learnData()} mode={{ kind: "add" }} onClose={onClose} />);
    await user.click(screen.getByRole("radio", { name: "Przeczytane" }));
    await user.click(przycisk("Dodaj"));
    expect(screen.getAllByRole("alert").map((e) => e.textContent)).toEqual(["Podaj tytuł książki.", "Podaj liczbę stron, np. 320.", "Wybierz datę skończenia."]);
    expect(pole("Tytuł")).toHaveFocus();
    expect(akcje.addBook).not.toHaveBeenCalled();
  });

  it("strona większa niż liczba stron to błąd", async () => {
    const user = userEvent.setup();
    render(<BookDialog data={learnData()} mode={{ kind: "edit", book: KSIAZKI[0] }} onClose={onClose} />);
    await user.clear(pole("Jestem na stronie"));
    await user.type(pole("Jestem na stronie"), "321");
    await user.click(przycisk("Zapisz zmiany"));
    expect(screen.getByRole("alert")).toHaveTextContent("Strona nie może być większa niż liczba stron.");
    expect(akcje.updateBook).not.toHaveBeenCalled();
  });

  it("przejęta książka bez stron i daty zapisuje zmianę gatunku", async () => {
    const user = userEvent.setup();
    const book = ksiazka({ title: "Stara", status: "read", pages: null, rating: 3, note: "Z tabeli" });
    render(<BookDialog data={learnData()} mode={{ kind: "edit", book }} onClose={onClose} />);
    await user.click(screen.getByRole("radio", { name: "Historia" }));
    await user.click(przycisk("Zapisz zmiany"));
    expect(akcje.updateBook).toHaveBeenCalledExactlyOnceWith("x", {
      title: "Stara", author: "Autor", status: "read", pages: null, page: 0, genreId: "Historia", rating: 3, finishedOn: null, note: "Z tabeli",
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("edycja porzuconej zostawia stronę, na której stanęła", async () => {
    const user = userEvent.setup();
    render(<BookDialog data={learnData()} mode={{ kind: "edit", book: KSIAZKI[11] }} onClose={onClose} />);
    await user.click(przycisk("Zapisz zmiany"));
    expect(akcje.updateBook).toHaveBeenCalledWith("b12", expect.objectContaining({ status: "drop", page: 88 }));
  });

  it("nowy gatunek z okna książki jest od razu wybrany i ma pierwszy wolny kolor", async () => {
    const user = userEvent.setup();
    akcje.saveGenre.mockResolvedValue({ ok: true, id: "g1" });
    render(<BookDialog data={learnData()} mode={{ kind: "edit", book: KSIAZKI[10] }} onClose={onClose} />);
    await user.click(przycisk("+ Nowy"));
    await user.type(pole("Nowy gatunek"), "historia");
    await user.click(przycisk("Dodaj"));
    expect(screen.getByRole("alert")).toHaveTextContent("Taki gatunek już jest.");
    await user.clear(pole("Nowy gatunek"));
    await user.type(pole("Nowy gatunek"), "Reportaż{Enter}");
    expect(akcje.saveGenre).toHaveBeenCalledExactlyOnceWith({ id: null, name: "Reportaż", color: "#7a8f3c" });
    expect(screen.getByRole("radio", { name: "Reportaż" })).toBeChecked();
    await user.click(przycisk("Zapisz zmiany"));
    expect(akcje.updateBook).toHaveBeenCalledWith("b11", expect.objectContaining({ genreId: "g1" }));
  });

  it("Escape zamyka najpierw formularz gatunku, potem okno", async () => {
    const user = userEvent.setup();
    render(<BookDialog data={learnData()} mode={{ kind: "add" }} onClose={onClose} />);
    await user.click(przycisk("+ Nowy"));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "Nowy gatunek" })).toBeNull();
    expect(przycisk("+ Nowy")).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("gatunki", () => {
  it("po zamknięciu formularza fokus wraca na przycisk, który go otworzył", async () => {
    const user = userEvent.setup();
    akcje.saveGenre.mockResolvedValue({ ok: true, id: "g1" });
    const { unmount } = render(<GenresDialog data={learnData()} onClose={onClose} />);
    for (const nazwa of ["Edytuj gatunek: Historia", "Nowy gatunek"]) {
      await user.click(przycisk(nazwa));
      await user.keyboard("{Escape}");
      expect(przycisk(nazwa)).toHaveFocus();
      await user.click(przycisk(nazwa));
      await user.click(przycisk("Anuluj"));
      expect(przycisk(nazwa)).toHaveFocus();
    }
    await user.click(przycisk("Nowy gatunek"));
    await user.keyboard("Reportaż{Enter}");
    expect(przycisk("Nowy gatunek")).toHaveFocus();
    // Przejście z formularza do innego wiersza: fokus w nowym polu
    await user.click(przycisk("Edytuj gatunek: Historia"));
    await user.click(przycisk("Edytuj gatunek: Finanse"));
    expect(pole("Nazwa gatunku")).toHaveFocus();
    unmount();

    render(<BookDialog data={learnData()} mode={{ kind: "add" }} onClose={onClose} />);
    await user.click(przycisk("+ Nowy"));
    await user.click(screen.getAllByRole("button", { name: "Anuluj" })[0]);
    expect(przycisk("+ Nowy")).toHaveFocus();
    await user.click(przycisk("+ Nowy"));
    await user.keyboard("Reportaż{Enter}");
    expect(przycisk("+ Nowy")).toHaveFocus();
  });

  it("usunięty gatunek: książka bez gatunku, „Cofnij” oddaje gatunek", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<GenresDialog data={learnData()} onClose={onClose} />);
    await user.dblClick(przycisk("Usuń gatunek: Historia"));
    expect(akcje.deleteGenre).toHaveBeenCalledExactlyOnceWith("Historia");
    expect(toast).toHaveBeenCalledExactlyOnceWith("Usunięto gatunek „Historia” · 1 książka bez gatunku", expect.anything());

    const bez = learnData({ genres: GATUNKI.filter((g) => g.id !== "Historia"), books: KSIAZKI.map((b) => (b.genreId === "Historia" ? { ...b, genreId: null } : b)) });
    rerender(<BookDialog data={bez} mode={{ kind: "edit", book: bez.books[8] }} onClose={onClose} />);
    expect(screen.getByRole("radio", { name: "Bez gatunku" })).toBeChecked();

    await cofnij();
    expect(akcje.restoreGenre).toHaveBeenCalledExactlyOnceWith("Historia");
  });

  it("zmiana nazwy w wierszu, „Cofnij” zapisuje poprzednią", async () => {
    const user = userEvent.setup();
    const before = { id: "Historia", name: "Historia", color: "#a8a29e" };
    akcje.saveGenre.mockResolvedValue({ ok: true, id: "Historia", before });
    render(<GenresDialog data={learnData()} onClose={onClose} />);
    await user.click(przycisk("Edytuj gatunek: Historia"));
    await user.clear(pole("Nazwa gatunku"));
    await user.type(pole("Nazwa gatunku"), "Historia świata{Enter}");
    expect(akcje.saveGenre).toHaveBeenLastCalledWith({ id: "Historia", name: "Historia świata", color: "#a8a29e" });
    expect(screen.queryByRole("textbox", { name: "Nazwa gatunku" })).toBeNull();
    await cofnij();
    expect(akcje.saveGenre).toHaveBeenLastCalledWith(before);
  });

  it("„Uzupełnij” zapisuje od razu, uzupełniona książka zostaje na liście, błąd cofa wybór", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<FillGenresDialog data={learnData()} onClose={onClose} />);
    const gatunek = (k: string, g: string) => within(screen.getByRole("radiogroup", { name: `Gatunek: ${k}` })).getByRole("radio", { name: g });
    expect(screen.getByRole("status")).toHaveTextContent("Zostało: 2 książki");
    await user.click(gatunek("Clean Code", "Programowanie"));
    expect(akcje.patchBook).toHaveBeenCalledExactlyOnceWith("b11", { genreId: "Programowanie" });
    rerender(<FillGenresDialog data={learnData({ books: KSIAZKI.map((b) => (b.id === "b11" ? { ...b, genreId: "Programowanie" } : b)) })} onClose={onClose} />);
    expect(gatunek("Clean Code", "Programowanie")).toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent("Zostało: 1 książka");

    akcje.patchBook.mockResolvedValue({ ok: false, message: "Brak sieci" });
    await user.click(gatunek("Ostatnie życzenie", "Fantastyka"));
    expect(gatunek("Ostatnie życzenie", "Fantastyka")).not.toBeChecked();
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
  });
});
