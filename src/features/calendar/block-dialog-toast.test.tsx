// The real sonner, not a mock: the old Undo must disappear when the same block is changed again without Undo
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { changeOccurrence } = vi.hoisted(() => ({ changeOccurrence: vi.fn() }));
vi.mock("./actions", () => ({ changeOccurrence, createBlock: vi.fn() }));
vi.mock("@/features/categories/actions", () => ({ createCategory: vi.fn() }));
vi.mock("./insight-actions", () => ({ loadBlockInsight: async () => ({ ok: false }) }));

import { Toaster } from "@/components/ui/sonner";
import { BlockDialog, type BlockDialogInitial } from "./block-dialog";

const RECURRING: BlockDialogInitial = {
  title: "rhytm — kod",
  categoryId: null,
  date: "2026-11-17",
  startMin: 600,
  durationMin: 150,
  recurrence: { freq: "weekly" },
  note: "",
  remind: true,
  blockId: "b1",
  occurrenceDate: "2026-11-17",
};

function Dialog({ key }: { key: string }) {
  return (
    <BlockDialog
      key={key}
      mode="edit"
      initial={RECURRING}
      categories={[]}
      projects={[]}
      clock="24"
      weekStart="mon"
      today="2026-11-17"
      onSaved={() => {}}
      onCancel={() => {}}
    />
  );
}

async function changeTimeAndSave(scopeName: RegExp) {
  await userEvent.click(screen.getByRole("button", { name: "Od" }));
  await userEvent.click(screen.getByRole("button", { name: "11" }));
  await userEvent.click(screen.getByRole("button", { name: ":00" }));
  await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
  await userEvent.click(screen.getByLabelText(scopeName));
  await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
}

describe("BlockDialog + Toaster", () => {
  it("\"only this\" offers Undo; the next \"all\" edit of the same block takes the old Undo away", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const { rerender } = render(
      <>
        <Toaster />
        <Dialog key="1" />
      </>,
    );
    await changeTimeAndSave(/Tylko to wystąpienie/);
    const firstToast = await screen.findByText("Zapisano „rhytm — kod” · tylko wt. 17 lis");
    const toast1 = firstToast.closest("[data-sonner-toast]") as HTMLElement;
    expect(within(toast1).getByRole("button", { name: "Cofnij" })).toBeInTheDocument();

    // A second edit of the same block (a new dialog) with the "all" scope, which has no Undo
    rerender(
      <>
        <Toaster />
        <Dialog key="2" />
      </>,
    );
    await changeTimeAndSave(/Wszystkie wystąpienia/);
    await screen.findByText("Zapisano „rhytm — kod” · wszystkie wystąpienia");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Cofnij" })).not.toBeInTheDocument(),
    );
  });
});
