import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { changeOccurrence } = vi.hoisted(() => ({ changeOccurrence: vi.fn() }));
vi.mock("./actions", () => ({ changeOccurrence }));

import { DeleteBlockDialog } from "./delete-block-dialog";
import type { Occurrence } from "./occurrences";

function occurrence(extra: Partial<Occurrence> = {}): Occurrence {
  return {
    key: "b1:2026-11-17",
    blockId: "b1",
    date: "2026-11-17",
    startMin: 600,
    durationMin: 150,
    title: "rhytm — kod",
    categoryId: null,
    note: null,
    remind: true,
    recurring: false,
    recurrence: null,
    modified: false,
    ...extra,
  };
}

function renderUi(o: Occurrence) {
  const onDeleted = vi.fn();
  const onCancel = vi.fn();
  render(
    <DeleteBlockDialog
      occurrence={o}
      clock="24"
      onDeleted={onDeleted}
      onCancel={onCancel}
    />,
  );
  return { onDeleted, onCancel };
}

beforeEach(() => vi.clearAllMocks());

describe("DeleteBlockDialog", () => {
  it("a one-off block: \"Usunąć blok?\" and the delete after \"Usuń\"", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const { onDeleted } = renderUi(occurrence());
    expect(
      screen.getByRole("alertdialog", { name: "Usunąć blok?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Trafi do Kosza na 30 dni, razem z zadaniami."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Usuń" }));
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-17",
      scope: "all",
      delete: true,
    });
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
  });

  it("the description has the name, day and times as in the mockup, without the ✕ button", () => {
    renderUi(
      occurrence({ title: "Bieg 10 km", startMin: 960, durationMin: 60 }),
    );
    const dialog = screen.getByRole("alertdialog", { name: "Usunąć blok?" });
    expect(dialog).toHaveAccessibleDescription(
      "„Bieg 10 km” · wt 17.11 · 16:00–17:00",
    );
    expect(
      screen.queryByRole("button", { name: "Zamknij" }),
    ).not.toBeInTheDocument();
  });

  it("looks like .dlg from coss.css: a 16 px radius, the pop shadow, a gray footer", () => {
    renderUi(occurrence());
    const dialog = screen.getByRole("alertdialog", { name: "Usunąć blok?" });
    expect(dialog).toHaveClass("rounded-xl", "border-border", "shadow-pop");
    expect(screen.getByRole("button", { name: "Usuń" }).parentElement).toHaveClass("bg-black/[.025]", "border-t");
    expect(screen.getByRole("button", { name: "Usuń" })).toHaveClass("h-8", "bg-destructive-strong");
    expect(screen.getByRole("heading", { name: "Usunąć blok?" }).parentElement).toHaveClass("pb-5");
    expect(screen.getByRole("button", { name: "Usuń" }).querySelector("svg")).toHaveClass("size-4");
  });

  it("while deleting the buttons are disabled and Esc does not close", async () => {
    let finish: (v: { ok: true }) => void = () => {};
    changeOccurrence.mockReturnValue(new Promise((r) => (finish = r)));
    const { onCancel, onDeleted } = renderUi(occurrence());
    await userEvent.click(screen.getByRole("button", { name: "Usuń" }));
    expect(screen.getByRole("button", { name: "Usuń" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Anuluj" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(onCancel).not.toHaveBeenCalled();
    finish({ ok: true });
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
  });

  it("a delete error stays in the dialog", async () => {
    changeOccurrence.mockResolvedValue({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
    const { onDeleted } = renderUi(occurrence());
    await userEvent.click(screen.getByRole("button", { name: "Usuń" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nie udało się zapisać. Spróbuj ponownie.",
    );
    expect(onDeleted).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Usuń" })).toBeEnabled();
  });

  it("Cancel deletes nothing", async () => {
    const { onCancel } = renderUi(occurrence());
    expect(screen.getByRole("button", { name: "Anuluj" })).toHaveClass("border-transparent", "bg-transparent", "hover:bg-accent");
    expect(screen.getByRole("button", { name: "Anuluj" }).className).not.toMatch(/(^|\s)border-input/);
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(onCancel).toHaveBeenCalled();
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("a recurring block: asks about the scope and deletes with the original date of the occurrence", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi(
      occurrence({
        key: "b1:2026-11-10",
        date: "2026-11-12",
        recurring: true,
        recurrence: { freq: "weekly" },
      }),
    );
    expect(
      screen.getByRole("dialog", { name: "Usunąć blok cykliczny?" }),
    ).toHaveAccessibleDescription("„rhytm — kod” powtarza się co tydzień.");
    await userEvent.click(screen.getByLabelText(/To i następne/));
    await userEvent.click(screen.getByRole("button", { name: "Usuń" }));
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-10",
      scope: "following",
      delete: true,
    });
  });

  it("an action error stays in the dialog", async () => {
    changeOccurrence.mockResolvedValue({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
    const { onDeleted } = renderUi(occurrence());
    await userEvent.click(screen.getByRole("button", { name: "Usuń" }));
    expect(
      await screen.findByText("Nie udało się zapisać. Spróbuj ponownie."),
    ).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("with onSchedule \"Usuń\" does not call the action, only passes the scope to the parent and closes the dialog", async () => {
    const onDeleted = vi.fn();
    const onSchedule = vi.fn();
    render(
      <DeleteBlockDialog occurrence={occurrence()} clock="24" onDeleted={onDeleted} onCancel={vi.fn()} onSchedule={onSchedule} />,
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Przez 5 sekund możesz cofnąć.");
    await userEvent.click(screen.getByRole("button", { name: "Usuń" }));
    expect(onSchedule).toHaveBeenCalledWith("all");
    expect(onDeleted).toHaveBeenCalled();
    expect(changeOccurrence).not.toHaveBeenCalled();
  });
});
