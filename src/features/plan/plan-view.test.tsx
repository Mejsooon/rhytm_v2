import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PlanView } from "./plan-view";

const usage = { pages: 3, habits: 4, templates: 3 };

describe("PlanView", () => {
  it("Free: wykorzystanie, cena wkrótce i komunikat po kliknięciu", () => {
    render(<PlanView plan="free" usage={usage} />);
    expect(screen.getByText("3 / 5")).toBeTruthy();
    expect(screen.getByText("9,99 zł / mies.")).toBeTruthy();
    expect(screen.queryByText("Płatności będą dostępne wkrótce.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Przejdź na Pro" }));
    expect(screen.getByRole("status").textContent).toBe("Płatności będą dostępne wkrótce.");
  });

  it("Pro: bez limitu i bez przycisku zakupu", () => {
    render(<PlanView plan="pro" usage={usage} />);
    expect(screen.getByText("4 · bez limitu")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Przejdź na Pro" })).toBeNull();
  });
});
