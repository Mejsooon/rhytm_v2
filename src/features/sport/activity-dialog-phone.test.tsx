import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./activity-actions", () => ({ saveActivity: vi.fn() }));
vi.mock("./actions", () => ({ planGymSession: vi.fn() }));

import { ActivityDialog } from "./activity-dialog";
import { GymPlanDialog } from "./gym-plan-dialog";
import { daneSportu } from "./sport-test-data";

const dane = daneSportu();

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

const nowa = () =>
  render(<ActivityDialog item={null} date={dane.today} start="18:00" profile={dane.profile} kinds={[]} recent={["Rower"]} onClose={vi.fn()} />);

describe("nowa aktywność na telefonie (CMActivityNew)", () => {
  it("zaczyna od wyboru rodzaju z „Ostatnio”, potem formularz z „Zmień”", async () => {
    nowa();
    expect(screen.getByRole("dialog", { name: "Wybierz rodzaj" })).toBeInTheDocument();
    expect(screen.getByText("Ostatnio")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Rower/ }));
    expect(screen.getByRole("dialog", { name: "Nowa aktywność" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Zmień" }));
    expect(screen.getByRole("dialog", { name: "Wybierz rodzaj" })).toBeInTheDocument();
  });

  it("nietrafiona fraza i własny rodzaj: przycisk nieaktywny bez nazwy", async () => {
    nowa();
    const dodaj = screen.getByRole("button", { name: "Dodaj własny rodzaj" });
    expect(dodaj).toBeDisabled();
    await userEvent.type(screen.getByRole("searchbox"), "xyz");
    expect(screen.getByText("Nie ma takiego rodzaju.")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Własny rodzaj" }), "Kalistenika");
    await userEvent.click(dodaj);
    expect(screen.getByRole("button", { name: "Zapisz: Kalistenika" })).toBeInTheDocument();
  });
});

describe("planowanie siłowni na telefonie (CMGymPlan)", () => {
  it("nagłówek „Anuluj” i „Zaplanuj”, „Rozpocznij teraz” w treści", () => {
    render(
      <GymPlanDialog templates={dane.templates} today={dane.today} clock="24" weekStart="mon" date={dane.today} start="17:00" templateId={null} item={null} onClose={vi.fn()} onStartNow={vi.fn()} onDelete={vi.fn()} />,
    );
    // Nagłówek telefonu i stopka webu (przełączane klasami) — po dwa przyciski
    expect(screen.getAllByRole("button", { name: "Zaplanuj" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Rozpocznij teraz" })).toHaveLength(2);
  });
});
