import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => {
  const ok = () => vi.fn(async () => ({ ok: true }) as { ok: boolean; message?: string; limit?: string });
  return {
    trash: { restoreTrashItem: ok(), trashBlock: ok(), deleteTrashItem: ok(), deleteTransactionForever: ok(), emptyTrash: ok(), noteRestore: vi.fn(async () => ({ id: "w1" })), forgetRestore: vi.fn(async () => {}) },
    habits: { deleteHabit: ok() },
    pages: { restorePage: ok(), deletePage: ok(), deletePageForever: ok(), restoreRow: ok(), deleteRow: ok(), deleteRowForever: ok() },
    doc: { restoreDatabase: ok(), deleteDatabaseForever: ok() },
    toast: { success: vi.fn(), error: vi.fn() },
  };
});
vi.mock("./trash-actions", () => actions.trash);
vi.mock("@/features/habits/actions", () => actions.habits);
vi.mock("@/features/pages/actions", () => actions.pages);
vi.mock("@/features/pages/doc-actions", () => actions.doc);
vi.mock("@/features/food/product-actions", () => ({ deleteProduct: vi.fn(), deleteProductForever: vi.fn(), restoreProduct: vi.fn() }));
vi.mock("@/features/food/recipe-actions", () => ({ deleteRecipe: vi.fn(), deleteRecipeForever: vi.fn(), restoreRecipe: vi.fn() }));
vi.mock("@/features/learn/book-actions", () => ({ deleteBook: vi.fn(), deleteBookForever: vi.fn(), restoreBook: vi.fn() }));
vi.mock("@/features/learn/course-actions", () => ({ changeCourse: vi.fn(), deleteCourseForever: vi.fn(), restoreCourse: vi.fn() }));
vi.mock("@/features/money/actions", () => ({ deleteTransactions: vi.fn(), restoreTransactions: vi.fn() }));
vi.mock("@/features/projects/project-actions", () => ({ deleteProjectForever: vi.fn(), restoreProject: vi.fn() }));
vi.mock("@/features/projects/task-actions", () => ({ deleteTask: vi.fn(), deleteTaskForever: vi.fn(), restoreTask: vi.fn() }));
vi.mock("@/features/travel/actions", () => ({ deleteBookingForever: vi.fn(), deletePointForever: vi.fn(), deleteTripForever: vi.fn(), restoreBooking: vi.fn(), restorePoint: vi.fn(), restoreTrip: vi.fn() }));
vi.mock("sonner", () => ({ toast: actions.toast }));
vi.mock("@/components/shell/module-header", () => ({ ModuleHeader: ({ webAction }: { webAction: React.ReactNode }) => <header>{webAction}</header> }));

import { TrashView } from "./trash-list";
import type { TrashItem } from "./trash-model";

const NOW = "2026-12-16T12:00:00.000Z";
const HABIT: TrashItem = { id: "n", kind: "habit", module: "nawyki", title: "Medytacja", detail: "Nawyk · 41 wpisów", inside: 41, deletedAt: "2026-11-18T10:00:00Z" };
const DATABASE: TrashItem = { id: "b", kind: "database", module: "strony", title: "Filmy", detail: "Baza danych · Strona · Dom", inside: 5, deletedAt: "2026-12-10T10:00:00Z" };
const show = (items = [HABIT, DATABASE]) => render(<TrashView items={items} restored={{ count: 0, last: null }} now={NOW} />);
const buttonClass = (name: string) => screen.getByRole("button", { name });

describe("trash", () => {
  const user = userEvent.setup();
  beforeEach(() => vi.clearAllMocks());

  it("restores at once, and \"Cofnij\" deletes again and erases the log entry", async () => {
    show();
    await user.click(buttonClass("Przywróć: Medytacja"));
    expect(actions.trash.restoreTrashItem).toHaveBeenCalledWith("n");
    expect(screen.queryByText("Medytacja")).not.toBeInTheDocument();
    expect(actions.trash.noteRestore).toHaveBeenCalledWith("Medytacja");
    const [, options] = actions.toast.success.mock.calls[0];
    await act(async () => options.action.onClick());
    expect(actions.habits.deleteHabit).toHaveBeenCalledWith("n");
    expect(actions.trash.forgetRestore).toHaveBeenCalledWith("w1");
  });

  it("a restore error returns the item and shows the reason; a plan limit opens the dialog instead of a message", async () => {
    const dialogOpen = vi.fn();
    window.addEventListener("rhytm:limit", dialogOpen);
    actions.doc.restoreDatabase.mockResolvedValueOnce({ ok: false, message: "Najpierw przywróć stronę." });
    show();
    await user.click(buttonClass("Przywróć: Filmy"));
    expect(actions.toast.error).toHaveBeenCalledWith("Najpierw przywróć stronę.");
    expect(buttonClass("Przywróć: Filmy")).toBeInTheDocument();
    expect(actions.trash.noteRestore).not.toHaveBeenCalled();

    actions.doc.restoreDatabase.mockResolvedValueOnce({ ok: false, message: "limit", limit: "pages" });
    await user.click(buttonClass("Przywróć: Filmy"));
    expect(dialogOpen).toHaveBeenCalledOnce();
    expect(actions.toast.error).toHaveBeenCalledOnce();
    window.removeEventListener("rhytm:limit", dialogOpen);
  });

  it("deletes forever only after confirmation", async () => {
    show();
    await user.click(buttonClass("Usuń na zawsze: Filmy"));
    const dialogOpen = screen.getByRole("alertdialog");
    expect(dialogOpen).toHaveTextContent("razem ze wszystkimi wierszami");
    expect(actions.doc.deleteDatabaseForever).not.toHaveBeenCalled();
    await user.click(within(dialogOpen).getByRole("button", { name: "Usuń na zawsze" }));
    expect(actions.doc.deleteDatabaseForever).toHaveBeenCalledWith("b");
    expect(screen.queryByText("Filmy")).not.toBeInTheDocument();
  });

  it("empties after typing \"OPRÓŻNIJ\", with the moment the screen loaded", async () => {
    show();
    await user.click(buttonClass("Opróżnij kosz"));
    const dialogOpen = screen.getByRole("dialog");
    const confirm = within(dialogOpen).getByRole("button", { name: "Opróżnij kosz" });
    expect(confirm).toBeDisabled();
    await user.type(within(dialogOpen).getByRole("textbox"), "coś innego{Enter}");
    expect(within(dialogOpen).getByRole("alert")).toBeInTheDocument();
    expect(actions.trash.emptyTrash).not.toHaveBeenCalled();
    await user.clear(within(dialogOpen).getByRole("textbox"));
    await user.type(within(dialogOpen).getByRole("textbox"), "opróżnij");
    await user.click(confirm);
    expect(actions.trash.emptyTrash).toHaveBeenCalledWith(NOW);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("the module tab and the search narrow the list, \"Wyczyść filtry\" gives it back", async () => {
    show();
    await user.click(screen.getByRole("tab", { name: /Strony/ }));
    expect(screen.queryByRole("button", { name: "Przywróć: Medytacja" })).not.toBeInTheDocument();
    await user.type(screen.getByRole("searchbox"), "xyz");
    await user.click(buttonClass("Wyczyść filtry"));
    expect(buttonClass("Przywróć: Medytacja")).toBeInTheDocument();
  });

  it("an empty trash cannot be emptied", () => {
    show([]);
    expect(buttonClass("Opróżnij kosz")).toBeDisabled();
    expect(screen.getByText("Nic tu nie leży")).toBeInTheDocument();
  });
});
