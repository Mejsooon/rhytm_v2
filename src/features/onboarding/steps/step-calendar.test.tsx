import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StepCalendar } from "./step-calendar";

describe("StepCalendar", () => {
  it("karta Google Calendar „wkrótce” z nieaktywnym „Połącz” i informacja o Ustawieniach", () => {
    render(<StepCalendar />);
    expect(screen.getByRole("heading", { level: 1, name: "Masz już kalendarz?" })).toBeInTheDocument();
    expect(
      screen.getByText("Pokażemy Twoje wydarzenia obok bloków, żeby nic się nie nakładało. Tylko do odczytu, niczego nie zmienimy."),
    ).toBeInTheDocument();
    const karta = within(screen.getByRole("group", { name: "Google Calendar" }));
    expect(karta.getByText("wkrótce")).toBeInTheDocument();
    expect(karta.getByRole("button", { name: "Połącz" })).toBeDisabled();
    expect(
      screen.getByText("Bez połączenia też wszystko działa. Kalendarz podłączysz później w Ustawieniach › Kalendarz."),
    ).toBeInTheDocument();
  });
});
