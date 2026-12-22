import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";

import { ConfirmDialog } from "@/components/controls";
import { HeadingPanel } from "@/components/page-heading";
import { AddButton } from "@/features/today/today-add";
import { Dialog, DialogContent, DialogTitle } from "./dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

function Screen({ confirm }: { confirm: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Otwórz</button>
      {confirm ? (
        <ConfirmDialog open={open} onOpenChange={setOpen} title="Usunąć?" confirmLabel="Usuń" onConfirm={() => {}} />
      ) : (
        open && (
          <Dialog open onOpenChange={setOpen}>
            <DialogContent aria-describedby={undefined}>
              <DialogTitle>Nowy blok</DialogTitle>
            </DialogContent>
          </Dialog>
        )
      )}
    </>
  );
}

it.each([false, true])("closing a dialog without its own trigger returns focus to the button (confirmation: %s)", async (confirm) => {
  const user = userEvent.setup();
  render(<Screen confirm={confirm} />);
  const button = screen.getByRole("button", { name: "Otwórz" });
  await user.click(button);
  expect(button).not.toHaveFocus();
  await user.keyboard("{Escape}");
  await expect.poll(() => document.activeElement).toBe(button);
});

it("a dialog opened from the add menu returns focus to the button of the menu", async () => {
  const user = userEvent.setup();
  function Today() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <AddButton onBlock={() => {}} onWindow={() => setOpen(true)} onHabit={() => {}} onGym={() => {}} />
        {open && (
          <Dialog open onOpenChange={setOpen}>
            <DialogContent aria-describedby={undefined}>
              <DialogTitle>Dodaj</DialogTitle>
            </DialogContent>
          </Dialog>
        )}
      </>
    );
  }
  render(<Today />);
  const button = screen.getByRole("button", { name: "Więcej sposobów dodawania" });
  await user.click(button);
  await user.click(screen.getByRole("button", { name: "Zapisz bieg" }));
  expect(screen.getByRole("dialog", { name: "Dodaj" })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  await expect.poll(() => document.activeElement).toBe(button);
});

it("one Escape closes a heading panel that starts with a tooltip", async () => {
  const user = userEvent.setup();
  render(
    <TooltipProvider>
      <HeadingPanel label="Kondycja" title="Kondycja">
        <Tooltip>
          <TooltipTrigger>Na czas</TooltipTrigger>
          <TooltipContent>Opis</TooltipContent>
        </Tooltip>
      </HeadingPanel>
    </TooltipProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Kondycja" }));
  expect(screen.getByRole("dialog", { name: "Kondycja" })).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
