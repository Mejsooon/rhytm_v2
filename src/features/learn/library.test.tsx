import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: {
    addBook: vi.fn(), updateBook: vi.fn(), patchBook: vi.fn(), finishBook: vi.fn(), undoBook: vi.fn(), deleteBook: vi.fn(),
    restoreBook: vi.fn(), setBookGoal: vi.fn(), saveGenre: vi.fn(), deleteGenre: vi.fn(), restoreGenre: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./book-actions", () => actions);

import { BooksView } from "./books-view";
import type { Book } from "./model";
import { makeBook, BOOKS, learnData } from "./test-data";

const undoOf = (b: Book) => Object.fromEntries(Object.entries(b).filter(([k]) => k !== "createdAt"));

beforeEach(() => {
  vi.clearAllMocks();
  for (const action of Object.values(actions)) action.mockResolvedValue({ ok: true });
});

const library = () => within(screen.getByRole("region", { name: /Biblioteka/ }));
const titles = () => library().queryAllByRole("row").slice(1).map((r) => r.querySelector("[data-title]")?.textContent);
const clickUndo = () => act(async () => toast.mock.calls.at(-1)![1].action.onClick());
async function menu(user: ReturnType<typeof userEvent.setup>, title: string, item: string) {
  await user.click(library().getByRole("button", { name: `Akcje: ${title}` }));
  return screen.findByRole("menuitem", { name: item });
}

describe("list", () => {
  it("a book on the shelf has a name for screen readers, and without an author the caption \"Autor nieznany\"", () => {
    render(<BooksView data={learnData({ books: [makeBook({ title: "Stara", author: "" })] })} />);
    expect(library().getByRole("article", { name: "Stara" })).toHaveTextContent("Autor nieznany");
  });

  it("the tab, searching by author and sorting work together", async () => {
    const user = userEvent.setup();
    render(<BooksView data={learnData()} />);
    await user.click(library().getByRole("radio", { name: "Tabela" }));
    expect(titles().slice(0, 3)).toEqual(["Hacking: The Art of Exploitation", "Atomic Habits", "Clean Code"]);

    await user.click(library().getByRole("tab", { name: "Przeczytane 7" }));
    await user.click(library().getByRole("button", { name: "Ostatnio dodane" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Tytuł A–Z" }));
    expect(titles()).toEqual(["Deep Work", "Diuna", "Ostatnie życzenie", "Psychologia pieniędzy", "Sapiens", "The Pragmatic Programmer", "Zero to One"]);
    expect(library().getByText(/^widoczne 7 z 12/)).toBeInTheDocument();

    await user.type(library().getByRole("textbox", { name: "Szukaj książki" }), "herbert");
    expect(titles()).toEqual(["Diuna"]);
    await user.type(library().getByRole("textbox", { name: "Szukaj książki" }), "x");
    expect(library().getByText("Zmień zakładkę albo wyszukiwanie.")).toBeInTheDocument();
  });

  it("an added book is visible despite the earlier tab and search", async () => {
    const user = userEvent.setup();
    actions.addBook.mockResolvedValue({ ok: true, id: "new" });
    const { rerender } = render(<BooksView data={learnData()} />);
    await user.click(library().getByRole("tab", { name: "Porzucone 1" }));
    await user.type(library().getByRole("textbox", { name: "Szukaj książki" }), "mindset");

    await user.click(screen.getByRole("button", { name: "Dodaj książkę" }));
    await user.type(screen.getByRole("textbox", { name: "Tytuł" }), "Dune");
    await user.click(screen.getByRole("button", { name: "Dalej" }));
    await user.type(screen.getByRole("textbox", { name: "Liczba stron" }), "600");
    await user.click(screen.getByRole("button", { name: "Dodaj" }));
    expect(actions.addBook).toHaveBeenCalledExactlyOnceWith({
      title: "Dune", author: "", status: "want", pages: 600, page: 0, genreId: null, rating: 0, finishedOn: null, note: "",
    });
    rerender(<BooksView data={learnData({ books: [...BOOKS, makeBook({ id: "new", title: "Dune" })] })} />);
    expect(library().getByRole("tab", { name: "Wszystkie 13" })).toHaveAttribute("aria-selected", "true");
    expect(library().getByRole("button", { name: "Akcje: Dune" })).toBeInTheDocument();

    await clickUndo();
    expect(actions.deleteBook).toHaveBeenCalledExactlyOnceWith("new");
  });
});

describe("book menu", () => {
  it("a double click on \"Usuń\" deletes once, \"Cofnij\" restores", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    let resolve!: (result: { ok: boolean }) => void;
    actions.deleteBook.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<BooksView data={learnData()} />);
    const remove = await menu(user, "Clean Code", "Usuń");
    act(() => {
      remove.click();
      remove.click();
    });
    await act(async () => resolve({ ok: true }));
    expect(actions.deleteBook).toHaveBeenCalledExactlyOnceWith("b11");
    expect(toast).toHaveBeenCalledTimes(1);

    await clickUndo();
    expect(actions.restoreBook).toHaveBeenCalledExactlyOnceWith("b11");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("\"Przenieś do\" changes the status, and \"Cofnij\" writes back the book from before the change", async () => {
    const user = userEvent.setup();
    const undo = undoOf(BOOKS[0]);
    actions.patchBook.mockResolvedValue({ ok: true, undo });
    render(<BooksView data={learnData()} />);
    await user.click(await menu(user, "Atomic Habits", "Do przeczytania"));
    expect(actions.patchBook).toHaveBeenCalledExactlyOnceWith("b1", { status: "want" });
    expect(toast).toHaveBeenCalledWith("„Atomic Habits” → Do przeczytania", expect.anything());
    await clickUndo();
    expect(actions.undoBook).toHaveBeenCalledExactlyOnceWith(undo);
  });

  it("\"Przeczytane\" opens \"Skończone!\" instead of saving", async () => {
    const user = userEvent.setup();
    render(<BooksView data={learnData()} />);
    await user.click(await menu(user, "Clean Code", "Przeczytane"));
    expect(screen.getByRole("dialog", { name: "Skończone!" })).toBeInTheDocument();
    expect(actions.patchBook).not.toHaveBeenCalled();
  });
});

describe("rating on the shelf", () => {
  const rating = (n: number) => library().getByRole("radiogroup", { name: "Ocena: The Pragmatic Programmer" }).querySelector(`[aria-label="${n} z 5"]`) as HTMLElement;

  it("a click saves and shows the rating at once", async () => {
    const user = userEvent.setup();
    const undo = undoOf(BOOKS[6]);
    actions.patchBook.mockResolvedValue({ ok: true, undo });
    render(<BooksView data={learnData()} />);
    await user.click(rating(5));
    expect(rating(5)).toBeChecked();
    expect(actions.patchBook).toHaveBeenCalledExactlyOnceWith("b7", { rating: 5 });
    await clickUndo();
    expect(actions.undoBook).toHaveBeenCalledExactlyOnceWith(undo);
  });

  it("quick arrow keys: the last one is saved, one \"Cofnij\" returns to before the first", async () => {
    const user = userEvent.setup();
    const undo = undoOf(BOOKS[6]);
    let resolve!: (result: object) => void;
    actions.patchBook.mockReturnValueOnce(new Promise((r) => (resolve = r))).mockResolvedValue({ ok: true, undo: { ...undo, rating: 4 } });
    render(<BooksView data={learnData()} />);
    act(() => rating(3).focus());
    await user.keyboard("{ArrowRight}");
    await user.keyboard("{ArrowRight}");
    expect(rating(5)).toBeChecked();
    await act(async () => resolve({ ok: true, undo }));
    await waitFor(() => expect(actions.patchBook.mock.calls).toEqual([["b7", { rating: 4 }], ["b7", { rating: 5 }]]));
    expect(toast).toHaveBeenCalledExactlyOnceWith("„The Pragmatic Programmer”: 5 z 5", expect.anything());
    await clickUndo();
    expect(actions.undoBook).toHaveBeenCalledExactlyOnceWith(undo);
  });
});
