import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const akcje = vi.hoisted(() => {
  const ok = () => vi.fn(async () => ({ ok: true }) as { ok: true } | { ok: false; message: string });
  return {
    ustawienia: { saveProfile: ok(), saveGoals: ok(), saveTrackedSports: ok(), saveClock: ok(), saveAvatar: ok(), removeAvatar: ok() },
    jedzenie: { saveFoodGoal: ok() },
    konto: { changePassword: ok(), sendSetPasswordLink: ok(), requestAccountDeletion: ok() },
  };
});
vi.mock("./actions", () => akcje.ustawienia);
vi.mock("./account-actions", () => akcje.konto);
vi.mock("@/features/food/goal-actions", () => akcje.jedzenie);
vi.mock("@/features/onboarding/avatar-upload", () => ({ uploadAvatar: vi.fn(), validateAvatarFile: vi.fn() }));

import { PlanView } from "@/features/plan/plan-view";
import { DeleteAccountCard } from "./delete-account-card";
import { AccountCard } from "./account-card";
import { GoalsCard } from "./goals-card";
import { PasswordCard } from "./password-card";
import { ProfileCard } from "./profile-card";
import { SportCard } from "./sport-card";

const klik = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const zapis = () => act(() => vi.advanceTimersByTimeAsync(600));

describe("karty z autozapisem", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("Profil: błędna waga nie zapisuje się i zostaje w polu, poprawna idzie sama", async () => {
    render(<ProfileCard saved={{ name: "Ala", tz: "Europe/Warsaw", kg: "72", cm: "" }} userId="u1" avatarUrl={null} timezones={[]} />);
    const waga = screen.getByLabelText(/Waga/);
    fireEvent.change(waga, { target: { value: "20" } });
    await zapis();
    expect(screen.getByRole("alert")).toHaveTextContent("Podaj liczbę 30–250.");
    expect(waga).toHaveValue("20");
    expect(akcje.ustawienia.saveProfile).not.toHaveBeenCalled();
    fireEvent.change(waga, { target: { value: "80,5" } });
    await zapis();
    expect(akcje.ustawienia.saveProfile).toHaveBeenCalledExactlyOnceWith({ weight_kg: "80,5" });
  });

  it("Profil: zapisana, oczyszczona wartość nie zmienia tekstu w trakcie pisania, dopiero po wyjściu z pola", async () => {
    const karta = (name: string) => <ProfileCard saved={{ name, tz: "Europe/Warsaw", kg: "72", cm: "" }} userId="u1" avatarUrl={null} timezones={[]} />;
    const { rerender } = render(karta("Ala"));
    const nazwa = screen.getByLabelText("Wyświetlana nazwa");
    fireEvent.change(nazwa, { target: { value: "Jan " } });
    await zapis();
    rerender(karta("Jan"));
    expect(nazwa).toHaveValue("Jan ");
    fireEvent.blur(nazwa);
    expect(nazwa).toHaveValue("Jan");
  });

  const CELE = { sleep: 480, bed: "23:00", trOn: true, tr: 3, week: "mon" as const, learn: 5 };
  const JEDZENIE = { kcal: 2400, goal: "keep" as const, ownMacro: false, protein: 130, fat: 70 };

  it("Cele: zapisuje tylko zmienione pole, a cel odżywiania w całości", async () => {
    render(<GoalsCard saved={CELE} food={JEDZENIE} weightKg={72} />);
    klik("Cel snu: więcej");
    await zapis();
    expect(akcje.ustawienia.saveGoals).toHaveBeenCalledExactlyOnceWith({ sleep_goal_min: 495 });
    expect(akcje.jedzenie.saveFoodGoal).not.toHaveBeenCalled();
    klik("Zapotrzebowanie podstawowe: mniej");
    await zapis();
    expect(akcje.jedzenie.saveFoodGoal).toHaveBeenCalledWith({ baseKcal: 2350, goal: "keep", own: false, proteinG: 130, fatG: 70 });
  });

  it("Cele: „Własne” zaczyna od liczb policzonych z wagi", async () => {
    render(<GoalsCard saved={CELE} food={{ ...JEDZENIE, protein: 10, fat: 10 }} weightKg={80} />);
    fireEvent.click(screen.getByRole("radio", { name: "Własne" }));
    await zapis();
    expect(akcje.jedzenie.saveFoodGoal).toHaveBeenCalledWith(expect.objectContaining({ own: true, proteinG: 145, fatG: 80 }));
  });

  it("Twój sport: ostatniego sportu nie da się wyłączyć, a km poniżej 1 wyłącza cel", async () => {
    render(<SportCard saved={{ run: { on: true, goal: null }, gym: { on: false, goal: null } }} run={{ kmOn: true, km: 1 }} kinds={[{ name: "Joga", color: "#7c3aed" }]} />);
    fireEvent.click(screen.getByRole("switch", { name: "Bieganie" }));
    await zapis();
    expect(akcje.ustawienia.saveTrackedSports).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Zostaw co najmniej jeden sport.");
    klik("Kilometry biegu w tygodniu: mniej");
    klik("Joga");
    await zapis();
    expect(akcje.ustawienia.saveGoals).toHaveBeenCalledWith({ km_goal_on: false });
    expect(akcje.ustawienia.saveTrackedSports).toHaveBeenCalledWith(expect.objectContaining({ joga: { on: true, goal: null } }));
  });
});

