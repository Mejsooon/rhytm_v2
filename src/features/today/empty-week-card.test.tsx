import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EmptyWeekCard } from "./empty-week-card";
import type { Kpi } from "./model";

const kpis: Kpi[] = [
  { key: "workouts", label: "Treningi", value: "0", unit: "/ 4", delta: "", tone: "eq" },
  { key: "sleep", label: "Sen", value: "—", unit: "śr. / 8:00", delta: "", tone: "eq" },
];

describe("EmptyWeekCard", () => {
  it("kafelki bez danych z jednostkami i plakietką „brak danych”", () => {
    render(<EmptyWeekCard kpis={kpis} range="pn 16 – nd 22 lis" />);
    expect(screen.getByRole("heading", { name: "Ten tydzień" })).toBeInTheDocument();
    expect(screen.getByText("pn 16 – nd 22 lis")).toBeInTheDocument();
    expect(screen.getAllByTestId("kafelek").map((k) => k.textContent)).toEqual([
      "Treningi—/ 4brak danych",
      "Sen—śr. / 8:00brak danych",
    ]);
    expect(screen.getByText(/Statystyki pojawią się po pierwszym treningu albo wpisie snu/)).toBeInTheDocument();
  });
});
