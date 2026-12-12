import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Dialog, DialogContent, DialogTitle } from "./dialog";

describe("ui/dialog — DialogContent", () => {
  it("✕ jak .btng.ic.sm z makiet: 28 px bez ramki, nazwa „Zamknij”, na telefonie cel 44 px", () => {
    render(
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Okno</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    const zamknij = screen.getByRole("button", { name: "Zamknij" });
    expect(zamknij).toHaveClass(
      "h-7",
      "w-7",
      "border-transparent",
      "bg-transparent",
      "hover:bg-accent",
      "absolute",
    );
    expect(zamknij.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("klik w toast nie zamyka okna, a własny onInteractOutside dalej działa", async () => {
    const onOpenChange = vi.fn();
    const naZewnatrz = vi.fn();
    render(
      <>
        <div data-sonner-toaster="">Cofnij</div>
        <p>Tło</p>
        <Dialog open onOpenChange={onOpenChange}>
          <DialogContent aria-describedby={undefined} onInteractOutside={naZewnatrz}>
            <DialogTitle>Okno</DialogTitle>
          </DialogContent>
        </Dialog>
      </>,
    );
    // Radix zaczyna słuchać kliknięć poza oknem dopiero po chwili
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.pointerDown(screen.getByText("Cofnij"));
    fireEvent.click(screen.getByText("Cofnij"));
    expect(naZewnatrz).toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByText("Tło"));
    fireEvent.click(screen.getByText("Tło"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
