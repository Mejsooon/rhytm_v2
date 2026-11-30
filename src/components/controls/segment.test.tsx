import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Segment } from "./segment";

const OPCJE = [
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
      options={[...OPCJE]}
      onChange={(n) => {
        setV(n);
        onChange?.(n);
      }}
    />
  );
}

describe("Segment", () => {
  it("klik woła onChange i ustawia aria-checked", async () => {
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

  it("wybrany ma bg-white, a przycisk 28 px (40 px na telefonie)", () => {
    render(<Wrapper />);
    const wybrany = screen.getByRole("radio", { name: "Pn" });
    expect(wybrany).toHaveClass("bg-white", "h-7", "max-[799px]:h-10");
    expect(screen.getByRole("radio", { name: "Nd" })).not.toHaveClass(
      "bg-white",
    );
  });

  it("szary tor z promieniem 9 px", () => {
    render(<Wrapper />);
    expect(screen.getByRole("radiogroup")).toHaveClass("bg-subtle", "rounded-[9px]");
  });

  it("strzałki zmieniają wybór", async () => {
    const onChange = vi.fn();
    render(<Wrapper onChange={onChange} />);
    screen.getByRole("radio", { name: "Pn" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith("sun");
    await userEvent.keyboard("{ArrowLeft}");
    expect(onChange).toHaveBeenLastCalledWith("mon");
  });

  it("fill: kontener i przyciski na pełną szerokość, domyślnie bez zmian", () => {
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

  it("telefon: przyciski flex-1 i min-w-0, etykieta ucinana wielokropkiem", () => {
    render(<Wrapper />);
    const przycisk = screen.getByRole("radio", { name: "Pn" });
    expect(przycisk).toHaveClass("max-[799px]:h-10", "max-[799px]:flex-1", "max-[799px]:min-w-0");
    expect(przycisk.querySelector("span")).toHaveClass("max-[799px]:truncate", "max-[799px]:min-w-0");
  });
});
