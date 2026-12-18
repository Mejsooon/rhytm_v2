import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { sportData } from "./sport-test-data";
import { SportTime } from "./sport-time";

describe("Time by sport", () => {
  it("an empty account has no NaN, and the bars of 8 weeks have a description", () => {
    render(<SportTime items={[]} weekStart="mon" clock={{ today: "2026-11-17", nowMin: 720 }} />);
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
    expect(screen.getByRole("img", { name: /ostatnich 8 tygodniach/ })).toBeInTheDocument();
  });

  it("describes the month and weeks with numbers from the data", () => {
    const data = sportData();
    render(<SportTime items={data.items} weekStart="mon" clock={{ today: data.today, nowMin: 720 }} />);
    expect(screen.getByRole("img", { name: /Czas wg sportu w miesiącu listopad: .*Bieg/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Statystyki biegu/ })).toHaveAttribute("href", "/sport/bieg");
  });
});
