import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Input } from "./input";

describe("Input", () => {
  it("wysokość 32 px, font 14 px", () => {
    render(<Input aria-label="Nazwa" />);
    const pole = screen.getByRole("textbox", { name: "Nazwa" });
    expect(pole).toHaveClass("h-8", "text-sm");
  });
});
