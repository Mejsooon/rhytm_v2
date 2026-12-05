import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Kreator zmienia kroki bez serwera: window.history.pushState, a Next synchronizuje usePathname
let sciezka = "/onboarding/1";
vi.mock("next/navigation", () => ({ usePathname: () => sciezka }));
const saveOnboardingStep = vi.fn();
vi.mock("./actions", () => ({ saveOnboardingStep: (...a: unknown[]) => saveOnboardingStep(...a) }));
vi.mock("@/features/auth/actions", () => ({ signOut: vi.fn() }));

import type { OnboardingDraft, Step } from "./model";
import { OnboardingWizard } from "./wizard";

const draft: OnboardingDraft = {
  name: "Mejson",
  avatarPath: null,
  timezone: "Europe/Warsaw",
  weekStart: "mon",
  clock: "24",
  uses: ["studia"],
  weeklyWorkouts: 3,
  weeklyKm: 25,
  otherSports: [],
  blocks: [],
  source: null,
  notify: { perm: false, before: true, renew: true, habits: false },
};

function pokaz(step: Step, d: OnboardingDraft = draft, reached: Step = step) {
  sciezka = `/onboarding/${step}`;
  render(
    <OnboardingWizard
      step={step}
      reached={reached}
      initialDraft={d}
      avatarUrl={null}
      userId="u1"
      now={new Date("2026-11-17T09:00:00Z")}
    />,
  );
  return within(screen.getByTestId("wizard-footer"));
}

let push: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  push = vi.spyOn(window.history, "pushState");
  push.mockReset();
  saveOnboardingStep.mockReset();
  saveOnboardingStep.mockResolvedValue({ ok: true });
});

