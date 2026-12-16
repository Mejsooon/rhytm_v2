import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const akcje = vi.hoisted(() => {
  const ok = () => vi.fn(async () => ({ ok: true }) as { ok: boolean; message?: string; limit?: string });
  return {
    trash: { restoreTrashItem: ok(), trashBlock: ok(), deleteTrashItem: ok(), deleteTransactionForever: ok(), emptyTrash: ok(), noteRestore: vi.fn(async () => ({ id: "w1" })), forgetRestore: vi.fn(async () => {}) },
    nawyki: { deleteHabit: ok() },
    strony: { restorePage: ok(), deletePage: ok(), deletePageForever: ok(), restoreRow: ok(), deleteRow: ok(), deleteRowForever: ok() },
    dokument: { restoreDatabase: ok(), deleteDatabaseForever: ok() },
    toast: { success: vi.fn(), error: vi.fn() },
  };
});
vi.mock("./trash-actions", () => akcje.trash);
vi.mock("@/features/habits/actions", () => akcje.nawyki);
vi.mock("@/features/pages/actions", () => akcje.strony);
vi.mock("@/features/pages/doc-actions", () => akcje.dokument);
vi.mock("@/features/food/product-actions", () => ({ deleteProduct: vi.fn(), deleteProductForever: vi.fn(), restoreProduct: vi.fn() }));
vi.mock("@/features/food/recipe-actions", () => ({ deleteRecipe: vi.fn(), deleteRecipeForever: vi.fn(), restoreRecipe: vi.fn() }));
vi.mock("@/features/learn/book-actions", () => ({ deleteBook: vi.fn(), deleteBookForever: vi.fn(), restoreBook: vi.fn() }));
vi.mock("@/features/learn/course-actions", () => ({ changeCourse: vi.fn(), deleteCourseForever: vi.fn(), restoreCourse: vi.fn() }));
vi.mock("@/features/money/actions", () => ({ deleteTransactions: vi.fn(), restoreTransactions: vi.fn() }));
vi.mock("@/features/projects/project-actions", () => ({ deleteProjectForever: vi.fn(), restoreProject: vi.fn() }));
vi.mock("@/features/projects/task-actions", () => ({ deleteTask: vi.fn(), deleteTaskForever: vi.fn(), restoreTask: vi.fn() }));
vi.mock("@/features/travel/actions", () => ({ deleteBookingForever: vi.fn(), deletePointForever: vi.fn(), deleteTripForever: vi.fn(), restoreBooking: vi.fn(), restorePoint: vi.fn(), restoreTrip: vi.fn() }));
vi.mock("sonner", () => ({ toast: akcje.toast }));
vi.mock("@/components/shell/module-header", () => ({ ModuleHeader: ({ webAction }: { webAction: React.ReactNode }) => <header>{webAction}</header> }));

import { TrashView } from "./trash-list";
import type { TrashItem } from "./trash-model";

const TERAZ = "2026-12-16T12:00:00.000Z";
const NAWYK: TrashItem = { id: "n", kind: "habit", module: "nawyki", title: "Medytacja", detail: "Nawyk · 41 wpisów", inside: 41, deletedAt: "2026-11-18T10:00:00Z" };
const BAZA: TrashItem = { id: "b", kind: "database", module: "strony", title: "Filmy", detail: "Baza danych · Strona · Dom", inside: 5, deletedAt: "2026-12-10T10:00:00Z" };
const pokaz = (items = [NAWYK, BAZA]) => render(<TrashView items={items} restored={{ count: 0, last: null }} now={TERAZ} />);
const przycisk = (name: string) => screen.getByRole("button", { name });

