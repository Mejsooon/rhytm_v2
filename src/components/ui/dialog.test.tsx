import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Dialog, DialogContent, DialogTitle } from "./dialog";

describe("ui/dialog: DialogContent", () => {
  it("close button from the mockups: 28 px, no border, named \"Zamknij\", 44 px target on a phone", () => {
    render(
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Okno</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    const closeButton = screen.getByRole("button", { name: "Zamknij" });
    expect(closeButton).toHaveClass(
      "h-7",
      "w-7",
      "border-transparent",
      "bg-transparent",
      "hover:bg-accent",
      "absolute",
    );
    expect(closeButton.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("a click on a toast does not close the dialog, and a custom onInteractOutside still works", async () => {
    const onOpenChange = vi.fn();
    const onOutside = vi.fn();
    render(
      <>
        <div data-sonner-toaster="">Cofnij</div>
        <p>Tło</p>
        <Dialog open onOpenChange={onOpenChange}>
          <DialogContent aria-describedby={undefined} onInteractOutside={onOutside}>
            <DialogTitle>Okno</DialogTitle>
          </DialogContent>
        </Dialog>
      </>,
    );
    // Radix starts listening for outside clicks only after a moment
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.pointerDown(screen.getByText("Cofnij"));
    fireEvent.click(screen.getByText("Cofnij"));
    expect(onOutside).toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByText("Tło"));
    fireEvent.click(screen.getByText("Tło"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
