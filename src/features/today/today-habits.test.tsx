import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { addDays } from "@/features/calendar/view-range";
import type { Checks, Habit } from "@/features/habits/model";
import type { TodayHabit } from "./model";
import { TodayHabits } from "./today-habits";

const DZIS = "2026-12-08";

function nawyk(id: string, name: string, validFrom: string): Habit {
  return {
    id,
    name,
    remindAt: null,
    showOnToday: true,
    createdAt: `${validFrom}T08:00:00Z`,
    schedules: [{ validFrom, type: "daily", weekdays: [], timesPerWeek: null }],
  };
}
// Dni odhaczone jako przesunięcia od dziś (0 = dziś)
const dni = (przesuniecia: number[]) => new Set(przesuniecia.map((p) => addDays(DZIS, -p)));

// Woda: 29 dni w planie, 25 odhaczonych (86%), w ostatnich 7 dniach brak tylko 4 dni temu
const WSZYSTKIE: Habit[] = [nawyk("h1", "Woda 2 l", addDays(DZIS, -28)), nawyk("h2", "Bez telefonu po 23", addDays(DZIS, -17))];
const CHECKS: Checks = new Map([
  ["h1", dni(Array.from({ length: 29 }, (_, i) => i).filter((i) => ![4, 10, 15, 20].includes(i)))],
  // 11 z 18 → 61%
  ["h2", dni(Array.from({ length: 11 }, (_, i) => i + 1))],
]);

const NAWYKI: TodayHabit[] = [
  { id: "h1", name: "Woda 2 l", done: true, streak: { value: 13, unit: "days" }, streakLabel: "13 dni z rzędu", hot: true },
  { id: "h2", name: "Bez telefonu po 23", done: false, streak: { value: 11, unit: "days" }, streakLabel: "11 dni z rzędu", hot: true },
];

function renderuj(o: Partial<Parameters<typeof TodayHabits>[0]> = {}) {
  return render(
    <TodayHabits
      habits={NAWYKI}
      allHabits={WSZYSTKIE}
      checks={CHECKS}
      onToggle={vi.fn()}
      onCreate={vi.fn()}
      today={DZIS}
      {...o}
    />,
  );
}

describe("TodayHabits", () => {
  it("tabela: kwadrat (checkbox), kropki 7 dni, seria i skuteczność; licznik i „Wszystkie”", () => {
    renderuj();
    const sekcja = screen.getByRole("region", { name: "Nawyki na dziś" });
    expect(within(sekcja).getByText("1/2")).toBeInTheDocument();
    const wszystkie = within(sekcja).getByRole("link", { name: "Wszystkie" });
    expect(wszystkie).toHaveAttribute("href", "/nawyki");
    // Link jak w makiecie: zielony (#2f5239) i podkreślony
    expect(wszystkie).toHaveClass("text-[#2f5239]", "underline");
    expect(wszystkie).not.toHaveClass("no-underline");

    const woda = within(sekcja).getByRole("row", { name: /Woda 2 l/ });
    expect(within(woda).getByRole("checkbox", { name: "Odznacz nawyk: Woda 2 l" })).toBeChecked();
    expect(within(woda).getByText("codziennie")).toBeInTheDocument();
    expect(within(woda).getByLabelText("Woda 2 l: 6 z 7 dni")).toBeInTheDocument();
    expect(within(woda).getByTestId("seria")).toHaveTextContent("13");
    expect(within(woda).getByText("86%")).toHaveStyle({ color: "#18181b" });
    expect(sekcja.querySelector("table")?.parentElement).toHaveClass("overflow-x-auto");
  });

  it("skuteczność poniżej 70% na czerwono", () => {
    renderuj();
    const wiersz = screen.getByRole("row", { name: /Bez telefonu po 23/ });
    expect(within(wiersz).getByText("61%")).toHaveStyle({ color: "#b42318" });
    expect(within(wiersz).getByRole("checkbox", { name: "Odhacz nawyk: Bez telefonu po 23" })).not.toBeChecked();
  });

  it("klik kwadratu odhacza nawyk", async () => {
    const onToggle = vi.fn();
    renderuj({ onToggle });
    await userEvent.click(screen.getByRole("checkbox", { name: "Odhacz nawyk: Bez telefonu po 23" }));
    expect(onToggle).toHaveBeenCalledWith("h2");
  });

  it("nawyk ilościowy: kwadrat otwiera okienko ilości zamiast odhaczać", async () => {
    const onToggle = vi.fn();
    renderuj({ onToggle, habits: [{ ...NAWYKI[1], goal: { qty: 2, unit: "l" } }] });
    await userEvent.click(screen.getByRole("checkbox", { name: "Odhacz nawyk: Bez telefonu po 23" }));
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("odhaczony nawyk ilościowy: pole zielone mimo data-state wyzwalacza popovera", () => {
    renderuj({ habits: [{ ...NAWYKI[1], done: true, goal: { qty: 2, unit: "l" } }] });
    const pole = screen.getByRole("checkbox", { name: "Odznacz nawyk: Bez telefonu po 23" });
    expect(pole).toHaveAttribute("aria-checked", "true");
    // Popover.Trigger ustawia data-state="closed"; wypełnienie nie może od niego zależeć
    expect(pole).toHaveAttribute("data-state", "closed");
    expect(pole).toHaveClass("aria-checked:bg-[#3f7350]", "aria-checked:border-[#3f7350]", "aria-checked:text-white");
    expect(pole.className).not.toMatch(/(^|\s)data-\[state=checked\]:(bg|border)-primary/);
  });

  it("bez nawyków na dziś: „Brak nawyków”, „Dodaj nawyk” i „Zobacz przykłady”", async () => {
    const onCreate = vi.fn();
    renderuj({ habits: [], onCreate });
    expect(screen.getByText("Brak nawyków")).toBeInTheDocument();
    expect(
      screen.getByText("Codziennie albo w wybrane dni. Odhaczasz je tutaj, a serie liczą się same."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Zobacz przykłady" })).toHaveAttribute("href", "/nawyki");
    expect(screen.getByRole("link", { name: "Zobacz przykłady" })).toHaveAttribute("data-slot", "button");
    expect(screen.getByRole("button", { name: "Dodaj nawyk" })).toHaveAttribute("data-slot", "button");
    await userEvent.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(onCreate).toHaveBeenCalled();
  });
});
