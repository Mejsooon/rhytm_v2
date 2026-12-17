import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ConfirmDialog } from "./confirm-dialog";

describe("ConfirmDialog", () => {
  it("has the alertdialog role, named by its title and description", () => {
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="Usunąć blok?"
        description="Opis"
        confirmLabel="Usuń"
        onConfirm={() => {}}
      />,
    );
    expect(
      screen.getByRole("alertdialog", { name: "Usunąć blok?" }),
    ).toHaveAccessibleDescription("Opis");
  });

  it("confirming calls onConfirm, \"Anuluj\" closes the dialog", async () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Usunąć?"
        confirmLabel="Usuń"
        onConfirm={onConfirm}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Usuń" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("pending blocks both buttons and Esc", async () => {
    const onOpenChange = vi.fn();
    render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Usunąć?"
        confirmLabel="Usuń"
        onConfirm={() => {}}
        pending
      />,
    );
    expect(screen.getByRole("button", { name: "Usuń" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Anuluj" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("the dialog is a card with a 12 px radius", () => {
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="Usunąć?"
        confirmLabel="Usuń"
        onConfirm={() => {}}
      />,
    );
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveClass(
      "rounded-xl",
    );
  });
});
