import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { IsoDate } from "@/components/controls/calendar-math";
import { HoursChart } from "./hours-chart";
import type { DayHours } from "./model";

const d = (s: string) => s as IsoDate;
const pusty = { doneH: 0, plannedH: 0, skipped: false };
const dni: DayHours[] = Array.from({ length: 7 }, (_, i) => ({
  day: d(`2026-11-${16 + i}`),
  morning: pusty,
  afternoon: pusty,
  evening: pusty,
  state: i === 0 ? "done" : i === 1 ? "today" : "plan",
}));
dni[0] = { ...dni[0], morning: { doneH: 3, plannedH: 0, skipped: false } };
dni[1] = { ...dni[1], morning: { doneH: 1, plannedH: 1, skipped: true } };

describe("HoursChart", () => {
  it("ma opis dla czytników z godzinami dzień po dniu i średnią", () => {
    render(<HoursChart days={dni} averageH={2.1} />);
    const opis = screen.getByRole("img").getAttribute("aria-label")!;
    expect(opis).toContain("pn 3 h");
    expect(opis).toContain("wt 2 h, są pominięte bloki");
    expect(opis).toContain("śr 0 h (plan)");
    expect(opis).toContain("Średnio 2,1 h na porę dnia");
  });

  it("linia średniej leży na 2,1 z 4 godzin, znacznik pominiętego jest tylko przy pominiętym", () => {
    render(<HoursChart days={dni} averageH={2.1} />);
    expect(screen.getByTestId("srednia")).toHaveStyle({ bottom: "52.5%" });
    expect(screen.getAllByTestId("pominiety")).toHaveLength(1);
    expect(screen.getByText("śr. 2,1 h")).toBeInTheDocument();
  });

  it("dzisiejsza etykieta jest pogrubiona", () => {
    render(<HoursChart days={dni} averageH={0} />);
    expect(screen.getByText("wt 17")).toHaveClass("font-semibold");
    expect(screen.getByText("pn 16")).not.toHaveClass("font-semibold");
  });
});
