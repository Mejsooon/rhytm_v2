import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Stepper } from "./stepper";

function setup(over: Partial<Parameters<typeof Stepper>[0]> = {}) {
  const onDec = vi.fn();
  const onInc = vi.fn();
  render(
    <Stepper
      value="25 km"
      onDec={onDec}
      onInc={onInc}
      ariaLabel="Cel tygodniowy"
      {...over}
    />,
  );
  return { onDec, onInc };
}

describe("Stepper", () => {
  it("shows the value", () => {
    setup();
    expect(screen.getByText("25 km")).toBeInTheDocument();
  });

  it("clicking + calls onInc, clicking − calls onDec", async () => {
    const { onDec, onInc } = setup();
    await userEvent.click(
      screen.getByRole("button", { name: "Zwiększ Cel tygodniowy" }),
    );
    expect(onInc).toHaveBeenCalledTimes(1);
    await userEvent.click(
      screen.getByRole("button", { name: "Zmniejsz Cel tygodniowy" }),
    );
    expect(onDec).toHaveBeenCalledTimes(1);
  });

  it("decDisabled and incDisabled disable the buttons", async () => {
    const { onDec } = setup({ decDisabled: true, incDisabled: true });
    const minus = screen.getByRole("button", {
      name: "Zmniejsz Cel tygodniowy",
    });
    expect(minus).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Zwiększ Cel tygodniowy" }),
    ).toBeDisabled();
    await userEvent.click(minus);
    expect(onDec).not.toHaveBeenCalled();
  });

  it("wide: one full-width frame, the value without font-mono", () => {
    setup({ wide: true });
    const group = screen.getByRole("group", { name: "Cel tygodniowy" });
    expect(group).toHaveClass("h-8", "w-full", "border", "overflow-hidden");
    const value = screen.getByText("25 km");
    expect(value).toHaveClass("tabular-nums", "flex-1", "justify-center");
    expect(value).not.toHaveClass("font-mono");
    expect(
      screen.getByRole("button", { name: "Zmniejsz Cel tygodniowy" }),
    ).toHaveClass("border-r");
    expect(
      screen.getByRole("button", { name: "Zwiększ Cel tygodniowy" }),
    ).toHaveClass("border-l");
  });

  it("the default variant is unchanged", () => {
    setup();
    expect(screen.getByRole("group", { name: "Cel tygodniowy" }).className).toBe(
      "flex items-center gap-1.5",
    );
    expect(screen.getByText("25 km").className).toBe(
      "inline-flex h-7 min-w-16 items-center justify-center rounded-md border border-field-border bg-white px-3 font-mono text-sm text-foreground shadow-xs",
    );
  });
});
