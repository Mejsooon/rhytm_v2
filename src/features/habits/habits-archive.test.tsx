import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), push: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: { setHabitArchived: vi.fn(), undoHabitArchive: vi.fn(), discardHabit: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => akcje);

import { LIMIT_EVENT } from "@/features/plan/limits";
import { HabitsArchive } from "./habits-archive";
import type { HabitsPageData } from "./load-habits";
import type { Habit } from "./model";

const nawyk = (id: string, name: string, archiwum?: string): Habit => ({
  id,
  name,
  remindAt: null,
  showOnToday: true,
  createdAt: "",
  countsReading: false,
  icon: "act",
  color: "szalwia",
  links: [],
  schedules: [
    { validFrom: "2025-09-01", type: "daily", weekdays: [], timesPerWeek: null },
    ...(archiwum ? [{ validFrom: archiwum, type: "paused" as const, weekdays: [], timesPerWeek: null }] : []),
  ],
});

function dane(aktywne = 6, wArchiwum = [nawyk("med", "Medytacja", "2026-11-02"), nawyk("cw", "Ćwiczenia", "2025-10-18")]): HabitsPageData {
  return {
    today: "2026-11-17",
    nowMin: 980,
    timezone: "Europe/Warsaw",
    weekStart: "mon",
    clock: "24",
    sleepGoalMin: 480,
    habits: [...Array.from({ length: aktywne }, (_, i) => nawyk(`a${i}`, `Aktywny ${i}`)), ...wArchiwum],
    checks: ["2026-10-30", "2026-10-31", "2026-11-01"].map((date) => ({ habitId: "med", date })),
    sleepLogs: [],
    progress: [],
    series: [],
    habitPushOn: true,
    todayCount: 5,
  };
}

const wiersz = (nazwa: string) => screen.queryByRole("link", { name: nazwa });
const przywroc = (nazwa: string) => userEvent.click(screen.getByRole("button", { name: `Przywróć „${nazwa}”` }));
const karta = (nazwa: string) => screen.getByRole("group", { name: nazwa });
const tabela = () => screen.getByRole("region", { name: /Archiwum/ });

// Liczby bez animacji, żeby nowa wartość była od razu
vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} }));

beforeEach(() => {
  vi.clearAllMocks();
  akcje.setHabitArchived.mockResolvedValue({ ok: true, undo: { day: "2026-11-17" } });
  akcje.undoHabitArchive.mockResolvedValue({ ok: true });
  akcje.discardHabit.mockResolvedValue({ ok: true });
});

