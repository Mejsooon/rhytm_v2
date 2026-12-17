import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Chip } from "./chip";

describe("Chip", () => {
  it("selected has the green brand background by default", () => {
    render(<Chip selected>Pn</Chip>);
    const chip = screen.getByRole("button", { name: "Pn" });
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(chip).toHaveClass("bg-brand-soft", "border-brand-border", "text-brand-foreground");
    expect(chip).not.toHaveClass("bg-primary");
    expect(chip).not.toHaveClass("bg-white");
  });

  it("variant solid: selected is filled black with white text", () => {
    render(
      <Chip selected variant="solid">
        Pn
      </Chip>,
    );
    const chip = screen.getByRole("button", { name: "Pn" });
    expect(chip).toHaveClass(
      "bg-primary",
      "border-primary",
      "text-primary-foreground",
    );
    expect(chip).not.toHaveClass("bg-white");
    expect(chip).not.toHaveClass("text-foreground");
  });

  it("variant solid without selection looks like a plain chip", () => {
    render(<Chip variant="solid">Wt</Chip>);
    const chip = screen.getByRole("button", { name: "Wt" });
    expect(chip).toHaveAttribute("aria-pressed", "false");
    expect(chip).toHaveClass("bg-white");
    expect(chip).not.toHaveClass("bg-primary");
  });

  it("a disabled selected chip keeps its background on hover", () => {
    render(
      <>
        <Chip selected disabled>
          Pn
        </Chip>
        <Chip disabled>Wt</Chip>
        <Chip selected variant="solid" disabled>
          Śr
        </Chip>
      </>,
    );
    const selected = screen.getByRole("button", { name: "Pn" });
    const plain = screen.getByRole("button", { name: "Wt" });
    const solid = screen.getByRole("button", { name: "Śr" });
    for (const chip of [selected, plain, solid]) {
      expect(chip.className).not.toContain("disabled:hover:");
      expect(chip.className).not.toMatch(/(^|\s)hover:bg-/);
    }
    expect(selected).toHaveClass("enabled:hover:bg-brand-soft");
    expect(plain).toHaveClass("enabled:hover:bg-panel");
    expect(solid).toHaveClass("enabled:hover:bg-primary-hover");
  });

  it("dashed as in the mockup: dashed border, gray text, no shadow", () => {
    render(<Chip dashed>+ Nowa</Chip>);
    expect(screen.getByRole("button", { name: "+ Nowa" })).toHaveClass(
      "border-dashed",
      "text-muted-foreground",
      "shadow-none",
    );
  });
});
