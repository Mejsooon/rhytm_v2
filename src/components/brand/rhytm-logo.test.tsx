import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RhytmLogo } from "./rhytm-logo";

describe("RhytmLogo", () => {
  it("z napisem: znak 3 × 3 i pięć liter, szerokość z proporcji 93,4 × 28", () => {
    const { container } = render(<RhytmLogo withWordmark size={28} />);
    const svg = screen.getByRole("img", { name: "rhytm" });
    expect(Number(svg.getAttribute("width"))).toBeCloseTo(93.4);
    expect(container.querySelectorAll("rect")).toHaveLength(9);
    expect(container.querySelectorAll("path")).toHaveLength(5);
  });

  it("bez napisu: sam kwadratowy znak", () => {
    const { container } = render(<RhytmLogo size={16} />);
    expect(screen.getByRole("img", { name: "rhytm" })).toHaveAttribute("width", "16");
    expect(container.querySelectorAll("path")).toHaveLength(0);
  });
});
