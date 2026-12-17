import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn(), success: vi.fn() }),
  akcje: {
    setHabitCheck: vi.fn(),
    setHabitProgress: vi.fn(),
    setHabitPinned: vi.fn(),
    setHabitReminder: vi.fn(),
    createHabit: vi.fn(),
    saveSleepLog: vi.fn(),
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
  countsReading: false,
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

const pokaz = (d = dane(), nowy: "nawyk" | "czytanie" | "sen" | null = null) =>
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

  it("odznaczenie dnia czytania: Cofnij oddaje minuty z serwera, także kliknięte przed odpowiedzią", async () => {
    let odpowiedz!: (w: unknown) => void;
    akcje.setHabitProgress.mockImplementation(() => new Promise((r) => (odpowiedz = r)));
    pokaz(dane({ habits: [nawyk("c", "Książka", { goalQty: 20, goalUnit: "min" })], checks: [{ habitId: "c", date: "2026-11-16" }] }));
    await userEvent.click(dzien("Książka", "pon. 16.11"));
    await userEvent.clear(screen.getByLabelText("Zrobiona ilość"));
    await userEvent.type(screen.getByLabelText("Zrobiona ilość"), "0{Enter}");
    expect(akcje.setHabitProgress).toHaveBeenLastCalledWith("c", "2026-11-16", 0);
    await cofnij();
    expect(dzien("Książka", "pon. 16.11")).toHaveAttribute("aria-pressed", "true");
    expect(akcje.setHabitCheck).not.toHaveBeenCalled();
    await act(async () => odpowiedz({ ok: true, removedMinutes: 45 }));
    expect(akcje.setHabitCheck).toHaveBeenCalledExactlyOnceWith("c", "2026-11-16", true, 45);
  });

  it("odhaczony dzień czytania przyjmuje więcej minut niż cel i poprawkę z powrotem na cel", async () => {
    pokaz(dane({ habits: [nawyk("c", "Książka", { goalQty: 20, goalUnit: "min" })], checks: [{ habitId: "c", date: "2026-11-16" }] }));
    await userEvent.click(dzien("Książka", "pon. 16.11"));
    await userEvent.clear(screen.getByLabelText("Zrobiona ilość"));
    await userEvent.type(screen.getByLabelText("Zrobiona ilość"), "45{Enter}");
    expect(akcje.setHabitProgress).toHaveBeenLastCalledWith("c", "2026-11-16", 45);
    await userEvent.click(dzien("Książka", "pon. 16.11"));
    await userEvent.click(screen.getByRole("button", { name: "Cały cel" }));
    expect(akcje.setHabitProgress).toHaveBeenLastCalledWith("c", "2026-11-16", 20);
  });

  it("„Zapisz” bez zmiany ilości w odhaczonym dniu tylko zamyka okienko; widać w nim zapisane minuty, nie cel", async () => {
    pokaz(dane({ habits: [nawyk("c", "Książka", { goalQty: 20, goalUnit: "min" })], checks: [{ habitId: "c", date: "2026-11-16" }], progress: [{ habitId: "c", date: "2026-11-16", qty: 45 }] }));
    await userEvent.click(dzien("Książka", "pon. 16.11"));
    expect(screen.getByLabelText("Zrobiona ilość")).toHaveValue("45");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(screen.queryByLabelText("Zrobiona ilość")).toBeNull();
    expect(akcje.setHabitProgress).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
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

  it("?nowy=czytanie otwiera nawyk czytania wypełniony jak w makiecie", async () => {
    pokaz(dane(), "czytanie");
    await userEvent.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(akcje.createHabit).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Czytanie 20 min", icon: "book", goal: { qty: 20, unit: "min" }, countsReading: true, remindAt: "21:30" }),
    );
    expect(router.replace).toHaveBeenCalledWith("/nawyki");
  });

  it("podpowiedź „Czytanie 20 min” z pustego stanu otwiera okno z celem 20 min i włączonym przełącznikiem", async () => {
    pokaz(dane({ habits: [], checks: [] }));
    await userEvent.click(screen.getByRole("button", { name: "Czytanie 20 min" }));
    expect(screen.getByLabelText("Ilość")).toHaveValue("20");
    expect(screen.getByLabelText("Jednostka")).toHaveValue("min");
    expect(screen.getByRole("switch", { name: "Licz jako czytanie" })).toBeChecked();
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

describe("sen, wniosek i pusty stan", () => {
  const noc = (date: string, wokeAt = "07:00") => ({ date, sleptAt: "23:00", wokeAt, wakeups: null, feeling: null, tags: [], note: null });
  // 12 nocy: po sześciu wieczorach z „Czytaniem” sen trwa godzinę dłużej
  const zWnioskiem = (zmiany: Partial<HabitsPageData> = {}) => {
    const daty = Array.from({ length: 12 }, (_, i) => String(17 - i).padStart(2, "0"));
    return dane({
      sleepBedtime: "23:00",
      checks: daty.slice(0, 6).map((d) => ({ habitId: "h2", date: `2026-11-${String(Number(d) - 1).padStart(2, "0")}` })),
      sleepLogs: daty.map((d, i) => noc(`2026-11-${d}`, i < 6 ? "08:00" : "07:00")),
      ...zmiany,
    });
  };
  const wybranaNoc = () => within(screen.getByRole("dialog")).getByRole("radio", { checked: true, name: /\d+\.11$/ });

  it("klik w pusty słupek otwiera okno z tą nocą, także starszą", async () => {
    pokaz(dane({ sleepLogs: [noc("2026-11-17")] }));
    await userEvent.click(screen.getByRole("button", { name: /^Noc na 6\.11: brak wpisu/ }));
    expect(screen.getByRole("dialog", { name: "Wpis snu" })).toBeInTheDocument();
    expect(wybranaNoc()).toHaveAccessibleName("pt. 6.11");
  });

  it("słupek działa z klawiatury i otwiera zapisaną noc do edycji", async () => {
    pokaz(dane({ sleepLogs: [noc("2026-11-16")] }));
    screen.getByRole("button", { name: /^Noc na 16\.11: 8:00 h/ }).focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Edytuj wpis snu" })).toBeInTheDocument();
  });

  it("„Nowy wpis” przy zapisanej dzisiejszej nocy otwiera najnowszą noc bez wpisu", async () => {
    pokaz(dane({ sleepLogs: [noc("2026-11-17"), noc("2026-11-15")] }));
    await userEvent.click(screen.getByRole("button", { name: "Nowy wpis" }));
    expect(screen.getByRole("dialog", { name: "Wpis snu" })).toBeInTheDocument();
    expect(wybranaNoc()).toHaveAccessibleName("pn. 16.11");
  });

  it("jedna noc: panel snu bez NaN, a bez dzisiejszej „Zapisz sen”", () => {
    const { container } = pokaz(dane({ sleepLogs: [noc("2026-11-16")] }));
    expect(container).not.toHaveTextContent(/NaN|Infinity/);
    expect(screen.getByRole("button", { name: "Zapisz sen" })).toBeInTheDocument();
  });

  it("„Cofnij” po „Przypomnij” przywraca starą godzinę", async () => {
    pokaz(zWnioskiem());
    await userEvent.click(screen.getByRole("button", { name: "Przypomnij o 22:30" }));
    expect(akcje.setHabitReminder).toHaveBeenLastCalledWith("h2", "22:30");
    expect(toast).toHaveBeenCalledTimes(1);
    await cofnij();
    expect(akcje.setHabitReminder).toHaveBeenLastCalledWith("h2", "21:30");
  });

  it("przy wyłączonych powiadomieniach toast prowadzi do Ustawień", async () => {
    pokaz(zWnioskiem({ habitPushOn: false }));
    await userEvent.click(screen.getByRole("button", { name: "Przypomnij o 22:30" }));
    await cofnij();
    expect(router.push).toHaveBeenCalledWith("/ustawienia/powiadomienia");
    const { cancel } = toast.mock.calls.at(-1)![1] as { cancel: { label: string; onClick: () => void } };
    expect(cancel.label).toBe("Cofnij");
    await act(async () => cancel.onClick());
    expect(akcje.setHabitReminder).toHaveBeenLastCalledWith("h2", "21:30");
  });

  it("po zapisie przypomnienia fokus przechodzi na „Skąd to wiem?”", async () => {
    pokaz(zWnioskiem());
    screen.getByRole("button", { name: "Przypomnij o 22:30" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Skąd to wiem?" })).toHaveFocus();
  });

  it("późna pora snu: przycisk i zapis mają tę samą godzinę tego samego wieczoru", async () => {
    pokaz(zWnioskiem({ sleepBedtime: "01:00" }));
    await userEvent.click(screen.getByRole("button", { name: "Przypomnij o 23:55" }));
    expect(akcje.setHabitReminder).toHaveBeenLastCalledWith("h2", "23:55");
  });

  it("„Dziś jeszcze nieodhaczony.” tylko przy nawyku z planu na dziś, bez odhaczenia", async () => {
    const { unmount } = pokaz(zWnioskiem());
    expect(screen.getByText(/Dziś jeszcze nieodhaczony\./)).toBeInTheDocument();
    await userEvent.click(pole("Czytanie"));
    expect(screen.queryByText(/Dziś jeszcze nieodhaczony\./)).not.toBeInTheDocument();
    unmount();

    // Wszystkie dni oprócz wtorku
    const bezWtorku = { validFrom: "2026-10-01", type: "weekdays" as const, weekdays: [1, 3, 4, 5, 6, 7], timesPerWeek: null };
    pokaz(zWnioskiem({ habits: [nawyk("h2", "Czytanie", { schedules: [bezWtorku] })] }));
    expect(screen.getByText(/śpisz średnio o/)).toBeInTheDocument();
    expect(screen.queryByText(/Dziś jeszcze nieodhaczony\./)).not.toBeInTheDocument();
  });

  it("nawyk, który ma już tę godzinę, nie dostaje przycisku", () => {
    pokaz(zWnioskiem({ habits: [nawyk("h2", "Czytanie", { remindAt: "22:30" })] }));
    expect(screen.getByRole("button", { name: "Skąd to wiem?" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Przypomnij o/ })).not.toBeInTheDocument();
  });

  it("podpowiedź z pustego stanu wypełnia okno", async () => {
    pokaz(dane({ habits: [], checks: [] }));
    await userEvent.click(screen.getByRole("button", { name: "Medytacja 10 min" }));
    const okno = within(screen.getByRole("dialog", { name: "Nowy nawyk" }));
    expect(okno.getByDisplayValue("Medytacja 10 min")).toBeInTheDocument();
    expect(okno.getByRole("radio", { name: "Liść" })).toBeChecked();
  });

  it("historia: czwarty nawyk jest pod „Więcej”, a przypięty wśród zakładek", async () => {
    pokaz(dane({ habits: [nawyk("a", "A1"), nawyk("b", "B1"), nawyk("c", "C1"), nawyk("d", "D1", { pinned: true })], checks: [] }));
    const historia = within(screen.getByRole("region", { name: /Historia nawyków/ }));
    expect(historia.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Wszystkie", "D1", "A1", "B1"]);
    await userEvent.click(historia.getByRole("button", { name: "Więcej" }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: "C1" }));
    expect(historia.getByText("dni z odhaczonym nawykiem")).toBeInTheDocument();
    // Przejście Tabem przez zakładki nie zmienia wyboru
    expect(historia.getByRole("button", { name: /wybrany: C1/ })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(historia.getAllByRole("tab")).toContain(document.activeElement);
    expect(historia.getByRole("button", { name: /wybrany: C1/ })).toBeInTheDocument();
  });

  it("historia: usunięcie wybranego nawyku wraca do „Wszystkie”", async () => {
    pokaz();
    const historia = within(screen.getByRole("region", { name: /Historia nawyków/ }));
    await userEvent.click(historia.getByRole("tab", { name: "Czytanie" }));
    expect(historia.getByRole("tab", { name: "Czytanie" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("button", { name: "Akcje: Czytanie" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Usuń nawyk" }));
    expect(historia.queryByRole("tab", { name: "Czytanie" })).not.toBeInTheDocument();
    expect(historia.getByRole("tab", { name: "Wszystkie" })).toHaveAttribute("aria-selected", "true");
    expect(historia.getByText("średnio zrobionych nawyków dziennie")).toBeInTheDocument();
    await cofnij();
  });

  it("odhaczenie z klawiatury w „Do zrobienia” nie gubi fokusu", async () => {
    pokaz();
    await userEvent.click(screen.getByRole("tab", { name: /Do zrobienia/ }));
    pole("Czytanie").focus();
    await userEvent.keyboard(" ");
    await vi.waitFor(() => expect(document.activeElement).toContainElement(screen.getByRole("tab", { name: /Do zrobienia/ })));
    expect(document.body).not.toHaveFocus();
  });
});
