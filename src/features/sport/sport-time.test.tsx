import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { daneSportu } from "./sport-test-data";
import { SportTime } from "./sport-time";

describe("Czas wg sportu", () => {
  it("na pustym koncie nie ma NaN, a słupki 8 tygodni mają opis", () => {
    render(<SportTime items={[]} weekStart="mon" clock={{ today: "2026-11-17", nowMin: 720 }} />);
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
    expect(screen.getByRole("img", { name: /ostatnich 8 tygodniach/ })).toBeInTheDocument();
    expect(screen.getByText(/nie ma jeszcze zrobionych/)).toBeInTheDocument();
  });

  it("opisuje miesiąc i tygodnie liczbami z danych", () => {
    const dane = daneSportu();
    render(<SportTime items={dane.items} weekStart="mon" clock={{ today: dane.today, nowMin: 720 }} />);
    expect(screen.getByRole("img", { name: /Czas wg sportu w miesiącu listopad: .*Bieg/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Statystyki biegu/ })).toHaveAttribute("href", "/sport/bieg");
  });
});
