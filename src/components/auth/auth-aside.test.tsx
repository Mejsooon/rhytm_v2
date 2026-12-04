import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AuthAside, AuthWeekPreview } from "./auth-aside";

describe("AuthAside", () => {
  it("panel podglądu: tytuł h2, ukrywany poniżej 1100 px, ilustracja aria-hidden", () => {
    render(
      <AuthAside
        pill="Kalendarz bloków"
        title="Cały tydzień na jednym ekranie."
        text="Bloki czasu."
        label="Podgląd aplikacji rhytm"
      >
        <span>ilustracja</span>
      </AuthAside>,
    );
    const panel = screen.getByRole("complementary", {
      name: "Podgląd aplikacji rhytm",
    });
    expect(panel).toHaveClass("max-[1100px]:hidden", "bg-brand-soft");
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Cały tydzień na jednym ekranie.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Kalendarz bloków")).toBeInTheDocument();
    expect(screen.getByText("ilustracja").parentElement).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});

describe("AuthWeekPreview", () => {
  it("okno kalendarza z tygodniem i chipami", () => {
    render(
      <AuthWeekPreview
        chips={[{ t: "Woda 2 l", s: "seria 12 dni", right: 40, top: 300 }]}
      />,
    );
    expect(screen.getByText("16 – 22 lis 2026")).toBeInTheDocument();
    expect(screen.getByText("wt 17")).toBeInTheDocument();
    expect(screen.getByText("19:00")).toBeInTheDocument();
    expect(screen.getByText("Woda 2 l")).toBeInTheDocument();
    expect(screen.getByText("seria 12 dni")).toBeInTheDocument();
  });
});
