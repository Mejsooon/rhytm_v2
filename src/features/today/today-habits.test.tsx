import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { addDays } from "@/features/calendar/view-range";
import type { Checks, Habit } from "@/features/habits/model";
import type { TodayHabit } from "./model";
import { TodayHabits } from "./today-habits";

const TODAY = "2026-12-08";

function habit(id: string, name: string, validFrom: string): Habit {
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
// Checked days as offsets from today (0 = today)
const checkedDays = (offsets: number[]) => new Set(offsets.map((p) => addDays(TODAY, -p)));

// Water: 29 scheduled days, 25 checked (86%), in the last 7 days only 4 days ago is missing
const ALL_HABITS: Habit[] = [habit("h1", "Woda 2 l", addDays(TODAY, -28)), habit("h2", "Bez telefonu po 23", addDays(TODAY, -17))];
const CHECKS: Checks = new Map([
  ["h1", checkedDays(Array.from({ length: 29 }, (_, i) => i).filter((i) => ![4, 10, 15, 20].includes(i)))],
  // 11 of 18 → 61%
  ["h2", checkedDays(Array.from({ length: 11 }, (_, i) => i + 1))],
]);

const TODAY_HABITS: TodayHabit[] = [
  { id: "h1", name: "Woda 2 l", done: true, streak: { value: 13, unit: "days" }, streakLabel: "13 dni z rzędu", hot: true },
  { id: "h2", name: "Bez telefonu po 23", done: false, streak: { value: 11, unit: "days" }, streakLabel: "11 dni z rzędu", hot: true },
];

function renderHabits(o: Partial<Parameters<typeof TodayHabits>[0]> = {}) {
  return render(
    <TodayHabits
      habits={TODAY_HABITS}
      allHabits={ALL_HABITS}
      checks={CHECKS}
      onToggle={vi.fn()}
      onCreate={vi.fn()}
      today={TODAY}
      clock="24"
      {...o}
    />,
  );
}

describe("TodayHabits", () => {
  it("a click on the field checks the habit", async () => {
    const onToggle = vi.fn();
    renderHabits({ onToggle });
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bez telefonu po 23" }));
    expect(onToggle).toHaveBeenCalledWith("h2");
  });

  it("a quantity habit: the field opens the amount popover instead of checking", async () => {
    const onToggle = vi.fn();
    renderHabits({ onToggle, habits: [{ ...TODAY_HABITS[1], goal: { qty: 2, unit: "l" } }] });
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bez telefonu po 23" }));
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Ilość: Bez telefonu po 23" })).toBeInTheDocument();
  });

  it("the popover takes today's amount, not yesterday's", async () => {
    renderHabits({
      habits: [{ ...TODAY_HABITS[1], goal: { qty: 2, unit: "l" } }],
      progress: [
        { habitId: "h2", date: addDays(TODAY, -1), qty: 1.5 },
        { habitId: "h2", date: TODAY, qty: 0.5 },
      ],
    });
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bez telefonu po 23" }));
    expect(screen.getByRole("textbox")).toHaveValue("0,5");
  });

  it("no habits for today: \"Dodaj nawyk\" calls onCreate", async () => {
    const onCreate = vi.fn();
    renderHabits({ habits: [], allHabits: [], onCreate });
    await userEvent.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(onCreate).toHaveBeenCalled();
  });

  it("when there are habits but nothing is left for today, it does not say \"Brak nawyków\"", () => {
    renderHabits({ habits: [] });
    expect(screen.getByText("Na dziś nic nie zostało")).toBeInTheDocument();
    expect(screen.queryByText("Brak nawyków")).toBeNull();
  });
});
