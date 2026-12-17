import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RhytmLogo } from "./rhytm-logo";

describe("RhytmLogo", () => {
  it("keeps the 93.4 × 28 proportions with the wordmark", () => {
    render(<RhytmLogo withWordmark size={28} />);
    expect(Number(screen.getByRole("img", { name: "rhytm" }).getAttribute("width"))).toBeCloseTo(93.4);
  });

  it("shows the grid from 24 px, and only the head below that", () => {
    const { container, rerender } = render(<RhytmLogo size={24} />);
    expect(container.querySelectorAll("rect")).toHaveLength(8);
    rerender(<RhytmLogo size={16} />);
    expect(container.querySelectorAll("rect")).toHaveLength(0);
    expect(screen.getByRole("img", { name: "rhytm" })).toHaveAttribute("width", "16");
  });
});
