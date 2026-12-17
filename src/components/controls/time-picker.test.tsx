import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TimePicker } from "./time-picker";

function setup() {
  const onChange = vi.fn();
  render(
    <TimePicker
      value="12:00"
      onChange={onChange}
      ariaLabel="Godzina przypomnienia"
    />,
  );
  return onChange;
}

describe("TimePicker", () => {
  it("clicking an hour changes the hour and keeps the popover open", async () => {
    const u = userEvent.setup();
    const onChange = setup();
    await u.click(
      screen.getByRole("button", { name: "Godzina przypomnienia" }),
    );
    await u.click(screen.getByRole("button", { name: "09" }));
    expect(onChange).toHaveBeenCalledWith("09:00");
    expect(screen.getByText("Minuty")).toBeInTheDocument();
  });

  it("clicking minutes changes the minutes and closes", async () => {
    const u = userEvent.setup();
    const onChange = setup();
    await u.click(
      screen.getByRole("button", { name: "Godzina przypomnienia" }),
    );
    await u.click(screen.getByRole("button", { name: ":35" }));
    expect(onChange).toHaveBeenCalledWith("12:35");
    expect(screen.queryByText("Minuty")).not.toBeInTheDocument();
  });

  it("\"Gotowe\" closes without changes", async () => {
    const u = userEvent.setup();
    const onChange = setup();
    await u.click(
      screen.getByRole("button", { name: "Godzina przypomnienia" }),
    );
    await u.click(screen.getByRole("button", { name: "Gotowe" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByText("Minuty")).not.toBeInTheDocument();
  });

  it("12 h mode: a 1–12 grid and AM/PM, picking 2 + PM + :30 gives 14:30", async () => {
    const u = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <TimePicker
        value="09:00"
        onChange={onChange}
        ariaLabel="Od"
        clock="12"
      />,
    );
    const button = screen.getByRole("button", { name: "Od" });
    expect(button).toHaveTextContent("9:00 AM");
    await u.click(button);
    expect(
      screen.queryByRole("button", { name: "13" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "00" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "12" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "AM" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await u.click(screen.getByRole("button", { name: "2" }));
    expect(onChange).toHaveBeenLastCalledWith("02:00");
    rerender(
      <TimePicker
        value="02:00"
        onChange={onChange}
        ariaLabel="Od"
        clock="12"
      />,
    );
    await u.click(screen.getByRole("button", { name: "PM" }));
    expect(onChange).toHaveBeenLastCalledWith("14:00");
    rerender(
      <TimePicker
        value="14:00"
        onChange={onChange}
        ariaLabel="Od"
        clock="12"
      />,
    );
    await u.click(screen.getByRole("button", { name: ":30" }));
    expect(onChange).toHaveBeenLastCalledWith("14:30");
  });

  it("12 h mode: 12 AM is 00:00, 12 PM is 12:00", async () => {
    const u = userEvent.setup();
    const onChange = vi.fn();
    render(
      <TimePicker
        value="05:15"
        onChange={onChange}
        ariaLabel="Od"
        clock="12"
      />,
    );
    await u.click(screen.getByRole("button", { name: "Od" }));
    await u.click(screen.getByRole("button", { name: "12" }));
    expect(onChange).toHaveBeenLastCalledWith("00:15");
    await u.click(screen.getByRole("button", { name: "PM" }));
    expect(onChange).toHaveBeenLastCalledWith("17:15");
  });

  it("allowEndOfDay adds \"24:00\" and shows it on the button", async () => {
    const u = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <TimePicker
        value="23:00"
        onChange={onChange}
        ariaLabel="Do"
        allowEndOfDay
      />,
    );
    await u.click(screen.getByRole("button", { name: "Do" }));
    await u.click(screen.getByRole("button", { name: "24:00" }));
    expect(onChange).toHaveBeenCalledWith("24:00");
    rerender(
      <TimePicker
        value="24:00"
        onChange={onChange}
        ariaLabel="Do"
        allowEndOfDay
      />,
    );
    expect(screen.getByRole("button", { name: "Do" })).toHaveTextContent(
      "24:00",
    );
  });

  it("no \"24:00\" without allowEndOfDay", async () => {
    const u = userEvent.setup();
    setup();
    await u.click(
      screen.getByRole("button", { name: "Godzina przypomnienia" }),
    );
    expect(
      screen.queryByRole("button", { name: "24:00" }),
    ).not.toBeInTheDocument();
  });

  it("allowEndOfDay in 12 h mode: the option and the button show 12:00 AM, the value is 24:00", async () => {
    const u = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <TimePicker
        value="23:00"
        onChange={onChange}
        ariaLabel="Do"
        clock="12"
        allowEndOfDay
      />,
    );
    await u.click(screen.getByRole("button", { name: "Do" }));
    await u.click(screen.getByRole("button", { name: "12:00 AM" }));
    expect(onChange).toHaveBeenCalledWith("24:00");
    rerender(
      <TimePicker
        value="24:00"
        onChange={onChange}
        ariaLabel="Do"
        clock="12"
        allowEndOfDay
      />,
    );
    expect(screen.getByRole("button", { name: "Do" })).toHaveTextContent(
      "12:00 AM",
    );
  });
});

describe("TimePicker: disabled", () => {
  it("a disabled one does not open the popover", async () => {
    const u = userEvent.setup();
    render(
      <TimePicker
        value="12:00"
        onChange={vi.fn()}
        ariaLabel="Godzina"
        disabled
      />,
    );
    const button = screen.getByRole("button", { name: "Godzina" });
    expect(button).toBeDisabled();
    await u.click(button);
    expect(screen.queryByText("Minuty")).not.toBeInTheDocument();
  });
});

describe("TimePicker: trigger", () => {
  it("clock icon on the left, the time in sans without an arrow", () => {
    render(<TimePicker value="10:00" onChange={vi.fn()} ariaLabel="Od" />);
    const button = screen.getByRole("button", { name: "Od" });
    expect(button).toHaveTextContent(/^10:00$/);
    expect(button).toHaveClass(
      "h-8",
      "gap-2",
      "border-field-border",
      "rounded-md",
      "shadow-xs",
      "px-[11px]",
      "tabular-nums",
    );
    expect(button.className).not.toContain("font-mono");
    const icons = button.querySelectorAll("svg");
    expect(icons).toHaveLength(1);
    expect(icons[0]).toHaveAttribute("aria-hidden", "true");
    expect(button.firstElementChild?.tagName.toLowerCase()).toBe("svg");
  });

  it("className extends the trigger (full width in the block dialog)", () => {
    render(
      <TimePicker value="10:00" onChange={vi.fn()} ariaLabel="Od" className="w-full" />,
    );
    expect(screen.getByRole("button", { name: "Od" })).toHaveClass("w-full");
  });

  it("hours and minuteStep narrow the grid (06–23, every 15 min)", async () => {
    const u = userEvent.setup();
    render(
      <TimePicker value="15:00" onChange={vi.fn()} ariaLabel="Start" hours={[6, 23]} minuteStep={15} />,
    );
    await u.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.queryByRole("button", { name: "05" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "06" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "23" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ":05" })).not.toBeInTheDocument();
    expect(
      ["00", "15", "30", "45"].map((m) => screen.getByRole("button", { name: `:${m}` })),
    ).toHaveLength(4);
  });

  it("footer replaces \"Gotowe\", and its close argument closes the popover", async () => {
    const u = userEvent.setup();
    render(
      <TimePicker
        value="15:00"
        onChange={vi.fn()}
        ariaLabel="Start"
        footer={(close) => (
          <button type="button" onClick={close}>
            Zamknij stopką
          </button>
        )}
      />,
    );
    await u.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.queryByRole("button", { name: "Gotowe" })).not.toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Zamknij stopką" }));
    expect(screen.queryByText("Minuty")).not.toBeInTheDocument();
  });
});
