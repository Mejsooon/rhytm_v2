import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Switch } from "./switch";

describe("Switch", () => {
  it("a click and Space toggle it; aria-checked reflects the state", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <Switch checked={false} onChange={onChange} ariaLabel="Powiadomienia" />,
    );
    const sw = screen.getByRole("switch", { name: "Powiadomienia" });
    expect(sw).toHaveAttribute("aria-checked", "false");
    await userEvent.click(sw);
    expect(onChange).toHaveBeenLastCalledWith(true);
    sw.focus();
    await userEvent.keyboard(" ");
    expect(onChange).toHaveBeenCalledTimes(2);
    rerender(<Switch checked onChange={onChange} ariaLabel="Powiadomienia" />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  });

  it("checked: green track (brand) with a white knob, unchecked track 3:1, size h-5 w-9", () => {
    const { rerender } = render(
      <Switch checked onChange={() => {}} ariaLabel="X" />,
    );
    const sw = screen.getByRole("switch");
    expect(sw).toHaveClass("bg-brand", "h-5", "w-9");
    expect(sw.firstElementChild).toHaveClass("bg-white");
    rerender(<Switch checked={false} onChange={() => {}} ariaLabel="X" />);
    expect(screen.getByRole("switch")).not.toHaveClass("bg-brand");
    expect(screen.getByRole("switch")).toHaveClass("bg-field-border");
    expect(screen.getByRole("switch").firstElementChild).toHaveClass("bg-white");
    rerender(<Switch checked disabled onChange={() => {}} ariaLabel="X" />);
    expect(screen.getByRole("switch")).toHaveClass("opacity-[.64]");
  });

  it("disabled does not call onChange", async () => {
    const onChange = vi.fn();
    render(
      <Switch checked={false} disabled onChange={onChange} ariaLabel="X" />,
    );
    await userEvent.click(screen.getByRole("switch"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
