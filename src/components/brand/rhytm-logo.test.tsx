import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RhytmLogo } from "./rhytm-logo";

describe("RhytmLogo", () => {
  it("rysuje 9 kwadratów z kolorami z makiety, bez krycia", () => {
    const { container } = render(<RhytmLogo />);
    const kwadraty = [...container.querySelectorAll("rect")];
    expect(kwadraty.map((k) => k.getAttribute("fill"))).toEqual([
      "#18181b", "#3f7350", "#c9dccd", "#3f7350", "#c9dccd", "#fde68a", "#c9dccd", "#18181b", "#3f7350",
    ]);
    expect(container.querySelectorAll("rect[opacity]")).toHaveLength(0);
    expect(screen.getByRole("img", { name: "rhytm" })).toBeInTheDocument();
  });

  it("bez withWordmark jest jeden svg", () => {
    const { container } = render(<RhytmLogo />);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
  });

  it("z withWordmark dochodzi wektorowy napis z pięciu ścieżek", () => {
    const { container } = render(<RhytmLogo withWordmark />);
    const napis = container.querySelector('svg[viewBox="0 36 494 140"]');
    expect(container.querySelectorAll("svg")).toHaveLength(2);
    expect(napis?.querySelectorAll("path")).toHaveLength(5);
  });
});