describe("Kosz", () => {
  const user = userEvent.setup();
  beforeEach(() => vi.clearAllMocks());

  it("przywraca od razu, a „Cofnij” usuwa znowu i wymazuje wpis z dziennika", async () => {
    pokaz();
    await user.click(przycisk("Przywróć: Medytacja"));
    expect(akcje.trash.restoreTrashItem).toHaveBeenCalledWith("n");
    expect(screen.queryByText("Medytacja")).not.toBeInTheDocument();
    expect(akcje.trash.noteRestore).toHaveBeenCalledWith("Medytacja");
    const [, opcje] = akcje.toast.success.mock.calls[0];
    await act(async () => opcje.action.onClick());
    expect(akcje.nawyki.deleteHabit).toHaveBeenCalledWith("n");
    expect(akcje.trash.forgetRestore).toHaveBeenCalledWith("w1");
  });

  it("błąd przywrócenia oddaje pozycję i pokazuje powód; limit planu otwiera okno zamiast komunikatu", async () => {
    const okno = vi.fn();
    window.addEventListener("rhytm:limit", okno);
    akcje.dokument.restoreDatabase.mockResolvedValueOnce({ ok: false, message: "Najpierw przywróć stronę." });
    pokaz();
    await user.click(przycisk("Przywróć: Filmy"));
    expect(akcje.toast.error).toHaveBeenCalledWith("Najpierw przywróć stronę.");
    expect(przycisk("Przywróć: Filmy")).toBeInTheDocument();
    expect(akcje.trash.noteRestore).not.toHaveBeenCalled();

    akcje.dokument.restoreDatabase.mockResolvedValueOnce({ ok: false, message: "limit", limit: "pages" });
    await user.click(przycisk("Przywróć: Filmy"));
    expect(okno).toHaveBeenCalledOnce();
    expect(akcje.toast.error).toHaveBeenCalledOnce();
    window.removeEventListener("rhytm:limit", okno);
  });

  it("usuwa na zawsze dopiero po potwierdzeniu", async () => {
    pokaz();
    await user.click(przycisk("Usuń na zawsze: Filmy"));
    const okno = screen.getByRole("alertdialog");
    expect(okno).toHaveTextContent("razem ze wszystkimi wierszami");
    expect(akcje.dokument.deleteDatabaseForever).not.toHaveBeenCalled();
    await user.click(within(okno).getByRole("button", { name: "Usuń na zawsze" }));
    expect(akcje.dokument.deleteDatabaseForever).toHaveBeenCalledWith("b");
    expect(screen.queryByText("Filmy")).not.toBeInTheDocument();
  });

  it("opróżnia po wpisaniu OPRÓŻNIJ, z chwilą wczytania ekranu", async () => {
    pokaz();
    await user.click(przycisk("Opróżnij kosz"));
    const okno = screen.getByRole("dialog");
    const potwierdz = within(okno).getByRole("button", { name: "Opróżnij kosz" });
    expect(potwierdz).toBeDisabled();
    await user.type(within(okno).getByRole("textbox"), "coś innego{Enter}");
    expect(within(okno).getByRole("alert")).toBeInTheDocument();
    expect(akcje.trash.emptyTrash).not.toHaveBeenCalled();
    await user.clear(within(okno).getByRole("textbox"));
    await user.type(within(okno).getByRole("textbox"), "opróżnij");
    await user.click(potwierdz);
    expect(akcje.trash.emptyTrash).toHaveBeenCalledWith(TERAZ);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("zakładka modułu i szukanie zawężają listę, „Wyczyść filtry” ją oddaje", async () => {
    pokaz();
    await user.click(screen.getByRole("tab", { name: /Strony/ }));
    expect(screen.queryByRole("button", { name: "Przywróć: Medytacja" })).not.toBeInTheDocument();
    await user.type(screen.getByRole("searchbox"), "xyz");
    await user.click(przycisk("Wyczyść filtry"));
    expect(przycisk("Przywróć: Medytacja")).toBeInTheDocument();
  });

  it("pusty Kosz nie daje się opróżnić", () => {
    pokaz([]);
    expect(przycisk("Opróżnij kosz")).toBeDisabled();
    expect(screen.getByText("Nic tu nie leży")).toBeInTheDocument();
  });
});
