import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DatePicker } from "./date-picker";

function setup(value: string | null = "2026-11-20") {
  const onChange = vi.fn();
  render(
    <DatePicker
      value={value}
      onChange={onChange}
      today="2026-11-16"
      ariaLabel="Termin"
    />,
  );
  return onChange;
}

describe("DatePicker", () => {
  it("variant \"bare\" has a visible keyboard focus indicator", () => {
    render(
      <DatePicker value={null} onChange={vi.fn()} today="2026-11-16" ariaLabel="Termin" variant="bare" />,
    );
    const button = screen.getByRole("button", { name: "Termin" });
    expect(button).toHaveClass(
      "focus-visible:shadow-focus",
    );
  });

  it("shows the date with its weekday, or the placeholder", () => {
    setup();
    expect(screen.getByRole("button", { name: "Termin" })).toHaveTextContent(
      /^pt 20\.11\.2026$/,
    );
  });

  it("weekday abbreviations", () => {
    const days: [string, string][] = [
      ["2026-11-16", "pn 16.11.2026"],
      ["2026-11-17", "wt 17.11.2026"],
      ["2026-11-18", "śr 18.11.2026"],
      ["2026-11-19", "czw 19.11.2026"],
      ["2026-11-20", "pt 20.11.2026"],
      ["2026-11-21", "sob 21.11.2026"],
      ["2026-11-22", "nd 22.11.2026"],
    ];
    for (const [data, text] of days) {
      const { unmount } = render(
        <DatePicker value={data} onChange={vi.fn()} today="2026-11-16" ariaLabel="Termin" />,
      );
      expect(screen.getByRole("button", { name: "Termin" })).toHaveTextContent(
        new RegExp(`^${text}$`),
      );
      unmount();
    }
  });

  it("trigger: calendar icon on the left, sans text without an arrow", () => {
    setup("2026-11-17");
    const button = screen.getByRole("button", { name: "Termin" });
    expect(button).toHaveClass(
      "h-8",
      "gap-2",
      "border-field-border",
      "rounded-md",
      "shadow-xs",
      "px-[11px]",
    );
    const icons = button.querySelectorAll("svg");
    expect(icons).toHaveLength(1);
    expect(icons[0]).toHaveAttribute("aria-hidden", "true");
    expect(button.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(button.querySelector(".font-mono")).toBeNull();
    expect(button.className).not.toContain("font-mono");
  });

  it("className extends the trigger (full width in the block dialog)", () => {
    render(
      <DatePicker value="2026-11-17" onChange={vi.fn()} ariaLabel="Termin" className="w-full" />,
    );
    expect(screen.getByRole("button", { name: "Termin" })).toHaveClass("w-full");
  });

  it("size sm: 28 px, icon and date with its weekday in sans", () => {
    render(
      <DatePicker value="2026-11-17" onChange={vi.fn()} ariaLabel="Termin" size="sm" />,
    );
    const button = screen.getByRole("button", { name: "Termin" });
    expect(button).toHaveClass("h-7");
    expect(button).toHaveTextContent(/^wt 17\.11\.2026$/);
    expect(button.querySelector("svg")).not.toBeNull();
    expect(button.className).not.toContain("font-mono");
  });

  it("variant \"bare\" (table cell): only the date with tabular figures, no icon", () => {
    render(
      <DatePicker value="2026-11-17" onChange={vi.fn()} ariaLabel="Termin" variant="bare" />,
    );
    const button = screen.getByRole("button", { name: "Termin" });
    expect(button).toHaveTextContent(/^17\.11\.2026$/);
    expect(button.querySelector(".font-mono")).toBeNull();
    expect(screen.getByText("17.11.2026")).toHaveClass("tabular-nums", "truncate");
    expect(button.querySelector("svg")).toBeNull();
  });

  it("shows the placeholder without a value", () => {
    setup(null);
    expect(screen.getByRole("button", { name: "Termin" })).toHaveTextContent(
      "Wybierz datę",
    );
  });

  it("moves between months, also across the year boundary", async () => {
    const u = userEvent.setup();
    setup();
    await u.click(screen.getByRole("button", { name: "Termin" }));
    expect(screen.getByText("listopad 2026")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Poprzedni miesiąc" }));
    expect(screen.getByText("październik 2026")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Następny miesiąc" }));
    await u.click(screen.getByRole("button", { name: "Następny miesiąc" }));
    expect(screen.getByText("grudzień 2026")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Następny miesiąc" }));
    expect(screen.getByText("styczeń 2027")).toBeInTheDocument();
  });

  it("clicking a day calls onChange and closes the popover", async () => {
    const u = userEvent.setup();
    const onChange = setup();
    await u.click(screen.getByRole("button", { name: "Termin" }));
    await u.click(screen.getByRole("button", { name: "25" }));
    expect(onChange).toHaveBeenCalledWith("2026-11-25");
    expect(screen.queryByText("listopad 2026")).not.toBeInTheDocument();
  });

  it("\"Dziś\" and \"Wyczyść\"", async () => {
    const u = userEvent.setup();
    const onChange = setup();
    await u.click(screen.getByRole("button", { name: "Termin" }));
    await u.click(screen.getByRole("button", { name: "Dziś" }));
    expect(onChange).toHaveBeenLastCalledWith("2026-11-16");
    await u.click(screen.getByRole("button", { name: "Termin" }));
    await u.click(screen.getByRole("button", { name: "Wyczyść" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("marks today in bold and the selected day with aria-pressed", async () => {
    const u = userEvent.setup();
    setup();
    await u.click(screen.getByRole("button", { name: "Termin" }));
    const today = screen.getByRole("button", { name: "16" });
    expect(today).toHaveClass("font-semibold");
    expect(today.className).not.toContain("border-border-strong");
    expect(today).toHaveClass("text-[13px]");
    expect(today.className).not.toContain("font-mono");
    expect(screen.getByRole("button", { name: "20" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "16" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

describe("DatePicker: web colors", () => {
  it("today is green, the selected day light green", async () => {
    const u = userEvent.setup();
    setup("2026-11-20");
    await u.click(screen.getByRole("button", { name: "Termin" }));
    expect(screen.getByRole("button", { name: "16" })).toHaveClass("bg-brand", "text-white");
    expect(screen.getByRole("button", { name: "20" })).toHaveClass("bg-[#e3ede5]", "text-brand-foreground");
  });

  it("today selected: green with a ring", async () => {
    const u = userEvent.setup();
    setup("2026-11-16");
    await u.click(screen.getByRole("button", { name: "Termin" }));
    expect(screen.getByRole("button", { name: "16" })).toHaveClass(
      "bg-brand",
      "shadow-[0_0_0_2px_#fff,0_0_0_4px_#a7c4ae]",
    );
  });
});

describe("DatePicker: look from the mockups", () => {
  it("the popover is 256 px wide and days outside the month are not buttons", async () => {
    const u = userEvent.setup();
    render(
      <DatePicker value="2026-11-20" onChange={vi.fn()} today="2026-11-16" ariaLabel="Termin" />,
    );
    await u.click(screen.getByRole("button", { name: "Termin" }));
    expect(screen.getByRole("dialog")).toHaveStyle({ width: "256px" });
    // November 2026 has 30 days: one "1" button (no December 1) and no "31"
    expect(screen.getAllByRole("button", { name: "1" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "31" })).toBeNull();
  });
});

describe("DatePicker: max", () => {
  it("days after max are disabled, earlier ones available", async () => {
    const u = userEvent.setup();
    render(
      <DatePicker
        value="2026-11-16"
        onChange={vi.fn()}
        today="2026-11-16"
        max="2026-11-16"
        ariaLabel="Termin"
      />,
    );
    await u.click(screen.getByRole("button", { name: "Termin" }));
    expect(screen.getByRole("button", { name: "17" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "15" })).toBeEnabled();
  });
});

describe("DatePicker: min", () => {
  it("days before min are disabled, later ones available", async () => {
    const u = userEvent.setup();
    render(
      <DatePicker
        value="2026-11-16"
        onChange={vi.fn()}
        today="2026-11-16"
        min="2026-11-10"
        ariaLabel="Termin"
      />,
    );
    await u.click(screen.getByRole("button", { name: "Termin" }));
    expect(screen.getByRole("button", { name: "9" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "10" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "11" })).toBeEnabled();
  });

  it("min and max together leave only the days in range", async () => {
    const u = userEvent.setup();
    const onChange = vi.fn();
    render(
      <DatePicker
        value="2026-11-12"
        onChange={onChange}
        today="2026-11-16"
        min="2026-11-10"
        max="2026-11-14"
        ariaLabel="Termin"
      />,
    );
    await u.click(screen.getByRole("button", { name: "Termin" }));
    expect(screen.getByRole("button", { name: "9" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "15" })).toBeDisabled();
    // Today (November 16) is out of range, so it is disabled too
    expect(screen.getByRole("button", { name: "Dziś" })).toBeDisabled();
    await u.click(screen.getByRole("button", { name: "10" }));
    expect(onChange).toHaveBeenCalledWith("2026-11-10");
  });
});
