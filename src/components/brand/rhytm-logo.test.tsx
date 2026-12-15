import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RhytmLogo } from "./rhytm-logo";

describe("RhytmLogo", () => {
  it("z napisem zachowuje proporcje 93,4 × 28", () => {
    render(<RhytmLogo withWordmark size={28} />);
    expect(Number(screen.getByRole("img", { name: "rhytm" }).getAttribute("width"))).toBeCloseTo(93.4);
  });

  it("sam znak od 24 px ma siatkę, mniejszy tylko głowę", () => {
    const { container, rerender } = render(<RhytmLogo size={24} />);
    expect(container.querySelectorAll("rect")).toHaveLength(8);
    rerender(<RhytmLogo size={16} />);
    expect(container.querySelectorAll("rect")).toHaveLength(0);
    expect(screen.getByRole("img", { name: "rhytm" })).toHaveAttribute("width", "16");
  });
});
