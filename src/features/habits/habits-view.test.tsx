import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { replace: vi.fn(), refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn(), success: vi.fn() }),
  akcje: {
    setHabitCheck: vi.fn(),
    setHabitProgress: vi.fn(),
    setHabitPinned: vi.fn(),
    setHabitArchived: vi.fn(),
    undoHabitArchive: vi.fn(),
    deleteHabit: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => akcje);

import { HabitsView } from "./habits-view";
import type { HabitsPageData } from "./load-habits";
import type { Habit } from "./model";

const nawyk = (id: string, name: string, zmiany: Partial<Habit> = {}): Habit => ({
  id,
  name,
  remindAt: null,
  showOnToday: true,
  createdAt: "",
  icon: "act",
  color: "szalwia",
  links: [],
  schedules: [{ validFrom: "2026-10-01", type: "daily", weekdays: [], timesPerWeek: null }],
  ...zmiany,
});

// 17.11.2026 to wtorek
function dane(zmiany: Partial<HabitsPageData> = {}): HabitsPageData {
  return {
    today: "2026-11-17",
    nowMin: 980,
    timezone: "Europe/Warsaw",
    weekStart: "mon",
    clock: "24",
    sleepGoalMin: 480,
    progress: [],
    series: [],
    habitPushOn: true,
    todayCount: 2,
    habits: [nawyk("h1", "Suplementy"), nawyk("h2", "Czytanie", { remindAt: "21:30" })],
    checks: [{ habitId: "h1", date: "2026-11-17" }],
    sleepLogs: [],
    ...zmiany,
  };
}

const pokaz = (d = dane(), nowy: "nawyk" | "sen" | null = null) =>
  render(<HabitsView data={d} initialTab={null} openOnLoad={nowy} />);
const wiersz = (nazwa: string) => screen.getByRole("row", { name: new RegExp(nazwa) });
const pole = (nazwa: string) => within(wiersz(nazwa)).getByRole("checkbox");
const dzien = (nazwa: string, data: string) => within(wiersz(nazwa)).getByRole("button", { name: new RegExp(`^${data}:`) });
const naOsi = (nazwa: string) => within(screen.getByRole("region", { name: /oś dnia/ })).getByRole("checkbox", { name: new RegExp(nazwa) });
// „Cofnij” z ostatniego komunikatu
const cofnij = () => {
  const opcje = toast.mock.calls.at(-1)![1] as { action: { onClick: () => void } };
  return act(async () => opcje.action.onClick());
};

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true });
});
afterEach(() => vi.useRealTimers());

