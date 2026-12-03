import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { KpiStrip } from "./kpi-strip";

const ITEMS = [
  { label: "Przeczytane w 2026", value: "6", unit: "/ 12", delta: "cel roczny 50%", tone: "lime" as const },
  { label: "Czytam teraz", value: "2", delta: "w trakcie", tone: "eq" as const },
];

describe("KpiStrip", () => {
  it("pokazuje etykietę, wartość, jednostkę i znaczek", () => {
    render(<KpiStrip items={ITEMS} />);
    const pas = screen.getByRole("region", { name: "Podsumowanie" });
    expect(pas).toHaveTextContent("Przeczytane w 20266/ 12cel roczny 50%");
    expect(screen.getAllByTestId("kafelek")).toHaveLength(2);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("kafelek z akcją jest przyciskiem", async () => {
    const klik = vi.fn();
    render(<KpiStrip items={ITEMS} onItem={{ 0: { label: "Ustaw cel roczny", run: klik } }} />);
    await userEvent.click(screen.getByRole("button", { name: /Ustaw cel roczny/ }));
    expect(klik).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
