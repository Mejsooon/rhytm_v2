import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { restorePage, restoreRow, deletePageForever, deleteRowForever, toastError, toastSuccess, nauka, projekty, odzywianie } = vi.hoisted(() => ({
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
vi.mock("@/features/learn/book-actions", () => nauka);
vi.mock("@/features/learn/course-actions", () => nauka);
vi.mock("@/features/projects/project-actions", () => projekty);
vi.mock("@/features/projects/task-actions", () => projekty);
vi.mock("@/features/food/recipe-actions", () => odzywianie);
vi.mock("@/features/food/product-actions", () => odzywianie);
vi.mock("sonner", () => ({ toast: { error: toastError, success: toastSuccess } }));

import { TrashList } from "./trash-list";

const strony = [{ id: "p1", title: "Books", deletedAt: "2026-11-09T10:00:00Z" }];
const wiersze = [{ id: "w1", title: "Diuna", pageTitle: "Books", deletedAt: "2026-11-18T10:00:00Z" }];
const wiersz = (nazwa: string) => within(screen.getByRole("listitem", { name: nazwa }));

describe("TrashList", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-19T12:00:00Z"));
    for (const f of [restorePage, restoreRow, deletePageForever, deleteRowForever, ...Object.values(nauka), ...Object.values(projekty), ...Object.values(odzywianie)]) f.mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.useRealTimers());

  it("opisuje rodzaj, datę i dni do końca; najnowsze na górze", () => {
    render(<TrashList pages={strony} rows={wiersze} learn={[]} projects={[]} food={[]} />);
    expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual(["Diuna", "Books"]);
    expect(screen.getByText("strona · usunięta 09.11 · zostało 20 dni")).toBeInTheDocument();
    expect(screen.getByText("wiersz w Books · usunięty 18.11 · zostało 29 dni")).toBeInTheDocument();
  });

  it("„Przywróć”: strona wraca na koniec listy, wiersz zwyczajnie", async () => {
    const user = userEvent.setup();
    render(<TrashList pages={strony} rows={wiersze} learn={[]} projects={[]} food={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Przywróć" }));
    expect(restorePage).toHaveBeenCalledWith("p1", true);
    await user.click(wiersz("Diuna").getByRole("button", { name: "Przywróć" }));
    expect(restoreRow).toHaveBeenCalledWith("w1");
    expect(screen.getByText("Kosz jest pusty.")).toBeInTheDocument();
  });

  it("„Usuń na zawsze” usuwa dopiero po potwierdzeniu", async () => {
    const user = userEvent.setup();
    render(<TrashList pages={strony} rows={[]} learn={[]} projects={[]} food={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Usuń na zawsze" }));
    expect(deletePageForever).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń na zawsze" }));
    expect(deletePageForever).toHaveBeenCalledWith("p1");
    expect(screen.queryByRole("listitem", { name: "Books" })).toBeNull();
  });

  it("przy błędzie pozycja wraca i pojawia się toast", async () => {
    restorePage.mockResolvedValue({ ok: false });
    const user = userEvent.setup();
    render(<TrashList pages={strony} rows={[]} learn={[]} projects={[]} food={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Przywróć" }));
    expect(await screen.findByRole("listitem", { name: "Books" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  });

  it("przywrócenie modułu, który już jest: toast mówi dlaczego", async () => {
    const komunikat = "Masz już ten moduł (może być ukryty na ekranie Moduły). Usuń obecny, żeby przywrócić ten z kosza.";
    restorePage.mockResolvedValue({ ok: false, message: komunikat });
    const user = userEvent.setup();
    render(<TrashList pages={strony} rows={[]} learn={[]} projects={[]} food={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Przywróć" }));
    expect(await screen.findByRole("listitem", { name: "Books" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith(komunikat);
  });

  it("książka i kurs: opis, przywrócenie z „Cofnij” i usunięcie na zawsze", async () => {
    const user = userEvent.setup();
    const wKoszu = [
      { kind: "book" as const, id: "b1", title: "Mindset", detail: "Książka · Carol Dweck", deletedAt: "2026-11-18T10:00:00Z" },
      { kind: "course" as const, id: "c1", title: "Sieci", detail: "Kurs · Udemy", deletedAt: "2026-11-17T10:00:00Z" },
    ];
    render(<TrashList pages={[]} rows={[]} learn={wKoszu} projects={[]} food={[]} />);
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
    const { rerender } = render(<TrashList pages={[]} rows={[]} learn={[]} projects={wKoszu} food={[]} />);
    expect(screen.getByText("Projekt · Własne · usunięty 18.11 · zostało 29 dni")).toBeInTheDocument();
    expect(screen.getByText("Zadanie w Portfolio · usunięte 17.11 · zostało 28 dni")).toBeInTheDocument();

    await user.click(wiersz("rhytm v3").getByRole("button", { name: "Przywróć" }));
    await user.click(wiersz("Makiety").getByRole("button", { name: "Przywróć" }));
    expect(projekty.restoreProject).toHaveBeenCalledWith("p1");
    expect(projekty.restoreTask).toHaveBeenCalledWith("z1");

    // Świeże dane z serwera: te same pozycje są znowu w Koszu
    rerender(<TrashList pages={[]} rows={[]} learn={[]} projects={[...wKoszu]} food={[]} />);
    for (const [nazwa, akcja, id] of [["rhytm v3", projekty.deleteProjectForever, "p1"], ["Makiety", projekty.deleteTaskForever, "z1"]] as const) {
      await user.click(wiersz(nazwa).getByRole("button", { name: "Usuń na zawsze" }));
      expect(akcja).not.toHaveBeenCalled();
      await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń na zawsze" }));
      expect(akcja).toHaveBeenCalledWith(id);
    }
  });

  it("przepis i produkt: opis, przywrócenie, powód odmowy i usunięcie na zawsze", async () => {
    const user = userEvent.setup();
    odzywianie.restoreProduct.mockResolvedValue({ ok: false, message: "Taki produkt już jest w bazie." });
    const wKoszu = [
      { kind: "recipe" as const, id: "r1", title: "Makaron", detail: "Przepis · 20 min · 2 porcje", deletedAt: "2026-11-18T10:00:00Z" },
      { kind: "product" as const, id: "f1", title: "Ryż", detail: "Produkt · 350 kcal na 100 g", deletedAt: "2026-11-17T10:00:00Z" },
    ];
    render(<TrashList pages={[]} rows={[]} learn={[]} projects={[]} food={wKoszu} />);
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
    render(<TrashList pages={[]} rows={[]} learn={[]} projects={[]} food={[]} loadError />);
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się wczytać kosza.");
    expect(screen.queryByText("Kosz jest pusty.")).toBeNull();
  });
});
