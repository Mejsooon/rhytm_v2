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

const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
const uuid = (n: number) => `b1000000-0000-4000-8000-00000000000${n}`;
const [KSIAZKA, GATUNEK] = [1, 2].map(uuid);

const nowa: BookInput = { title: " Dune ", author: " ", status: "now", pages: 600, page: 120, genreId: GATUNEK, rating: 0, finishedOn: null, note: "" };
const wBazie = {
  id: KSIAZKA, title: "Dune", author: "Frank Herbert", status: "now", pages: 600, page: 120, progress_pct: null,
  genre_id: GATUNEK, rating: 0, finished_on: null, note: "",
};

let tabele: Record<string, ReturnType<typeof fakeTable>>;
const nastepnaZmiana = () => tabele.learn_books.update.mock.calls[0][0];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-13T12:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  tabele = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    learn_books: fakeTable({ single: wBazie }),
    learn_genres: fakeTable({ single: { id: GATUNEK, name: "Fantastyka", color: "#2f5239", position: 2 } }),
    learn_settings: fakeTable(),
  };
  from.mockImplementation((t: string) => tabele[t]);
});
afterEach(() => vi.useRealTimers());

describe("książki: dodawanie", () => {
  it("bez sesji przekierowuje na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(addBook(nowa)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("zapisuje przycięty tytuł, „Autor nieznany” i odświeża oba ekrany", async () => {
    tabele.learn_books = fakeTable({ single: { id: KSIAZKA } });
    expect(await addBook(nowa)).toEqual({ ok: true, id: KSIAZKA });
    expect(tabele.learn_books.insert).toHaveBeenCalledWith({
      user_id: "u1", title: "Dune", author: "Autor nieznany", status: "now", pages: 600, page: 120, progress_pct: null,
      genre_id: GATUNEK, rating: 0, finished_on: null, note: "",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/nauka");
    expect(revalidatePath).toHaveBeenCalledWith("/nauka/kursy");
  });

  it("zły tytuł, liczba stron, strona, ocena i data nic nie zapisują", async () => {
    const zle: Partial<BookInput>[] = [
      { title: " " }, { title: "x".repeat(301) }, { pages: null }, { pages: 0 }, { pages: 5000 }, { pages: 10.5 },
      { page: 601 }, { page: -1 }, { rating: 6 }, { status: "read", finishedOn: null },
      { status: "read", finishedOn: "2026-12-14" }, { status: "read", finishedOn: "1999-12-31" }, { note: "x".repeat(5001) },
    ];
    for (const z of zle) expect([z, (await addBook({ ...nowa, ...z })).ok]).toEqual([z, false]);
    expect(tabele.learn_books.insert).not.toHaveBeenCalled();
  });

  it("data skończenia „dziś” w strefie profilu, tytuł 300 znaków i 4999 stron przechodzą", async () => {
    vi.setSystemTime(new Date("2026-12-13T23:30:00Z"));
    expect((await addBook({ ...nowa, status: "read", finishedOn: "2026-12-14" })).ok).toBe(true);
    expect((await addBook({ ...nowa, title: "x".repeat(300), pages: 4999, page: 0 })).ok).toBe(true);
  });

  it("przeczytana ma stronę równą liczbie stron, do przeczytania zeruje stronę i procent", async () => {
    await addBook({ ...nowa, status: "read", finishedOn: "2026-12-01", rating: 4 });
    expect(tabele.learn_books.insert).toHaveBeenLastCalledWith(expect.objectContaining({ page: 600, finished_on: "2026-12-01", rating: 4 }));
    await addBook({ ...nowa, status: "want" });
    expect(tabele.learn_books.insert).toHaveBeenLastCalledWith(expect.objectContaining({ page: 0, progress_pct: null }));
  });

  it("cudzy albo usunięty gatunek odrzucony", async () => {
    tabele.learn_genres = fakeTable({ single: null });
    expect((await addBook(nowa)).ok).toBe(false);
    expect(tabele.learn_books.insert).not.toHaveBeenCalled();
  });
});

describe("książki: edycja", () => {
  it("oddaje poprzedni stan do „Cofnij”", async () => {
    expect(await updateBook(KSIAZKA, { ...nowa, page: 200 })).toEqual({
      ok: true,
      undo: { id: KSIAZKA, title: "Dune", author: "Frank Herbert", status: "now", pages: 600, page: 120, pct: null, genreId: GATUNEK, rating: 0, finishedOn: null, note: "" },
    });
    expect(nastepnaZmiana()).toEqual(expect.objectContaining({ page: 200, author: "Autor nieznany" }));
  });

  it("przejęta książka bez autora zostaje bez niego przy każdej zmianie, dopóki ktoś go nie wpisze", async () => {
    tabele.learn_books = fakeTable({ single: { ...wBazie, author: "" } });
    await patchBook(KSIAZKA, { page: 130 });
    await patchBook(KSIAZKA, { genreId: null });
    await finishBook(KSIAZKA, { rating: 4, finishedOn: "2026-12-01", note: "" });
    await updateBook(KSIAZKA, nowa);
    expect(tabele.learn_books.update.mock.calls.map(([k]: [{ author: string }]) => k.author)).toEqual(["", "", "", ""]);
    await updateBook(KSIAZKA, { ...nowa, author: "Frank Herbert" });
    expect(tabele.learn_books.update).toHaveBeenLastCalledWith(expect.objectContaining({ author: "Frank Herbert" }));
  });

  it("cudze id nic nie zapisuje", async () => {
    tabele.learn_books = fakeTable({ single: null });
    expect((await updateBook(KSIAZKA, nowa)).ok).toBe(false);
    expect((await patchBook(KSIAZKA, { page: 5 })).ok).toBe(false);
    expect((await finishBook(KSIAZKA, { rating: 5, finishedOn: "2026-12-01", note: "" })).ok).toBe(false);
    expect(tabele.learn_books.update).not.toHaveBeenCalled();
  });

  it("przejęta książka: długi tytuł może zostać, zmieniony już nie", async () => {
    const dlugi = "x".repeat(400);
    tabele.learn_books = fakeTable({ single: { ...wBazie, title: dlugi } });
    expect((await updateBook(KSIAZKA, { ...nowa, title: dlugi })).ok).toBe(true);
    expect((await updateBook(KSIAZKA, { ...nowa, title: dlugi + "y" })).ok).toBe(false);
  });

  it("liczba stron może zostać pusta tylko wtedy, gdy była pusta", async () => {
    tabele.learn_books = fakeTable({ single: { ...wBazie, pages: null, page: 0, progress_pct: 40 } });
    expect((await updateBook(KSIAZKA, { ...nowa, pages: null, page: 0, rating: 3 })).ok).toBe(true);
    expect(nastepnaZmiana()).toEqual(expect.objectContaining({ pages: null, progress_pct: 40, rating: 3 }));
    tabele.learn_books = fakeTable({ single: wBazie });
    expect((await updateBook(KSIAZKA, { ...nowa, pages: null, page: 0 })).ok).toBe(false);
  });

  it("przeczytana przejęta bez daty: ocena i gatunek się zapisują, nowa przeczytana datę musi mieć", async () => {
    tabele.learn_books = fakeTable({ single: { ...wBazie, status: "read", page: 600, finished_on: null } });
    expect((await patchBook(KSIAZKA, { rating: 4 })).ok).toBe(true);
    expect(nastepnaZmiana()).toEqual(expect.objectContaining({ status: "read", rating: 4, finished_on: null }));
    tabele.learn_books = fakeTable({ single: wBazie });
    expect((await updateBook(KSIAZKA, { ...nowa, status: "read", finishedOn: null })).ok).toBe(false);
  });

  it("wpisanie stron przy procencie zamienia procent na numer strony", async () => {
    tabele.learn_books = fakeTable({ single: { ...wBazie, pages: null, page: 0, progress_pct: 40 } });
    await updateBook(KSIAZKA, { ...nowa, pages: 250, page: 0 });
    expect(nastepnaZmiana()).toEqual(expect.objectContaining({ pages: 250, page: 100, progress_pct: null }));
  });

  it("wpisana strona wygrywa z procentem", async () => {
    tabele.learn_books = fakeTable({ single: { ...wBazie, pages: null, page: 0, progress_pct: 40 } });
    await updateBook(KSIAZKA, { ...nowa, pages: 250, page: 30 });
    expect(nastepnaZmiana()).toEqual(expect.objectContaining({ page: 30, progress_pct: null }));
  });

  it("„Do przeczytania” zeruje stronę i procent", async () => {
    tabele.learn_books = fakeTable({ single: { ...wBazie, pages: null, page: 0, progress_pct: 40 } });
    await updateBook(KSIAZKA, { ...nowa, status: "want", pages: null, page: 0 });
    expect(nastepnaZmiana()).toEqual(expect.objectContaining({ page: 0, progress_pct: null }));
  });

  it("przejście z „Przeczytane” zostawia ocenę i datę", async () => {
    tabele.learn_books = fakeTable({ single: { ...wBazie, status: "read", page: 600, rating: 5, finished_on: "2026-11-02", note: "Super" } });
    await updateBook(KSIAZKA, { ...nowa, status: "drop", page: 600, rating: 5, finishedOn: "2026-11-02", note: "Super" });
    expect(nastepnaZmiana()).toEqual(expect.objectContaining({ status: "drop", rating: 5, finished_on: "2026-11-02", note: "Super" }));
  });

  it("gatunek usunięty, ale już przy książce, nie blokuje edycji", async () => {
    tabele.learn_genres = fakeTable({ single: null });
    expect((await updateBook(KSIAZKA, { ...nowa, rating: 2 })).ok).toBe(true);
    expect((await updateBook(KSIAZKA, { ...nowa, genreId: uuid(9) })).ok).toBe(false);
  });
});

describe("książki: zero zmienionych wierszy i przejęte dane", () => {
  it("zapis, który nic nie zmienił, jest błędem", async () => {
    const wczytana = fakeTable({ single: wBazie });
    // pierwszy maybeSingle to odczyt, drugi (po update) pusty
    let n = 0;
    wczytana.maybeSingle.mockImplementation(() => (++n === 1 ? Promise.resolve({ data: wBazie, error: null }) : Promise.resolve({ data: null, error: null })));
    tabele.learn_books = wczytana;
    expect(await updateBook(KSIAZKA, nowa)).toEqual({ ok: false, message: "Nie znaleziono książki." });
  });

  it("niezmieniona data skończenia zostaje, nawet z przyszłości, nowa nie", async () => {
    tabele.learn_books = fakeTable({ single: { ...wBazie, status: "read", page: 600, finished_on: "2027-05-01" } });
    expect((await updateBook(KSIAZKA, { ...nowa, status: "read", page: 600, finishedOn: "2027-05-01" })).ok).toBe(true);
    expect((await updateBook(KSIAZKA, { ...nowa, status: "read", page: 600, finishedOn: "2027-05-02" })).ok).toBe(false);
  });

  it("ukończenie bez liczby stron czyści procent, strona bez liczby stron jest odrzucona", async () => {
    tabele.learn_books = fakeTable({ single: { ...wBazie, pages: null, page: 0, progress_pct: 40 } });
    expect((await finishBook(KSIAZKA, { rating: 4, finishedOn: "2026-12-01", note: "" })).ok).toBe(true);
    expect(nastepnaZmiana()).toEqual(expect.objectContaining({ pages: null, progress_pct: null }));
    expect((await addBook({ ...nowa, pages: null, page: 5 })).ok).toBe(false);
    expect((await updateBook(KSIAZKA, { ...nowa, pages: null, page: 5 })).ok).toBe(false);
  });

  it("„Cofnij” oddaje tytuł bez przycinania", async () => {
    tabele.learn_books = fakeTable({ single: { id: KSIAZKA } });
    await undoBook({ id: KSIAZKA, title: " Dune ", author: "", status: "now", pages: 600, page: 1, pct: null, genreId: null, rating: 0, finishedOn: null, note: "" });
    expect(tabele.learn_books.update).toHaveBeenCalledWith(expect.objectContaining({ title: " Dune " }));
  });
});

describe("książki: szybkie zmiany", () => {
  it("strona i gatunek zmieniają tylko swoje pola", async () => {
    expect((await patchBook(KSIAZKA, { page: 130 })).ok).toBe(true);
    expect(nastepnaZmiana()).toEqual(expect.objectContaining({ page: 130, title: "Dune", author: "Frank Herbert" }));
    expect((await patchBook(KSIAZKA, { page: 601 })).ok).toBe(false);
  });

  it("status „Przeczytane” idzie tylko przez finishBook", async () => {
    expect((await patchBook(KSIAZKA, { status: "read" })).ok).toBe(false);
    expect(tabele.learn_books.update).not.toHaveBeenCalled();
    expect((await patchBook(KSIAZKA, { status: "drop" })).ok).toBe(true);
  });

  it("zmiana strony książki bez liczby stron odrzucona", async () => {
    tabele.learn_books = fakeTable({ single: { ...wBazie, pages: null, page: 0, progress_pct: 40 } });
    expect((await patchBook(KSIAZKA, { page: 10 })).ok).toBe(false);
  });
});

describe("książki: ukończenie i cofnięcie", () => {
  it("ukończenie ustawia stronę, a „Cofnij” oddaje stronę, procent, ocenę, datę i notatkę", async () => {
    const przed = { ...wBazie, rating: 2, finished_on: "2026-01-05", note: "Stara", progress_pct: null };
    tabele.learn_books = fakeTable({ single: przed });
    const r = await finishBook(KSIAZKA, { rating: 5, finishedOn: "2026-12-10", note: "Nowa" });
    expect(r.ok).toBe(true);
    expect(nastepnaZmiana()).toEqual(expect.objectContaining({ status: "read", page: 600, rating: 5, finished_on: "2026-12-10", note: "Nowa" }));
    expect(r.ok && r.undo).toEqual({ id: KSIAZKA, title: "Dune", author: "Frank Herbert", status: "now", pages: 600, page: 120, pct: null, genreId: GATUNEK, rating: 2, finishedOn: "2026-01-05", note: "Stara" });

    tabele.learn_books = fakeTable({ single: { id: KSIAZKA } });
    expect((await undoBook(r.ok ? r.undo! : (null as never))).ok).toBe(true);
    expect(tabele.learn_books.update).toHaveBeenCalledWith({
      title: "Dune", author: "Frank Herbert", status: "now", pages: 600, page: 120, progress_pct: null, genre_id: GATUNEK, rating: 2, finished_on: "2026-01-05", note: "Stara",
    });
    expect(tabele.learn_books.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tabele.learn_books.is).toHaveBeenCalledWith("deleted_at", null);
  });

  it("zła data i ocena w ukończeniu nic nie zapisują", async () => {
    for (const i of [{ rating: 6, finishedOn: "2026-12-01", note: "" }, { rating: 5, finishedOn: "2026-12-14", note: "" }]) {
      expect((await finishBook(KSIAZKA, { ...i })).ok).toBe(false);
    }
    expect(tabele.learn_books.update).not.toHaveBeenCalled();
  });

  it("„Cofnij” książki, której nie ma, i z błędnymi danymi zwraca błąd", async () => {
    const u = { id: KSIAZKA, title: "Dune", author: "", status: "now" as const, pages: 600, page: 1, pct: null, genreId: null, rating: 0, finishedOn: null, note: "" };
    tabele.learn_books = fakeTable({ single: null });
    expect((await undoBook(u)).ok).toBe(false);
    expect(await undoBook({ ...u, status: "x" as never })).toEqual({ ok: false, message: BLAD });
  });
});

describe("książki: kosz i cel", () => {
  it("usunięcie jest miękkie, przywrócenie czyści datę, trwałe kasuje tylko z kosza; kosz odświeżony", async () => {
    tabele.learn_books = fakeTable({ single: { id: KSIAZKA } });
    expect((await deleteBook(KSIAZKA)).ok).toBe(true);
    expect(tabele.learn_books.update).toHaveBeenLastCalledWith({ deleted_at: expect.any(String) });
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/kosz");
    expect((await restoreBook(KSIAZKA)).ok).toBe(true);
    expect(tabele.learn_books.update).toHaveBeenLastCalledWith({ deleted_at: null });
    expect((await deleteBookForever(KSIAZKA)).ok).toBe(true);
    expect(tabele.learn_books.delete).toHaveBeenCalled();
    expect(tabele.learn_books.not).toHaveBeenCalledWith("deleted_at", "is", null);
  });

  it("ponowne usunięcie nie rusza usuniętej, przywrócenie żywej", async () => {
    tabele.learn_books = fakeTable({ single: null });
    expect((await deleteBook(KSIAZKA)).ok).toBe(false);
    expect(tabele.learn_books.is).toHaveBeenCalledWith("deleted_at", null);
    expect((await restoreBook(KSIAZKA)).ok).toBe(false);
    expect(tabele.learn_books.not).toHaveBeenCalledWith("deleted_at", "is", null);
    tabele.learn_genres = fakeTable({ single: null });
    expect((await deleteGenre(GATUNEK)).ok).toBe(false);
    expect(tabele.learn_genres.is).toHaveBeenCalledWith("deleted_at", null);
    expect((await restoreGenre(GATUNEK)).ok).toBe(false);
    expect(tabele.learn_genres.not).toHaveBeenCalledWith("deleted_at", "is", null);
  });

  it("nieznana książka daje błąd", async () => {
    tabele.learn_books = fakeTable({ single: null });
    for (const f of [deleteBook, restoreBook, deleteBookForever]) expect((await f(KSIAZKA)).ok).toBe(false);
  });

  it("cel 1–60; bez założonej Nauki błąd, bo nowy wiersz ustawień zablokowałby przejęcie książek", async () => {
    tabele.learn_settings = fakeTable({ single: { user_id: "u1" } });
    for (const n of [0, 61, 2.5]) expect((await setBookGoal(n)).ok).toBe(false);
    expect(tabele.learn_settings.update).not.toHaveBeenCalled();
    expect((await setBookGoal(24)).ok).toBe(true);
    expect(tabele.learn_settings.update).toHaveBeenCalledWith({ book_goal: 24 });
    tabele.learn_settings = fakeTable({ single: null });
    expect(await setBookGoal(24)).toEqual({ ok: false, message: BLAD });
    expect(tabele.learn_settings.upsert).not.toHaveBeenCalled();
    expect(tabele.learn_settings.insert).not.toHaveBeenCalled();
  });
});

describe("gatunki", () => {
  it("nowy dostaje kolejną pozycję", async () => {
    tabele.learn_genres = fakeTable({ single: { id: GATUNEK, position: 4 } });
    expect(await saveGenre({ id: null, name: " Kryminał ", color: "#6b9a78" })).toEqual({ ok: true, id: GATUNEK });
    expect(tabele.learn_genres.insert).toHaveBeenCalledWith({ user_id: "u1", name: "Kryminał", color: "#6b9a78", position: 5 });
  });

  it("błąd odczytu pozycji to błąd zapisu", async () => {
    tabele.learn_genres = fakeTable({ error: { code: "XX000" } });
    expect(await saveGenre({ id: null, name: "Kryminał", color: "#6b9a78" })).toEqual({ ok: false, message: BLAD });
    expect(tabele.learn_genres.insert).not.toHaveBeenCalled();
  });

  it("zmiana oddaje poprzedni stan", async () => {
    expect(await saveGenre({ id: GATUNEK, name: "Sci-fi", color: "#6b9a78" })).toEqual({
      ok: true, id: GATUNEK, before: { id: GATUNEK, name: "Fantastyka", color: "#2f5239" },
    });
    expect(tabele.learn_genres.update).toHaveBeenCalledWith({ name: "Sci-fi", color: "#6b9a78" });
  });

  it("zajęta nazwa i „bez gatunku” dają ten sam komunikat", async () => {
    tabele.learn_genres = fakeTable({ single: { id: GATUNEK, position: 1 } });
    tabele.learn_genres.single.mockResolvedValue({ data: null, error: { code: "23505" } });
    expect(await saveGenre({ id: null, name: "Fantastyka", color: "#6b9a78" })).toEqual({ ok: false, message: "Taki gatunek już jest." });
    tabele.learn_genres = fakeTable({ single: { id: GATUNEK, position: 1 } });
    expect(await saveGenre({ id: null, name: " Bez Gatunku ", color: "#6b9a78" })).toEqual({ ok: false, message: "Taki gatunek już jest." });
    expect(tabele.learn_genres.insert).not.toHaveBeenCalled();
  });

  it("zła nazwa i kolor nic nie zapisują", async () => {
    for (const z of [{ name: " " }, { name: "x".repeat(41) }, { color: "#000000" }]) {
      expect((await saveGenre({ id: null, name: "Dobry", color: "#6b9a78", ...z })).ok).toBe(false);
    }
    expect(tabele.learn_genres.insert).not.toHaveBeenCalled();
  });

  it("usunięcie jest miękkie, a przywrócenie zajętej nazwy daje komunikat", async () => {
    expect((await deleteGenre(GATUNEK)).ok).toBe(true);
    expect(tabele.learn_genres.update).toHaveBeenLastCalledWith({ deleted_at: expect.any(String) });
    expect(tabele.learn_books.update).not.toHaveBeenCalled();
    expect((await restoreGenre(GATUNEK)).ok).toBe(true);
    expect(tabele.learn_genres.update).toHaveBeenLastCalledWith({ deleted_at: null });
    tabele.learn_genres = fakeTable({ single: { id: GATUNEK }, error: { code: "23505" } });
    expect(await restoreGenre(GATUNEK)).toEqual({ ok: false, message: "Taki gatunek już jest." });
  });

  it("cudzy gatunek nie jest usuwany ani zmieniany", async () => {
    tabele.learn_genres = fakeTable({ single: null });
    // usunięcie samo filtruje po user_id, więc cudzy wiersz zostaje, a akcja zgłasza brak
    expect((await deleteGenre(GATUNEK)).ok).toBe(false);
    tabele.learn_genres.update.mockClear();
    expect((await saveGenre({ id: GATUNEK, name: "X", color: "#6b9a78" })).ok).toBe(false);
    expect(tabele.learn_genres.update).not.toHaveBeenCalled();
  });
});
