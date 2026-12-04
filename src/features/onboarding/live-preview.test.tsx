import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LivePreview } from "./live-preview";
import type { OnboardingDraft, Step } from "./model";

const draft: OnboardingDraft = {
  name: "Mejson",
  avatarPath: null,
  timezone: "Europe/Warsaw",
  weekStart: "mon",
  clock: "12",
  uses: ["studia"],
  weeklyWorkouts: 3,
  weeklyKm: 25,
  otherSports: [],
  blocks: [{ title: "Zajęcia", start: "14:00", end: "15:00", category: "Studia" }],
  source: null,
  notify: { perm: true, before: true, renew: true, habits: false },
};

const pokaz = (step: Step, d = draft) =>
  render(<LivePreview draft={d} step={step} avatarUrl={null} now={new Date("2026-11-17T09:00:00Z")} />);

describe("LivePreview", () => {
  it("pokazuje powitanie, kategorie, stałe pozycje paska i bloki w wybranym zegarze", () => {
    pokaz(3);
    expect(screen.getByText("Wydarzenia z kalendarza trafią do planu dnia")).toBeInTheDocument();
    expect(screen.getByText("Cześć, Mejson")).toBeInTheDocument();
    expect(screen.getByText("Warszawa")).toBeInTheDocument();
    expect(screen.getByTestId("pv-cats")).toHaveTextContent("Studia");
    expect(screen.getByTestId("pv-side")).toHaveTextContent("DziśKalendarzSportNawyki i senSubskrypcje");
    expect(screen.getByTestId("pv-block")).toHaveTextContent("2:00 PM");
    expect(screen.getByText("1 pozycja")).toBeInTheDocument();
    expect(screen.queryByTestId("pv-toast")).toBeNull();
  });

  it("krok 2: podpis, wybrane moduły w pasku albo „Brak dodatkowych modułów”; pusty dzień", () => {
    pokaz(2, { ...draft, blocks: [] });
    expect(screen.getByText("Pasek boczny buduje się z Twoich wyborów")).toBeInTheDocument();
    expect(screen.getByTestId("pv-mods")).toHaveTextContent("Brak dodatkowych modułów");
    expect(screen.getByText("Pusty dzień. W kroku 4 dodasz pierwsze bloki.")).toBeInTheDocument();
    expect(screen.getByText("pusto")).toBeInTheDocument();
  });

  it("wybrane moduły w kolejności z kafelków", () => {
    pokaz(2, { ...draft, uses: ["web", "pass"] });
    expect(screen.getByTestId("pv-mods")).toHaveTextContent("ModułyHasłaStrony WWW");
  });

  it("awatar podglądu jest zielony", () => {
    pokaz(1);
    expect(screen.getByText("M")).toHaveClass("bg-[#e3ede5]", "text-brand-foreground");
  });

  it("w kroku 5 ze zgodą pokazuje dymek przypomnienia", () => {
    pokaz(5);
    expect(screen.getByTestId("pv-toast")).toHaveTextContent("Za 5 min · Zajęcia");
  });
});