describe("OnboardingWizard", () => {
  it("puste imię blokuje „Dalej”; pasek 5 kroków, dalsze niż zapisane nieaktywne", () => {
    const stopka = pokaz(1, { ...draft, name: "" }, 2);
    expect(stopka.getByRole("button", { name: "Dalej" })).toBeDisabled();
    expect(screen.getByText("Krok 1 z 5 · Profil")).toBeInTheDocument();
    const kroki = within(screen.getByRole("navigation", { name: "Kroki konfiguracji" })).getAllByRole("button");
    expect(kroki.map((k) => k.getAttribute("aria-label"))).toEqual([
      "Krok 1: Profil",
      "Krok 2: Moduły",
      "Krok 3: Kalendarz",
      "Krok 4: Pierwszy dzień",
      "Krok 5: Przypomnienia",
    ]);
    expect(kroki[0]).toHaveAttribute("aria-current", "step");
    expect(kroki.map((k) => k.hasAttribute("disabled"))).toEqual([false, false, true, true, true]);
  });

  it("krok 2: nagłówek „Krok 2 z 5 · Moduły”, cel biegania; „Dalej” zapisuje i idzie do kroku 3", async () => {
    const user = userEvent.setup();
    const stopka = pokaz(2);
    expect(screen.getByText("Krok 2 z 5 · Moduły")).toBeInTheDocument();
    expect(screen.queryByLabelText("Cel tygodniowy: Bieganie")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Bieganie" }));
    await user.clear(screen.getByLabelText("Cel tygodniowy: Bieganie"));
    expect(stopka.getByRole("button", { name: "Dalej" })).toBeDisabled();
    await user.type(screen.getByLabelText("Cel tygodniowy: Bieganie"), "30");
    await user.click(stopka.getByRole("button", { name: "Dalej" }));
    expect(saveOnboardingStep).toHaveBeenCalledWith(2, expect.objectContaining({ weekly_km_goal: 30 }));
    expect(push).toHaveBeenCalledWith(null, "", "/onboarding/3");
  });

  it("krok 4: podpowiedź i własny blok trafiają na listę i do zapisu", async () => {
    const user = userEvent.setup();
    const stopka = pokaz(4);
    await user.click(screen.getByRole("button", { name: "Zajęcia · 08:00" }));
    await user.type(screen.getByLabelText("Własny blok"), "Angielski{Enter}");
    await user.click(stopka.getByRole("button", { name: "Dalej" }));
    expect(saveOnboardingStep).toHaveBeenCalledWith(4, {
      blocks: [
        { title: "Zajęcia", category: "Studia", start_min: 480, end_min: 570 },
        { title: "Angielski", category: "Studia", start_min: 1230, end_min: 1290 },
      ],
    });
  });

  it("krok 4: „Pomiń” nie zapisuje bloków", async () => {
    const stopka = pokaz(4);
    await userEvent.click(stopka.getByRole("button", { name: "Pomiń" }));
    expect(saveOnboardingStep).toHaveBeenCalledWith(4, { blocks: [] });
    expect(push).toHaveBeenCalledWith(null, "", "/onboarding/5");
  });

  it("krok 3 (Kalendarz): „Pomiń” zapisuje tylko postęp", async () => {
    const stopka = pokaz(3);
    expect(screen.getByRole("heading", { level: 1, name: "Masz już kalendarz?" })).toBeInTheDocument();
    await userEvent.click(stopka.getByRole("button", { name: "Pomiń" }));
    expect(saveOnboardingStep).toHaveBeenCalledWith(3, {});
    expect(push).toHaveBeenCalledWith(null, "", "/onboarding/4");
  });

  it("krok 3: „Dalej bez kalendarza” idzie do kroku 4", async () => {
    const stopka = pokaz(3);
    expect(stopka.queryByRole("button", { name: "Dalej" })).toBeNull();
    await userEvent.click(stopka.getByRole("button", { name: "Dalej bez kalendarza" }));
    expect(saveOnboardingStep).toHaveBeenCalledWith(3, {});
    expect(push).toHaveBeenCalledWith(null, "", "/onboarding/4");
  });

  it("krok 5: źródło, „Zacznij korzystać” zapisuje bez nawigacji (przekierowuje akcja)", async () => {
    const user = userEvent.setup();
    const stopka = pokaz(5);
    expect(stopka.queryByRole("button", { name: "Pomiń" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Uczelnia" }));
    await user.click(stopka.getByRole("button", { name: "Zacznij korzystać" }));
    expect(saveOnboardingStep).toHaveBeenCalledWith(5, {
      referral_source: "uni",
      push_enabled: false,
      before: true,
      renew: true,
      habits: false,
    });
    expect(push).not.toHaveBeenCalled();
  });

  it("„Dalej” pokazuje następny krok od razu, zanim zapis wróci z serwera", async () => {
    let zakoncz: (w: { ok: true }) => void = () => {};
    saveOnboardingStep.mockReturnValue(new Promise((r) => (zakoncz = r)));
    const stopka = pokaz(3);
    await userEvent.click(stopka.getByRole("button", { name: "Dalej bez kalendarza" }));
    expect(screen.getByText("Krok 4 z 5 · Pierwszy dzień")).toBeInTheDocument();
    expect(push).toHaveBeenCalledWith(null, "", "/onboarding/4");
    zakoncz({ ok: true });
  });

  it("„Wstecz” wraca od razu, bez zapisu", async () => {
    const stopka = pokaz(3);
    await userEvent.click(stopka.getByRole("button", { name: "Wstecz" }));
    expect(screen.getByText("Krok 2 z 5 · Moduły")).toBeInTheDocument();
    expect(push).toHaveBeenCalledWith(null, "", "/onboarding/2");
    expect(saveOnboardingStep).not.toHaveBeenCalled();
  });

  it("błąd zapisu w tle wraca do kroku, którego nie zapisano, i pokazuje komunikat", async () => {
    saveOnboardingStep.mockResolvedValue({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
    const stopka = pokaz(1);
    await userEvent.click(stopka.getByRole("button", { name: "Dalej" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zapisać");
    expect(screen.getByText("Krok 1 z 5 · Profil")).toBeInTheDocument();
  });

  it("krok 5 czeka na zapisy z poprzednich kroków, zanim zakończy onboarding", async () => {
    let zakoncz: (w: { ok: true }) => void = () => {};
    saveOnboardingStep.mockImplementation((krok: number) =>
      krok === 4 ? new Promise((r) => (zakoncz = r)) : Promise.resolve({ ok: true }),
    );
    const stopka = pokaz(4, { ...draft, source: "uni" });
    await userEvent.click(stopka.getByRole("button", { name: "Pomiń" }));
    await userEvent.click(within(screen.getByTestId("wizard-footer")).getByRole("button", { name: "Zacznij korzystać" }));
    expect(saveOnboardingStep).not.toHaveBeenCalledWith(5, expect.anything());
    zakoncz({ ok: true });
    await vi.waitFor(() => expect(saveOnboardingStep).toHaveBeenCalledWith(5, expect.anything()));
  });

  it("odświeżenie strony po zapisie w tle (nowe propsy z serwera) nie kasuje wyborów ani kroku", async () => {
    const user = userEvent.setup();
    sciezka = "/onboarding/2";
    const props = { reached: 2 as Step, avatarUrl: null, userId: "u1", now: new Date("2026-11-17T09:00:00Z") };
    const { rerender } = render(<OnboardingWizard step={2} initialDraft={draft} {...props} />);
    await user.click(screen.getByRole("button", { name: "Bieganie" }));
    // Next po akcji serwera odświeża trasę: ten sam krok, świeży szkic z bazy (bez lokalnych wyborów)
    rerender(<OnboardingWizard step={2} initialDraft={{ ...draft }} {...props} />);
    expect(screen.getByText("Krok 2 z 5 · Moduły")).toBeInTheDocument();
    expect(screen.getByLabelText("Cel tygodniowy: Bieganie")).toBeInTheDocument();
  });

  it("odświeżenie z krokiem poprzednim po przejściu dalej nie cofa kreatora", async () => {
    sciezka = "/onboarding/2";
    const props = { reached: 2 as Step, avatarUrl: null, userId: "u1", now: new Date("2026-11-17T09:00:00Z") };
    const { rerender } = render(<OnboardingWizard step={2} initialDraft={draft} {...props} />);
    await userEvent.click(within(screen.getByTestId("wizard-footer")).getByRole("button", { name: "Dalej" }));
    expect(screen.getByText("Krok 3 z 5 · Kalendarz")).toBeInTheDocument();
    // Odświeżenie wywołane zapisem kroku 1 dociera jeszcze z krokiem 2 (adres już /onboarding/3)
    sciezka = "/onboarding/3";
    rerender(<OnboardingWizard step={2} initialDraft={{ ...draft }} {...props} />);
    expect(screen.getByText("Krok 3 z 5 · Kalendarz")).toBeInTheDocument();
  });

  it("szybkie podwójne kliknięcie „Dalej” nie przeskakuje kroku", async () => {
    const user = userEvent.setup();
    const stopka = pokaz(3);
    await user.dblClick(stopka.getByRole("button", { name: "Dalej bez kalendarza" }));
    expect(screen.getByText("Krok 4 z 5 · Pierwszy dzień")).toBeInTheDocument();
    expect(saveOnboardingStep).toHaveBeenCalledTimes(1);
  });
});
