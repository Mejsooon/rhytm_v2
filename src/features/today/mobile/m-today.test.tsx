import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toggleTask, setHabitCheck, refresh, toastError } = vi.hoisted(() => ({
  toggleTask: vi.fn(),
  setHabitCheck: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("@/features/calendar/actions", () => ({
  createBlock: vi.fn(),
  changeOccurrence: vi.fn(),
}));
vi.mock("@/features/categories/actions", () => ({ createCategory: vi.fn() }));
vi.mock("@/features/tasks/actions", () => ({
  toggleTask,
  addTask: vi.fn(),
  deleteTask: vi.fn(),
}));
vi.mock("@/features/habits/actions", () => ({ setHabitCheck }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
}));

import {
  kategoria,
  trening,
  wystapienie,
} from "@/features/calendar/mobile/fixtures";
import type { Habit } from "@/features/habits/model";
import type { TaskRow } from "@/features/tasks/model";
import type { TodayData } from "../load-today";
import { TodayView } from "../today-view";
import { MToday } from "./m-today";

function zadanie(
  id: string,
  title: string,
  done: boolean,
  nadpisz: Partial<TaskRow> = {},
): TaskRow {
  return {
    id,
    user_id: "u1",
    title,
    done,
    due_date: "2026-11-17",
    block_id: "bx",
    position: 1,
    done_at: null,
    occurrence_date: "2026-11-17",
    created_at: null,
    ...nadpisz,
  };
}

function nawyk(
  id: string,
  name: string,
  schedule: Habit["schedules"][number],
  showOnToday = true,
): Habit {
  return {
    id,
    name,
    remindAt: null,
    showOnToday,
    createdAt: "2026-11-01T10:00:00Z",
    schedules: [schedule],
  };
}

const codziennie = {
  validFrom: "2026-11-01",
  type: "daily" as const,
  weekdays: [],
  timesPerWeek: null,
};

// Wtorek 17.11.2026, 10:20 (Warszawa), tydzień od poniedziałku 16.11
function dane(): TodayData {
  return {
    templates: [],
    firstSteps: { hidden: true, done: { profil: true, blok: true, nawyk: true, trening: true, push: true, strona: true } },
    hasStats: true,
    activityKinds: [],
    profile: {
      timezone: "Europe/Warsaw",
      weekStart: "mon",
      clock: "24",
      displayName: "Mejson",
      avatarPath: null,
      sleepGoalMin: 480,
      kmGoalOn: true,
      weeklyKmGoal: 25,
      workoutsGoalOn: false,
      weeklyWorkoutsGoal: 3,
      weightKg: null,
      sleepBedtime: "23:00",
    },
    today: "2026-11-17",
    nowMin: 10 * 60 + 20,
    weekStartDate: "2026-11-16",
    statuses: [],
    statusSince: "2026-01-01",
    blocks: [
      {
        id: "b1",
        start_local: "2026-11-17T09:30:00",
      } as TodayData["blocks"][number],
    ],
    occurrencesToday: [
      wystapienie(
        "b0:2026-11-17",
        "2026-11-17",
        8 * 60,
        30,
        "Poranna rutyna",
        null,
      ),
      wystapienie(
        "b1:2026-11-17",
        "2026-11-17",
        9 * 60 + 30,
        120,
        "rhytm — kod",
        "c1",
      ),
      wystapienie(
        "b2:2026-11-17",
        "2026-11-17",
        19 * 60,
        60,
        "Bazy danych — projekt",
        "c2",
      ),
    ],
    categories: [
      kategoria("c1", "Własne", "#15803d"),
      kategoria("c2", "Studia", "#0070f3"),
    ],
    tasks: [
      zadanie("t1", "Okno „+ Pole”", true, {
        block_id: "b1",
        occurrence_date: "2026-11-17",
        position: 1,
      }),
      zadanie("t2", "Testy RLS", false, {
        block_id: "b1",
        occurrence_date: "2026-11-17",
        position: 2,
      }),
      zadanie("t3", "Schemat ERD", false, {
        block_id: "b2",
        occurrence_date: "2026-11-17",
      }),
      // Zaległe — nie liczy się w kafelku dziś
      zadanie("t4", "Stare", false, { due_date: "2026-11-10" }),
    ],
    habits: [
      nawyk("h1", "Woda 2 l", codziennie),
      nawyk("h2", "Angielski", {
        validFrom: "2026-11-01",
        type: "times_per_week",
        weekdays: [],
        timesPerWeek: 4,
      }),
      nawyk("h3", "Rozciąganie", codziennie),
      // Ukryty na Dziś — liczy się w kafelku, ale nie ma go na liście
      nawyk("h4", "Ukryty", codziennie, false),
      // Tylko w soboty — dziś (wtorek) niezaplanowany
      nawyk("h5", "Sobotni", {
        validFrom: "2026-11-01",
        type: "weekdays",
        weekdays: [6],
        timesPerWeek: null,
      }),
    ],
    checks: new Map([
      // Woda: 15, 16 i 17.11 → seria 3 dni
      ["h1", new Set(["2026-11-15", "2026-11-16", "2026-11-17"])],
      // Angielski: 2 razy w tym tygodniu
      ["h2", new Set(["2026-11-16", "2026-11-17"])],
    ]),
    sleepLogs: [
      {
        date: "2026-11-17",
        sleptAt: "23:30",
        wokeAt: "06:42",
        feeling: null,
      } as TodayData["sleepLogs"][number],
    ],
    occurrences: [],
    tracked: { run: { on: true, goal: null }, gym: { on: true, goal: null } },
    sportItems: [
      // Wykonany bieg 18,4 km w poniedziałek
      trening({
        key: "s:s1",
        date: "2026-11-16",
        distanceKm: 18.4,
        durationS: 6000,
      }),
      // Plan na dziś o 16:00
      trening({
        key: "s:s2",
        sessionId: "s2",
        date: "2026-11-17",
        startMin: 16 * 60,
        durationMin: 60,
        title: "Bieg 10 km",
        planned: true,
        distanceKm: 10,
        durationS: null,
      }),
    ],
  };
}

function telefon() {
  return within(screen.getByTestId("m-dzis"));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-17T09:20:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

function propsMToday(d: TodayData, nadpisz: Partial<React.ComponentProps<typeof MToday>> = {}) {
  return {
    data: d,
    nowMin: d.nowMin,
    name: "Mejson",
    applyOptimistic: vi.fn(),
    onToggleHabit: vi.fn(),
    onQuickAdd: vi.fn(),
    onNewHabit: vi.fn(),
    ...nadpisz,
  };
}

// Dzisiejsze wystąpienia są też w oknie danych (podsumowanie i pasek dni liczą z `occurrences`)
function zOknem(d: TodayData): TodayData {
  return { ...d, occurrences: d.occurrencesToday };
}

describe("MToday", () => {
  it("drzewa web i telefonu są rozdzielone wyłącznie klasami 800 px", () => {
    render(<TodayView data={dane()} name="Mejson" />);
    expect(screen.getByTestId("m-dzis").className).toContain("min-[800px]:hidden");
    expect(screen.getByTestId("web-dzis").className).toContain("max-[799px]:hidden");
  });

  it("nagłówek: „Wtorek, 17 lis”, powitanie z liczbą bloków, szukaj i powiadomienia", () => {
    render(<TodayView data={zOknem(dane())} name="Mejson" />);
    const t = telefon();
    expect(t.getByRole("heading", { level: 1, name: "Wtorek, 17 lis" })).toBeInTheDocument();
    expect(t.getByText("Dzień dobry, Mejson · 1 z 2 bloków")).toBeInTheDocument();
    const szukaj = t.getByRole("link", { name: "Szukaj" });
    expect(szukaj).toHaveAttribute("href", "/szukaj");
    expect(szukaj.className).toContain("size-11");
    expect(t.getByRole("link", { name: /Powiadomienia/ })).toHaveAttribute("href", "/powiadomienia");
  });

  it("pasek dni tygodnia: siedem linków do dnia w kalendarzu, dziś zaznaczony", () => {
    render(<TodayView data={zOknem(dane())} name="Mejson" />);
    const dni = within(telefon().getByRole("group", { name: "Tydzień" })).getAllByRole("link");
    expect(dni).toHaveLength(7);
    expect(dni[1]).toHaveAttribute("aria-current", "date");
    expect(dni[1]).toHaveAttribute("href", "/kalendarz?widok=dzien&data=2026-11-17");
    expect(dni[1]).toHaveTextContent("wt17");
  });

  it("karta „w toku”: trwający blok z pozostałym czasem otwiera szczegóły", async () => {
    render(<TodayView data={zOknem(dane())} name="Mejson" />);
    const karta = telefon().getAllByRole("button").find((b) => b.textContent?.includes("w toku") && b.textContent?.includes("zostało"))!;
    expect(karta).toHaveTextContent("zostało 70 min");
    expect(karta).toHaveTextContent("rhytm — kod");
    await userEvent.click(karta);
    expect(await screen.findByRole("dialog", { name: "Szczegóły bloku" })).toBeInTheDocument();
  });

  it("podsumowanie: procent, cztery kafelki; „Miesiąc” zmienia tytuł", async () => {
    render(<TodayView data={zOknem(dane())} name="Mejson" />);
    const t = telefon();
    expect(t.getByRole("heading", { name: "Ten tydzień" })).toBeInTheDocument();
    expect(t.getByRole("img", { name: "50% bloków zrobione" })).toBeInTheDocument();
    expect(t.getAllByTestId("m-kafelek").map((k) => k.textContent?.split(/\d|—/)[0])).toEqual(["Treningi", "Bieg", "Nawyki", "Sen"]);
    await userEvent.click(t.getByRole("radio", { name: "Miesiąc" }));
    expect(t.getByRole("heading", { name: "Listopad" })).toBeInTheDocument();
  });

  it("kafelek Bieg pokazuje kilometry i cel, Sen średnią i cel", () => {
    render(<TodayView data={zOknem(dane())} name="Mejson" />);
    const kafelki = telefon().getAllByTestId("m-kafelek");
    expect(kafelki[1]).toHaveTextContent("Bieg18,4/ 25 km");
    expect(kafelki[3]).toHaveTextContent("Sen7:12śr. / 8:00");
  });

  it("plan dnia: oś czasu ze statusami (zrobiony, teraz, zaplanowany) i szczegółem pod nazwą", () => {
    render(<TodayView data={zOknem(dane())} name="Mejson" />);
    const plan = telefon().getByRole("region", { name: "Plan dnia" });
    expect(within(plan).getAllByRole("listitem").map((l) => l.textContent)).toEqual([
      "08:00Poranna rutynaBez kategorii · 30 min",
      "09:30rhytm — kodWłasne · w toku · 1/2 zadańteraz",
      "16:00Bieg 10 kmSport · 1 h",
      "19:00Bazy danych — projektStudia · 0/1 zadań",
    ]);
    // Znaczniki statusu po prawej (dostępne jako obrazki z opisem)
    expect(within(plan).getAllByRole("img").map((i) => i.getAttribute("aria-label"))).toEqual([
      "Zrobiony",
      "Zaplanowany",
      "Zaplanowany",
    ]);
    expect(within(plan).getByText("4")).toBeInTheDocument();
    expect(within(plan).getByRole("link", { name: "Kalendarz" })).toHaveAttribute("href", "/kalendarz?widok=dzien");
  });

  it("pominięty blok (zadania, żadne zrobione, po czasie) jest przekreślony i przygaszony", () => {
    const d = zOknem(dane());
    d.nowMin = 21 * 60;
    render(<TodayView data={d} name="Mejson" />);
    const wiersz = within(telefon().getByRole("region", { name: "Plan dnia" })).getByText("Bazy danych — projekt").closest("li")!;
    expect(wiersz).toHaveTextContent("pominięty");
    expect(wiersz.className).toContain("opacity-55");
    expect(within(wiersz).getByText("Bazy danych — projekt")).toHaveClass("line-through");
  });

  it("„Nawyki dziś”: wiersze z kółkiem, serią i licznikiem „x/y”", () => {
    render(<TodayView data={dane()} name="Mejson" />);
    const sekcja = telefon().getByRole("region", { name: "Nawyki dziś" });
    const kolka = within(sekcja).getAllByRole("button");
    expect(kolka.map((k) => k.getAttribute("aria-label"))).toEqual(["Woda 2 l", "Angielski", "Rozciąganie"]);
    expect(kolka[0]).toHaveAttribute("aria-pressed", "true");
    expect(kolka[2]).toHaveAttribute("aria-pressed", "false");
    expect(within(sekcja).getByText("seria 3")).toBeInTheDocument();
    // Odhaczone dziś: Woda i Angielski
    expect(within(sekcja).getByText("2/3")).toBeInTheDocument();
    expect(within(sekcja).getByRole("link", { name: "Wszystkie" })).toHaveAttribute("href", "/nawyki");
  });

  it("odhaczenie nawyku zmienia od razu kółko i licznik; błąd cofa i pokazuje toast", async () => {
    let zakoncz: (v: { ok: boolean }) => void = () => {};
    setHabitCheck.mockReturnValue(new Promise((r) => { zakoncz = r; }));
    render(<TodayView data={dane()} name="Mejson" />);
    const sekcja = telefon().getByRole("region", { name: "Nawyki dziś" });
    const kolko = within(sekcja).getByRole("button", { name: "Rozciąganie" });
    await userEvent.click(kolko);
    expect(setHabitCheck).toHaveBeenCalledWith("h3", "2026-11-17", true);
    expect(kolko).toHaveAttribute("aria-pressed", "true");
    expect(within(sekcja).getByText("3/3")).toBeInTheDocument();
    expect(within(sekcja).getByText("seria 1")).toBeInTheDocument();

    zakoncz({ ok: false });
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie."));
    expect(kolko).toHaveAttribute("aria-pressed", "false");
    expect(within(sekcja).getByText("2/3")).toBeInTheDocument();
  });

  it("więcej niż pięć nawyków: pięć wierszy i „Pokaż wszystkie (n)”", async () => {
    const d = dane();
    d.habits = Array.from({ length: 7 }, (_, i) => nawyk(`x${i}`, `Nawyk ${i + 1}`, codziennie));
    d.checks = new Map();
    render(<TodayView data={d} name="Mejson" />);
    const sekcja = telefon().getByRole("region", { name: "Nawyki dziś" });
    expect(within(sekcja).queryByRole("button", { name: "Nawyk 6" })).not.toBeInTheDocument();
    await userEvent.click(within(sekcja).getByRole("button", { name: "Pokaż wszystkie (7)" }));
    expect(within(sekcja).getByRole("button", { name: "Nawyk 7" })).toBeInTheDocument();
  });

  it("karta snu z ostatniej nocy prowadzi do Nawyków", () => {
    render(<TodayView data={dane()} name="Mejson" />);
    const karta = telefon().getByRole("link", { name: /Sen: 7:12/ });
    expect(karta).toHaveAttribute("href", "/nawyki");
    expect(karta).toHaveTextContent("23:30 → 06:42");
  });

  it("stuknięcie bloku otwiera szczegóły; zadania odhaczają się optymistycznie, a błąd cofa zmianę", async () => {
    toggleTask.mockResolvedValue({ ok: false, message: "x" });
    render(<TodayView data={dane()} name="Mejson" />);
    const plan = telefon().getByRole("region", { name: "Plan dnia" });
    await userEvent.click(within(plan).getByRole("button", { name: /rhytm — kod/ }));
    const szczegoly = await screen.findByRole("dialog", { name: "Szczegóły bloku" });
    expect(within(szczegoly).getByText("Zadania · 1 z 2")).toBeInTheDocument();
    const testy = within(szczegoly).getByRole("checkbox", { name: "Testy RLS" });
    expect(testy).toHaveAttribute("aria-checked", "false");
    await userEvent.click(testy);
    expect(toggleTask).toHaveBeenCalledWith({ id: "t2", done: true });
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie."));
    expect(testy).toHaveAttribute("aria-checked", "false");
  });

  it("„Edytuj” w szczegółach otwiera arkusz bloku w trybie edycji", async () => {
    render(<TodayView data={dane()} name="Mejson" />);
    const plan = telefon().getByRole("region", { name: "Plan dnia" });
    await userEvent.click(within(plan).getByRole("button", { name: /rhytm — kod/ }));
    const szczegoly = await screen.findByRole("dialog", { name: "Szczegóły bloku" });
    await userEvent.click(within(szczegoly).getByRole("button", { name: "Edytuj" }));
    const arkusz = await screen.findByRole("dialog", { name: "Edytuj blok" });
    expect(within(arkusz).getByDisplayValue("rhytm — kod")).toBeInTheDocument();
    await userEvent.click(within(arkusz).getAllByRole("button", { name: "Anuluj" })[0]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("pusty dzień: „Nie masz jeszcze bloków na dziś.”, „Dodaj pierwszy blok” i „Dodaj nawyk”", async () => {
    const d = dane();
    d.occurrencesToday = [];
    d.sportItems = [];
    d.habits = [];
    d.tasks = [];
    const onNewHabit = vi.fn();
    render(<MToday {...propsMToday(d, { onNewHabit })} />);
    expect(screen.getByText("Nie masz jeszcze bloków na dziś.")).toBeInTheDocument();
    expect(screen.getByText("Brak nawyków")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(onNewHabit).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Dodaj pierwszy blok" }));
    expect(await screen.findByRole("dialog", { name: "Nowy blok" })).toBeInTheDocument();
  });

  it("nowe konto (MNEmptyToday): powitanie, lista kroków zamiast statystyk i nawyków", () => {
    const d = dane();
    d.occurrencesToday = d.occurrencesToday.slice(2);
    render(
      <MToday {...propsMToday(d, { noweKonto: true, firstSteps: <section aria-label="Pierwsze kroki">kroki</section> })} />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Cześć, Mejson!" })).toBeInTheDocument();
    expect(screen.getByText("Zacznijmy od podstaw.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pierwsze kroki" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Ten tydzień" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Nawyki dziś" })).not.toBeInTheDocument();
    expect(screen.getByText(/Reszta dnia jest wolna/)).toBeInTheDocument();
  });

  it("pływający „+” (Szybko dodaj) woła onQuickAdd", async () => {
    const onQuickAdd = vi.fn();
    render(<MToday {...propsMToday(dane(), { onQuickAdd })} />);
    const plus = screen.getByRole("button", { name: "Szybko dodaj" });
    expect(plus.className).toContain("m-fab");
    await userEvent.click(plus);
    expect(onQuickAdd).toHaveBeenCalledTimes(1);
  });
});

describe("MToday — nawyk z celem „Ilość”", () => {
  it("stuknięcie otwiera okienko zamiast odhaczać całość", async () => {
    const d = dane();
    d.habits = [{ ...nawyk("h1", "Woda", codziennie), goalQty: 2, goalUnit: "l" }];
    d.checks = new Map();
    d.progress = [{ habitId: "h1", qty: 1 }];
    render(<TodayView data={d} name="Mejson" />);
    const kolko = within(screen.getByTestId("m-dzis")).getByRole("button", { name: "Woda" });
    await userEvent.click(kolko);
    expect(screen.getByRole("dialog", { name: "Ilość: Woda" })).toBeInTheDocument();
    expect(setHabitCheck).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Ilość: Woda" })).not.toBeInTheDocument();
  });
});
