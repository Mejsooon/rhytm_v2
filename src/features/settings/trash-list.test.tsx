import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { strony: bazy, restorePage, restoreRow, deletePageForever, deleteRowForever, toastError, toastSuccess, nauka, projekty, podroze, odzywianie } = vi.hoisted(() => ({
  strony: { restoreDatabase: vi.fn(), deleteDatabaseForever: vi.fn() },
  podroze: { restoreTrip: vi.fn(), deleteTripForever: vi.fn(), restorePoint: vi.fn(), deletePointForever: vi.fn(), restoreBooking: vi.fn(), deleteBookingForever: vi.fn() },
  odzywianie: { restoreRecipe: vi.fn(), deleteRecipeForever: vi.fn(), restoreProduct: vi.fn(), deleteProductForever: vi.fn() },
  projekty: { restoreProject: vi.fn(), deleteProjectForever: vi.fn(), restoreTask: vi.fn(), deleteTaskForever: vi.fn() },
  toastSuccess: vi.fn(),
  nauka: { restoreBook: vi.fn(), deleteBook: vi.fn(), deleteBookForever: vi.fn(), restoreCourse: vi.fn(), changeCourse: vi.fn(), deleteCourseForever: vi.fn() },
  restorePage: vi.fn(),
  restoreRow: vi.fn(),
  deletePageForever: vi.fn(),
  deleteRowForever: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("@/features/pages/actions", () => ({ restorePage, restoreRow, deletePageForever, deleteRowForever }));
vi.mock("@/features/pages/doc-actions", () => bazy);
vi.mock("@/features/learn/book-actions", () => nauka);
vi.mock("@/features/learn/course-actions", () => nauka);
vi.mock("@/features/projects/project-actions", () => projekty);
vi.mock("@/features/projects/task-actions", () => projekty);
vi.mock("@/features/travel/actions", () => podroze);
vi.mock("@/features/food/recipe-actions", () => odzywianie);
vi.mock("@/features/food/product-actions", () => odzywianie);
vi.mock("sonner", () => ({ toast: { error: toastError, success: toastSuccess } }));

import { TrashList } from "./trash-list";

const strony = [{ id: "p1", title: "Books", subpages: 0, deletedAt: "2026-11-09T10:00:00Z" }];
const wiersze = [{ id: "w1", title: "Diuna", pageTitle: "Books", children: 4, deletedAt: "2026-11-18T10:00:00Z" }];
const wiersz = (nazwa: string) => within(screen.getByRole("listitem", { name: nazwa }));

describe("TrashList", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-19T12:00:00Z"));
    for (const f of [restorePage, restoreRow, deletePageForever, deleteRowForever, ...Object.values(bazy), ...Object.values(nauka), ...Object.values(projekty), ...Object.values(podroze), ...Object.values(odzywianie)]) f.mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.useRealTimers());

  it("opisuje rodzaj, datę i dni do końca; najnowsze na górze", () => {
    render(<TrashList pages={strony} databases={[]} rows={wiersze} learn={[]} projects={[]} travel={[]} food={[]} />);
    expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual(["Diuna", "Books"]);
    expect(screen.getByText("strona · usunięta 09.11 · zostało 20 dni")).toBeInTheDocument();
    expect(screen.getByText("wiersz w Books · 4 podwiersze · usunięty 18.11 · zostało 29 dni")).toBeInTheDocument();
  });

  it("„Przywróć”: strona wraca na koniec listy, wiersz zwyczajnie", async () => {
    const user = userEvent.setup();
    render(<TrashList pages={strony} databases={[]} rows={wiersze} learn={[]} projects={[]} travel={[]} food={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Przywróć" }));
    expect(restorePage).toHaveBeenCalledWith("p1", true);
    await user.click(wiersz("Diuna").getByRole("button", { name: "Przywróć" }));
    expect(restoreRow).toHaveBeenCalledWith("w1");
    expect(screen.getByText("Kosz jest pusty.")).toBeInTheDocument();
  });

  it("„Usuń na zawsze” usuwa dopiero po potwierdzeniu", async () => {
    const user = userEvent.setup();
    render(<TrashList pages={strony} databases={[]} rows={[]} learn={[]} projects={[]} travel={[]} food={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Usuń na zawsze" }));
    expect(deletePageForever).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń na zawsze" }));
    expect(deletePageForever).toHaveBeenCalledWith("p1");
    expect(screen.queryByRole("listitem", { name: "Books" })).toBeNull();
  });

  it("baza danych: opis, powód odmowy z serwera; strona liczy podstrony usunięte razem z nią", async () => {
    const baza = [{ id: "b1", title: "", pageTitle: "Dom", rows: 3, deletedAt: "2026-11-18T10:00:00Z" }];
    bazy.restoreDatabase.mockResolvedValue({ ok: false, message: "Najpierw przywróć wiersz „Kuchnia”." });
    const user = userEvent.setup();
    render(<TrashList pages={[{ ...strony[0], subpages: 2 }]} databases={baza} rows={[]} learn={[]} projects={[]} travel={[]} food={[]} />);
    expect(screen.getByText("strona · 2 podstrony · usunięta 09.11 · zostało 20 dni")).toBeInTheDocument();
    expect(screen.getByText("baza danych · strona Dom · 3 wiersze · usunięta 18.11 · zostało 29 dni")).toBeInTheDocument();
    await user.click(wiersz("Baza danych").getByRole("button", { name: "Przywróć" }));
    expect(toastError).toHaveBeenCalledWith("Najpierw przywróć wiersz „Kuchnia”.");
    expect(wiersz("Baza danych").getByRole("button", { name: "Przywróć" })).toBeInTheDocument();
  });

  it("przy błędzie pozycja wraca i pojawia się toast", async () => {
    restorePage.mockResolvedValue({ ok: false });
    const user = userEvent.setup();
    render(<TrashList pages={strony} databases={[]} rows={[]} learn={[]} projects={[]} travel={[]} food={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Przywróć" }));
    expect(await screen.findByRole("listitem", { name: "Books" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  });

  it("przywrócenie modułu, który już jest: toast mówi dlaczego", async () => {
    const komunikat = "Masz już taką stronę z dawnego katalogu. Usuń ją, żeby przywrócić tę z Kosza.";
    restorePage.mockResolvedValue({ ok: false, message: komunikat });
    const user = userEvent.setup();
    render(<TrashList pages={strony} databases={[]} rows={[]} learn={[]} projects={[]} travel={[]} food={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Przywróć" }));
    expect(await screen.findByRole("listitem", { name: "Books" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith(komunikat);
  });

  it("podwiersz z nadrzędnym w Koszu wraca na listę i mówi, co przywrócić najpierw", async () => {
    restoreRow.mockResolvedValue({ ok: false, message: "Najpierw przywróć wiersz „Remont”." });
    const user = userEvent.setup();
    render(<TrashList pages={[]} databases={[]} rows={wiersze} learn={[]} projects={[]} travel={[]} food={[]} />);
    await user.click(wiersz("Diuna").getByRole("button", { name: "Przywróć" }));
    expect(await screen.findByRole("listitem", { name: "Diuna" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith("Najpierw przywróć wiersz „Remont”.");
  });

  it("książka i kurs: opis, przywrócenie z „Cofnij” i usunięcie na zawsze", async () => {
    const user = userEvent.setup();
    const wKoszu = [
      { kind: "book" as const, id: "b1", title: "Mindset", detail: "Książka · Carol Dweck", deletedAt: "2026-11-18T10:00:00Z" },
      { kind: "course" as const, id: "c1", title: "Sieci", detail: "Kurs · Udemy", deletedAt: "2026-11-17T10:00:00Z" },
    ];
    render(<TrashList pages={[]} databases={[]} rows={[]} learn={wKoszu} projects={[]} travel={[]} food={[]} />);
    expect(screen.getByText("Książka · Carol Dweck · usunięta 18.11 · zostało 29 dni")).toBeInTheDocument();
    expect(screen.getByText("Kurs · Udemy · usunięty 17.11 · zostało 28 dni")).toBeInTheDocument();

    await user.click(wiersz("Mindset").getByRole("button", { name: "Przywróć" }));
    expect(nauka.restoreBook).toHaveBeenCalledWith("b1");
    toastSuccess.mock.lastCall![1].action.onClick();
    expect(nauka.deleteBook).toHaveBeenCalledWith("b1");

    await user.click(wiersz("Sieci").getByRole("button", { name: "Usuń na zawsze" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń na zawsze" }));
    expect(nauka.deleteCourseForever).toHaveBeenCalledWith("c1");
    // Tego już się nie cofnie
    expect(toastSuccess.mock.lastCall![1]).toBeUndefined();
  });

  it("projekt i zadanie: opis, przywrócenie i usunięcie na zawsze po potwierdzeniu", async () => {
    const user = userEvent.setup();
    const wKoszu = [
      { kind: "project" as const, id: "p1", title: "rhytm v3", detail: "Projekt · Własne", deletedAt: "2026-11-18T10:00:00Z" },
      { kind: "task" as const, id: "z1", title: "Makiety", detail: "Zadanie w Portfolio", deletedAt: "2026-11-17T10:00:00Z" },
    ];
    const { rerender } = render(<TrashList pages={[]} databases={[]} rows={[]} learn={[]} projects={wKoszu} travel={[]} food={[]} />);
    expect(screen.getByText("Projekt · Własne · usunięty 18.11 · zostało 29 dni")).toBeInTheDocument();
    expect(screen.getByText("Zadanie w Portfolio · usunięte 17.11 · zostało 28 dni")).toBeInTheDocument();

    await user.click(wiersz("rhytm v3").getByRole("button", { name: "Przywróć" }));
    await user.click(wiersz("Makiety").getByRole("button", { name: "Przywróć" }));
    expect(projekty.restoreProject).toHaveBeenCalledWith("p1");
    expect(projekty.restoreTask).toHaveBeenCalledWith("z1");

    // Świeże dane z serwera: te same pozycje są znowu w Koszu
    rerender(<TrashList pages={[]} databases={[]} rows={[]} learn={[]} projects={[...wKoszu]} travel={[]} food={[]} />);
    for (const [nazwa, akcja, id] of [["rhytm v3", projekty.deleteProjectForever, "p1"], ["Makiety", projekty.deleteTaskForever, "z1"]] as const) {
      await user.click(wiersz(nazwa).getByRole("button", { name: "Usuń na zawsze" }));
      expect(akcja).not.toHaveBeenCalled();
      await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń na zawsze" }));
      expect(akcja).toHaveBeenCalledWith(id);
    }
  });

  it("wyjazd, punkt i rezerwacja: opis, przywrócenie, powód odmowy i usunięcie na zawsze", async () => {
    const user = userEvent.setup();
    const powod = "Wyjazd „Lizbona” jest w Koszu. Najpierw przywróć wyjazd.";
    podroze.restorePoint.mockResolvedValue({ ok: false, message: powod });
    const wKoszu = [
      { kind: "trip" as const, id: "w1", title: "Gdańsk", detail: "Wyjazd · 4–06.09.2026", deletedAt: "2026-11-18T10:00:00Z" },
      { kind: "point" as const, id: "u1", title: "Oceanarium", detail: "Punkt planu · Podróż · Lizbona, dzień 2", deletedAt: "2026-11-17T10:00:00Z" },
      { kind: "booking" as const, id: "r1", title: "Hostel", detail: "Rezerwacja · Podróż · Lizbona", deletedAt: "2026-11-16T10:00:00Z" },
    ];
    render(<TrashList pages={[]} databases={[]} rows={[]} learn={[]} projects={[]} travel={wKoszu} food={[]} />);
    expect(screen.getByText("Punkt planu · Podróż · Lizbona, dzień 2 · usunięty 17.11 · zostało 28 dni")).toBeInTheDocument();
    expect(screen.getByText("Rezerwacja · Podróż · Lizbona · usunięta 16.11 · zostało 27 dni")).toBeInTheDocument();

    await user.click(wiersz("Gdańsk").getByRole("button", { name: "Przywróć" }));
    expect(podroze.restoreTrip).toHaveBeenCalledWith("w1");
    await user.click(wiersz("Oceanarium").getByRole("button", { name: "Przywróć" }));
    expect(await screen.findByRole("listitem", { name: "Oceanarium" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith(powod);
    await user.click(wiersz("Hostel").getByRole("button", { name: "Usuń na zawsze" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń na zawsze" }));
    expect(podroze.deleteBookingForever).toHaveBeenCalledWith("r1");
  });

  it("przepis i produkt: opis, przywrócenie, powód odmowy i usunięcie na zawsze", async () => {
    const user = userEvent.setup();
    odzywianie.restoreProduct.mockResolvedValue({ ok: false, message: "Taki produkt już jest w bazie." });
    const wKoszu = [
      { kind: "recipe" as const, id: "r1", title: "Makaron", detail: "Przepis · 20 min · 2 porcje", deletedAt: "2026-11-18T10:00:00Z" },
      { kind: "product" as const, id: "f1", title: "Ryż", detail: "Produkt · 350 kcal na 100 g", deletedAt: "2026-11-17T10:00:00Z" },
    ];
    render(<TrashList pages={[]} databases={[]} rows={[]} learn={[]} projects={[]} travel={[]} food={wKoszu} />);
    expect(screen.getByText("Przepis · 20 min · 2 porcje · usunięty 18.11 · zostało 29 dni")).toBeInTheDocument();
    await user.click(wiersz("Makaron").getByRole("button", { name: "Przywróć" }));
    expect(odzywianie.restoreRecipe).toHaveBeenCalledWith("r1");
    await user.click(wiersz("Ryż").getByRole("button", { name: "Przywróć" }));
    expect(await screen.findByRole("listitem", { name: "Ryż" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith("Taki produkt już jest w bazie.");
    await user.click(wiersz("Ryż").getByRole("button", { name: "Usuń na zawsze" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń na zawsze" }));
    expect(odzywianie.deleteProductForever).toHaveBeenCalledWith("f1");
  });

  it("błąd odczytu zamiast pustego kosza", () => {
    render(<TrashList pages={[]} databases={[]} rows={[]} learn={[]} projects={[]} travel={[]} food={[]} loadError />);
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się wczytać kosza.");
    expect(screen.queryByText("Kosz jest pusty.")).toBeNull();
  });
});