describe("okna konta", () => {
  const user = userEvent.setup();
  beforeEach(() => vi.clearAllMocks());

  it("zmiana hasła: różne hasła nie wychodzą, złe obecne wraca przy polu, sukces zamyka okno", async () => {
    akcje.konto.changePassword.mockResolvedValueOnce({ ok: false, message: "Obecne hasło jest nieprawidłowe." });
    render(<PasswordCard hasPassword email="a@test.pl" />);
    await user.click(screen.getByRole("button", { name: "Zmień hasło…" }));
    const okno = screen.getByRole("dialog");
    const wyslij = within(okno).getByRole("button", { name: "Zmień hasło" });
    await user.type(within(okno).getByLabelText("Obecne hasło"), "stare");
    await user.type(within(okno).getByLabelText("Nowe hasło"), "NoweHaslo123");
    await user.type(within(okno).getByLabelText("Powtórz nowe"), "Inne");
    await user.click(wyslij);
    expect(okno).toHaveTextContent("Hasła się różnią.");
    expect(akcje.konto.changePassword).not.toHaveBeenCalled();

    await user.clear(within(okno).getByLabelText("Powtórz nowe"));
    await user.type(within(okno).getByLabelText("Powtórz nowe"), "NoweHaslo123");
    await user.click(wyslij);
    expect(within(okno).getByLabelText("Obecne hasło")).toHaveAccessibleDescription("Obecne hasło jest nieprawidłowe.");
    expect(within(okno).getByLabelText("Obecne hasło")).toHaveValue("");

    await user.type(within(okno).getByLabelText("Obecne hasło"), "dobre");
    await user.click(wyslij);
    expect(akcje.konto.changePassword).toHaveBeenLastCalledWith({ current: "dobre", next: "NoweHaslo123", repeat: "NoweHaslo123" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Hasło zmienione");
  });

  it("komunikat o potwierdzonym adresie nie wraca po odświeżeniu: znacznik znika z adresu", () => {
    window.history.replaceState(null, "", "/ustawienia/konto?email=potwierdzono");
    render(<AccountCard email="a@test.pl" newEmail={null} hasPassword emailConfirmed />);
    expect(screen.getByText("Link potwierdzony.")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("usunięcie konta wymaga słowa USUŃ", async () => {
    render(<DeleteAccountCard />);
    await user.click(screen.getByRole("button", { name: "Usuń konto…" }));
    const usun = screen.getByRole("button", { name: "Usuń konto" });
    expect(usun).toBeDisabled();
    await user.type(screen.getByRole("textbox"), " usuń ");
    await user.click(usun);
    expect(akcje.konto.requestAccountDeletion).toHaveBeenCalledOnce();
  });

  it("plan: „Przejdź na Pro” pokazuje cenę okresu i mówi, że płatności jeszcze nie ma; Pro nie ma przycisku zakupu", async () => {
    const usage = { modules: 2, subscriptions: 2, learn: 1, projects: 8, passwords: 0, recipes: 0, trips: 0, pages: 1, habits: 4, templates: 0 };
    const { rerender } = render(<PlanView plan="free" usage={usage} />);
    expect(screen.getByText("Free · 1 z 10 na limicie")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Rocznie/ }));
    await user.click(screen.getByRole("button", { name: "Przejdź na Pro · 190 zł / rok" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Płatności będą dostępne wkrótce");
    await user.click(screen.getByRole("button", { name: "Rozumiem" }));
    rerender(<PlanView plan="pro" usage={usage} />);
    expect(screen.queryByRole("button", { name: /Przejdź na Pro/ })).not.toBeInTheDocument();
  });
});
