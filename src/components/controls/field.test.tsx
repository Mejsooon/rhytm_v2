import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TextField } from "./field";

describe("TextField", () => {
  it("pole ma obrys 3:1, a z błędem czerwony", () => {
    render(<TextField label="Nazwa" error="Podaj nazwę" />);
    const pole = screen.getByRole("textbox", { name: "Nazwa" });
    expect(pole).toHaveClass("border-field-border", "aria-[invalid=true]:border-destructive-strong");
    expect(pole).toHaveAttribute("aria-invalid", "true");
  });
});
