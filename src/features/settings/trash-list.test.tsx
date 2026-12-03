import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { restorePage, restoreRow, deletePageForever, deleteRowForever, emptyTrash, toastError } = vi.hoisted(() => ({
  restorePage: vi.fn(),
  restoreRow: vi.fn(),
  deletePageForever: vi.fn(),
  deleteRowForever: vi.fn(),
  emptyTrash: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("@/features/pages/actions", () => ({ restorePage, restoreRow, deletePageForever, deleteRowForever, emptyTrash }));
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));

import { TrashList } from "./trash-list";

const strony = [{ id: "p1", title: "Books", deletedAt: "2026-11-09T10:00:00Z" }];
const wiersze = [{ id: "w1", title: "Diuna", pageTitle: "Books", templateKey: "books", deletedAt: "2026-11-18T10:00:00Z" }];
const wiersz = (nazwa: string) => within(screen.getByRole("listitem", { name: nazwa }));

describe("TrashList", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-19T12:00:00Z"));
    for (const f of [restorePage, restoreRow, deletePageForever, deleteRowForever, emptyTrash]) f.mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.useRealTimers());

  it("opisuje rodzaj, datę i dni do końca; najnowsze na górze", () => {
    render(<TrashList pages={strony} rows={wiersze} />);
    expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual(["Diuna", "Books"]);
    expect(screen.getByText("strona · usunięta 09.11 · zostało 20 dni")).toBeInTheDocument();
    expect(screen.getByText("wiersz w Books · usunięty 18.11 · zostało 29 dni")).toBeInTheDocument();
  });

  it("„Przywróć”: strona wraca na koniec listy, wiersz zwyczajnie", async () => {
    const user = userEvent.setup();
    render(<TrashList pages={strony} rows={wiersze} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Przywróć" }));
    expect(restorePage).toHaveBeenCalledWith("p1", true);
    await user.click(wiersz("Diuna").getByRole("button", { name: "Przywróć" }));
    expect(restoreRow).toHaveBeenCalledWith("w1");
    expect(screen.getByText("Kosz jest pusty.")).toBeInTheDocument();
  });

  it("„Usuń na zawsze” usuwa dopiero po potwierdzeniu", async () => {
    const user = userEvent.setup();
    render(<TrashList pages={strony} rows={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Usuń na zawsze" }));
    expect(deletePageForever).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń na zawsze" }));
    expect(deletePageForever).toHaveBeenCalledWith("p1");
    expect(screen.queryByRole("listitem", { name: "Books" })).toBeNull();
  });

  it("przy błędzie pozycja wraca i pojawia się toast", async () => {
    restorePage.mockResolvedValue({ ok: false });
    const user = userEvent.setup();
    render(<TrashList pages={strony} rows={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Przywróć" }));
    expect(await screen.findByRole("listitem", { name: "Books" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  });

  it("przywrócenie modułu, który już jest: toast mówi dlaczego", async () => {
    const komunikat = "Masz już ten moduł (może być ukryty na ekranie Moduły). Usuń obecny, żeby przywrócić ten z kosza.";
    restorePage.mockResolvedValue({ ok: false, message: komunikat });
    const user = userEvent.setup();
    render(<TrashList pages={strony} rows={[]} />);
    await user.click(wiersz("Books").getByRole("button", { name: "Przywróć" }));
    expect(await screen.findByRole("listitem", { name: "Books" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith(komunikat);
  });

  it("błąd odczytu zamiast pustego kosza", () => {
    render(<TrashList pages={[]} rows={[]} loadError />);
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się wczytać kosza.");
    expect(screen.queryByText("Kosz jest pusty.")).toBeNull();
  });
});

// Telefon (MNTrash): oba układy są w DOM, przełącza je CSS
describe("TrashList — telefon", () => {
  const strona = [{ id: "p1", title: "Notatki", deletedAt: "2026-11-09T10:00:00Z" }];
  const ksiazka = [{ id: "w1", title: "Clean Architecture", pageTitle: "Książki", templateKey: "books", deletedAt: "2026-11-18T10:00:00Z" }];
  const telefon = (nazwa: string) => within(screen.getByRole("group", { name: nazwa }));

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-19T12:00:00Z"));
    for (const f of [restorePage, restoreRow, deletePageForever, deleteRowForever, emptyTrash]) f.mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.useRealTimers());

  it("podpis kosza, rzeczownik modułu, „wczoraj” i data bez zera", () => {
    render(<TrashList pages={strona} rows={ksiazka} />);
    expect(screen.getByText("Elementy z kosza usuwamy na stałe po 30 dniach.")).toBeInTheDocument();
    expect(telefon("Książka: Clean Architecture").getByText("Książki · usunięto wczoraj · zostało 29 dni")).toBeInTheDocument();
    expect(telefon("Strona: Notatki").getByText("Strony · usunięto 9.11 · zostało 20 dni")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Wstecz" })).toHaveAttribute("href", "/wiecej");
  });

  it("odmiana: został 1 dzień, zostały 2 i 22 dni, zostało 5 dni; rzeczowniki modułów", () => {
    render(
      <TrashList
        pages={[]}
        rows={[
          { id: "a", title: "A", pageTitle: "Budżet", templateKey: null, deletedAt: "2026-10-21T10:00:00Z" },
          { id: "b", title: "B", pageTitle: "Budżet", templateKey: null, deletedAt: "2026-10-22T10:00:00Z" },
          { id: "c", title: "C", pageTitle: "Budżet", templateKey: null, deletedAt: "2026-10-25T10:00:00Z" },
          { id: "d", title: "Netflix", pageTitle: "Subskrypcje", templateKey: "subscriptions", deletedAt: "2026-11-11T10:00:00Z" },
          { id: "e", title: "Kwiaciarnia Ola", pageTitle: "Strony WWW", templateKey: "websites", deletedAt: "2026-11-11T10:00:00Z" },
        ]}
      />,
    );
    expect(telefon("Wiersz: A").getByText("Budżet · usunięto 21.10 · został 1 dzień")).toBeInTheDocument();
    expect(telefon("Wiersz: B").getByText("Budżet · usunięto 22.10 · zostały 2 dni")).toBeInTheDocument();
    expect(telefon("Wiersz: C").getByText("Budżet · usunięto 25.10 · zostało 5 dni")).toBeInTheDocument();
    expect(telefon("Subskrypcja: Netflix").getByText("Subskrypcje · usunięto 11.11 · zostały 22 dni")).toBeInTheDocument();
    expect(telefon("Strona: Kwiaciarnia Ola")).toBeTruthy();
    // web: ta sama zgoda liczebnika
    expect(screen.getByText("wiersz w Budżet · usunięty 21.10 · został 1 dzień")).toBeInTheDocument();
  });

  it("„Przywróć” woła tę samą akcję co web", async () => {
    const user = userEvent.setup();
    render(<TrashList pages={strona} rows={ksiazka} />);
    await user.click(telefon("Książka: Clean Architecture").getByRole("button", { name: "Przywróć" }));
    expect(restoreRow).toHaveBeenCalledWith("w1");
    await user.click(telefon("Strona: Notatki").getByRole("button", { name: "Przywróć" }));
    expect(restorePage).toHaveBeenCalledWith("p1", true);
  });

  it("„Opróżnij” woła jedną akcję dopiero po potwierdzeniu", async () => {
    const user = userEvent.setup();
    render(<TrashList pages={strona} rows={ksiazka} />);
    await user.click(screen.getByRole("button", { name: "Opróżnij" }));
    const okno = screen.getByRole("alertdialog");
    expect(okno).toHaveTextContent("Opróżnić kosz?");
    expect(emptyTrash).not.toHaveBeenCalled();
    await user.click(within(okno).getByRole("button", { name: "Opróżnij" }));
    expect(emptyTrash).toHaveBeenCalledTimes(1);
    expect(deletePageForever).not.toHaveBeenCalled();
    expect(deleteRowForever).not.toHaveBeenCalled();
    expect(await screen.findByText("Kosz jest pusty.")).toBeInTheDocument();
  });

  it("„Opróżnij” przy błędzie zostawia listę i pokazuje toast", async () => {
    emptyTrash.mockResolvedValue({ ok: false });
    const user = userEvent.setup();
    render(<TrashList pages={strona} rows={ksiazka} />);
    await user.click(screen.getByRole("button", { name: "Opróżnij" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Opróżnij" }));
    expect(toastError).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
    expect(screen.getByRole("group", { name: "Książka: Clean Architecture" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Strona: Notatki" })).toBeInTheDocument();
  });

  it("pusty kosz: bez „Opróżnij”", () => {
    render(<TrashList pages={[]} rows={[]} />);
    expect(screen.queryByRole("button", { name: "Opróżnij" })).toBeNull();
  });
});
