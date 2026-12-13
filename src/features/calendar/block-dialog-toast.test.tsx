// Prawdziwy sonner (bez mocka): stare „Cofnij” po edycji znika, gdy ten sam blok zmieniamy znowu bez cofania
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { changeOccurrence } = vi.hoisted(() => ({ changeOccurrence: vi.fn() }));
vi.mock("./actions", () => ({ changeOccurrence, createBlock: vi.fn() }));
vi.mock("@/features/categories/actions", () => ({ createCategory: vi.fn() }));
vi.mock("./insight-actions", () => ({ loadBlockInsight: async () => ({ ok: false }) }));

import { Toaster } from "@/components/ui/sonner";
import { BlockDialog, type BlockDialogInitial } from "./block-dialog";

const CYKLICZNY: BlockDialogInitial = {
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

function Okno({ klucz }: { klucz: string }) {
  return (
    <BlockDialog
      key={klucz}
      mode="edit"
      initial={CYKLICZNY}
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

async function zmienGodzineIZapisz(zakres: RegExp) {
  await userEvent.click(screen.getByRole("button", { name: "Od" }));
  await userEvent.click(screen.getByRole("button", { name: "11" }));
  await userEvent.click(screen.getByRole("button", { name: ":00" }));
  await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
  await userEvent.click(screen.getByLabelText(zakres));
  await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
}

describe("BlockDialog + Toaster", () => {
  it("„Tylko to” daje „Cofnij”; kolejna edycja „Wszystkie” tego bloku zabiera stare „Cofnij”", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const { rerender } = render(
      <>
        <Toaster />
        <Okno klucz="1" />
      </>,
    );
    await zmienGodzineIZapisz(/Tylko to wystąpienie/);
    const pierwszy = await screen.findByText("Zapisano „rhytm — kod” · tylko wt. 17 lis");
    const toast1 = pierwszy.closest("[data-sonner-toast]") as HTMLElement;
    expect(within(toast1).getByRole("button", { name: "Cofnij" })).toBeInTheDocument();

    // Druga edycja tego samego bloku (nowe okno), zakres „Wszystkie”: bez cofania
    rerender(
      <>
        <Toaster />
        <Okno klucz="2" />
      </>,
    );
    await zmienGodzineIZapisz(/Wszystkie wystąpienia/);
    await screen.findByText("Zapisano „rhytm — kod” · wszystkie wystąpienia");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Cofnij" })).not.toBeInTheDocument(),
    );
  });
});
