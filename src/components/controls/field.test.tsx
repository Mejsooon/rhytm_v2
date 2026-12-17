import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TextField } from "./field";

describe("TextField", () => {
  it("has a 3:1 outline, and a red one with an error", () => {
    render(<TextField label="Nazwa" error="Podaj nazwę" />);
    const field = screen.getByRole("textbox", { name: "Nazwa" });
    expect(field).toHaveClass("border-field-border", "aria-[invalid=true]:border-destructive-strong");
    expect(field).toHaveAttribute("aria-invalid", "true");
  });
});
