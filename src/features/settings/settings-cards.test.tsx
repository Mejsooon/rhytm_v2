import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => {
  const ok = () => vi.fn(async () => ({ ok: true }) as { ok: true } | { ok: false; message: string });
  return {
    settings: { saveProfile: ok(), saveGoals: ok(), saveTrackedSports: ok(), saveClock: ok(), saveAvatar: ok(), removeAvatar: ok() },
    food: { saveFoodGoal: ok() },
    account: { changePassword: ok(), sendSetPasswordLink: ok(), requestAccountDeletion: ok() },
  };
});
vi.mock("./actions", () => actions.settings);
vi.mock("./account-actions", () => actions.account);
vi.mock("@/features/food/goal-actions", () => actions.food);
vi.mock("@/features/onboarding/avatar-upload", () => ({ uploadAvatar: vi.fn(), validateAvatarFile: vi.fn() }));

import { PlanView } from "@/features/plan/plan-view";
import { DeleteAccountCard } from "./delete-account-card";
import { AccountCard } from "./account-card";
import { GoalsCard } from "./goals-card";
import { PasswordCard } from "./password-card";
import { ProfileCard } from "./profile-card";
import { SportCard } from "./sport-card";

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const saving = () => act(() => vi.advanceTimersByTimeAsync(600));

describe("autosaving cards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("Profile: a bad weight is not saved and stays in the field, a good one is saved by itself", async () => {
    render(<ProfileCard saved={{ name: "Ala", tz: "Europe/Warsaw", kg: "72", cm: "" }} userId="u1" avatarUrl={null} timezones={[]} />);
    const weight = screen.getByLabelText(/Waga/);
    fireEvent.change(weight, { target: { value: "20" } });
    await saving();
    expect(screen.getByRole("alert")).toHaveTextContent("Podaj liczbę 30–250.");
    expect(weight).toHaveValue("20");
    expect(actions.settings.saveProfile).not.toHaveBeenCalled();
    fireEvent.change(weight, { target: { value: "80,5" } });
    await saving();
    expect(actions.settings.saveProfile).toHaveBeenCalledExactlyOnceWith({ weight_kg: "80,5" });
  });

  it("Profile: the saved, cleaned value does not change the text while typing, only after leaving the field", async () => {
    const card = (name: string) => <ProfileCard saved={{ name, tz: "Europe/Warsaw", kg: "72", cm: "" }} userId="u1" avatarUrl={null} timezones={[]} />;
    const { rerender } = render(card("Ala"));
    const name = screen.getByLabelText("Wyświetlana nazwa");
    fireEvent.change(name, { target: { value: "Jan " } });
    await saving();
    rerender(card("Jan"));
    expect(name).toHaveValue("Jan ");
    fireEvent.blur(name);
    expect(name).toHaveValue("Jan");
  });

  const GOALS = { sleep: 480, bed: "23:00", workoutsOn: true, workouts: 3, week: "mon" as const, learn: 5 };
  const FOOD = { kcal: 2400, goal: "keep" as const, ownMacro: false, protein: 130, fat: 70 };

  it("Goals: saves only the changed field, and the food goal as a whole", async () => {
    render(<GoalsCard saved={GOALS} food={FOOD} weightKg={72} />);
    click("Cel snu: więcej");
    await saving();
    expect(actions.settings.saveGoals).toHaveBeenCalledExactlyOnceWith({ sleep_goal_min: 495 });
    expect(actions.food.saveFoodGoal).not.toHaveBeenCalled();
    click("Zapotrzebowanie podstawowe: mniej");
    await saving();
    expect(actions.food.saveFoodGoal).toHaveBeenCalledWith({ baseKcal: 2350, goal: "keep", own: false, proteinG: 130, fatG: 70 });
  });

  it("Goals: \"Własne\" starts from the numbers computed from the weight", async () => {
    render(<GoalsCard saved={GOALS} food={{ ...FOOD, protein: 10, fat: 10 }} weightKg={80} />);
    fireEvent.click(screen.getByRole("radio", { name: "Własne" }));
    await saving();
    expect(actions.food.saveFoodGoal).toHaveBeenCalledWith(expect.objectContaining({ own: true, proteinG: 145, fatG: 80 }));
  });

  it("Your sport: the last sport cannot be turned off, and km below 1 turns the goal off", async () => {
    render(<SportCard saved={{ run: { on: true, goal: null }, gym: { on: false, goal: null } }} run={{ kmOn: true, km: 1 }} kinds={[{ name: "Joga", color: "#7c3aed" }]} />);
    fireEvent.click(screen.getByRole("switch", { name: "Bieganie" }));
    await saving();
    expect(actions.settings.saveTrackedSports).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Zostaw co najmniej jeden sport.");
    click("Kilometry biegu w tygodniu: mniej");
    click("Joga");
    await saving();
    expect(actions.settings.saveGoals).toHaveBeenCalledWith({ km_goal_on: false });
    expect(actions.settings.saveTrackedSports).toHaveBeenCalledWith(expect.objectContaining({ joga: { on: true, goal: null } }));
  });
});

