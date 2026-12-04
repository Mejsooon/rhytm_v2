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

  it("etykieta kafelka ma grubość 500", () => {
    render(<KpiStrip items={ITEMS} />);
    expect(screen.getByText("Czytam teraz")).toHaveClass("min-[800px]:font-medium", "min-[800px]:text-[#52525b]", "text-muted-foreground");
  });

  it("bar rysuje pasek o szerokości procentu (maks. 100%), bez bar paska brak", () => {
    const { container, rerender } = render(<KpiStrip items={[{ ...ITEMS[0], bar: 50 }, ITEMS[1]]} />);
    const paski = container.querySelectorAll<HTMLElement>("[data-testid='kpi-pasek']");
    expect(paski).toHaveLength(1);
    expect((paski[0].firstElementChild as HTMLElement).style.width).toBe("50%");
    rerender(<KpiStrip items={[{ ...ITEMS[0], bar: 140 }]} />);
    expect((container.querySelector("[data-testid='kpi-pasek']")!.firstElementChild as HTMLElement).style.width).toBe("100%");
    rerender(<KpiStrip items={[{ ...ITEMS[0], bar: -5 }]} />);
    expect((container.querySelector("[data-testid='kpi-pasek']")!.firstElementChild as HTMLElement).style.width).toBe("0%");
  });

  it("kafelek z akcją jest przyciskiem", async () => {
    const klik = vi.fn();
    render(<KpiStrip items={ITEMS} onItem={{ 0: { label: "Ustaw cel roczny", run: klik } }} />);
    await userEvent.click(screen.getByRole("button", { name: /Ustaw cel roczny/ }));
    expect(klik).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
  it("bare: bez regionu i ramki, tło #fafafa, kolumna na kafelek", () => {
    const { container } = render(<KpiStrip bare items={[...ITEMS, ITEMS[1]]} />);
    expect(screen.queryByRole("region")).toBeNull();
    const pas = container.firstElementChild as HTMLElement;
    expect(pas).toHaveClass("bg-[#fafafa]", "border-b");
    expect(pas).not.toHaveClass("rounded-lg");
    expect(pas.style.gridTemplateColumns).toBe("repeat(3, minmax(0px, 1fr))");
  });
  it("bez delta: kafelek bez plakietki", () => {
    render(<KpiStrip items={[{ label: "Łącznie", value: "5", unit: "razy", tone: "eq" }]} />);
    const wartosc = screen.getByText("5").parentElement as HTMLElement;
    expect(wartosc.children).toHaveLength(2);
  });
});
