import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Segment } from "./segment";

const OPTIONS = [
  { value: "mon", label: "Pn" },
  { value: "sun", label: "Nd" },
  { value: "sat", label: "Sb" },
] as const;

function Wrapper({ onChange }: { onChange?: (v: string) => void }) {
  const [v, setV] = useState<"mon" | "sun" | "sat">("mon");
  return (
    <Segment
      ariaLabel="Początek tygodnia"
      value={v}
      options={[...OPTIONS]}
      onChange={(n) => {
        setV(n);
        onChange?.(n);
      }}
    />
  );
}

describe("Segment", () => {
  it("a click calls onChange and sets aria-checked", async () => {
    const onChange = vi.fn();
    render(<Wrapper onChange={onChange} />);
    expect(
      screen.getByRole("radiogroup", { name: "Początek tygodnia" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Nd" }));
    expect(onChange).toHaveBeenCalledWith("sun");
    expect(screen.getByRole("radio", { name: "Nd" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("radio", { name: "Pn" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("the selected one has bg-white, and a button is 28 px (40 px on a phone)", () => {
    render(<Wrapper />);
    const selected = screen.getByRole("radio", { name: "Pn" });
    expect(selected).toHaveClass("bg-white", "h-7");
    expect(screen.getByRole("radio", { name: "Nd" })).not.toHaveClass(
      "bg-white",
    );
  });

  it("gray track with a 9 px radius", () => {
    render(<Wrapper />);
    expect(screen.getByRole("radiogroup")).toHaveClass("bg-subtle", "rounded-[9px]");
  });

  it("arrows change the selection", async () => {
    const onChange = vi.fn();
    render(<Wrapper onChange={onChange} />);
    screen.getByRole("radio", { name: "Pn" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith("sun");
    await userEvent.keyboard("{ArrowLeft}");
    expect(onChange).toHaveBeenLastCalledWith("mon");
  });

  it("fill: the container and buttons take the full width, unchanged by default", () => {
    const { rerender } = render(
      <Segment
        ariaLabel="Tydzień"
        value="mon"
        onChange={() => {}}
        options={[
          { value: "mon", label: "Pn" },
          { value: "sun", label: "Nd" },
        ]}
      />,
    );
    expect(screen.getByRole("radiogroup")).toHaveClass("inline-flex", "w-max");
    expect(screen.getByRole("radio", { name: "Pn" })).not.toHaveClass("flex-1");
    rerender(
      <Segment
        fill
        ariaLabel="Tydzień"
        value="mon"
        onChange={() => {}}
        options={[
          { value: "mon", label: "Pn" },
          { value: "sun", label: "Nd" },
        ]}
      />,
    );
    expect(screen.getByRole("radiogroup")).toHaveClass("flex", "w-full");
    expect(screen.getByRole("radio", { name: "Pn" })).toHaveClass("flex-1");
  });

});
