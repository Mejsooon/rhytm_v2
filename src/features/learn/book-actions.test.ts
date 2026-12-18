import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, revalidatePath } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  addBook,
  deleteBook,
  deleteBookForever,
  deleteGenre,
  finishBook,
  patchBook,
  restoreBook,
  restoreGenre,
  saveGenre,
  setBookGoal,
  undoBook,
  updateBook,
  type BookInput,
} from "./book-actions";

const ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const uuid = (n: number) => `b1000000-0000-4000-8000-00000000000${n}`;
const [BOOK, GENRE] = [1, 2].map(uuid);

const newBook: BookInput = { title: " Dune ", author: " ", status: "now", pages: 600, page: 120, genreId: GENRE, rating: 0, finishedOn: null, note: "" };
const stored = {
  id: BOOK, title: "Dune", author: "Frank Herbert", status: "now", pages: 600, page: 120, progress_pct: null,
  genre_id: GENRE, rating: 0, finished_on: null, note: "",
};

let tables: Record<string, ReturnType<typeof fakeTable>>;
const updatedFields = () => tables.learn_books.update.mock.calls[0][0];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-13T12:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    learn_books: fakeTable({ single: stored }),
    learn_genres: fakeTable({ single: { id: GENRE, name: "Fantastyka", color: "#2f5239", position: 2 } }),
    learn_settings: fakeTable(),
  };
  from.mockImplementation((t: string) => tables[t]);
});
afterEach(() => vi.useRealTimers());

