import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Card, CardFooter, CardHeader } from "./card";

describe("Card", () => {
  it("has a border and a 12 px radius", () => {
    render(<Card data-testid="card">treść</Card>);
    expect(screen.getByTestId("card")).toHaveClass(
      "rounded-lg",
      "border-border",
      "shadow-card",
    );
  });

  it("Card and CardHeader have data-slot for the settings section layout", () => {
    render(
      <Card data-testid="card">
        <CardHeader data-testid="header">n</CardHeader>
      </Card>,
    );
    expect(screen.getByTestId("card")).toHaveAttribute("data-slot", "card");
    expect(screen.getByTestId("header")).toHaveAttribute("data-slot", "card-header");
  });

  it("CardFooter has a gray background", () => {
    render(<CardFooter data-testid="footer">stopka</CardFooter>);
    expect(screen.getByTestId("footer")).toHaveClass(
      "bg-panel",
      "border-t",
    );
  });
});
