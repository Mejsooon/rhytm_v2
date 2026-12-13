import { act, render, screen, waitFor, within } from "@testing-library/react";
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

import { BooksView } from "./books-view";
import type { Book } from "./model";
import { ksiazka, KSIAZKI, learnData } from "./test-data";

// „Cofnij” z serwera: książka sprzed zmiany
const undoOf = (b: Book) => Object.fromEntries(Object.entries(b).filter(([k]) => k !== "createdAt"));

beforeEach(() => {
  vi.clearAllMocks();
  for (const akcja of Object.values(akcje)) akcja.mockResolvedValue({ ok: true });
});

const biblioteka = () => within(screen.getByRole("region", { name: /Biblioteka/ }));
const tytuly = () => biblioteka().queryAllByRole("row").slice(1).map((r) => r.querySelector("[data-tytul]")?.textContent);
const cofnij = () => act(async () => toast.mock.calls.at(-1)![1].action.onClick());
async function menu(user: ReturnType<typeof userEvent.setup>, tytul: string, pozycja: string) {
  await user.click(biblioteka().getByRole("button", { name: `Akcje: ${tytul}` }));
  return screen.findByRole("menuitem", { name: pozycja });
}

describe("lista", () => {
  it("książka na półce ma nazwę dla czytników, a bez autora podpis „Autor nieznany”", () => {
    render(<BooksView data={learnData({ books: [ksiazka({ title: "Stara", author: "" })] })} />);
    expect(biblioteka().getByRole("article", { name: "Stara" })).toHaveTextContent("Autor nieznany");
  });

  it("zakładka, szukanie po autorze i sortowanie składają się razem", async () => {
    const user = userEvent.setup();
    render(<BooksView data={learnData()} />);
    await user.click(biblioteka().getByRole("radio", { name: "Tabela" }));
    expect(tytuly().slice(0, 3)).toEqual(["Hacking: The Art of Exploitation", "Atomic Habits", "Clean Code"]);

    await user.click(biblioteka().getByRole("tab", { name: "Przeczytane 7" }));
    await user.click(biblioteka().getByRole("button", { name: "Ostatnio dodane" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Tytuł A–Z" }));
    expect(tytuly()).toEqual(["Deep Work", "Diuna", "Ostatnie życzenie", "Psychologia pieniędzy", "Sapiens", "The Pragmatic Programmer", "Zero to One"]);
    expect(biblioteka().getByText(/^widoczne 7 z 12/)).toBeInTheDocument();

    await user.type(biblioteka().getByRole("textbox", { name: "Szukaj książki" }), "herbert");
    expect(tytuly()).toEqual(["Diuna"]);
    await user.type(biblioteka().getByRole("textbox", { name: "Szukaj książki" }), "x");
    expect(biblioteka().getByText("Zmień zakładkę albo wyszukiwanie.")).toBeInTheDocument();
  });

  it("dodana książka jest widoczna mimo wcześniejszej zakładki i szukania", async () => {
    const user = userEvent.setup();
    akcje.addBook.mockResolvedValue({ ok: true, id: "nowa" });
    const { rerender } = render(<BooksView data={learnData()} />);
    await user.click(biblioteka().getByRole("tab", { name: "Porzucone 1" }));
    await user.type(biblioteka().getByRole("textbox", { name: "Szukaj książki" }), "mindset");

    await user.click(screen.getByRole("button", { name: "Dodaj książkę" }));
    await user.type(screen.getByRole("textbox", { name: "Tytuł" }), "Dune");
    await user.type(screen.getByRole("textbox", { name: "Liczba stron" }), "600");
    await user.click(screen.getByRole("button", { name: "Dodaj" }));
    expect(akcje.addBook).toHaveBeenCalledExactlyOnceWith({
      title: "Dune", author: "", status: "want", pages: 600, page: 0, genreId: null, rating: 0, finishedOn: null, note: "",
    });
    rerender(<BooksView data={learnData({ books: [...KSIAZKI, ksiazka({ id: "nowa", title: "Dune" })] })} />);
    expect(biblioteka().getByRole("tab", { name: "Wszystkie 13" })).toHaveAttribute("aria-selected", "true");
    expect(biblioteka().getByRole("button", { name: "Akcje: Dune" })).toBeInTheDocument();

    await cofnij();
    expect(akcje.deleteBook).toHaveBeenCalledExactlyOnceWith("nowa");
  });
});

describe("menu książki", () => {
  it("dwuklik „Usuń” usuwa raz, „Cofnij” przywraca", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    let koniec!: (w: { ok: boolean }) => void;
    akcje.deleteBook.mockReturnValue(new Promise((r) => (koniec = r)));
    render(<BooksView data={learnData()} />);
    const usun = await menu(user, "Clean Code", "Usuń");
    act(() => {
      usun.click();
      usun.click();
    });
    await act(async () => koniec({ ok: true }));
    expect(akcje.deleteBook).toHaveBeenCalledExactlyOnceWith("b11");
    expect(toast).toHaveBeenCalledTimes(1);

    await cofnij();
    expect(akcje.restoreBook).toHaveBeenCalledExactlyOnceWith("b11");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("„Przenieś do” zmienia status, a „Cofnij” wpisuje książkę sprzed zmiany", async () => {
    const user = userEvent.setup();
    const undo = undoOf(KSIAZKI[0]);
    akcje.patchBook.mockResolvedValue({ ok: true, undo });
    render(<BooksView data={learnData()} />);
    await user.click(await menu(user, "Atomic Habits", "Do przeczytania"));
    expect(akcje.patchBook).toHaveBeenCalledExactlyOnceWith("b1", { status: "want" });
    expect(toast).toHaveBeenCalledWith("„Atomic Habits” → Do przeczytania", expect.anything());
    await cofnij();
    expect(akcje.undoBook).toHaveBeenCalledExactlyOnceWith(undo);
  });

  it("„Przeczytane” otwiera „Skończone!” zamiast zapisywać", async () => {
    const user = userEvent.setup();
    render(<BooksView data={learnData()} />);
    await user.click(await menu(user, "Clean Code", "Przeczytane"));
    expect(screen.getByRole("dialog", { name: "Skończone!" })).toBeInTheDocument();
    expect(akcje.patchBook).not.toHaveBeenCalled();
  });
});

describe("ocena na półce", () => {
  const ocena = (n: number) => biblioteka().getByRole("radiogroup", { name: "Ocena: The Pragmatic Programmer" }).querySelector(`[aria-label="${n} z 5"]`) as HTMLElement;

  it("klik zapisuje i pokazuje ocenę od razu", async () => {
    const user = userEvent.setup();
    const undo = undoOf(KSIAZKI[6]);
    akcje.patchBook.mockResolvedValue({ ok: true, undo });
    render(<BooksView data={learnData()} />);
    await user.click(ocena(5));
    expect(ocena(5)).toBeChecked();
    expect(akcje.patchBook).toHaveBeenCalledExactlyOnceWith("b7", { rating: 5 });
    await cofnij();
    expect(akcje.undoBook).toHaveBeenCalledExactlyOnceWith(undo);
  });

  it("szybkie strzałki: zapisuje się ostatnia, jedno „Cofnij” wraca przed pierwszą", async () => {
    const user = userEvent.setup();
    const undo = undoOf(KSIAZKI[6]);
    let koniec!: (w: object) => void;
    akcje.patchBook.mockReturnValueOnce(new Promise((r) => (koniec = r))).mockResolvedValue({ ok: true, undo: { ...undo, rating: 4 } });
    render(<BooksView data={learnData()} />);
    act(() => ocena(3).focus());
    await user.keyboard("{ArrowRight}");
    await user.keyboard("{ArrowRight}");
    expect(ocena(5)).toBeChecked();
    await act(async () => koniec({ ok: true, undo }));
    await waitFor(() => expect(akcje.patchBook.mock.calls).toEqual([["b7", { rating: 4 }], ["b7", { rating: 5 }]]));
    expect(toast).toHaveBeenCalledExactlyOnceWith("„The Pragmatic Programmer”: 5 z 5", expect.anything());
    await cofnij();
    expect(akcje.undoBook).toHaveBeenCalledExactlyOnceWith(undo);
  });
});
