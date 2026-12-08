import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RhytmLogo } from "./rhytm-logo";

describe("RhytmLogo", () => {
  it("z napisem: viewBox 131,964 × 27,5, 83 prostokąty i ścieżka napisu", () => {
    const { container } = render(<RhytmLogo withWordmark size={27.5} />);
    const svg = screen.getByRole("img", { name: "rhytm" });
    expect(svg).toHaveAttribute("viewBox", "0 0 131.964 27.5");
    expect(svg).toHaveAttribute("height", "27.5");
    expect(Number(svg.getAttribute("width"))).toBeCloseTo(131.964);
    expect(container.querySelectorAll("rect")).toHaveLength(83);
    expect(container.querySelectorAll("path")).toHaveLength(1);
  });

  it("bez napisu: sam znak 62 × 27,5, bez ścieżki, jeden svg", () => {
    const { container } = render(<RhytmLogo />);
    expect(screen.getByRole("img", { name: "rhytm" })).toHaveAttribute("viewBox", "0 0 62 27.5");
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelectorAll("path")).toHaveLength(0);
    expect(container.querySelectorAll("rect").length).toBeGreaterThan(0);
  });
});
