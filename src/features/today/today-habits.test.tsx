import { render, screen } from "@testing-library/react";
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
    countsReading: false,
    icon: "act",
    color: "szalwia",
    links: [],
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
      clock="24"
      {...o}
    />,
  );
}

describe("TodayHabits", () => {
  it("klik pola odhacza nawyk", async () => {
    const onToggle = vi.fn();
    renderuj({ onToggle });
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bez telefonu po 23" }));
    expect(onToggle).toHaveBeenCalledWith("h2");
  });

  it("nawyk ilościowy: pole otwiera okienko ilości zamiast odhaczać", async () => {
    const onToggle = vi.fn();
    renderuj({ onToggle, habits: [{ ...NAWYKI[1], goal: { qty: 2, unit: "l" } }] });
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bez telefonu po 23" }));
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Ilość: Bez telefonu po 23" })).toBeInTheDocument();
  });

  it("okienko bierze dzisiejszą ilość, nie wczorajszą", async () => {
    renderuj({
      habits: [{ ...NAWYKI[1], goal: { qty: 2, unit: "l" } }],
      progress: [
        { habitId: "h2", date: addDays(DZIS, -1), qty: 1.5 },
        { habitId: "h2", date: DZIS, qty: 0.5 },
      ],
    });
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bez telefonu po 23" }));
    expect(screen.getByRole("textbox")).toHaveValue("0,5");
  });

  it("bez nawyków na dziś: „Dodaj nawyk” woła onCreate", async () => {
    const onCreate = vi.fn();
    renderuj({ habits: [], allHabits: [], onCreate });
    await userEvent.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(onCreate).toHaveBeenCalled();
  });

  it("gdy nawyki są, ale na dziś nic nie zostało, nie mówi „Brak nawyków”", () => {
    renderuj({ habits: [] });
    expect(screen.getByText("Na dziś nic nie zostało")).toBeInTheDocument();
    expect(screen.queryByText("Brak nawyków")).toBeNull();
  });
});
