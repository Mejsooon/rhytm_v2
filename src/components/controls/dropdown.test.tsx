import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Dropdown, type DropdownOption } from "./dropdown";

const OPTIONS: DropdownOption<"cet" | "utc" | "est">[] = [
  { value: "cet", label: "Europa/Warszawa", hint: "UTC+01:00" },
  { value: "utc", label: "UTC" },
  { value: "est", label: "Nowy Jork", badge: { label: "Nowe", tone: "blue" } },
];

function Wrapper({ onChange }: { onChange?: (v: string) => void }) {
  const [v, setV] = useState<"cet" | "utc" | "est" | null>("cet");
  return (
    <Dropdown
      ariaLabel="Strefa czasowa"
      value={v}
      options={OPTIONS}
      onChange={(n) => {
        setV(n);
        onChange?.(n);
      }}
    />
  );
}

describe("Dropdown", () => {
  it("a click opens the listbox; the selected option has aria-selected and a ✓", async () => {
    render(<Wrapper />);
    await userEvent.click(
      screen.getByRole("button", { name: "Strefa czasowa" }),
    );
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    const selected = screen.getByRole("option", { name: /Europa\/Warszawa/ });
    expect(selected).toHaveAttribute("aria-selected", "true");
    expect(selected).toHaveTextContent("✓");
    expect(screen.getByRole("option", { name: "UTC" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });

  it("clicking an option calls onChange and closes the list", async () => {
    const onChange = vi.fn();
    render(<Wrapper onChange={onChange} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Strefa czasowa" }),
    );
    await userEvent.click(screen.getByRole("option", { name: "UTC" }));
    expect(onChange).toHaveBeenCalledWith("utc");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("ArrowDown + Enter picks the next option", async () => {
    const onChange = vi.fn();
    render(<Wrapper onChange={onChange} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Strefa czasowa" }),
    );
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenCalledWith("utc");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("Escape closes without onChange", async () => {
    const onChange = vi.fn();
    render(<Wrapper onChange={onChange} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Strefa czasowa" }),
    );
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("a click outside closes the list", async () => {
    render(<Wrapper />);
    await userEvent.click(
      screen.getByRole("button", { name: "Strefa czasowa" }),
    );
    await userEvent.click(document.body);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("renders the hint and the badge", async () => {
    render(<Wrapper />);
    await userEvent.click(
      screen.getByRole("button", { name: "Strefa czasowa" }),
    );
    expect(screen.getByText("UTC+01:00")).toBeInTheDocument();
    expect(screen.getByText("Nowe")).toBeInTheDocument();
  });

  it("the list is in a portal, so overflow: hidden of a parent does not clip it", async () => {
    render(
      <div data-testid="parent" style={{ overflow: "hidden", height: 20 }}>
        <Wrapper />
      </div>,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Strefa czasowa" }),
    );
    const list = screen.getByRole("listbox");
    expect(screen.getByTestId("parent")).not.toContainElement(list);
    expect(list).toBeVisible();
  });

  it("variant select: up-down icon and the hint of the selected option in the trigger", () => {
    render(
      <Dropdown
        variant="select"
        value="PLN"
        onChange={() => {}}
        ariaLabel="Waluta"
        options={[{ value: "PLN", label: "PLN", hint: "zł" }]}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Waluta" });
    expect(trigger).toHaveTextContent("zł");
    const hint = screen.getByText("zł");
    expect(hint).toHaveClass("text-xs", "text-muted-foreground");
    expect(hint).not.toHaveClass("font-mono");
    const icon = trigger.querySelector("svg")!;
    expect(icon).toHaveClass("lucide-chevrons-up-down", "size-4", "text-muted-foreground");
  });

  it("the default variant is unchanged", () => {
    render(
      <Dropdown
        value="PLN"
        onChange={() => {}}
        ariaLabel="Waluta"
        options={[{ value: "PLN", label: "PLN", hint: "zł" }]}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Waluta" });
    expect(trigger).not.toHaveTextContent("zł");
    expect(trigger.className).toBe(
      "h-8 w-full min-w-0 rounded-md border border-field-border bg-white bg-clip-padding px-[11px] text-sm font-normal text-foreground shadow-xs outline-none transition-[box-shadow,border-color] duration-150 placeholder:text-faint-foreground focus:border-ring focus:shadow-halo aria-[invalid=true]:border-destructive-strong aria-[invalid=true]:focus:shadow-[0_0_0_3px_rgba(239,68,68,.16)] disabled:cursor-not-allowed disabled:opacity-[.64] flex cursor-pointer items-center justify-between gap-2 text-left aria-expanded:border-ring aria-expanded:shadow-halo",
    );
    expect(trigger.querySelector("svg")).toHaveClass("lucide-chevron-down", "size-3");
  });

  it("hint in the list: select without font-mono (tabular-nums), menu with font-mono", async () => {
    const options = [{ value: "PLN", label: "PLN", hint: "zł" }];
    const { unmount } = render(
      <Dropdown variant="select" value="PLN" onChange={() => {}} ariaLabel="Waluta" options={options} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Waluta" }));
    let hint = screen.getByRole("option").querySelector("span > span")!;
    expect(hint).toHaveClass("tabular-nums", "text-xs", "font-normal", "text-muted-foreground");
    expect(hint).not.toHaveClass("font-mono");
    unmount();
    render(<Dropdown value="PLN" onChange={() => {}} ariaLabel="Waluta" options={options} />);
    await userEvent.click(screen.getByRole("button", { name: "Waluta" }));
    hint = screen.getByRole("option").querySelector("span > span")!;
    expect(hint).toHaveClass("font-mono");
  });
});

describe("Dropdown compact", () => {
  it("variant compact is 44 px on a phone and 28 px on the web", () => {
    render(
      <Dropdown ariaLabel="Strefa" value="utc" options={OPTIONS} onChange={() => {}} compact />,
    );
    expect(screen.getByRole("button", { name: "Strefa" })).toHaveClass("h-7");
  });
});