describe("odhaczanie na pulpicie nawyków", () => {
  it("klik w tabeli i zaraz na osi zostawia stan ostatniego kliknięcia", async () => {
    const odpowiedzi: ((w: { ok: boolean }) => void)[] = [];
    akcje.setHabitCheck.mockImplementation(() => new Promise((r) => odpowiedzi.push(r)));
    pokaz();

    await userEvent.click(pole("Czytanie"));
    expect(naOsi("Czytanie")).toBeChecked();
    await userEvent.click(naOsi("Czytanie"));
    expect(pole("Czytanie")).not.toBeChecked();

    // Drugi zapis czeka na pierwszy, więc serwer nie może ich odwrócić
    expect(akcje.setHabitCheck.mock.calls).toEqual([["h2", "2026-11-17", true]]);
    await act(async () => odpowiedzi[0]({ ok: true }));
    expect(akcje.setHabitCheck).toHaveBeenLastCalledWith("h2", "2026-11-17", false);
    expect(pole("Czytanie")).not.toBeChecked();
    await act(async () => odpowiedzi[1]({ ok: true }));
    expect(akcje.setHabitCheck).toHaveBeenCalledTimes(2);
    expect(pole("Czytanie")).not.toBeChecked();
    expect(naOsi("Czytanie")).not.toBeChecked();
  });

  it("miniony dzień: Cofnij przywraca", async () => {
    pokaz();
    await userEvent.click(dzien("Suplementy", "pon. 16.11"));
    expect(akcje.setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-16", true);
    expect(dzien("Suplementy", "pon. 16.11")).toHaveAttribute("aria-pressed", "true");
    await cofnij();
    expect(akcje.setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-16", false);
    expect(dzien("Suplementy", "pon. 16.11")).toHaveAttribute("aria-pressed", "false");
  });

  it("dzisiejszy kwadrat odhacza bez komunikatu i zmienia liczby", async () => {
    pokaz();
    await userEvent.click(dzien("Czytanie", "wt. 17.11"));
    expect(pole("Czytanie")).toBeChecked();
    expect(toast).not.toHaveBeenCalled();
    expect(within(screen.getByRole("group", { name: "Dziś" })).getByText("2/2")).toBeInTheDocument();
  });

  it("dzień poza planem nie reaguje", async () => {
    pokaz(
      dane({
        habits: [nawyk("h3", "Rozciąganie", { schedules: [{ validFrom: "2026-10-01", type: "weekdays", weekdays: [1], timesPerWeek: null }] })],
        checks: [],
      }),
    );
    await userEvent.click(pole("Rozciąganie"));
    await userEvent.click(dzien("Rozciąganie", "niedz. 15.11"));
    expect(akcje.setHabitCheck).not.toHaveBeenCalled();
    await userEvent.click(dzien("Rozciąganie", "pon. 16.11"));
    expect(akcje.setHabitCheck).toHaveBeenCalledWith("h3", "2026-11-16", true);
  });

  it("„X razy w tygodniu”: miniony dzień da się uzupełnić", async () => {
    pokaz(
      dane({
        habits: [nawyk("h4", "Basen", { schedules: [{ validFrom: "2026-10-01", type: "times_per_week", weekdays: [], timesPerWeek: 2 }] })],
        checks: [],
      }),
    );
    await userEvent.click(dzien("Basen", "niedz. 15.11"));
    expect(akcje.setHabitCheck).toHaveBeenCalledWith("h4", "2026-11-15", true);
  });

  it("nieudany zapis cofa odhaczenie i zdejmuje komunikat z „Cofnij”", async () => {
    akcje.setHabitCheck.mockResolvedValue({ ok: false, message: "x" });
    pokaz();
    await userEvent.click(pole("Czytanie"));
    expect(pole("Czytanie")).not.toBeChecked();
    expect(toast.error).toHaveBeenCalled();
    expect(toast.dismiss).toHaveBeenCalledWith("h2|2026-11-17");
  });
});

describe("nawyk ilościowy", () => {
  const woda = () =>
    dane({
      habits: [nawyk("w", "Woda", { goalQty: 2, goalUnit: "l", remindAt: "20:00" })],
      checks: [],
      progress: [{ habitId: "w", date: "2026-11-16", qty: 1.5 }],
    });

  it("częściowa ilość z wczoraj pokazuje się w okienku i wraca po Cofnij", async () => {
    pokaz(woda());
    await userEvent.click(dzien("Woda", "pon. 16.11"));
    expect(screen.getByLabelText("Zrobiona ilość")).toHaveValue("1,5");
    await userEvent.click(screen.getByRole("button", { name: "Cały cel" }));
    expect(akcje.setHabitProgress).toHaveBeenLastCalledWith("w", "2026-11-16", 2);
    expect(dzien("Woda", "pon. 16.11")).toHaveAttribute("aria-pressed", "true");
    await cofnij();
    expect(akcje.setHabitProgress).toHaveBeenLastCalledWith("w", "2026-11-16", 1.5);
    expect(dzien("Woda", "pon. 16.11")).toHaveAccessibleName("pon. 16.11: 1,5 z 2 l");
  });

  it("ilość zapisana na osi od razu jest w tabeli", async () => {
    pokaz(woda());
    await userEvent.click(naOsi("Woda"));
    await userEvent.clear(screen.getByLabelText("Zrobiona ilość"));
    await userEvent.type(screen.getByLabelText("Zrobiona ilość"), "0,5");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(akcje.setHabitProgress).toHaveBeenLastCalledWith("w", "2026-11-17", 0.5);
    expect(pole("Woda")).toHaveAccessibleName("Woda: 0,5 z 2 l");
    expect(pole("Woda")).not.toBeChecked();
  });
});

describe("menu wiersza i okna", () => {
  const menu = async (nazwa: string, pozycja: string) => {
    await userEvent.click(screen.getByRole("button", { name: `Akcje: ${nazwa}` }));
    await userEvent.click(screen.getByRole("menuitem", { name: pozycja }));
  };

  it("Cofnij po usunięciu nie woła deleteHabit", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    pokaz();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole("button", { name: "Akcje: Czytanie" }));
    await user.click(screen.getByRole("menuitem", { name: "Usuń nawyk" }));
    // Znika od razu z tabeli, osi i liczb
    expect(screen.queryByRole("row", { name: /Czytanie/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Czytanie/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Dziś" })).getByText("1/1")).toBeInTheDocument();
    await cofnij();
    await act(async () => vi.advanceTimersByTime(10_000));
    expect(akcje.deleteHabit).not.toHaveBeenCalled();
    expect(wiersz("Czytanie")).toBeInTheDocument();
    expect(naOsi("Czytanie")).toBeInTheDocument();
  });

  it("nieudane usunięcie przywraca nawyk", async () => {
    vi.useFakeTimers();
    akcje.deleteHabit.mockResolvedValue({ ok: false, message: "x" });
    pokaz();
    fireEvent.keyDown(screen.getByRole("button", { name: "Akcje: Czytanie" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Usuń nawyk" }));
    expect(screen.queryByRole("row", { name: /Czytanie/ })).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(akcje.deleteHabit).toHaveBeenCalledWith("h2");
    expect(wiersz("Czytanie")).toBeInTheDocument();
  });

  it("przypięcie i jego Cofnij", async () => {
    pokaz();
    await menu("Suplementy", "Przypnij w pasku bocznym");
    expect(akcje.setHabitPinned).toHaveBeenLastCalledWith("h1", true);
    await cofnij();
    expect(akcje.setHabitPinned).toHaveBeenLastCalledWith("h1", false);
  });

  it("Cofnij po archiwizacji oddaje zapamiętany stan", async () => {
    const undo = { zapamietane: true };
    akcje.setHabitArchived.mockResolvedValue({ ok: true, undo });
    pokaz();
    await menu("Suplementy", "Archiwizuj");
    expect(akcje.setHabitArchived).toHaveBeenCalledWith("h1", true);
    await cofnij();
    expect(akcje.undoHabitArchive).toHaveBeenCalledWith("h1", undo);
  });

  it("zakładki „Na dziś” i „Do zrobienia” filtrują wiersze", async () => {
    pokaz();
    await userEvent.click(screen.getByRole("tab", { name: /Do zrobienia/ }));
    expect(screen.queryByRole("row", { name: /Suplementy/ })).not.toBeInTheDocument();
    await userEvent.click(pole("Czytanie"));
    expect(screen.queryByRole("row", { name: /Czytanie/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: /Na dziś/ }));
    expect(wiersz("Czytanie")).toBeInTheDocument();
    expect(wiersz("Suplementy")).toBeInTheDocument();
  });

  it("?nowy= otwiera okno, także przy działającym widoku, i czyści adres z zachowaniem tab", () => {
    const { rerender } = pokaz();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    rerender(<HabitsView data={dane()} initialTab={null} openOnLoad="nawyk" />);
    expect(screen.getByRole("dialog", { name: "Nowy nawyk" })).toBeInTheDocument();
    expect(router.replace).toHaveBeenCalledWith("/nawyki");
    rerender(<HabitsView data={dane()} initialTab="sen" openOnLoad="sen" />);
    expect(screen.getByRole("dialog", { name: "Wpis snu" })).toBeInTheDocument();
    expect(router.replace).toHaveBeenLastCalledWith("/nawyki?tab=sen");
  });

  it("zakres zmienia okres średniego snu", async () => {
    pokaz(
      dane({
        sleepLogs: ["2026-11-01", "2026-11-17"].map((date, i) => ({
          date,
          sleptAt: "23:00",
          wokeAt: i ? "07:00" : "05:00",
          wakeups: null,
          feeling: null,
          tags: [],
          note: null,
        })),
      }),
    );
    const sen = within(screen.getByRole("group", { name: "Sen, średnio" }));
    expect(sen.getByText("8:00")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "30 dni" }));
    expect(sen.getByText("7:00")).toBeInTheDocument();
  });
});
