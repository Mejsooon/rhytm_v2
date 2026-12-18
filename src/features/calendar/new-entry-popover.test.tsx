import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { NewEntryPopover } from "./new-entry-popover";

function renderUi(startMin = 600, clock: "24" | "12" = "24") {
  const anchor = document.createElement("div");
  document.body.appendChild(anchor);
  const onBlock = vi.fn();
  const onClose = vi.fn();
  render(
    <NewEntryPopover
      anchor={anchor}
      date="2026-11-17"
      startMin={startMin}
      clock={clock}
      onBlock={onBlock}
      onClose={onClose}
    />,
  );
  return { onBlock, onClose };
}

describe("NewEntryPopover", () => {
  it("the look from CToday: .pop with 4 px padding, 44 px items with a 28 px icon tile", () => {
    renderUi();
    expect(screen.getByRole("dialog", { name: "Nowy wpis" })).toHaveClass("w-[270px]", "p-1", "rounded-lg", "shadow-lg");
    const block = screen.getByRole("button", { name: /Blok/ });
    expect(block).toHaveClass("min-h-11", "rounded-sm");
    expect(block).toHaveAttribute("data-slot", "button");
    expect(block.firstElementChild).toHaveClass("size-7", "rounded-[8px]", "bg-success-soft", "text-success");
    expect(screen.getByRole("link", { name: /Bieg/ }).firstElementChild).toHaveClass("bg-warning/10", "text-warning-foreground");
  });

  it("shows the day and time of the slot", () => {
    renderUi();
    expect(
      screen.getByRole("dialog", { name: "Nowy wpis" }),
    ).toBeInTheDocument();
    expect(screen.getByText("wt 17.11 · 10:00")).toBeInTheDocument();
  });

  it("in the 12 h mode shows the time with AM/PM", () => {
    renderUi(14 * 60 + 30, "12");
    expect(screen.getByText("wt 17.11 · 2:30 PM")).toBeInTheDocument();
  });

  it("\"Blok\" calls onBlock", async () => {
    const { onBlock } = renderUi();
    await userEvent.click(screen.getByRole("button", { name: /Blok/ }));
    expect(onBlock).toHaveBeenCalled();
  });

  it("\"Bieg\" and \"Siłownia\" are links to Sport with the date and time", () => {
    renderUi(14 * 60 + 30, "12");
    expect(screen.getByRole("link", { name: /Bieg/ })).toHaveAttribute(
      "href",
      "/sport?nowy=bieg&data=2026-11-17&godzina=14:30",
    );
    expect(screen.getByRole("link", { name: /Siłownia/ })).toHaveAttribute(
      "href",
      "/sport?nowy=silownia&data=2026-11-17&godzina=14:30",
    );
  });

  it("✕ and Esc call onClose", async () => {
    const { onClose } = renderUi();
    await userEvent.click(screen.getByRole("button", { name: "Zamknij" }));
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});
