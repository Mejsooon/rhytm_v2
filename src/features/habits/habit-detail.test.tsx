import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  akcje: {
    setHabitCheck: vi.fn(),
    setHabitProgress: vi.fn(),
    setHabitPinned: vi.fn(),
    setHabitArchived: vi.fn(),
    undoHabitArchive: vi.fn(),
    addHabitNote: vi.fn(),
    deleteHabitNote: vi.fn(),
    deleteHabit: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => akcje);

import { HabitDetail } from "./habit-detail";
import type { HabitDetailData } from "./load-habits";
import type { Habit, ScheduleVersion } from "./model";

const wersja = (validFrom: string, type: ScheduleVersion["type"], weekdays: number[] = [], timesPerWeek: number | null = null) => ({
  validFrom,
  type,
  weekdays,
  timesPerWeek,
});

// 17.11.2026 to wtorek; od 1.11 plan pn · śr · pt, wcześniej 3 razy w tygodniu
function dane(nawyk: Partial<Habit> = {}, zmiany: Partial<HabitDetailData> = {}): HabitDetailData {
  return {
    today: "2026-11-17",
    nowMin: 980,
    timezone: "Europe/Warsaw",
    weekStart: "mon",
    clock: "24",
    sleepGoalMin: 480,
    progress: [],
    series: [{ id: "b1", title: "Poranna rutyna", startMin: 420, durationMin: 30, color: null, weekdays: [1, 2, 3, 4, 5], until: null }],
    habitPushOn: true,
    todayCount: 1,
    habits: [
      {
        id: "h1",
        name: "Rozciąganie",
        remindAt: "07:25",
        showOnToday: true,
        createdAt: "",
        countsReading: false,
        icon: "act",
        color: "szalwia",
        links: [{ blockId: "b1", from: "2026-11-01", to: null }],
        schedules: [wersja("2026-10-01", "times_per_week", [], 3), wersja("2026-11-01", "weekdays", [1, 3, 5])],
        ...nawyk,
      },
    ],
    checks: ["2026-10-30", "2026-11-04", "2026-11-06", "2026-11-11", "2026-11-13", "2026-11-16"].map((date) => ({ habitId: "h1", date })),
    sleepLogs: [],
    notes: [{ id: "n1", date: "2026-11-16", text: "Po bieganiu idzie dużo łatwiej." }],
    ...zmiany,
  };
}

const dzien = (opis: string) => screen.getByRole("button", { name: new RegExp(`^${opis}`) });
const status = (nazwa: string) => screen.getByRole("radio", { name: nazwa });
const karta = (nazwa: string) => screen.getByRole("group", { name: nazwa });
const pole = () => screen.getByRole("textbox", { name: "Notatka do dnia" });
// „Cofnij” z ostatniego komunikatu
const cofnij = () => act(async () => (toast.mock.calls.at(-1)![1] as { action: { onClick: () => void } }).action.onClick());
const menu = async (pozycja: RegExp) => {
  await userEvent.click(screen.getByRole("button", { name: "Więcej akcji" }));
  await userEvent.click(screen.getByRole("menuitem", { name: pozycja }));
};

// Liczby bez animacji, żeby nowa wartość była od razu
vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} }));

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true });
});

