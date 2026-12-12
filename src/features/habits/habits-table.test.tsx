import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { HabitsTable } from "./habits-table";
import type { Habit } from "./model";

const nawyk = (id: string, name: string, schedules: Habit["schedules"], remindAt: string | null = null): Habit => ({
  id, name, remindAt, showOnToday: true, createdAt: "", icon: "act", color: "szalwia", links: [], schedules,
});
const WSZYSTKIE = { validFrom: "2026-10-01", type: "daily" as const, weekdays: [], timesPerWeek: null };

function pokaz(habits: Habit[], checks = new Map<string, Set<string>>()) {
  const onToggle = vi.fn();
  render(
    <HabitsTable habits={habits} checks={checks} today="2026-11-17" weekStart="mon" onToggle={onToggle}
      onEdit={vi.fn()} onArchive={vi.fn()} onDelete={vi.fn()} onPin={vi.fn()} />,
  );
  return onToggle;
}

describe("HabitsTable", () => {
  it("wiersz: odhaczenie dziś, harmonogram, 7 dni, przypomnienie, link do szczegółów", () => {
    const onToggle = pokaz([nawyk("h1", "Woda 2 l", [WSZYSTKIE], "20:00")], new Map([["h1", new Set(["2026-11-17", "2026-11-16"])]]));
    const wiersz = screen.getByRole("row", { name: /Woda 2 l/ });
    expect(within(wiersz).getByRole("button", { name: "Cofnij odhaczenie: Woda 2 l" })).toHaveAttribute("aria-pressed", "true");
    expect(within(wiersz).getByText("codziennie")).toBeInTheDocument();
    expect(within(wiersz).getByRole("img", { name: "Ostatnie 7 dni: 2 z 7 zrobione" })).toBeInTheDocument();
    expect(within(wiersz).getByText("push 20:00")).toBeInTheDocument();
    expect(within(wiersz).getByRole("link", { name: /Woda 2 l/ })).toHaveAttribute("href", "/nawyki/h1");
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("nawyk poza planem dziś ma zablokowany przycisk, bez przypomnienia pokazuje kreskę", () => {
    // 17.11 to wtorek; harmonogram tylko pn
    pokaz([nawyk("h2", "Rozciąganie", [{ validFrom: "2026-10-01", type: "weekdays", weekdays: [1], timesPerWeek: null }])]);
    expect(screen.getByRole("button", { name: "Rozciąganie, dziś nie w planie" })).toBeDisabled();
    expect(within(screen.getByRole("row", { name: /Rozciąganie/ })).getAllByText("—").length).toBeGreaterThan(0);
  });
  it("wiersz spoza dzisiejszego planu na #fafafa z nazwą #52525b; komórki 48 px, kropki 14 px", () => {
    pokaz([
      nawyk("h1", "Woda 2 l", [WSZYSTKIE]),
      nawyk("h2", "Rozciąganie", [{ validFrom: "2026-10-01", type: "weekdays", weekdays: [1], timesPerWeek: null }]),
    ]);
    const poza = screen.getByRole("row", { name: /Rozciąganie/ });
    const wPlanie = screen.getByRole("row", { name: /Woda 2 l/ });
    expect(poza).toHaveClass("bg-[#fafafa]");
    expect(wPlanie).not.toHaveClass("bg-[#fafafa]");
    expect(within(poza).getByRole("link", { name: /Rozciąganie/ })).toHaveClass("text-[#52525b]");
    expect(within(wPlanie).getByRole("link", { name: /Woda 2 l/ })).not.toHaveClass("text-[#52525b]");
    expect(wPlanie.querySelector("td")).toHaveClass("h-12");
    const kropki = within(wPlanie).getByRole("img", { name: /^Ostatnie 7 dni/ });
    expect(kropki).toHaveClass("gap-1");
    expect(kropki.querySelector("i")).toHaveClass("size-3.5", "rounded-[4px]");
  });

  it("seria ≥ 7 jako plakietka limonkowa, krótsza zwykłym tekstem; skuteczność < 60% pomarańczowa", () => {
    const dni = (od: number, ile: number) => new Set(Array.from({ length: ile }, (_, i) => `2026-11-${String(od + i).padStart(2, "0")}`));
    pokaz(
      [
        nawyk("s7", "Siedem", [{ ...WSZYSTKIE, validFrom: "2026-11-11" }]),
        nawyk("s3", "Trzy", [{ ...WSZYSTKIE, validFrom: "2026-11-15" }]),
        nawyk("p50", "Połowa", [{ ...WSZYSTKIE, validFrom: "2026-11-16" }]),
      ],
      new Map([["s7", dni(11, 7)], ["s3", dni(15, 3)], ["p50", dni(17, 1)]]),
    );
    const seria7 = within(screen.getByRole("row", { name: /Siedem/ })).getByText("7").parentElement!;
    expect(seria7).toHaveClass("bg-lime", "text-lime-foreground");
    expect(seria7).toHaveTextContent("7 dni");
    const seria3 = within(screen.getByRole("row", { name: /Trzy/ })).getByText("3").parentElement!;
    expect(seria3).not.toHaveClass("bg-lime");
    expect(seria3).toHaveTextContent("3 dni");
    const pasek = (nazwa: RegExp) => within(screen.getByRole("row", { name: nazwa })).getByTestId("skutecznosc");
    expect(pasek(/Połowa/)).toHaveClass("bg-[#ea580c]");
    expect(pasek(/Połowa/)).toHaveStyle({ width: "50%" });
    expect(pasek(/Siedem/)).not.toHaveClass("bg-[#ea580c]");
  });
});
