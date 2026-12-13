import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { restorePage, restoreRow, deletePageForever, deleteRowForever, toastError, toastSuccess, nauka } = vi.hoisted(() => ({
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
    for (const f of [restorePage, restoreRow, deletePageForever, deleteRowForever, ...Object.values(nauka)]) f.mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.useRealTimers());

  it("opisuje rodzaj, datę i dni do końca; najnowsze na górze", () => {
    render(<TrashList pages={strony} rows={wiersze} learn={[]} />);
    expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual(["Diuna", "Books"]);
    expect(screen.getByText("strona · usunięta 09.11 · zostało 20 dni")).toBeInTheDocument();
    expect(screen.getByText("wiersz w Books · usunięty 18.11 · zostało 29 dni")).toBeInTheDocument();
  });

  it("„Przywróć”: strona wraca na koniec listy, wiersz zwyczajnie", async () => {
    const user = userEvent.setup();
    render(<TrashList pages={strony} rows={wiersze} learn={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Przywróć" }));
    expect(restorePage).toHaveBeenCalledWith("p1", true);
    await user.click(wiersz("Diuna").getByRole("button", { name: "Przywróć" }));
    expect(restoreRow).toHaveBeenCalledWith("w1");
    expect(screen.getByText("Kosz jest pusty.")).toBeInTheDocument();
  });

  it("„Usuń na zawsze” usuwa dopiero po potwierdzeniu", async () => {
    const user = userEvent.setup();
    render(<TrashList pages={strony} rows={[]} learn={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Usuń na zawsze" }));
    expect(deletePageForever).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń na zawsze" }));
    expect(deletePageForever).toHaveBeenCalledWith("p1");
    expect(screen.queryByRole("listitem", { name: "Books" })).toBeNull();
  });

  it("przy błędzie pozycja wraca i pojawia się toast", async () => {
    restorePage.mockResolvedValue({ ok: false });
    const user = userEvent.setup();
    render(<TrashList pages={strony} rows={[]} learn={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Przywróć" }));
    expect(await screen.findByRole("listitem", { name: "Books" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  });

  it("przywrócenie modułu, który już jest: toast mówi dlaczego", async () => {
    const komunikat = "Masz już ten moduł (może być ukryty na ekranie Moduły). Usuń obecny, żeby przywrócić ten z kosza.";
    restorePage.mockResolvedValue({ ok: false, message: komunikat });
    const user = userEvent.setup();
    render(<TrashList pages={strony} rows={[]} learn={[]} />);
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
    render(<TrashList pages={[]} rows={[]} learn={wKoszu} />);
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

  it("błąd odczytu zamiast pustego kosza", () => {
    render(<TrashList pages={[]} rows={[]} learn={[]} loadError />);
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się wczytać kosza.");
    expect(screen.queryByText("Kosz jest pusty.")).toBeNull();
  });
});
