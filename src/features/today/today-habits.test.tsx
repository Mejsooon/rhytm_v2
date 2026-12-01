import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { TodayHabit } from "./model";
import { TodayHabits } from "./today-habits";

const NAWYKI: TodayHabit[] = [
  {
    id: "h1",
    name: "Woda 2 l",
    done: true,
    streak: { value: 6, unit: "days" },
    streakLabel: "6 dni z rzędu",
    hot: true,
  },
  {
    id: "h2",
    name: "Rozciąganie",
    done: false,
    streak: { value: 0, unit: "days" },
    streakLabel: "zacznij passę",
    hot: false,
  },
  {
    id: "h3",
    name: "Bez telefonu po 23",
    done: false,
    streak: { value: 2, unit: "weeks" },
    streakLabel: "2 tyg. z rzędu",
    hot: false,
  },
];

describe("TodayHabits", () => {
  it("chipy aria-pressed z nazwą; podpis „x z y zrobione” z najdłuższą passą", () => {
    render(<TodayHabits habits={NAWYKI} onToggle={vi.fn()} onCreate={vi.fn()} />);
    const sekcja = screen.getByRole("region", { name: "Nawyki na dziś" });
    expect(within(sekcja).getByTestId("licznik-nawykow")).toHaveTextContent(
      "1 z 3 zrobione · Bez telefonu po 23: seria 2 tyg.",
    );
    expect(screen.getByRole("button", { name: "Woda 2 l" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Rozciąganie" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("link", { name: "Wszystkie" })).toHaveAttribute("href", "/nawyki");
  });

  it("zaznaczony chip ma tło marki, niezaznaczony ma obrys pola", () => {
    render(<TodayHabits habits={NAWYKI} onToggle={vi.fn()} onCreate={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Woda 2 l" })).toHaveClass("bg-brand-soft", "text-brand-foreground");
    expect(screen.getByRole("button", { name: "Rozciąganie" }).firstElementChild).toHaveClass("border-field-border");
  });

  it("klik w chip odhacza nawyk", async () => {
    const onToggle = vi.fn();
    render(<TodayHabits habits={NAWYKI} onToggle={onToggle} onCreate={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Rozciąganie" }));
    expect(onToggle).toHaveBeenCalledWith("h2");
  });

  it("więcej niż 5 nawyków: pięć i „Więcej (n)”, które rozwija resztę", async () => {
    const wiele = Array.from({ length: 7 }, (_, i) => ({ ...NAWYKI[1], id: `x${i}`, name: `Nawyk ${i + 1}` }));
    render(<TodayHabits habits={wiele} onToggle={vi.fn()} onCreate={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Nawyk 6" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Więcej (2)" }));
    expect(screen.getByRole("button", { name: "Nawyk 7" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mniej" })).toHaveAttribute("aria-expanded", "true");
  });

  it("podpis bez passy nie dopisuje serii", () => {
    render(<TodayHabits habits={[NAWYKI[1]]} onToggle={vi.fn()} onCreate={vi.fn()} />);
    expect(screen.getByTestId("licznik-nawykow")).toHaveTextContent(/^0 z 1 zrobione$/);
  });

  it("bez nawyków na dziś: „Brak nawyków” i „Dodaj nawyk”, bez licznika", async () => {
    const onCreate = vi.fn();
    render(<TodayHabits habits={[]} onToggle={vi.fn()} onCreate={onCreate} />);
    expect(screen.queryByTestId("licznik-nawykow")).not.toBeInTheDocument();
    expect(screen.getByText("Brak nawyków")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(onCreate).toHaveBeenCalled();
  });
});