describe("account dialogs", () => {
  const user = userEvent.setup();
  beforeEach(() => vi.clearAllMocks());

  it("password change: different passwords do not go out, a wrong current one returns at the field, success closes the dialog", async () => {
    actions.account.changePassword.mockResolvedValueOnce({ ok: false, message: "Obecne hasło jest nieprawidłowe." });
    render(<PasswordCard hasPassword email="a@test.pl" />);
    await user.click(screen.getByRole("button", { name: "Zmień hasło…" }));
    const dialog = screen.getByRole("dialog");
    const submit = within(dialog).getByRole("button", { name: "Zmień hasło" });
    await user.type(within(dialog).getByLabelText("Obecne hasło"), "stare");
    await user.type(within(dialog).getByLabelText("Nowe hasło"), "NoweHaslo123");
    await user.type(within(dialog).getByLabelText("Powtórz nowe"), "Inne");
    await user.click(submit);
    expect(dialog).toHaveTextContent("Hasła się różnią.");
    expect(actions.account.changePassword).not.toHaveBeenCalled();

    await user.clear(within(dialog).getByLabelText("Powtórz nowe"));
    await user.type(within(dialog).getByLabelText("Powtórz nowe"), "NoweHaslo123");
    await user.click(submit);
    expect(within(dialog).getByLabelText("Obecne hasło")).toHaveAccessibleDescription("Obecne hasło jest nieprawidłowe.");
    expect(within(dialog).getByLabelText("Obecne hasło")).toHaveValue("");

    await user.type(within(dialog).getByLabelText("Obecne hasło"), "dobre");
    await user.click(submit);
    expect(actions.account.changePassword).toHaveBeenLastCalledWith({ current: "dobre", next: "NoweHaslo123", repeat: "NoweHaslo123" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Hasło zmienione");
  });

  it("the confirmed address message does not return after a refresh: the marker leaves the address", () => {
    window.history.replaceState(null, "", "/ustawienia/konto?email=potwierdzono");
    render(<AccountCard email="a@test.pl" newEmail={null} hasPassword hasGoogle={false} emailConfirmed />);
    expect(screen.getByText("Link potwierdzony.")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("deleting the account requires the word \"USUŃ\"", async () => {
    render(<DeleteAccountCard />);
    await user.click(screen.getByRole("button", { name: "Usuń konto…" }));
    const remove = screen.getByRole("button", { name: "Usuń konto" });
    expect(remove).toBeDisabled();
    await user.type(screen.getByRole("textbox"), " usuń ");
    await user.click(remove);
    expect(actions.account.requestAccountDeletion).toHaveBeenCalledOnce();
  });

  it("plan: \"Przejdź na Pro\" shows the period price and says payments are not there yet; Pro has no buy button", async () => {
    const usage = { modules: 2, subscriptions: 2, learn: 1, projects: 8, passwords: 0, recipes: 0, trips: 0, pages: 1, habits: 4, templates: 0 };
    const { rerender } = render(<PlanView plan="free" usage={usage} />);
    expect(screen.getByText("Free · 1 z 10 na limicie")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Rocznie/ }));
    await user.click(screen.getByRole("button", { name: "Przejdź na Pro · 290 zł / rok" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Płatności będą dostępne wkrótce");
    await user.click(screen.getByRole("button", { name: "Rozumiem" }));
    rerender(<PlanView plan="pro" usage={usage} />);
    expect(screen.queryByRole("button", { name: /Przejdź na Pro/ })).not.toBeInTheDocument();
  });

  describe("plan with the assistant", () => {
    const usage = { modules: 2, subscriptions: 2, learn: 1, projects: 8, passwords: 0, recipes: 0, trips: 0, pages: 1, habits: 4, templates: 0 };

    it("Ultra account has no limits and nothing to buy", () => {
      render(<PlanView plan="ultra" usage={usage} assistant />);
      expect(screen.getByText("Humaday Ultra")).toBeInTheDocument();
      expect(screen.getByText("bez limitu")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Przejdź na/ })).not.toBeInTheDocument();
    });

    it("Ultra stays hidden without the assistant", () => {
      const { rerender } = render(<PlanView plan="free" usage={usage} />);
      for (const plan of ["free", "pro"] as const) {
        rerender(<PlanView plan={plan} usage={usage} />);
        expect(screen.queryByText(/Ultra/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Asystent/)).not.toBeInTheDocument();
      }
    });

    it("the Ultra dialog shows the Ultra price for the chosen period", async () => {
      render(<PlanView plan="free" usage={usage} assistant />);
      expect(screen.getByRole("columnheader", { name: "Ultra" })).toBeInTheDocument();
      expect(screen.getByText("Asystent · ułożone plany")).toBeInTheDocument();
      await user.click(screen.getByRole("radio", { name: /Rocznie/ }));
      await user.click(screen.getByRole("button", { name: "Przejdź na Ultra · 590 zł / rok" }));
      expect(screen.getByRole("dialog")).toHaveTextContent("Humaday Ultra");
      expect(screen.getByRole("dialog")).toHaveTextContent("590 zł");
      expect(screen.getByRole("dialog")).toHaveTextContent("Płatności będą dostępne wkrótce");
    });

    it("a Pro account can open the same dialog from the Ultra row", async () => {
      render(<PlanView plan="pro" usage={usage} assistant />);
      expect(screen.getByText("Ultra · 59 zł / mies.")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Przejdź na Ultra" }));
      expect(screen.getByRole("dialog")).toHaveTextContent("59 zł");
    });
  });
});