describe("szczegóły nawyku: dzień", () => {
  it("na start wybrany jest ostatni dzień z planu; Pominięte i Cofnij", async () => {
    render(<HabitDetail data={dane()} />);
    expect(dzien("16 listopada")).toHaveAttribute("aria-pressed", "true");
    expect(within(karta("Seria")).getByText("3")).toBeInTheDocument();

    await userEvent.click(status("Pominięte"));
    expect(akcje.setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-16", false);
    expect(dzien("16 listopada, pominięte")).toBeInTheDocument();
    expect(within(karta("Seria")).getByText("0")).toBeInTheDocument();

    await cofnij();
    expect(akcje.setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-16", true);
    expect(status("Zrobione")).toBeChecked();
  });

  it("przyszły dzień i dzień poza planem nie mają przełącznika ani (w przyszłości) notatki", async () => {
    render(<HabitDetail data={dane()} />);
    await userEvent.click(dzien("18 listopada, przed Tobą"));
    expect(screen.queryByRole("radiogroup", { name: "Status dnia" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(dzien("12 listopada, poza harmonogramem"));
    expect(screen.queryByRole("radiogroup", { name: "Status dnia" })).toBeNull();
    expect(pole()).toBeInTheDocument();
  });

  it("odhaczenie spoza planu da się zdjąć, ale bez „Cofnij”", async () => {
    render(<HabitDetail data={dane({}, { checks: [{ habitId: "h1", date: "2026-11-12" }] })} />);
    await userEvent.click(dzien("12 listopada, zrobione"));
    await userEvent.click(status("Niezrobione"));
    expect(akcje.setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-12", false);
    expect(dzien("12 listopada, poza harmonogramem")).toBeInTheDocument();
    expect(toast.mock.calls.at(-1)![1]).toMatchObject({ action: undefined });
  });

  it("nawyk ilościowy: „Cofnij” oddaje część ilości", async () => {
    render(<HabitDetail data={dane({ goalQty: 2, goalUnit: "l" }, { progress: [{ habitId: "h1", date: "2026-11-09", qty: 1.5 }] })} />);
    await userEvent.click(dzien("9 listopada, pominięte, 1,5 z 2 l"));
    await userEvent.click(status("Zrobione"));
    expect(akcje.setHabitProgress).toHaveBeenLastCalledWith("h1", "2026-11-09", 2);
    await cofnij();
    expect(akcje.setHabitProgress).toHaveBeenLastCalledWith("h1", "2026-11-09", 1.5);
    expect(dzien("9 listopada, pominięte, 1,5 z 2 l")).toBeInTheDocument();
  });

  it("odznaczony dzień czytania: „Cofnij” oddaje zapisane minuty", async () => {
    akcje.setHabitProgress.mockResolvedValue({ ok: true, removedMinutes: 45 });
    render(<HabitDetail data={dane({ goalQty: 20, goalUnit: "min" })} />);
    await userEvent.click(status("Pominięte"));
    expect(akcje.setHabitProgress).toHaveBeenLastCalledWith("h1", "2026-11-16", 0);
    await cofnij();
    expect(akcje.setHabitCheck).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-16", true, 45);
  });

  it("część ilości → „Pominięte” → „Cofnij” oddaje część", async () => {
    render(<HabitDetail data={dane({ goalQty: 2, goalUnit: "l" }, { progress: [{ habitId: "h1", date: "2026-11-09", qty: 1.5 }] })} />);
    await userEvent.click(dzien("9 listopada, pominięte, 1,5 z 2 l"));
    await userEvent.click(status("Pominięte"));
    expect(akcje.setHabitProgress).toHaveBeenLastCalledWith("h1", "2026-11-09", 0);
    await cofnij();
    expect(akcje.setHabitProgress).toHaveBeenLastCalledWith("h1", "2026-11-09", 1.5);
    expect(dzien("9 listopada, pominięte, 1,5 z 2 l")).toBeInTheDocument();
  });

  it("północ nie zmienia dnia pod pisaną notatką ani po zmianie statusu", async () => {
    const codziennie = { schedules: [wersja("2026-11-01", "daily")] };
    const jutro = () => dane(codziennie, { today: "2026-11-18" });
    const pisze = render(<HabitDetail data={dane(codziennie)} />);
    await userEvent.type(pole(), "Le");
    pisze.rerender(<HabitDetail data={jutro()} />);
    await userEvent.type(pole(), "kko");
    expect(dzien("17 listopada")).toHaveAttribute("aria-pressed", "true");
    expect(pole()).toHaveValue("Lekko");
    pisze.unmount();

    const klika = render(<HabitDetail data={dane(codziennie)} />);
    await userEvent.click(status("Zrobione"));
    klika.rerender(<HabitDetail data={jutro()} />);
    expect(dzien("17 listopada")).toHaveAttribute("aria-pressed", "true");
  });

  it("miesiące: od startu nawyku do bieżącego, z wyborem dnia z planu", async () => {
    render(<HabitDetail data={dane()} />);
    const wstecz = screen.getByRole("button", { name: "Poprzedni miesiąc" });
    const dalej = screen.getByRole("button", { name: "Następny miesiąc" });
    await userEvent.click(dalej);
    expect(dzien("16 listopada")).toBeInTheDocument();
    await userEvent.click(wstecz);
    expect(dzien("31 października")).toHaveAttribute("aria-pressed", "true");
    expect(status("Niezrobione")).toBeChecked();
    await userEvent.click(wstecz);
    expect(dzien("31 października")).toBeInTheDocument();
  });
});

describe("szczegóły nawyku: notatki", () => {
  it("pusta notatka daje błąd i nic nie zapisuje", async () => {
    render(<HabitDetail data={dane()} />);
    await userEvent.click(dzien("13 listopada"));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj notatkę" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Wpisz treść notatki.");
    expect(akcje.addHabitNote).not.toHaveBeenCalled();
  });

  it("tekst przeżywa błąd i klik w inny dzień; drugi klik w trakcie zapisu nie dubluje", async () => {
    let odpowiedz!: (w: { ok: boolean; message?: string }) => void;
    akcje.addHabitNote.mockImplementation(() => new Promise((r) => (odpowiedz = r)));
    render(<HabitDetail data={dane()} />);
    await userEvent.click(dzien("13 listopada"));
    await userEvent.type(pole(), "Lekko");
    await userEvent.click(screen.getByRole("button", { name: "Dodaj notatkę" }));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj notatkę" }));
    expect(akcje.addHabitNote.mock.calls).toEqual([["h1", "2026-11-13", "Lekko"]]);
    await act(async () => odpowiedz({ ok: false, message: "Nie wyszło." }));
    expect(toast.error).toHaveBeenCalledWith("Nie wyszło.");
    await userEvent.click(dzien("11 listopada"));
    expect(pole()).toHaveValue("");
    await userEvent.click(dzien("13 listopada"));
    expect(pole()).toHaveValue("Lekko");
  });

  it("usunięcie od razu, „Cofnij” dodaje notatkę z powrotem do jej dnia", async () => {
    render(<HabitDetail data={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: /^Usuń notatkę/ }));
    expect(akcje.deleteHabitNote).toHaveBeenCalledWith("n1");
    expect(screen.queryByText(/Po bieganiu/)).toBeNull();
    // Przycisk zniknął, więc fokus został w panelu dnia
    expect(screen.getByRole("group", { name: "Dzień 16 listopada" })).toHaveFocus();
    await cofnij();
    expect(akcje.addHabitNote).toHaveBeenCalledWith("h1", "2026-11-16", "Po bieganiu idzie dużo łatwiej.");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("nieudane usunięcie przywraca notatkę; kilka notatek dnia ma osobne „Usuń”", async () => {
    akcje.deleteHabitNote.mockResolvedValue({ ok: false, message: "Nie wyszło." });
    const notes = [
      { id: "n1", date: "2026-11-16", text: "Pierwsza" },
      { id: "n2", date: "2026-11-16", text: "Druga" },
    ];
    render(<HabitDetail data={dane({}, { notes })} />);
    await userEvent.click(screen.getByRole("button", { name: "Usuń notatkę „Druga”" }));
    expect(akcje.deleteHabitNote).toHaveBeenCalledWith("n2");
    expect(screen.getAllByRole("button", { name: /^Usuń notatkę/ })).toHaveLength(2);
  });
});

describe("szczegóły nawyku: menu, okno usuwania i plan", () => {
  it("usuwanie: błąd zostaje w oknie, sukces wraca na listę", async () => {
    akcje.deleteHabit.mockResolvedValueOnce({ ok: false, message: "Nie wyszło." });
    render(<HabitDetail data={dane()} />);
    await menu(/Usuń nawyk/);
    const okno = screen.getByRole("alertdialog", { name: "Usunąć „Rozciąganie”?" });
    expect(okno).toHaveTextContent("6 odhaczeń i notatki (1)");
    expect(okno).toHaveTextContent("z bloku Poranna rutyna");
    await userEvent.click(within(okno).getByRole("button", { name: "Usuń na zawsze" }));
    expect(within(okno).getByRole("alert")).toHaveTextContent("Nie wyszło.");
    await userEvent.click(within(okno).getByRole("button", { name: "Usuń na zawsze" }));
    expect(router.push).toHaveBeenCalledWith("/nawyki");
  });

  it("„Archiwizuj” w oknie archiwizuje zamiast usuwać, „Cofnij” oddaje poprzedni stan", async () => {
    const undo = { day: "2026-11-17", schedules: [], showOnToday: true };
    akcje.setHabitArchived.mockResolvedValue({ ok: true, undo });
    render(<HabitDetail data={dane()} />);
    await menu(/Usuń nawyk/);
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Archiwizuj" }));
    expect(akcje.setHabitArchived.mock.calls[0].slice(0, 2)).toEqual(["h1", true]);
    expect(akcje.deleteHabit).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await cofnij();
    expect(akcje.undoHabitArchive).toHaveBeenCalledWith("h1", undo);
  });

  it("z archiwum: przywrócenie mówi, że nawyku nie widać na Dziś", async () => {
    akcje.setHabitArchived.mockResolvedValue({ ok: true, undo: {}, hiddenFromToday: true });
    const schedules = [wersja("2026-11-01", "daily"), wersja("2026-11-14", "paused")];
    render(<HabitDetail data={dane({ schedules })} />);
    expect(screen.queryByText(/zadanie w bloku Poranna rutyna ·/)).toBeNull();
    await menu(/Przywróć/);
    expect(akcje.setHabitArchived).toHaveBeenCalledWith("h1", false, { fitToday: true });
    expect(toast.mock.calls.at(-1)![0]).toMatch(/Nie pokazujemy go na Dziś/);
  });

  it("następny raz: blok z godziną, a po odhaczeniu dziś kolejny dzień", async () => {
    render(<HabitDetail data={dane({ schedules: [wersja("2026-11-01", "daily")] })} />);
    const nastepny = () => screen.getByRole("region", { name: /Następny raz/ });
    expect(nastepny()).toHaveTextContent("Wtorek, 17 listopada");
    expect(nastepny()).toHaveTextContent("Poranna rutyna · 07:00");
    await userEvent.click(status("Zrobione"));
    expect(nastepny()).toHaveTextContent("Środa, 18 listopada");
  });

  it("następny raz: po końcu serii bez bloku", () => {
    const bloki = dane().series.map((s) => ({ ...s, until: "2026-11-17" }));
    render(<HabitDetail data={dane({}, { series: bloki })} />);
    const nastepny = screen.getByRole("region", { name: /Następny raz/ });
    expect(nastepny).toHaveTextContent("Środa, 18 listopada");
    expect(nastepny).not.toHaveTextContent("Poranna rutyna");
  });

  it("8 tygodni: po zmianie planu bez jednego celu dla wszystkich", () => {
    const { unmount } = render(<HabitDetail data={dane({ schedules: [wersja("2026-09-01", "weekdays", [1, 3, 5])] })} />);
    expect(screen.getByRole("region", { name: /Ostatnie 8 tygodni/ })).toHaveTextContent(/kompletem 3 z 3/);
    unmount();
    render(<HabitDetail data={dane({ schedules: [wersja("2026-09-01", "daily"), wersja("2026-11-17", "weekdays", [1, 3, 5])] })} />);
    const tygodnie = screen.getByRole("region", { name: /Ostatnie 8 tygodni/ });
    expect(tygodnie).not.toHaveTextContent(/kompletem \d/);
    // Bieżący tydzień ma dwa harmonogramy, więc nagłówek nie podaje celu
    expect(tygodnie).not.toHaveTextContent(/cel \d/);
  });

  it("zmiana skuteczności tylko wobec całego poprzedniego okresu", async () => {
    const checks = ["2026-11-15", "2026-11-16", "2026-11-17"].map((date) => ({ habitId: "h1", date }));
    const od = (start: string) => dane({ schedules: [wersja(start, "daily")] }, { checks });
    const { rerender } = render(<HabitDetail data={od("2026-11-05")} />);
    await userEvent.click(screen.getByRole("radio", { name: "7 dni" }));
    expect(within(karta("Skuteczność")).queryByRole("img")).toBeNull();
    rerender(<HabitDetail data={od("2026-11-04")} />);
    expect(within(karta("Skuteczność")).getByRole("img")).toBeInTheDocument();
  });

  it("zakres zmienia tylko skuteczność; spadek czeka na odhaczenie dzisiejszego planu", async () => {
    const dni = Array.from({ length: 16 }, (_, i) => ({ habitId: "h1", date: `2026-11-${String(i + 1).padStart(2, "0")}` }));
    render(<HabitDetail data={dane({ schedules: [wersja("2026-11-01", "daily")] }, { checks: dni.filter((c) => c.date !== "2026-11-12") })} />);
    const lacznie = karta("Odhaczeń łącznie").textContent;
    await userEvent.click(screen.getByRole("radio", { name: "7 dni" }));
    expect(within(karta("Skuteczność")).getByText("71")).toBeInTheDocument();
    expect(within(karta("Skuteczność")).queryByRole("img")).toBeNull();
    await userEvent.click(status("Zrobione"));
    expect(within(karta("Skuteczność")).getByRole("img")).toHaveAccessibleName(/mniej niż w poprzednich 7 dniach/);
    await userEvent.click(status("Niezrobione"));
    await userEvent.click(screen.getByRole("radio", { name: "Od początku" }));
    expect(within(karta("Skuteczność")).queryByRole("img")).toBeNull();
    expect(karta("Odhaczeń łącznie").textContent).toBe(lacznie);
  });

  it("nawyk z jednego dnia i bez odhaczeń: same liczby, bez NaN", () => {
    render(<HabitDetail data={dane({ links: [], schedules: [wersja("2026-11-17", "daily")] }, { checks: [], notes: [] })} />);
    expect(screen.getByTestId("web-nawyk").textContent).not.toMatch(/NaN|undefined|Infinity/);
  });
});
