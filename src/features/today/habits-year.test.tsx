import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { addDays } from "@/features/calendar/view-range";
import type { Checks, Habit } from "@/features/habits/model";
import { HabitsYear } from "./habits-year";

// Wtorek 2026-12-08, tydzień od poniedziałku: w bieżącym tygodniu 5 dni po dziś
const DZIS = "2026-12-08";
const WODA: Habit = {
  id: "h1",
  name: "Woda 2 l",
  remindAt: null,
  showOnToday: true,
  createdAt: "2026-06-01T08:00:00Z",
  schedules: [{ validFrom: "2026-06-01", type: "daily", weekdays: [], timesPerWeek: null }],
};
// 21 dni z rzędu (od 30 do 50 dni temu), potem 3 ostatnie dni
const CHECKS: Checks = new Map([
  ["h1", new Set([...Array.from({ length: 21 }, (_, i) => addDays(DZIS, -30 - i)), ...[0, 1, 2].map((i) => addDays(DZIS, -i))])],
]);

const komorki = () =>
  [...screen.getByRole("img", { name: "Mapa ciepła wykonanych nawyków z ostatniego roku" }).querySelectorAll("rect[data-date]")] as SVGRectElement[];

describe("HabitsYear", () => {
  it("364 komórki, dni po dziś z obwódką, najdłuższa seria", () => {
    render(<HabitsYear habits={[WODA]} checks={CHECKS} today={DZIS} weekStart="mon" />);
    expect(screen.getByRole("region", { name: "Nawyki · ostatni rok" })).toBeInTheDocument();
    expect(komorki()).toHaveLength(364);
    expect(komorki().filter((c) => c.style.stroke !== "")).toHaveLength(5);
    // Dziś odhaczone (100%) → najciemniejszy poziom
    expect(komorki()[358]).toHaveAttribute("data-level", "4");
    expect(komorki()[358].style.fill).toMatch(/#2f5239|rgb\(47, 82, 57\)/);
    expect(screen.getByText("Najdłuższa seria: 21 dni")).toBeInTheDocument();
    expect(screen.getByText("mniej")).toBeInTheDocument();
    expect(screen.getByText("więcej")).toBeInTheDocument();
    expect(screen.queryByText("Odhaczaj nawyki, a ten rok zacznie się zazieleniać.")).not.toBeInTheDocument();
  });

  it("tydzień od niedzieli: 364 komórki, pierwsza to niedziela, dni po dziś (wt) z obwódką: 4", () => {
    render(<HabitsYear habits={[WODA]} checks={CHECKS} today={DZIS} weekStart="sun" />);
    expect(komorki()).toHaveLength(364);
    expect(new Date(`${komorki()[0].getAttribute("data-date")}T12:00:00Z`).getUTCDay()).toBe(0);
    expect(komorki().at(-1)).toHaveAttribute("data-date", "2026-12-12");
    expect(komorki().filter((c) => c.style.stroke !== "")).toHaveLength(4);
    // Dziś (wtorek) to trzeci wiersz ostatniej kolumny
    expect(komorki()[51 * 7 + 2]).toHaveAttribute("data-date", DZIS);
    expect(komorki()[51 * 7 + 2]).toHaveAttribute("data-level", "4");
  });

  it("seria jednodniowa: „1 dzień”", () => {
    render(<HabitsYear habits={[WODA]} checks={new Map([["h1", new Set([addDays(DZIS, -3)])]])} today={DZIS} weekStart="mon" />);
    expect(screen.getByText("Najdłuższa seria: 1 dzień")).toBeInTheDocument();
  });

  it("bez odhaczeń: puste komórki i zachęta", () => {
    render(<HabitsYear habits={[WODA]} checks={new Map()} today={DZIS} weekStart="mon" />);
    expect(screen.getByText("Odhaczaj nawyki, a ten rok zacznie się zazieleniać.")).toBeInTheDocument();
    expect(screen.getByText("Najdłuższa seria: 0 dni")).toBeInTheDocument();
    expect(komorki().filter((c) => c.style.stroke === "").every((c) => /#f0f0f2|240, 240, 242/.test(c.style.fill))).toBe(true);
  });
});