describe("archiwum nawyków", () => {
  it("szukanie bez wielkości liter i spacji na brzegach, z polskimi znakami", async () => {
    render(<HabitsArchive data={dane()} plan="free" />);
    const pole = screen.getByRole("textbox", { name: "Szukaj w archiwum" });
    await userEvent.type(pole, "  ćWIcz ");
    expect(wiersz("Ćwiczenia")).toBeInTheDocument();
    expect(wiersz("Medytacja")).toBeNull();
    await userEvent.clear(pole);
    await userEvent.type(pole, "joga");
    expect(screen.getByRole("status")).toHaveTextContent("„joga”");
  });

  it("przywrócenie widać od razu, „Cofnij” oddaje wiersz; po nowych danych wiersz nie zostaje ukryty", async () => {
    const { rerender } = render(<HabitsArchive data={dane()} plan="free" />);
    await przywroc("Medytacja");
    expect(akcje.setHabitArchived).toHaveBeenCalledWith("med", false, { fitToday: true });
    expect(wiersz("Medytacja")).toBeNull();
    expect(within(karta("W archiwum")).getByText("1")).toBeInTheDocument();
    expect(within(karta("Limit Free")).getByText("7")).toBeInTheDocument();
    expect(tabela()).toHaveFocus();

    await act(async () => toast.mock.calls[0][1].action.onClick());
    expect(akcje.undoHabitArchive).toHaveBeenCalledWith("med", { day: "2026-11-17" });
    expect(wiersz("Medytacja")).toBeInTheDocument();

    // Przywrócony, odświeżony i zarchiwizowany ponownie na innym ekranie
    await przywroc("Medytacja");
    rerender(<HabitsArchive data={dane(6, [nawyk("med", "Medytacja"), nawyk("cw", "Ćwiczenia", "2025-10-18")])} plan="free" />);
    expect(within(karta("Limit Free")).getByText("7")).toBeInTheDocument();
    rerender(<HabitsArchive data={dane()} plan="free" />);
    expect(wiersz("Medytacja")).toBeInTheDocument();
  });

  it("nieudane przywrócenie oddaje wiersz z komunikatem", async () => {
    akcje.setHabitArchived.mockResolvedValue({ ok: false, message: "Nie wyszło." });
    render(<HabitsArchive data={dane()} plan="free" />);
    await przywroc("Medytacja");
    expect(toast.error).toHaveBeenCalledWith("Nie wyszło.");
    expect(wiersz("Medytacja")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Przywróć „Medytacja”" })).toHaveFocus();
  });

  it("pełna lista na Dziś: toast mówi, czy nawyk został schowany, czy dalej tam jest", async () => {
    akcje.setHabitArchived.mockResolvedValueOnce({ ok: true, hiddenFromToday: true }).mockResolvedValueOnce({ ok: true, hiddenFromToday: false });
    render(<HabitsArchive data={dane()} plan="free" />);
    await przywroc("Medytacja");
    expect(toast.mock.lastCall![0]).toMatch(/Nie pokazujemy go na Dziś/);
    await przywroc("Ćwiczenia");
    expect(toast.mock.lastCall![0]).toMatch(/Widać go też na Dziś/);
  });

  it("dwa szybkie przywrócenia przy jednym wolnym miejscu: drugie otwiera okno limitu", async () => {
    const limit = vi.fn();
    window.addEventListener(LIMIT_EVENT, limit);
    akcje.setHabitArchived.mockReturnValue(new Promise(() => {}));
    render(<HabitsArchive data={dane(9)} plan="free" />);
    await przywroc("Medytacja");
    await przywroc("Ćwiczenia");
    expect(akcje.setHabitArchived).toHaveBeenCalledOnce();
    expect(limit).toHaveBeenCalledOnce();
    expect(wiersz("Ćwiczenia")).toBeInTheDocument();
    window.removeEventListener(LIMIT_EVENT, limit);
  });

  it("pełny limit Free otwiera okno limitu i nic nie zmienia; Pro przywraca", async () => {
    const limit = vi.fn();
    window.addEventListener(LIMIT_EVENT, limit);
    const { rerender } = render(<HabitsArchive data={dane(10)} plan="free" />);
    await przywroc("Medytacja");
    expect(limit).toHaveBeenCalledOnce();
    expect(akcje.setHabitArchived).not.toHaveBeenCalled();
    expect(wiersz("Medytacja")).toBeInTheDocument();

    rerender(<HabitsArchive data={dane(10)} plan="pro" />);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(karta("Aktywne nawyki")).toHaveTextContent("bez limitu w Pro");
    await przywroc("Medytacja");
    expect(akcje.setHabitArchived).toHaveBeenCalledOnce();
    window.removeEventListener(LIMIT_EVENT, limit);
  });

  it("usuwanie na zawsze dopiero po zgodzie; wiersz znika, bez „Cofnij”", async () => {
    render(<HabitsArchive data={dane()} plan="free" />);
    await userEvent.click(screen.getByRole("button", { name: "Usuń na zawsze „Medytacja”" }));
    const okno = screen.getByRole("alertdialog");
    expect(okno).toHaveTextContent("3 odhaczenia");
    const usun = within(okno).getByRole("button", { name: "Usuń na zawsze" });
    expect(usun).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(usun);
    expect(akcje.discardHabit).not.toHaveBeenCalled();

    await userEvent.click(within(okno).getByRole("checkbox", { name: "Rozumiem, historia zniknie" }));
    await userEvent.click(usun);
    expect(akcje.discardHabit).toHaveBeenCalledWith("med");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(wiersz("Medytacja")).toBeNull();
    expect(toast.mock.calls[0][1]?.action).toBeUndefined();
    await vi.waitFor(() => expect(tabela()).toHaveFocus());
  });
});
