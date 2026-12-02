import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { HabitHeatmap } from "./habit-heatmap";
import type { Checks, Habit } from "./model";

const DZIS = "2026-11-17";

function codzienny(id: string): Habit {
  return {
    id,
    name: id,
    remindAt: null,
    showOnToday: true,
    createdAt: "",
    schedules: [
      {
        validFrom: "2026-11-10",
        type: "daily",
        weekdays: [],
        timesPerWeek: null,
      },
    ],
  };
}

const NAWYKI = [codzienny("a"), codzienny("b"), codzienny("c")];
const CHECKS: Checks = new Map([
  ["a", new Set([DZIS])],
  ["b", new Set([DZIS])],
]);

function wyrenderuj() {
  render(
    <HabitHeatmap
      habits={NAWYKI}
      checks={CHECKS}
      today={DZIS}
      weekStart="mon"
    />,
  );
}

describe("HabitHeatmap", () => {
  it("domyślnie 3 mies.: 13 kolumn tygodni, rok daje 52", async () => {
    wyrenderuj();
    expect(screen.getByRole("radio", { name: "3 mies." })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(document.querySelectorAll("[data-heat-cell]")).toHaveLength(13 * 7);
    await userEvent.click(screen.getByRole("radio", { name: "Rok" }));
    expect(document.querySelectorAll("[data-heat-cell]")).toHaveLength(52 * 7);
  });

  it("podpis zakresu, linia statusu i brak NaN", async () => {
    wyrenderuj();
    expect(screen.getByRole("status")).toHaveTextContent("Najedź na dzień, żeby zobaczyć szczegóły.");
    expect(screen.getByText(/^Ostatnie 13 tygodni · śr\. /)).toBeInTheDocument();
    await userEvent.hover(document.querySelectorAll("[data-heat-cell]")[40]);
    expect(screen.getByRole("status")).toHaveTextContent(/\d{2}\.\d{2}|\d{1,2} /);
    expect(document.body).not.toHaveTextContent("NaN");
  });

  it("3 i 6 mies. pokazują 13 i 26 kolumn", async () => {
    wyrenderuj();
    await userEvent.click(screen.getByRole("radio", { name: "3 mies." }));
    expect(document.querySelectorAll("[data-heat-cell]")).toHaveLength(13 * 7);
    await userEvent.click(screen.getByRole("radio", { name: "6 mies." }));
    expect(document.querySelectorAll("[data-heat-cell]")).toHaveLength(26 * 7);
  });

  it("miesiąc: › wyłączony w bieżącym, ‹ wyłączony po 12 krokach", async () => {
    wyrenderuj();
    await userEvent.click(screen.getByRole("radio", { name: "Miesiąc" }));
    expect(screen.getByText("listopad 2026")).toBeInTheDocument();
    const wstecz = screen.getByRole("button", { name: "Poprzedni miesiąc" });
    const dalej = screen.getByRole("button", { name: "Następny miesiąc" });
    expect(dalej).toBeDisabled();
    for (let i = 0; i < 12; i++) await userEvent.click(wstecz);
    expect(screen.getByText("listopad 2025")).toBeInTheDocument();
    expect(wstecz).toBeDisabled();
    expect(dalej).toBeEnabled();
  });

  it("dymek dnia: „x z y nawyków”, dzień bez planu jest szary", async () => {
    wyrenderuj();
    await userEvent.click(screen.getByRole("radio", { name: "Miesiąc" }));
    const dzis = screen.getByLabelText("17.11.2026 · 2 z 3 nawyków");
    fireEvent.mouseEnter(dzis);
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "17.11.2026 · 2 z 3 nawyków",
    );
    // Dymek w portalu na <body> — karta z overflow go nie przytnie
    expect(screen.getByRole("tooltip").parentElement).toBe(document.body);

    const bezPlanu = screen.getByLabelText("01.11.2026 · brak zaplanowanych");
    expect(bezPlanu.className).toContain("bg-panel");
    fireEvent.mouseEnter(bezPlanu);
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "01.11.2026 · brak zaplanowanych",
    );
  });

  it("dzień bez planu wygląda inaczej niż dzień z planem i 0%", async () => {
    // a, b, c codziennie od 10.11; 16.11: nic nie odhaczone (0%), 09.11: przed startem (bez planu)
    wyrenderuj();
    await userEvent.click(screen.getByRole("radio", { name: "Miesiąc" }));
    const bezPlanu = screen.getByLabelText("09.11.2026 · brak zaplanowanych");
    const zero = screen.getByLabelText("16.11.2026 · 0 z 3 nawyków");
    expect(bezPlanu.className).toContain("bg-panel");
    expect(bezPlanu.className).toContain("border-dashed");
    expect(bezPlanu.className).toContain("border-border-strong");
    expect(zero.className).toContain("bg-active");
    expect(zero.className).not.toContain("border-dashed");
    expect(bezPlanu.className).not.toBe(zero.className);
    // Poziomy z makiety: 2 z 3 (67%) → średnia zieleń
    expect(
      screen.getByLabelText("17.11.2026 · 2 z 3 nawyków").className,
    ).toContain("bg-[#a7c4ae]");
  });

  it("komórka heatmapy ma widoczny fokus niezależny od zaznaczenia", async () => {
    wyrenderuj();
    await userEvent.click(screen.getByRole("radio", { name: "3 mies." }));
    const dzis = screen.getByLabelText("17.11.2026 · 2 z 3 nawyków");
    act(() => dzis.focus());
    // Zaznaczenie to pierścień w style, a fokus — obrys (outline), więc jedno nie zasłania drugiego
    expect(dzis).toHaveClass(
      "focus-visible:outline-solid",
      "focus-visible:outline-2",
      "focus-visible:outline-offset-1",
      "focus-visible:outline-ring",
    );
    expect(dzis.style.boxShadow).toContain("var(--foreground)");

    await userEvent.click(screen.getByRole("radio", { name: "Miesiąc" }));
    const dzien = screen.getByLabelText("17.11.2026 · 2 z 3 nawyków");
    fireEvent.mouseEnter(dzien);
    expect(dzien).toHaveClass("focus-visible:outline-ring", "focus-visible:outline-offset-4");
    expect(dzien.style.boxShadow).toContain("var(--foreground)");
  });

  it("komórka dostaje fokus z klawiatury i wtedy pokazuje dymek", async () => {
    wyrenderuj();
    await userEvent.click(screen.getByRole("radio", { name: "3 mies." }));
    const dzis = screen.getByLabelText("17.11.2026 · 2 z 3 nawyków");
    expect(dzis).toHaveAttribute("tabindex", "0");
    act(() => dzis.focus());
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "17.11.2026 · 2 z 3 nawyków",
    );
    act(() => dzis.blur());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("fokus klawiatury: obrys komórek miesiąca z odstępem 4, tygodni z odstępem 1", async () => {
    wyrenderuj();
    expect(screen.getAllByLabelText(/ · /)[0]).toHaveClass("focus-visible:outline-offset-1");
    await userEvent.click(screen.getByRole("radio", { name: "Miesiąc" }));
    expect(screen.getByLabelText("17.11.2026 · 2 z 3 nawyków")).toHaveClass(
      "focus-visible:outline-offset-4",
    );
  });
});