describe("books: adding", () => {
  it("without a session redirects to /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(addBook(newBook)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("saves the trimmed title and \"Autor nieznany\", and refreshes both screens", async () => {
    tables.learn_books = fakeTable({ single: { id: BOOK } });
    expect(await addBook(newBook)).toEqual({ ok: true, id: BOOK });
    expect(tables.learn_books.insert).toHaveBeenCalledWith({
      user_id: "u1", title: "Dune", author: "Autor nieznany", status: "now", pages: 600, page: 120, progress_pct: null,
      genre_id: GENRE, rating: 0, finished_on: null, note: "",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/nauka");
    expect(revalidatePath).toHaveBeenCalledWith("/nauka/kursy");
  });

  it("a bad title, number of pages, page, rating or date saves nothing", async () => {
    const invalid: Partial<BookInput>[] = [
      { title: " " }, { title: "x".repeat(301) }, { pages: null }, { pages: 0 }, { pages: 5000 }, { pages: 10.5 },
      { page: 601 }, { page: -1 }, { rating: 6 }, { status: "read", finishedOn: null },
      { status: "read", finishedOn: "2026-12-14" }, { status: "read", finishedOn: "1999-12-31" }, { note: "x".repeat(5001) },
    ];
    for (const bad of invalid) expect([bad, (await addBook({ ...newBook, ...bad })).ok]).toEqual([bad, false]);
    expect(tables.learn_books.insert).not.toHaveBeenCalled();
  });

  it("a finish date of today in the profile time zone, a 300-character title and 4999 pages pass", async () => {
    vi.setSystemTime(new Date("2026-12-13T23:30:00Z"));
    expect((await addBook({ ...newBook, status: "read", finishedOn: "2026-12-14" })).ok).toBe(true);
    expect((await addBook({ ...newBook, title: "x".repeat(300), pages: 4999, page: 0 })).ok).toBe(true);
  });

  it("a read book has its page equal to the number of pages, \"to read\" resets the page and the percentage", async () => {
    await addBook({ ...newBook, status: "read", finishedOn: "2026-12-01", rating: 4 });
    expect(tables.learn_books.insert).toHaveBeenLastCalledWith(expect.objectContaining({ page: 600, finished_on: "2026-12-01", rating: 4 }));
    await addBook({ ...newBook, status: "want" });
    expect(tables.learn_books.insert).toHaveBeenLastCalledWith(expect.objectContaining({ page: 0, progress_pct: null }));
  });

  it("someone else's or a deleted genre is rejected", async () => {
    tables.learn_genres = fakeTable({ single: null });
    expect((await addBook(newBook)).ok).toBe(false);
    expect(tables.learn_books.insert).not.toHaveBeenCalled();
  });
});

describe("books: editing", () => {
  it("returns the previous state for \"Cofnij\"", async () => {
    expect(await updateBook(BOOK, { ...newBook, page: 200 })).toEqual({
      ok: true,
      undo: { id: BOOK, title: "Dune", author: "Frank Herbert", status: "now", pages: 600, page: 120, pct: null, genreId: GENRE, rating: 0, finishedOn: null, note: "" },
    });
    expect(updatedFields()).toEqual(expect.objectContaining({ page: 200, author: "Autor nieznany" }));
  });

  it("an imported book without an author stays so on every change until someone fills it in", async () => {
    tables.learn_books = fakeTable({ single: { ...stored, author: "" } });
    await patchBook(BOOK, { page: 130 });
    await patchBook(BOOK, { genreId: null });
    await finishBook(BOOK, { rating: 4, finishedOn: "2026-12-01", note: "" });
    await updateBook(BOOK, newBook);
    expect(tables.learn_books.update.mock.calls.map(([k]: [{ author: string }]) => k.author)).toEqual(["", "", "", ""]);
    await updateBook(BOOK, { ...newBook, author: "Frank Herbert" });
    expect(tables.learn_books.update).toHaveBeenLastCalledWith(expect.objectContaining({ author: "Frank Herbert" }));
  });

  it("someone else's id saves nothing", async () => {
    tables.learn_books = fakeTable({ single: null });
    expect((await updateBook(BOOK, newBook)).ok).toBe(false);
    expect((await patchBook(BOOK, { page: 5 })).ok).toBe(false);
    expect((await finishBook(BOOK, { rating: 5, finishedOn: "2026-12-01", note: "" })).ok).toBe(false);
    expect(tables.learn_books.update).not.toHaveBeenCalled();
  });

  it("an imported book: a long title may stay, a changed one may not", async () => {
    const long = "x".repeat(400);
    tables.learn_books = fakeTable({ single: { ...stored, title: long } });
    expect((await updateBook(BOOK, { ...newBook, title: long })).ok).toBe(true);
    expect((await updateBook(BOOK, { ...newBook, title: long + "y" })).ok).toBe(false);
  });

  it("the number of pages may stay empty only when it was empty", async () => {
    tables.learn_books = fakeTable({ single: { ...stored, pages: null, page: 0, progress_pct: 40 } });
    expect((await updateBook(BOOK, { ...newBook, pages: null, page: 0, rating: 3 })).ok).toBe(true);
    expect(updatedFields()).toEqual(expect.objectContaining({ pages: null, progress_pct: 40, rating: 3 }));
    tables.learn_books = fakeTable({ single: stored });
    expect((await updateBook(BOOK, { ...newBook, pages: null, page: 0 })).ok).toBe(false);
  });

  it("an imported read book without a date: rating and genre are saved, a newly read one must have a date", async () => {
    tables.learn_books = fakeTable({ single: { ...stored, status: "read", page: 600, finished_on: null } });
    expect((await patchBook(BOOK, { rating: 4 })).ok).toBe(true);
    expect(updatedFields()).toEqual(expect.objectContaining({ status: "read", rating: 4, finished_on: null }));
    tables.learn_books = fakeTable({ single: stored });
    expect((await updateBook(BOOK, { ...newBook, status: "read", finishedOn: null })).ok).toBe(false);
  });

  it("entering the number of pages turns the percentage into a page number", async () => {
    tables.learn_books = fakeTable({ single: { ...stored, pages: null, page: 0, progress_pct: 40 } });
    await updateBook(BOOK, { ...newBook, pages: 250, page: 0 });
    expect(updatedFields()).toEqual(expect.objectContaining({ pages: 250, page: 100, progress_pct: null }));
  });

  it("a typed page wins over the percentage", async () => {
    tables.learn_books = fakeTable({ single: { ...stored, pages: null, page: 0, progress_pct: 40 } });
    await updateBook(BOOK, { ...newBook, pages: 250, page: 30 });
    expect(updatedFields()).toEqual(expect.objectContaining({ page: 30, progress_pct: null }));
  });

  it("\"Do przeczytania\" resets the page and the percentage", async () => {
    tables.learn_books = fakeTable({ single: { ...stored, pages: null, page: 0, progress_pct: 40 } });
    await updateBook(BOOK, { ...newBook, status: "want", pages: null, page: 0 });
    expect(updatedFields()).toEqual(expect.objectContaining({ page: 0, progress_pct: null }));
  });

  it("leaving \"Przeczytane\" keeps the rating and the date", async () => {
    tables.learn_books = fakeTable({ single: { ...stored, status: "read", page: 600, rating: 5, finished_on: "2026-11-02", note: "Super" } });
    await updateBook(BOOK, { ...newBook, status: "drop", page: 600, rating: 5, finishedOn: "2026-11-02", note: "Super" });
    expect(updatedFields()).toEqual(expect.objectContaining({ status: "drop", rating: 5, finished_on: "2026-11-02", note: "Super" }));
  });

  it("a deleted genre already on the book does not block editing", async () => {
    tables.learn_genres = fakeTable({ single: null });
    expect((await updateBook(BOOK, { ...newBook, rating: 2 })).ok).toBe(true);
    expect((await updateBook(BOOK, { ...newBook, genreId: uuid(9) })).ok).toBe(false);
  });
});

describe("books: zero changed rows and imported data", () => {
  it("a save that changed nothing is an error", async () => {
    const loaded = fakeTable({ single: stored });
    // The first maybeSingle is the read, the second one (after the update) is empty
    let n = 0;
    loaded.maybeSingle.mockImplementation(() => (++n === 1 ? Promise.resolve({ data: stored, error: null }) : Promise.resolve({ data: null, error: null })));
    tables.learn_books = loaded;
    expect(await updateBook(BOOK, newBook)).toEqual({ ok: false, message: "Nie znaleziono książki." });
  });

  it("an unchanged finish date stays, even from the future, a new one does not", async () => {
    tables.learn_books = fakeTable({ single: { ...stored, status: "read", page: 600, finished_on: "2027-05-01" } });
    expect((await updateBook(BOOK, { ...newBook, status: "read", page: 600, finishedOn: "2027-05-01" })).ok).toBe(true);
    expect((await updateBook(BOOK, { ...newBook, status: "read", page: 600, finishedOn: "2027-05-02" })).ok).toBe(false);
  });

  it("finishing without a number of pages clears the percentage, a page without a number of pages is rejected", async () => {
    tables.learn_books = fakeTable({ single: { ...stored, pages: null, page: 0, progress_pct: 40 } });
    expect((await finishBook(BOOK, { rating: 4, finishedOn: "2026-12-01", note: "" })).ok).toBe(true);
    expect(updatedFields()).toEqual(expect.objectContaining({ pages: null, progress_pct: null }));
    expect((await addBook({ ...newBook, pages: null, page: 5 })).ok).toBe(false);
    expect((await updateBook(BOOK, { ...newBook, pages: null, page: 5 })).ok).toBe(false);
  });

  it("\"Cofnij\" returns the title untrimmed", async () => {
    tables.learn_books = fakeTable({ single: { id: BOOK } });
    await undoBook({ id: BOOK, title: " Dune ", author: "", status: "now", pages: 600, page: 1, pct: null, genreId: null, rating: 0, finishedOn: null, note: "" });
    expect(tables.learn_books.update).toHaveBeenCalledWith(expect.objectContaining({ title: " Dune " }));
  });
});

describe("books: quick changes", () => {
  it("page and genre change only their own fields", async () => {
    expect((await patchBook(BOOK, { page: 130 })).ok).toBe(true);
    expect(updatedFields()).toEqual(expect.objectContaining({ page: 130, title: "Dune", author: "Frank Herbert" }));
    expect((await patchBook(BOOK, { page: 601 })).ok).toBe(false);
  });

  it("the status \"Przeczytane\" goes only through finishBook", async () => {
    expect((await patchBook(BOOK, { status: "read" })).ok).toBe(false);
    expect(tables.learn_books.update).not.toHaveBeenCalled();
    expect((await patchBook(BOOK, { status: "drop" })).ok).toBe(true);
  });

  it("changing the page of a book without a number of pages is rejected", async () => {
    tables.learn_books = fakeTable({ single: { ...stored, pages: null, page: 0, progress_pct: 40 } });
    expect((await patchBook(BOOK, { page: 10 })).ok).toBe(false);
  });
});

describe("books: finishing and undoing", () => {
  it("finishing sets the page, and \"Cofnij\" returns the page, percentage, rating, date and note", async () => {
    const before = { ...stored, rating: 2, finished_on: "2026-01-05", note: "Stara", progress_pct: null };
    tables.learn_books = fakeTable({ single: before });
    const r = await finishBook(BOOK, { rating: 5, finishedOn: "2026-12-10", note: "Nowa" });
    expect(r.ok).toBe(true);
    expect(updatedFields()).toEqual(expect.objectContaining({ status: "read", page: 600, rating: 5, finished_on: "2026-12-10", note: "Nowa" }));
    expect(r.ok && r.undo).toEqual({ id: BOOK, title: "Dune", author: "Frank Herbert", status: "now", pages: 600, page: 120, pct: null, genreId: GENRE, rating: 2, finishedOn: "2026-01-05", note: "Stara" });

    tables.learn_books = fakeTable({ single: { id: BOOK } });
    expect((await undoBook(r.ok ? r.undo! : (null as never))).ok).toBe(true);
    expect(tables.learn_books.update).toHaveBeenCalledWith({
      title: "Dune", author: "Frank Herbert", status: "now", pages: 600, page: 120, progress_pct: null, genre_id: GENRE, rating: 2, finished_on: "2026-01-05", note: "Stara",
    });
    expect(tables.learn_books.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tables.learn_books.is).toHaveBeenCalledWith("deleted_at", null);
  });

  it("a bad date or rating when finishing saves nothing", async () => {
    for (const i of [{ rating: 6, finishedOn: "2026-12-01", note: "" }, { rating: 5, finishedOn: "2026-12-14", note: "" }]) {
      expect((await finishBook(BOOK, { ...i })).ok).toBe(false);
    }
    expect(tables.learn_books.update).not.toHaveBeenCalled();
  });

  it("\"Cofnij\" of a missing book or with bad data returns an error", async () => {
    const u = { id: BOOK, title: "Dune", author: "", status: "now" as const, pages: 600, page: 1, pct: null, genreId: null, rating: 0, finishedOn: null, note: "" };
    tables.learn_books = fakeTable({ single: null });
    expect((await undoBook(u)).ok).toBe(false);
    expect(await undoBook({ ...u, status: "x" as never })).toEqual({ ok: false, message: ERROR });
  });
});

describe("books: trash and goal", () => {
  it("deleting is soft, restoring clears the date, deleting forever works only from the trash; the trash is refreshed", async () => {
    tables.learn_books = fakeTable({ single: { id: BOOK } });
    expect((await deleteBook(BOOK)).ok).toBe(true);
    expect(tables.learn_books.update).toHaveBeenLastCalledWith({ deleted_at: expect.any(String) });
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/kosz");
    expect((await restoreBook(BOOK)).ok).toBe(true);
    expect(tables.learn_books.update).toHaveBeenLastCalledWith({ deleted_at: null });
    expect((await deleteBookForever(BOOK)).ok).toBe(true);
    expect(tables.learn_books.delete).toHaveBeenCalled();
    expect(tables.learn_books.not).toHaveBeenCalledWith("deleted_at", "is", null);
  });

  it("deleting again does not touch a deleted book, nor restoring a live one", async () => {
    tables.learn_books = fakeTable({ single: null });
    expect((await deleteBook(BOOK)).ok).toBe(false);
    expect(tables.learn_books.is).toHaveBeenCalledWith("deleted_at", null);
    expect((await restoreBook(BOOK)).ok).toBe(false);
    expect(tables.learn_books.not).toHaveBeenCalledWith("deleted_at", "is", null);
    tables.learn_genres = fakeTable({ single: null });
    expect((await deleteGenre(GENRE)).ok).toBe(false);
    expect(tables.learn_genres.is).toHaveBeenCalledWith("deleted_at", null);
    expect((await restoreGenre(GENRE)).ok).toBe(false);
    expect(tables.learn_genres.not).toHaveBeenCalledWith("deleted_at", "is", null);
  });

  it("an unknown book gives an error", async () => {
    tables.learn_books = fakeTable({ single: null });
    for (const f of [deleteBook, restoreBook, deleteBookForever]) expect((await f(BOOK)).ok).toBe(false);
  });

  it("goal 1–60; an error before the module is set up, because a new settings row would block the book import", async () => {
    tables.learn_settings = fakeTable({ single: { user_id: "u1" } });
    for (const n of [0, 61, 2.5]) expect((await setBookGoal(n)).ok).toBe(false);
    expect(tables.learn_settings.update).not.toHaveBeenCalled();
    expect((await setBookGoal(24)).ok).toBe(true);
    expect(tables.learn_settings.update).toHaveBeenCalledWith({ book_goal: 24 });
    tables.learn_settings = fakeTable({ single: null });
    expect(await setBookGoal(24)).toEqual({ ok: false, message: ERROR });
    expect(tables.learn_settings.upsert).not.toHaveBeenCalled();
    expect(tables.learn_settings.insert).not.toHaveBeenCalled();
  });
});

describe("genres", () => {
  it("a new one gets the next position", async () => {
    tables.learn_genres = fakeTable({ single: { id: GENRE, position: 4 } });
    expect(await saveGenre({ id: null, name: " Kryminał ", color: "#6b9a78" })).toEqual({ ok: true, id: GENRE });
    expect(tables.learn_genres.insert).toHaveBeenCalledWith({ user_id: "u1", name: "Kryminał", color: "#6b9a78", position: 5 });
  });

  it("a failed read of the position is a save error", async () => {
    tables.learn_genres = fakeTable({ error: { code: "XX000" } });
    expect(await saveGenre({ id: null, name: "Kryminał", color: "#6b9a78" })).toEqual({ ok: false, message: ERROR });
    expect(tables.learn_genres.insert).not.toHaveBeenCalled();
  });

  it("a change returns the previous state", async () => {
    expect(await saveGenre({ id: GENRE, name: "Sci-fi", color: "#6b9a78" })).toEqual({
      ok: true, id: GENRE, before: { id: GENRE, name: "Fantastyka", color: "#2f5239" },
    });
    expect(tables.learn_genres.update).toHaveBeenCalledWith({ name: "Sci-fi", color: "#6b9a78" });
  });

  it("a taken name and \"bez gatunku\" give the same message", async () => {
    tables.learn_genres = fakeTable({ single: { id: GENRE, position: 1 } });
    tables.learn_genres.single.mockResolvedValue({ data: null, error: { code: "23505" } });
    expect(await saveGenre({ id: null, name: "Fantastyka", color: "#6b9a78" })).toEqual({ ok: false, message: "Taki gatunek już jest." });
    tables.learn_genres = fakeTable({ single: { id: GENRE, position: 1 } });
    expect(await saveGenre({ id: null, name: " Bez Gatunku ", color: "#6b9a78" })).toEqual({ ok: false, message: "Taki gatunek już jest." });
    expect(tables.learn_genres.insert).not.toHaveBeenCalled();
  });

  it("a bad name or color saves nothing", async () => {
    for (const bad of [{ name: " " }, { name: "x".repeat(41) }, { color: "#000000" }]) {
      expect((await saveGenre({ id: null, name: "Dobry", color: "#6b9a78", ...bad })).ok).toBe(false);
    }
    expect(tables.learn_genres.insert).not.toHaveBeenCalled();
  });

  it("deleting is soft, and restoring a taken name gives a message", async () => {
    expect((await deleteGenre(GENRE)).ok).toBe(true);
    expect(tables.learn_genres.update).toHaveBeenLastCalledWith({ deleted_at: expect.any(String) });
    expect(tables.learn_books.update).not.toHaveBeenCalled();
    expect((await restoreGenre(GENRE)).ok).toBe(true);
    expect(tables.learn_genres.update).toHaveBeenLastCalledWith({ deleted_at: null });
    tables.learn_genres = fakeTable({ single: { id: GENRE }, error: { code: "23505" } });
    expect(await restoreGenre(GENRE)).toEqual({ ok: false, message: "Taki gatunek już jest." });
  });

  it("someone else's genre is neither deleted nor changed", async () => {
    tables.learn_genres = fakeTable({ single: null });
    // Deleting itself filters by user_id, so someone else's row stays and the action reports it as missing
    expect((await deleteGenre(GENRE)).ok).toBe(false);
    tables.learn_genres.update.mockClear();
    expect((await saveGenre({ id: GENRE, name: "X", color: "#6b9a78" })).ok).toBe(false);
    expect(tables.learn_genres.update).not.toHaveBeenCalled();
  });
});
