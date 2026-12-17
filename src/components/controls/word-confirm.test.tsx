import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { WordConfirm } from "./word-confirm";

function setup(onConfirm = vi.fn()) {
  render(
    <WordConfirm
      word="RESETUJ"
      label="Wpisz RESETUJ, żeby potwierdzić"
      confirmLabel="Zresetuj sejf"
      destructive
      onConfirm={onConfirm}
    />,
  );
  return onConfirm;
}

describe("WordConfirm", () => {
  it("the button has aria-disabled and does nothing while the word is incomplete", async () => {
    const onConfirm = setup();
    await userEvent.type(screen.getByRole("textbox"), "RESE");
    const btn = screen.getByRole("button", { name: "Zresetuj sejf" });
    expect(btn).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(btn);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("a click calls onConfirm once after the right word", async () => {
    const onConfirm = setup();
    await userEvent.type(screen.getByRole("textbox"), "resetuj");
    const btn = screen.getByRole("button", { name: "Zresetuj sejf" });
    expect(btn).toHaveAttribute("aria-disabled", "false");
    await userEvent.click(btn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("hideButton: no built-in button, the typed word goes to onValueChange", async () => {
    const onValueChange = vi.fn();
    render(
      <WordConfirm
        word="RESETUJ"
        label="Wpisz RESETUJ, żeby potwierdzić"
        confirmLabel="Zresetuj sejf"
        onConfirm={vi.fn()}
        hideButton
        value=""
        onValueChange={onValueChange}
      />,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox"), "R");
    expect(onValueChange).toHaveBeenCalledWith("R");
  });
});
