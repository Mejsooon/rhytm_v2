import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CalendarPanel } from "./calendar-panel";

function wyrenderuj(over: Partial<Parameters<typeof CalendarPanel>[0]> = {}) {
  const props = {
    view: "tydzien" as const,
    date: "2026-11-17",
    today: "2026-11-17",
    weekStart: "mon" as const,
    weekNumbers: true,
    categories: [
      { id: "c1", name: "Studia", color: "#0070f3", hidden: false, is_system: false, position: 0, user_id: "u1", created_at: null },
    ],
    onToggleCategory: vi.fn(),
    onAddCategory: vi.fn(),
    showSport: true,
    showRenewals: false,
    onToggleSport: vi.fn(),
    onToggleRenewals: vi.fn(),
    plannedMin: 1470,
    onPick: vi.fn(),
    ...over,
  };
  render(<CalendarPanel {...props} />);
  return props;
}

describe("CalendarPanel", () => {
  it("przełącza kategorię i warstwy", () => {
    const p = wyrenderuj();
    fireEvent.click(screen.getByRole("button", { name: "Studia" }));
    expect(p.onToggleCategory).toHaveBeenCalledWith(p.categories[0]);
    const odnowienia = screen.getByRole("button", { name: /Odnowienia/ });
    expect(odnowienia).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(odnowienia);
    expect(p.onToggleRenewals).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Treningi/ }));
    expect(p.onToggleSport).toHaveBeenCalled();
  });

  it("mini kalendarz: numer tygodnia, strzałki i wybór dnia", () => {
    const p = wyrenderuj();
    const mini = screen.getByRole("region", { name: "Listopad 2026" });
    expect(within(mini).getByText("47")).toBeInTheDocument();
    fireEvent.click(within(mini).getByRole("button", { name: "20 listopada" }));
    expect(p.onPick).toHaveBeenCalledWith("2026-11-20");
    fireEvent.click(within(mini).getByRole("button", { name: "Następny miesiąc" }));
    expect(screen.getByRole("region", { name: "Grudzień 2026" })).toBeInTheDocument();
  });

  it("mini kalendarz w widoku dnia: wybrany jasnozielony, dziś wybrane zielone z pierścieniem", () => {
    wyrenderuj({ view: "dzien", date: "2026-11-20" });
    let mini = screen.getByRole("region", { name: "Listopad 2026" });
    expect(within(mini).getByRole("button", { name: "20 listopada" })).toHaveClass("bg-[#e3ede5]", "text-brand-foreground");
    cleanup();
    wyrenderuj({ view: "dzien", date: "2026-11-17" });
    mini = screen.getByRole("region", { name: "Listopad 2026" });
    const dzis = within(mini).getByRole("button", { name: "17 listopada" });
    expect(dzis).toHaveClass("bg-brand", "text-white", "shadow-[0_0_0_2px_#fff,0_0_0_4px_#a7c4ae]");
  });

  it("pokazuje sumę godzin okresu", () => {
    wyrenderuj();
    expect(screen.getByText("24,5 h")).toBeInTheDocument();
  });

  it("mini kalendarz: tydzień jako pasek z zaokrąglonymi końcami, dziś na zielono z białym numerem", () => {
    wyrenderuj();
    const mini = screen.getByRole("region", { name: "Listopad 2026" });
    const dzien = (n: string) => within(mini).getByRole("button", { name: n });
    expect(dzien("16 listopada")).toHaveClass("bg-subtle", "rounded-l-[7px]");
    expect(dzien("18 listopada")).toHaveClass("bg-subtle");
    expect(dzien("18 listopada")).not.toHaveClass("rounded-l-[7px]", "rounded-r-[7px]");
    expect(dzien("22 listopada")).toHaveClass("rounded-r-[7px]");
    expect(dzien("17 listopada")).toHaveClass("bg-brand", "text-white");
    expect(dzien("17 listopada")).not.toHaveClass("text-[#fde68a]");
    expect(dzien("10 listopada")).not.toHaveClass("bg-subtle");
  });

  it("panel ma tło #fcfcfc i podpisane sekcje Kategorie i Warstwy", () => {
    wyrenderuj();
    expect(screen.getByRole("complementary", { name: "Panel kalendarza" })).toHaveClass("bg-[#fcfcfc]");
    expect(screen.getByRole("region", { name: "Kategorie" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Warstwy" })).toBeInTheDocument();
  });
});
