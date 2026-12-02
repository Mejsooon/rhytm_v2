import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { HabitsTable } from "./habits-table";
import type { Habit } from "./model";

const nawyk = (id: string, name: string, schedules: Habit["schedules"], remindAt: string | null = null): Habit => ({
  id, name, remindAt, showOnToday: true, createdAt: "", schedules,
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
    expect(screen.getByRole("button", { name: "Rozciąganie — dziś nie w planie" })).toBeDisabled();
    expect(within(screen.getByRole("row", { name: /Rozciąganie/ })).getAllByText("—").length).toBeGreaterThan(0);
  });
});
