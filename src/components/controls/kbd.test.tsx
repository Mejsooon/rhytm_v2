import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Kbd } from "./kbd";

describe("Kbd", () => {
  it("a white key with an outline", () => {
    render(<Kbd>K</Kbd>);
    expect(screen.getByText("K")).toHaveClass("bg-white", "border", "rounded-[5px]");
  });
});
