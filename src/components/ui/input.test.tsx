import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Input } from "./input";

describe("Input", () => {
  it("32 px high, 14 px font", () => {
    render(<Input aria-label="Nazwa" />);
    const field = screen.getByRole("textbox", { name: "Nazwa" });
    expect(field).toHaveClass("h-8", "text-sm");
  });
});
