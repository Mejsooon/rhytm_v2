import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ planGymSession: vi.fn() }));

import { GymPlanDialog } from "./gym-plan-dialog";
import { daneSportu, SZABLON_PUSH } from "./sport-test-data";

const dane = daneSportu();
const pokaz = (start: string, onStartNow = vi.fn()) => {
  render(
    <GymPlanDialog templates={dane.templates} today={dane.today} clock="24" weekStart="mon" date={dane.today} start={start} now="07:12" templateId={SZABLON_PUSH} item={null} onClose={vi.fn()} onStartNow={onStartNow} onDelete={vi.fn()} />,
  );
  return onStartNow;
};

describe("GymPlanDialog — bieżąca godzina i północ", () => {
  it("„Rozpocznij teraz” bierze bieżącą godzinę, nie godzinę szablonu", async () => {
    const onStartNow = pokaz("18:00");
    await userEvent.click(screen.getAllByRole("button", { name: "Rozpocznij teraz" }).at(-1)!);
    expect(onStartNow).toHaveBeenCalledWith({ date: dane.today, start: "07:12", templateId: SZABLON_PUSH });
  });

  it("długość, która nie mieści się przed północą, jest opisana", async () => {
    pokaz("23:15");
    expect(screen.getByText("Koniec przycięty do 23:59.")).toBeInTheDocument();
  });

  it("w dzień komunikatu nie ma", () => {
    pokaz("17:00");
    expect(screen.queryByText("Koniec przycięty do 23:59.")).not.toBeInTheDocument();
  });
});

describe("GymPlanDialog — przycięta długość nie zostaje na stałe", () => {
  it("po wybraniu szablonu o 15:00 trening znów ma 60 min", async () => {
    render(
      <GymPlanDialog templates={dane.templates} today={dane.today} clock="24" weekStart="mon" date={dane.today} start="23:20" now="23:20" templateId={null} item={null} onClose={vi.fn()} onStartNow={vi.fn()} onDelete={vi.fn()} />,
    );
    expect(screen.getByText("Koniec przycięty do 23:59.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: /Push/ }));
    expect(screen.queryByText("Koniec przycięty do 23:59.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "60 min" })).toHaveAttribute("aria-pressed", "true");
  });
});
