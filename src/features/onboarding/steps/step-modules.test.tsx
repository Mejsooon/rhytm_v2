import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { describe, expect, it } from "vitest";

import type { OnboardingDraft } from "../model";
import { StepModules } from "./step-modules";

const draft: OnboardingDraft = {
  name: "Mejson",
  avatarPath: null,
  timezone: "Europe/Warsaw",
  weekStart: "mon",
  clock: "24",
  uses: [],
  weeklyWorkouts: 3,
  weeklyKm: 25,
  otherSports: [],
  blocks: [],
  source: null,
  notify: { perm: false, before: true, renew: true, habits: false },
};

// Szkic trzymany w stanie, jak w kreatorze; ostatnia zmiana do sprawdzenia w `wynik`
const wynik: { d: OnboardingDraft } = { d: draft };
function Kreator() {
  const [d, setD] = React.useState(draft);
  return (
    <StepModules
      draft={d}
      onChange={(n) => {
        wynik.d = n;
        setD(n);
      }}
    />
  );
}

describe("StepModules", () => {
  it("stałe moduły i kafelki do wyboru z licznikiem", async () => {
    const user = userEvent.setup();
    render(<Kreator />);
    expect(screen.getByRole("heading", { level: 1, name: "Dodaj moduły" })).toBeInTheDocument();
    // Opis: web o „+” w pasku bocznym, telefon (MN) o zakładce „Więcej”
    expect(screen.getByText(/przyciskiem „\+” w pasku bocznym/)).toHaveClass("max-[799px]:hidden");
    expect(screen.getByText(/w zakładce „Więcej”/)).toHaveClass("min-[800px]:hidden");
    const stale = within(screen.getByRole("list", { name: "Zawsze w aplikacji" }));
    expect(stale.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Dziś",
      "Kalendarz",
      "Sport",
      "Nawyki i sen",
      "Subskrypcje",
    ]);
    const moduly = within(screen.getByRole("group", { name: "Moduły" }));
    expect(moduly.getAllByRole("button").map((b) => b.textContent)).toEqual(["HHasła", "KKsiążki", "PProjekty", "WStrony WWW"]);
    for (const b of moduly.getAllByRole("button")) expect(b).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("· żaden nie wybrany")).toBeInTheDocument();
    await user.click(moduly.getByRole("button", { name: "Hasła" }));
    await user.click(moduly.getByRole("button", { name: "Książki" }));
    expect(moduly.getByRole("button", { name: "Książki" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("· wybrane 2")).toBeInTheDocument();
    expect(wynik.d.uses).toEqual(["pass", "books"]);
    for (const nie of ["Filmy", "Budżet", "Przepisy", "Podróże", "Kursy"]) expect(screen.queryByText(new RegExp(nie))).toBeNull();
  });

  it("„Inne sporty”: lista sześciu, własny sport z wielkiej litery i cel w sesjach", async () => {
    const user = userEvent.setup();
    render(<Kreator />);
    expect(screen.queryByRole("button", { name: "Pole dance" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Inne sporty" }));
    for (const s of ["Pole dance", "Tenis", "Rower", "Joga", "Pływanie", "Wspinaczka"]) {
      expect(screen.getByRole("button", { name: s })).toHaveAttribute("aria-pressed", "false");
    }
    expect(screen.getByRole("button", { name: "Dodaj" })).toBeDisabled();
    await user.type(screen.getByLabelText("Dodaj własny sport"), "tenis");
    await user.click(screen.getByRole("button", { name: "Dodaj" }));
    expect(screen.getByRole("button", { name: "Tenis" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Dodaj własny sport")).toHaveValue("");
    const cel = screen.getByLabelText("Cel tygodniowy: Tenis");
    expect(cel).toHaveValue("2");
    expect(cel.parentElement).toHaveTextContent("sesje");
    expect(wynik.d.otherSports).toEqual([{ name: "Tenis", goal: 2 }]);

    await user.type(screen.getByLabelText("Dodaj własny sport"), "kajaki{Enter}");
    expect(screen.getByRole("button", { name: "Kajaki" })).toHaveAttribute("aria-pressed", "true");
    await user.clear(screen.getByLabelText("Cel tygodniowy: Kajaki"));
    await user.type(screen.getByLabelText("Cel tygodniowy: Kajaki"), "4");
    expect(wynik.d.otherSports).toEqual([
      { name: "Tenis", goal: 2 },
      { name: "Kajaki", goal: 4 },
    ]);
    // Odznaczenie własnego sportu zdejmuje go z listy
    await user.click(screen.getByRole("button", { name: "Kajaki" }));
    expect(screen.queryByRole("button", { name: "Kajaki" })).toBeNull();
  });

  it("cel biegania i siłowni przy wybranym sporcie; tydzień to głównie", async () => {
    const user = userEvent.setup();
    render(<Kreator />);
    expect(screen.queryByLabelText("Cel tygodniowy: Bieganie")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Bieganie" }));
    expect(screen.getByLabelText("Cel tygodniowy: Bieganie").parentElement).toHaveTextContent("km / tydz.");
    await user.click(screen.getByRole("button", { name: "Siłownia" }));
    expect(screen.getByLabelText("Cel tygodniowy: Siłownia").parentElement).toHaveTextContent("treningi");
    const tydzien = within(screen.getByRole("group", { name: "Twój tydzień to głównie" }));
    expect(tydzien.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Studia",
      "Praca",
      "Klienci i zlecenia",
      "Dom i sprawy",
    ]);
  });
});
