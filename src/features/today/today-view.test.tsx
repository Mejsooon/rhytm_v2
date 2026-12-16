import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  replace,
  createBlock,
  changeOccurrence,
  createCategory,
  refresh,
  toggleTask,
  setHabitCheck,
  setHabitProgress,
  createHabit,
  openGymLog,
  setBlockStatus,
  moveOccurrence,
  saveDaySummary,
  finishBlock,
  undoFinishBlock,
  restoreOccurrence,
  insertFromTemplate,
  toast,
  changeEntries,
  undoEntries,
} = vi.hoisted(() => ({
  changeEntries: vi.fn(),
  undoEntries: vi.fn(),
  restoreOccurrence: vi.fn(),
  insertFromTemplate: vi.fn(),
  finishBlock: vi.fn(),
  undoFinishBlock: vi.fn(),
  setBlockStatus: vi.fn(),
  moveOccurrence: vi.fn(),
  saveDaySummary: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
  openGymLog: vi.fn(),
  replace: vi.fn(),
  createBlock: vi.fn(),
  changeOccurrence: vi.fn(),
  createCategory: vi.fn(),
  refresh: vi.fn(),
  toggleTask: vi.fn(),
  setHabitCheck: vi.fn(),
  setHabitProgress: vi.fn(),
  createHabit: vi.fn(),
}));
vi.mock("@/features/calendar/actions", () => ({
  createBlock,
  changeOccurrence,
}));
vi.mock("@/features/categories/actions", () => ({ createCategory }));
vi.mock("@/features/travel/actions", () => ({}));
vi.mock("@/features/food/entry-actions", () => ({ changeEntries, undoEntries }));
vi.mock("@/features/tasks/actions", () => ({
  toggleTask,
  addTask: vi.fn(),
  deleteTask: vi.fn(),
}));
vi.mock("@/features/habits/actions", () => ({
  setHabitCheck,
  setHabitProgress,
  createHabit,
  updateHabit: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("./status-actions", () => ({
  setBlockStatus,
  moveOccurrence,
  saveDaySummary,
  finishBlock,
  undoFinishBlock,
  extendOccurrence: vi.fn(),
  restoreOccurrence,
  insertFromTemplate,
}));
vi.mock("@/features/sport/gym-actions", async (oryginal) => ({ ...(await oryginal<object>()), openGymLog }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace }),
}));

import type { Occurrence } from "@/features/calendar/occurrences";
import type { Habit } from "@/features/habits/model";
import type { TodayData } from "./load-today";
import { todayTripData } from "./test-trip";
import { TodayView } from "./today-view";

// Wtorek 17.11.2026, 10:20, tydzień od poniedziałku 16.11
function dane(): TodayData {
  return {
    trip: null,
    meals: [],
    projects: [],
    blockProjects: new Map(),
    templates: [],
    firstSteps: { hidden: true, done: { profil: true, blok: true, nawyk: true, trening: true, push: true, strona: true } },
    hasStats: true,
    activityKinds: [],
    profile: {
      timezone: "Europe/Warsaw",
      weekStart: "mon",
      clock: "24",
      currency: "zł",
      displayName: "Mejson",
      avatarPath: null,
      sleepGoalMin: 480,
      kmGoalOn: true,
      weeklyKmGoal: 25,
      workoutsGoalOn: false,
      weeklyWorkoutsGoal: 3,
      weightKg: null,
      sleepBedtime: "23:00",
      confirmAsk: true,
      eveningSummary: true,
      eveningSummaryMin: 1260,
      autoRoutines: true,
    },
    today: "2026-11-17",
    nowMin: 10 * 60 + 20,
    weekStartDate: "2026-11-16",
    renewal: null,
    statuses: [],
    statusSince: "2026-01-01",
    blocks: [],
    occurrencesToday: [],
    categories: [],
    tasks: [
      {
        id: "t1",
        user_id: "u1",
        title: "Zrobione",
        done: true,
        due_date: "2026-11-17",
        block_id: "bx",
        position: 1,
        done_at: null,
        occurrence_date: "2026-11-17",
        created_at: null,
        project_task_id: null,
      },
      {
        id: "t2",
        user_id: "u1",
        title: "Niezrobione",
        done: false,
        due_date: "2026-11-18",
        block_id: "bx",
        position: 2,
        done_at: null,
        occurrence_date: "2026-11-18",
        created_at: null,
        project_task_id: null,
      },
    ],
    habits: [],
    checks: new Map(),
    sleepLogs: [],
    occurrences: [],
    tracked: { run: { on: true, goal: null }, gym: { on: true, goal: null } },
    sportItems: [],
  };
}

// Nawyk codzienny od 1.11
function nawyk(id: string, name: string): Habit {
  return {
    id,
    name,
    remindAt: null,
    showOnToday: true,
    createdAt: "2026-11-01T10:00:00Z",
    countsReading: false,
    icon: "act",
    color: "szalwia",
    links: [],
    schedules: [
      {
        validFrom: "2026-11-01",
        type: "daily",
        weekdays: [],
        timesPerWeek: null,
      },
    ],
  };
}

// Wystąpienie bloku (jednorazowe)
function wyst(blockId: string, date: string, startMin: number, durationMin: number, title: string, categoryId: string | null = null): Occurrence {
  return {
    key: `${blockId}:${date}`,
    blockId,
    date,
    startMin,
    durationMin,
    title,
    categoryId,
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
  };
}

// Dzień z blokami: „Bieg 10 km” trwa (10:00–11:00), „Wykład — Systemy operacyjne” wczoraj i „rhytm — kod”
// dziś rano czekają na potwierdzenie, „Nauka” po południu zaplanowana
function pelne(): TodayData {
  const d = dane();
  d.statusSince = "2026-11-01";
  d.categories = [
    { id: "sport", name: "Sport", color: "#C2410C", created_at: null, hidden: false, is_system: false, position: 0, user_id: "u1" },
  ];
  d.occurrences = [
    wyst("w1", "2026-11-16", 9 * 60, 90, "Wykład — Systemy operacyjne"),
    wyst("k1", "2026-11-17", 7 * 60, 60, "rhytm — kod"),
    wyst("r1", "2026-11-17", 10 * 60, 60, "Bieg 10 km", "sport"),
    wyst("n1", "2026-11-17", 16 * 60, 60, "Nauka"),
  ];
  d.occurrencesToday = d.occurrences.filter((o) => o.date === "2026-11-17");
  return d;
}

beforeEach(() => {
  vi.clearAllMocks();
  // Zegar: 17.11.2026 10:20 w Warszawie (09:20 UTC); udajemy tylko Date, żeby userEvent działał
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-17T09:20:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("TodayView — ?szybko=blok", () => {
  it("na webie otwiera okno nowego bloku i czyści adres", async () => {
    render(<TodayView data={dane()} name="Mejson" openOnLoad="blok" />);
    expect(
      await screen.findByRole("dialog", { name: "Nowy blok" }),
    ).toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith("/dzis");
  });

  it("?szybko=dodaj prosi powłokę o szybkie dodawanie z tekstem z okna szukania", async () => {
    sessionStorage.setItem("rhytm_szybko", "bieg 10 km");
    const sluchacz = vi.fn();
    window.addEventListener("rhytm:szybko", sluchacz);
    render(<TodayView data={dane()} name="Mejson" openOnLoad="dodaj" />);
    await waitFor(() => expect(sluchacz).toHaveBeenCalledTimes(1));
    window.removeEventListener("rhytm:szybko", sluchacz);
    expect(sluchacz.mock.calls[0][0].detail).toEqual({ tekst: "bieg 10 km" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(sessionStorage.getItem("rhytm_szybko")).toBeNull();
  });

  it("?szybko=trening bez prośby z aplikacji (sam adres) niczego nie tworzy", () => {
    sessionStorage.clear();
    render(<TodayView data={dane()} name="Mejson" openOnLoad="trening" />);
    expect(openGymLog).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith("/dzis");
  });

  it("bez parametru nic się nie otwiera i adres zostaje", () => {
    render(<TodayView data={dane()} name="Mejson" />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});


// Zadanie wystąpienia bloku
function zadanie(id: string, blockId: string, date: string, title: string, done: boolean, position: number) {
  return { id, user_id: "u1", title, done, due_date: date, block_id: blockId, position, done_at: null, occurrence_date: date, created_at: null, project_task_id: null };
}

describe("TodayView — kartka odnowienia", () => {
  it("kwota w walucie z profilu", () => {
    const d = dane();
    const renewal = {
      rowId: "s1", name: "Netflix", initials: "N", kind: { id: null, label: "Inne" }, price: 4300, cycle: "month" as const, anchor: "2026-11-18",
      next: "2026-11-18", days: 1, active: true, soon: true, remind: true, accountId: null, createdOn: "2026-10-05",
    };
    render(<TodayView data={{ ...d, profile: { ...d.profile, currency: "€" }, renewal }} name="Mejson" />);
    expect(screen.getByRole("link", { name: /Netflix/ })).toHaveTextContent("43,00 €");
  });
});

describe("TodayView — Przebieg dnia", () => {
  it("bloki bez kategorii też da się przefiltrować", async () => {
    render(<TodayView data={pelne()} name="Mejson" />);
    const wiersz = (nazwa: RegExp) => screen.getByText(nazwa, { selector: "b" }).closest("li")!;
    const segment = screen.getByRole("button", { name: "Pokaż tylko: Bez kategorii (Nauka)" });
    expect(segment).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(segment);
    expect(wiersz(/^Nauka/)).not.toHaveAttribute("aria-hidden");
    expect(wiersz(/^Bieg 10 km/)).toHaveAttribute("aria-hidden", "true");
  });

  it("segment paska filtruje wiersze do jednej kategorii, „Usuń filtr” przywraca wszystkie", async () => {
    render(<TodayView data={pelne()} name="Mejson" />);
    const wiersz = (nazwa: RegExp) => screen.getByText(nazwa, { selector: "b" }).closest("li")!;
    await userEvent.click(screen.getByRole("button", { name: "Pokaż tylko: Sport (Bieg 10 km)" }));
    expect(wiersz(/^Bieg 10 km/)).not.toHaveAttribute("aria-hidden");
    expect(wiersz(/^Nauka/)).toHaveAttribute("aria-hidden", "true");
    // Ta sama etykieta ma wciśnięty segment; przycisk w nagłówku nie ma aria-pressed
    const wyczysc = screen.getAllByRole("button", { name: "Usuń filtr: Sport" }).find((el) => !el.hasAttribute("aria-pressed"))!;
    await userEvent.click(wyczysc);
    expect(wiersz(/^Nauka/)).not.toHaveAttribute("aria-hidden");
  });

  it("✓ przy bloku z wczoraj zapisuje „zrobione” i pokazuje toast z „Cofnij”, który przywraca poprzedni status", async () => {
    setBlockStatus.mockResolvedValue({ ok: true });
    render(<TodayView data={pelne()} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zrobione: Wykład — Systemy operacyjne" }));
    expect(setBlockStatus).toHaveBeenCalledWith({ blockId: "w1", date: "2026-11-16", status: "done", reason: null });
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Wykład — Systemy operacyjne (wczoraj) · zrobione", expect.anything()),
    );
    // Wiersz z wczoraj znika od razu (optymistycznie)
    expect(screen.queryByRole("button", { name: "Zrobione: Wykład — Systemy operacyjne" })).not.toBeInTheDocument();
    const cofnij = toast.mock.calls[0][1].action.onClick as () => void;
    act(() => cofnij());
    expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "w1", date: "2026-11-16", status: null, reason: null });
  });

  it("klik w nazwę rozwija zadania bloku (otwarty jeden naraz), odhaczenie woła toggleTask", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    const d = pelne();
    d.tasks = [
      zadanie("r-a", "r1", "2026-11-17", "Rozgrzewka", true, 1),
      zadanie("n-a", "n1", "2026-11-17", "Fiszki", false, 1),
    ];
    render(<TodayView data={d} name="Mejson" />);
    // Trwający blok jest rozwinięty na start
    const bieg = screen.getByRole("button", { name: /^Bieg 10 km/ });
    const nauka = screen.getByRole("button", { name: /^Nauka/ });
    expect(bieg).toHaveAttribute("aria-expanded", "true");
    expect(nauka).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(nauka);
    expect(nauka).toHaveAttribute("aria-expanded", "true");
    expect(bieg).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Fiszki" }));
    expect(toggleTask).toHaveBeenCalledWith({ id: "n-a", done: true });
    expect(screen.getByRole("button", { name: "Odznacz: Fiszki" })).toHaveAttribute("aria-pressed", "true");
  });

  it("„Zakończ” z niezrobionym zadaniem: okno, „Przenieś na jutro” i „Częściowo” → finishBlock; „Cofnij” → undoFinishBlock", async () => {
    const undo = { status: null, movedIds: ["r-b"], dueDate: "2026-11-17", deleted: [] };
    finishBlock.mockResolvedValue({ ok: true, moved: 1, undo });
    undoFinishBlock.mockResolvedValue({ ok: true });
    const d = pelne();
    // Jutro ten sam blok: cel „Przenieś na jutro”
    d.occurrences.push(wyst("r1", "2026-11-18", 10 * 60, 60, "Bieg 10 km", "sport"));
    d.tasks = [
      zadanie("r-a", "r1", "2026-11-17", "Rozgrzewka", true, 1),
      zadanie("r-b", "r1", "2026-11-17", "8 km w tempie", false, 2),
    ];
    render(<TodayView data={d} name="Mejson" />);

    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const okno = await screen.findByRole("dialog", { name: "Zakończyć „Bieg 10 km”?" });
    expect(within(okno).getByRole("radio", { name: /^Przenieś na jutro/ })).toBeChecked();
    await userEvent.click(within(okno).getByRole("button", { name: "Zakończ blok" }));

    expect(finishBlock).toHaveBeenCalledWith({
      blockId: "r1",
      date: "2026-11-17",
      status: "partial",
      rest: { kind: "move", to: { blockId: "r1", date: "2026-11-18" } },
    });
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Bieg 10 km · częściowo zrobiony · 1 zadanie → jutro", expect.anything()),
    );
    const cofnij = toast.mock.calls.at(-1)![1].action.onClick as () => void;
    act(() => cofnij());
    expect(undoFinishBlock).toHaveBeenCalledWith({ blockId: "r1", date: "2026-11-17", undo });
  });

  it("błąd zapisu statusu bloku: toast z Ponów, Ponów woła akcję drugi raz", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };
    finishBlock.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, moved: 0, undo });
    const d = pelne();
    d.tasks = [zadanie("r-a", "r1", "2026-11-17", "Rozgrzewka", true, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ action: expect.objectContaining({ label: "Ponów" }) })));
    const ponow = toast.error.mock.calls.at(-1)![1].action.onClick as () => void;
    act(() => ponow());
    await waitFor(() => expect(finishBlock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Bieg 10 km · zrobione, 40 min przed czasem", expect.anything()));
  });

  it("błąd odhaczenia w oknie „Zakończyć…?”: Ponów dokańcza odhaczenia i kończy blok", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };
    toggleTask.mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo });
    const d = pelne();
    d.tasks = [zadanie("r-a", "r1", "2026-11-17", "Rozgrzewka", false, 1), zadanie("r-b", "r1", "2026-11-17", "Bieg", false, 2)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const okno = await screen.findByRole("dialog", { name: "Zakończyć „Bieg 10 km”?" });
    await userEvent.click(within(okno).getByRole("button", { name: "Odhacz: Rozgrzewka" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Odhacz: Bieg" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Zakończ jako zrobiony" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(finishBlock).not.toHaveBeenCalled();
    act(() => toast.error.mock.calls.at(-1)![1].action.onClick());
    await waitFor(() => expect(finishBlock).toHaveBeenCalledTimes(1));
    expect(toggleTask).toHaveBeenCalledTimes(3);
  });

  it("zadanie odhaczone w oknie „Zakończyć…?” zapisuje się przed finishBlock, a „Cofnij” je odznacza", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };
    toggleTask.mockResolvedValue({ ok: true });
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo });
    undoFinishBlock.mockResolvedValue({ ok: true });
    const d = pelne();
    d.tasks = [zadanie("r-a", "r1", "2026-11-17", "Rozgrzewka", false, 1)];
    render(<TodayView data={d} name="Mejson" />);

    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const okno = await screen.findByRole("dialog", { name: "Zakończyć „Bieg 10 km”?" });
    await userEvent.click(within(okno).getByRole("button", { name: "Odhacz: Rozgrzewka" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Zakończ jako zrobiony" }));

    expect(toggleTask).toHaveBeenCalledWith({ id: "r-a", done: true });
    await waitFor(() =>
      expect(finishBlock).toHaveBeenCalledWith({ blockId: "r1", date: "2026-11-17", status: "done", rest: null }),
    );
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Bieg 10 km · zrobiony", expect.anything()));
    const cofnij = toast.mock.calls.at(-1)![1].action.onClick as () => void;
    act(() => cofnij());
    expect(toggleTask).toHaveBeenLastCalledWith({ id: "r-a", done: false });
    expect(undoFinishBlock).toHaveBeenCalledWith({ blockId: "r1", date: "2026-11-17", undo });
  });

  it("„Zakończ”, gdy wszystkie zadania zrobione, kończy blok od razu jako zrobiony", async () => {
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo: { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] } });
    const d = pelne();
    d.tasks = [zadanie("r-a", "r1", "2026-11-17", "Rozgrzewka", true, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(finishBlock).toHaveBeenCalledWith({ blockId: "r1", date: "2026-11-17", status: "done", rest: null });
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Bieg 10 km · zrobione, 40 min przed czasem", expect.anything()),
    );
  });

  it("odhaczenie nawyku z godziną w tabeli woła setHabitCheck", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    const d = dane();
    d.habits = [{ ...nawyk("h1", "Czytanie"), remindAt: "21:30" }];
    render(<TodayView data={d} name="Mejson" />);
    const lista = within(screen.getByRole("list", { name: "Plan dnia w kolejności godzin" }));
    await userEvent.click(lista.getByRole("button", { name: "Odhacz: Czytanie" }));
    expect(setHabitCheck).toHaveBeenCalledWith("h1", "2026-11-17", true);
    expect(lista.getByRole("button", { name: "Odznacz: Czytanie" })).toHaveAttribute("aria-pressed", "true");
  });

  it("„Dodaj blok” otwiera okno na najbliższą pełną godzinę, a zapis odświeża stronę", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    render(<TodayView data={dane()} name="Mejson" />);
    // Pierwszy to przycisk paska górnego (drugi może być w belce dnia wolnego)
    await userEvent.click(screen.getAllByRole("button", { name: "Dodaj blok" })[0]);
    const okno = await screen.findByRole("dialog", { name: "Nowy blok" });
    expect(within(okno).getByRole("button", { name: "Od" })).toHaveTextContent("11:00");
    await userEvent.type(within(okno).getByLabelText("Tytuł"), "Algebra");
    await userEvent.click(within(okno).getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Algebra", date: "2026-11-17", startMin: 11 * 60, durationMin: 60 }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("zegar co minutę; po północy jedno odświeżenie", () => {
    vi.useFakeTimers();
    // 10:20:45 — następna pełna minuta za 15 s
    vi.setSystemTime(new Date("2026-11-17T09:20:45Z"));
    const d = dane();
    // Blok 10:00–10:22: o 10:22 przestaje trwać i czeka na potwierdzenie
    d.occurrences = [wyst("b1", "2026-11-17", 10 * 60, 22, "rhytm — kod")];
    render(<TodayView data={d} name="Mejson" />);
    expect(screen.getByRole("button", { name: "Zakończ" })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(75_000);
    });
    // Tryb „koniec bloku”: panel „Sugestia” z „Zrobione” i „Później”
    expect(screen.getByRole("button", { name: "Później" })).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();

    // Przeskok za północ (Warszawa): następny tik widzi inny dzień → jedno odświeżenie
    vi.setSystemTime(new Date("2026-11-17T23:00:30Z"));
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

// Klik „Cofnij” w ostatnim toaście z akcją
function cofnijOstatni() {
  const z = toast.mock.calls.filter((c: unknown[]) => (c[1] as { action?: unknown } | undefined)?.action).at(-1);
  return (z![1] as { action: { onClick: () => unknown } }).action.onClick();
}

describe("TodayView — tryby", () => {
  it("koniec bloku: panel „Sugestia”, „Później” go chowa i zostawia „potwierdź później”", async () => {
    const d = dane();
    d.statusSince = "2026-11-01";
    d.occurrences = [wyst("k1", "2026-11-17", 9 * 60, 60, "rhytm — kod")];
    render(<TodayView data={d} name="Mejson" />);
    expect(screen.getByText("Sugestia: zrobiony.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Później" }));
    expect(toast).toHaveBeenCalledWith("Później zapytamy ponownie", { duration: 6000 });
    expect(screen.queryByRole("button", { name: "Później" })).not.toBeInTheDocument();
    expect(screen.getByText("potwierdź później")).toBeInTheDocument();
  });

  it("dzień wolny: „Na dziś” przenosi blok z planu na dziś, „Dodane” cofa przeniesienie", async () => {
    moveOccurrence.mockResolvedValue({ ok: true });
    restoreOccurrence.mockResolvedValue({ ok: true });
    const d = dane();
    d.statusSince = "2026-11-01";
    d.occurrences = [wyst("b1", "2026-11-18", 18 * 60, 60, "Bieg 10 km")];
    render(<TodayView data={d} name="Mejson" />);
    expect(screen.getByText("Wolny dzień")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Na dziś" }));
    expect(moveOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      to: { date: "2026-11-17", startMin: 18 * 60 },
      scope: "all",
    });
    expect(toast).toHaveBeenCalledWith("„Bieg 10 km” na dziś, 18:00–19:00", expect.objectContaining({ duration: 6000 }));
    const dodane = screen.getByRole("button", { name: "Dodane" });
    expect(dodane).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(dodane);
    expect(restoreOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "b1", date: "2026-11-17", to: { date: "2026-11-18", startMin: 18 * 60, durationMin: 60 } }),
    );
    expect(await screen.findByRole("button", { name: "Na dziś" })).toBeInTheDocument();
  });

  it("dzień wolny: „Cofnij” z toastu po „Na dziś” cofa przeniesienie", async () => {
    moveOccurrence.mockResolvedValue({ ok: true });
    restoreOccurrence.mockResolvedValue({ ok: true });
    const d = dane();
    d.statusSince = "2026-11-01";
    d.occurrences = [wyst("b1", "2026-11-18", 18 * 60, 60, "Bieg 10 km")];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Na dziś" }));
    await act(async () => {
      await cofnijOstatni();
    });
    expect(restoreOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "b1", date: "2026-11-17", to: { date: "2026-11-18", startMin: 18 * 60, durationMin: 60 } }),
    );
  });

  it("blok zaplanowany na dziś: bez belki „Wolny dzień”", () => {
    const d = dane();
    d.statusSince = "2026-11-01";
    d.occurrences = [wyst("b1", "2026-11-17", 20 * 60, 60, "Nauka C#")];
    render(<TodayView data={d} name="Mejson" />);
    expect(screen.queryByText("Wolny dzień")).not.toBeInTheDocument();
  });

  it("dzień wolny: „Z szablonu dnia” wstawia tylko zaznaczone bloki sprzed tygodnia", async () => {
    insertFromTemplate.mockResolvedValue({ ok: true, ids: ["x1"] });
    const d = dane();
    d.statusSince = "2026-11-01";
    d.occurrences = [wyst("a", "2026-11-10", 8 * 60, 60, "Poranna rutyna"), wyst("b", "2026-11-10", 12 * 60, 90, "Wykład")];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Z szablonu dnia" }));
    const okno = screen.getByRole("dialog", { name: "Szablon „Wtorek”" });
    await userEvent.click(within(okno).getByRole("button", { name: "Odznacz: Wykład" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Wstaw (1)" }));
    expect(insertFromTemplate).toHaveBeenCalledWith({ items: [{ blockId: "a", date: "2026-11-10" }] });
    expect(toast).toHaveBeenCalledWith("Wstawiono 1 blok z szablonu „Wtorek”", expect.objectContaining({ duration: 6000 }));
    // „Cofnij” usuwa dokładnie wstawione bloki
    changeOccurrence.mockResolvedValue({ ok: true });
    await act(async () => cofnijOstatni());
    expect(changeOccurrence).toHaveBeenCalledTimes(1);
    expect(changeOccurrence).toHaveBeenCalledWith({ blockId: "x1", date: "2026-11-17", scope: "this", delete: true, discard: true });
  });

  it("„Podsumuj dzień” z przeniesieniem: „Cofnij” przywraca termin i poprzedni status", async () => {
    saveDaySummary.mockResolvedValue({ ok: true });
    restoreOccurrence.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    const d = pelne();
    const prev = { blockId: "w1", date: "2026-11-16", status: null, reason: null, moves: 1, movedAt: "2026-11-15T10:00:00Z", decidedAt: null };
    d.statuses = [prev];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: /^Podsumuj dzień/ }));
    const okno = screen.getByRole("dialog", { name: "Podsumuj dzień" });
    await userEvent.click(within(within(okno).getByRole("radiogroup", { name: "Status: Wykład — Systemy operacyjne" })).getByRole("radio", { name: "Przenieś" }));
    await userEvent.click(within(okno).getByRole("button", { name: /^Zapisz/ }));
    const przeniesienie = saveDaySummary.mock.calls[0][0].items.find((i: { blockId: string }) => i.blockId === "w1");
    await act(async () => cofnijOstatni());
    expect(restoreOccurrence).toHaveBeenCalledWith({
      blockId: "w1",
      date: przeniesienie.to.date,
      to: { date: "2026-11-16", startMin: 9 * 60, durationMin: 90 },
      status: { status: null, reason: null, decidedAt: null, moves: 1, movedAt: "2026-11-15T10:00:00Z" },
    });
  });

  describe("posiłki w „Podsumuj dzień”", () => {
    // 22:00, bloki z pelne() czekają na decyzję, jeden posiłek bez odhaczenia
    function wieczor() {
      saveDaySummary.mockResolvedValue({ ok: true });
      setBlockStatus.mockResolvedValue({ ok: true });
      changeEntries.mockResolvedValue({ ok: true, undo: { upsert: [], remove: [] } });
      undoEntries.mockResolvedValue({ ok: true });
      const d = pelne();
      d.nowMin = 22 * 60;
      d.meals = [{ id: "m1", meal: "Kolacja", name: "Sałatka", kcal: 378 }];
      return d;
    }
    async function zapisz() {
      await userEvent.click(screen.getAllByRole("button", { name: /^Podsumuj dzień/ })[0]);
      await userEvent.click(screen.getByRole("radio", { name: "Zjedzone" }));
      await userEvent.click(screen.getByRole("button", { name: "Resztę oznacz jako zrobione" }));
      await userEvent.click(screen.getByRole("button", { name: /^Zapisz \(/ }));
    }

    it("zapis jednym wywołaniem obok bloków; „Cofnij” cofa oba", async () => {
      render(<TodayView data={wieczor()} name="Mejson" />);
      await zapisz();
      expect(changeEntries).toHaveBeenCalledExactlyOnceWith([{ op: "status", id: "m1", status: "eaten" }]);
      expect(saveDaySummary).toHaveBeenCalledOnce();
      expect(toast.mock.calls.at(-1)![0]).toMatch(/zrobione, posiłki zjedzone: 1$/);
      await act(async () => cofnijOstatni());
      expect(undoEntries).toHaveBeenCalledWith({ upsert: [], remove: [] });
      expect(setBlockStatus).toHaveBeenCalled();
    });

    it("nieudane bloki: posiłki zostają, komunikat mówi co, okno czeka z samymi blokami", async () => {
      const d = wieczor();
      saveDaySummary.mockResolvedValue({ ok: false, message: "Zapisano 1 z 2. Spróbuj ponownie." });
      render(<TodayView data={d} name="Mejson" />);
      await zapisz();
      expect(toast.error).toHaveBeenCalledWith("Posiłki zapisane. Bloki: Zapisano 1 z 2. Spróbuj ponownie.");
      const okno = within(screen.getByRole("dialog", { name: "Podsumuj dzień" }));
      expect(okno.queryByText("Posiłki do potwierdzenia")).not.toBeInTheDocument();
      setBlockStatus.mockClear();
      await act(async () => cofnijOstatni());
      expect(undoEntries).toHaveBeenCalled();
      expect(setBlockStatus).not.toHaveBeenCalled();
    });

    it("przed wieczorem posiłków nie ma ani w oknie, ani w liczniku", async () => {
      const d = wieczor();
      d.nowMin = 20 * 60;
      render(<TodayView data={d} name="Mejson" />);
      await userEvent.click(screen.getByRole("button", { name: /^Podsumuj dzień/ }));
      expect(screen.queryByText("Posiłki do potwierdzenia")).not.toBeInTheDocument();
    });
  });

  it("przeniesienie całego bloku z „Zostaw albo przenieś”: „Cofnij” wraca na stary termin", async () => {
    moveOccurrence.mockResolvedValue({ ok: true });
    restoreOccurrence.mockResolvedValue({ ok: true });
    render(<TodayView data={pelne()} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione: Wykład — Systemy operacyjne" }));
    const okno = screen.getByRole("dialog", { name: "Wykład — Systemy operacyjne — niezrobione?" });
    await userEvent.click(within(okno).getByRole("button", { name: /^Przenieś na / }));
    const { to } = moveOccurrence.mock.calls[0][0];
    expect(moveOccurrence.mock.calls[0][0]).toMatchObject({ blockId: "w1", date: "2026-11-16", scope: "all" });
    await act(async () => cofnijOstatni());
    expect(restoreOccurrence).toHaveBeenCalledWith({
      blockId: "w1",
      date: to.date,
      to: { date: "2026-11-16", startMin: 9 * 60, durationMin: 90 },
      status: null,
    });
  });
});

describe("TodayView — potwierdzanie bloków wg ustawień", () => {
  // „Bieg 10 km” trwa (10:00–11:00); cykliczny, gdy rutyna = true. Zostało ostatnie zadanie „Bieg”.
  function zRutyna(rutyna: boolean) {
    const d = pelne();
    d.occurrences = d.occurrences.map((o) => (o.blockId === "r1" ? { ...o, recurring: rutyna } : o));
    d.tasks = [
      zadanie("r-a", "r1", "2026-11-17", "Rozgrzewka", true, 1),
      zadanie("r-b", "r1", "2026-11-17", "Bieg", false, 2),
    ];
    return d;
  }

  it("ostatnie zadanie trwającej rutyny → blok „zrobione” z toastem; „Cofnij” zdejmuje status", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    render(<TodayView data={zRutyna(true)} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bieg" }));
    expect(toggleTask).toHaveBeenCalledWith({ id: "r-b", done: true });
    await waitFor(() =>
      expect(setBlockStatus).toHaveBeenCalledWith({ blockId: "r1", date: "2026-11-17", status: "done", reason: null }),
    );
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Bieg 10 km · zrobione automatycznie", expect.anything()),
    );
    const cofnij = toast.mock.calls.find((c) => c[0] === "Bieg 10 km · zrobione automatycznie")![1].action.onClick as () => void;
    act(() => cofnij());
    expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "r1", date: "2026-11-17", status: null, reason: null });
  });

  it("odznaczenie zadania po auto-rutynie zdejmuje też status bloku", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    render(<TodayView data={zRutyna(true)} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bieg" }));
    await waitFor(() => expect(setBlockStatus).toHaveBeenCalledTimes(1));
    // Zrobiony blok nie jest już rozwinięty: rozwijamy go, żeby odznaczyć zadanie
    const bieg = screen.getByRole("button", { name: /^Bieg 10 km/ });
    if (bieg.getAttribute("aria-expanded") !== "true") await userEvent.click(bieg);
    await userEvent.click(screen.getByRole("button", { name: "Odznacz: Bieg" }));
    expect(toggleTask).toHaveBeenLastCalledWith({ id: "r-b", done: false });
    await waitFor(() =>
      expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "r1", date: "2026-11-17", status: null, reason: null }),
    );
  });

  it("odznaczenie, zanim zapis „zrobione” wróci: status zdjęty, bez toastu auto-rutyny", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    let zwolnij!: (w: { ok: boolean }) => void;
    setBlockStatus
      .mockImplementationOnce(() => new Promise((r) => (zwolnij = r)))
      .mockResolvedValue({ ok: true });
    render(<TodayView data={zRutyna(true)} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bieg" }));
    await waitFor(() => expect(setBlockStatus).toHaveBeenCalledTimes(1));
    const bieg = screen.getByRole("button", { name: /^Bieg 10 km/ });
    if (bieg.getAttribute("aria-expanded") !== "true") await userEvent.click(bieg);
    await userEvent.click(screen.getByRole("button", { name: "Odznacz: Bieg" }));
    await waitFor(() =>
      expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "r1", date: "2026-11-17", status: null, reason: null }),
    );
    await act(async () => zwolnij({ ok: true }));
    expect(toast).not.toHaveBeenCalledWith("Bieg 10 km · zrobione automatycznie", expect.anything());
  });

  it("błąd zapisu auto-statusu → „Ponów” zapisuje i pokazuje toast z „Cofnij”", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    render(<TodayView data={zRutyna(true)} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bieg" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast).not.toHaveBeenCalledWith("Bieg 10 km · zrobione automatycznie", expect.anything());
    const ponow = toast.error.mock.calls.at(-1)![1].action.onClick as () => void;
    act(() => ponow());
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Bieg 10 km · zrobione automatycznie", expect.anything()),
    );
    expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "r1", date: "2026-11-17", status: "done", reason: null });
  });

  it("wczorajsza rutyna do potwierdzenia: toast z dopiskiem „(wczoraj)”", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    const d = pelne();
    d.occurrences = d.occurrences.map((o) => (o.blockId === "w1" ? { ...o, recurring: true } : o));
    d.tasks = [zadanie("w-a", "w1", "2026-11-16", "Notatki", false, 1)];
    render(<TodayView data={d} name="Mejson" />);
    const wyklad = screen.getByRole("button", { name: /^Wykład — Systemy operacyjne/ });
    if (wyklad.getAttribute("aria-expanded") !== "true") await userEvent.click(wyklad);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Notatki" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Wykład — Systemy operacyjne (wczoraj) · zrobione automatycznie", expect.anything()),
    );
  });

  it("blok jednorazowy: bez auto-statusu, tylko podpowiedź „Zakończyć blok?”", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    render(<TodayView data={zRutyna(false)} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bieg" }));
    expect(await screen.findByText(/Wszystkie zadania zrobione/)).toBeInTheDocument();
    expect(setBlockStatus).not.toHaveBeenCalled();
  });

  it("rutyna przy wyłączonym autoRoutines: bez auto-statusu", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    const d = zRutyna(true);
    d.profile.autoRoutines = false;
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bieg" }));
    expect(await screen.findByText(/Wszystkie zadania zrobione/)).toBeInTheDocument();
    expect(setBlockStatus).not.toHaveBeenCalled();
  });

  it("wyłączone podsumowanie wieczorne: bez belki wieczoru, „Podsumuj dzień” dalej otwiera okno", async () => {
    const d = pelne();
    d.nowMin = 22 * 60;
    d.profile.eveningSummary = false;
    render(<TodayView data={d} name="Mejson" />);
    expect(screen.queryByText("Czas na podsumowanie")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Podsumuj dzień/ }));
    expect(screen.getByRole("dialog", { name: "Podsumuj dzień" })).toBeInTheDocument();
  });

  it("włączone podsumowanie o 20:00: belka wieczoru od tej godziny", () => {
    const d = pelne();
    d.nowMin = 20 * 60;
    d.profile.eveningSummaryMin = 1200;
    render(<TodayView data={d} name="Mejson" />);
    expect(screen.getByText("Czas na podsumowanie")).toBeInTheDocument();
  });
});

describe("TodayView — nawyki w blokach", () => {
  // „Rutyna” co dzień: wczoraj czeka na potwierdzenie, dziś trwa (10:00–11:00); „Czytanie” należy do bloku
  function zNawykiem(zmiany: Partial<Habit> = {}): TodayData {
    const d = pelne();
    d.occurrences = ["2026-11-16", "2026-11-17"].map((dzien) => ({
      ...wyst("ru", dzien, 10 * 60, 60, "Rutyna"),
      recurring: true,
    }));
    d.tasks = [];
    d.habits = [
      { ...nawyk("h1", "Czytanie"), remindAt: "21:30", links: [{ blockId: "ru", from: "2026-11-01", to: null }], ...zmiany },
    ];
    return d;
  }
  const plan = () => screen.getByRole("list", { name: "Plan dnia w kolejności godzin" });
  const tabela = () => within(screen.getByRole("region", { name: /· Nawyki · / }));
  // Wiersze bloku: [wczoraj, dziś]
  const wiersze = () => screen.getAllByText("Rutyna", { selector: "b" }).map((b) => b.closest("li")!);

  it("odhaczenie w tabeli zmienia postęp bloku", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    const d = zNawykiem();
    d.profile.autoRoutines = false;
    d.tasks = [zadanie("t-a", "ru", "2026-11-17", "Śniadanie", true, 1)];
    render(<TodayView data={d} name="Mejson" />);
    expect(wiersze()[1]).toHaveTextContent("1/2");
    await userEvent.click(tabela().getByRole("button", { name: "Odhacz: Czytanie" }));
    expect(wiersze()[1]).toHaveTextContent("2/2");
    expect(within(wiersze()[1]).getByRole("button", { name: "Odznacz: Czytanie" })).toBeInTheDocument();
    // W bloku z wczoraj nic się nie zmienia
    expect(wiersze()[0]).toHaveTextContent("0/1");
    expect(toggleTask).not.toHaveBeenCalled();
    expect(setBlockStatus).not.toHaveBeenCalled();
  });

  it("wczorajszy blok odhacza wczoraj", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    render(<TodayView data={zNawykiem()} name="Mejson" />);
    const wczoraj = wiersze()[0];
    await userEvent.click(within(wczoraj).getByRole("button", { name: /^Rutyna/ }));
    await userEvent.click(within(wczoraj).getByRole("button", { name: "Odhacz: Czytanie" }));
    expect(setHabitCheck).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-16", true);
    expect(tabela().getByRole("button", { name: "Odhacz: Czytanie" })).toBeInTheDocument();
    // Kończy się tylko wczorajsza rutyna
    await waitFor(() =>
      expect(setBlockStatus).toHaveBeenCalledExactlyOnceWith({ blockId: "ru", date: "2026-11-16", status: "done", reason: null }),
    );
  });

  it("zadania 2/2 i otwarty nawyk: Zakończ kończy blok bez błędu", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo });
    const d = zNawykiem();
    d.tasks = [zadanie("t-a", "ru", "2026-11-17", "Śniadanie", true, 1), zadanie("t-b", "ru", "2026-11-17", "Plan", true, 2)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const okno = await screen.findByRole("dialog", { name: "Zakończyć „Rutyna”?" });
    expect(within(okno).getByRole("button", { name: "Odhacz: Czytanie" })).toBeInTheDocument();
    expect(within(okno).queryByRole("radiogroup", { name: "Co z niezrobionymi zadaniami" })).not.toBeInTheDocument();
    await userEvent.click(within(okno).getByRole("button", { name: "Zakończ jako zrobiony" }));
    expect(finishBlock).toHaveBeenCalledWith({ blockId: "ru", date: "2026-11-17", status: "done", rest: null });
    expect(setHabitCheck).not.toHaveBeenCalled();
    expect(toggleTask).not.toHaveBeenCalled();
  });

  it("nawyk odhaczony w oknie zapisuje się przed finishBlock, a „Cofnij” oddaje poprzednią ilość", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };
    let zapisz!: (w: { ok: boolean }) => void;
    setHabitCheck.mockImplementation(() => new Promise((r) => (zapisz = r)));
    setHabitProgress.mockResolvedValue({ ok: true });
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo });
    undoFinishBlock.mockResolvedValue({ ok: true });
    const d = zNawykiem({ goalQty: 2, goalUnit: "l" });
    d.progress = [{ habitId: "h1", date: "2026-11-17", qty: 1.5 }];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const okno = await screen.findByRole("dialog", { name: "Zakończyć „Rutyna”?" });
    await userEvent.click(within(okno).getByRole("button", { name: "Odhacz: Czytanie" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Zakończ jako zrobiony" }));
    expect(setHabitCheck).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-17", true);
    expect(finishBlock).not.toHaveBeenCalled();
    await act(async () => zapisz({ ok: true }));
    expect(finishBlock).toHaveBeenCalledWith({ blockId: "ru", date: "2026-11-17", status: "done", rest: null });
    await act(async () => cofnijOstatni());
    expect(setHabitProgress).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-17", 1.5);
    expect(undoFinishBlock).toHaveBeenCalled();
  });

  it("ostatni nawyk kończy rutynę, a odznaczenie zdejmuje status", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    render(<TodayView data={zNawykiem()} name="Mejson" />);
    await userEvent.click(tabela().getByRole("button", { name: "Odhacz: Czytanie" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Rutyna · zrobione automatycznie", expect.anything()));
    expect(setBlockStatus).toHaveBeenCalledExactlyOnceWith({ blockId: "ru", date: "2026-11-17", status: "done", reason: null });
    await userEvent.click(tabela().getByRole("button", { name: "Odznacz: Czytanie" }));
    await waitFor(() =>
      expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "ru", date: "2026-11-17", status: null, reason: null }),
    );
  });

  it("odhaczenie i odznaczenie, zanim pierwszy zapis wróci: rutyna się nie kończy", async () => {
    const koniec: ((w: { ok: boolean }) => void)[] = [];
    setHabitCheck.mockImplementation(() => new Promise((r) => koniec.push(r)));
    render(<TodayView data={zNawykiem()} name="Mejson" />);
    await userEvent.click(tabela().getByRole("button", { name: "Odhacz: Czytanie" }));
    await userEvent.click(within(plan()).getAllByRole("button", { name: "Odznacz: Czytanie" })[0]);
    await act(async () => koniec[0]({ ok: true }));
    await act(async () => koniec[1]({ ok: true }));
    expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-17", false);
    expect(setBlockStatus).not.toHaveBeenCalled();
  });

  it("odznaczenie innej pozycji, zanim zapis ostatniej wróci: rutyna się nie kończy", async () => {
    let zapisz!: (w: { ok: boolean }) => void;
    let odznacz!: (w: { ok: boolean }) => void;
    setHabitCheck.mockImplementation(() => new Promise((r) => (zapisz = r)));
    toggleTask.mockImplementation(() => new Promise((r) => (odznacz = r)));
    setBlockStatus.mockResolvedValue({ ok: true });
    const d = zNawykiem();
    d.tasks = [zadanie("t-a", "ru", "2026-11-17", "Śniadanie", true, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(tabela().getByRole("button", { name: "Odhacz: Czytanie" }));
    await userEvent.click(screen.getByRole("button", { name: "Odznacz: Śniadanie" }));
    await act(async () => zapisz({ ok: true }));
    await act(async () => odznacz({ ok: true }));
    expect(setBlockStatus).not.toHaveBeenCalled();
  });

  it("ostatnie zadanie nie kończy rutyny, dopóki został nawyk", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    const d = zNawykiem();
    d.tasks = [zadanie("t-a", "ru", "2026-11-17", "Śniadanie", false, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Śniadanie" }));
    expect(wiersze()[1]).toHaveTextContent("1/2");
    expect(setBlockStatus).not.toHaveBeenCalled();
  });

  it("nawyk ilościowy w bloku: okienko z ilością tego dnia, cały cel od razu widać w tabeli", async () => {
    setHabitProgress.mockReturnValue(new Promise(() => {}));
    const d = zNawykiem({ goalQty: 2, goalUnit: "l" });
    d.progress = [
      { habitId: "h1", date: "2026-11-16", qty: 1.5 },
      { habitId: "h1", date: "2026-11-17", qty: 0.5 },
    ];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(within(wiersze()[1]).getByRole("button", { name: "Odhacz: Czytanie" }));
    expect(screen.getByRole("textbox", { name: "Zrobiona ilość" })).toHaveValue("0,5");
    await userEvent.click(screen.getByRole("button", { name: "Cały cel" }));
    expect(setHabitProgress).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-17", 2);
    expect(tabela().getByRole("button", { name: "Odznacz: Czytanie" })).toBeInTheDocument();
  });

  it("nawyk wraca jako wiersz, gdy blok odwołano", () => {
    const d = zNawykiem();
    const { rerender } = render(<TodayView data={d} name="Mejson" />);
    expect(within(plan()).queryByText("Czytanie", { selector: "b" })).not.toBeInTheDocument();
    rerender(<TodayView data={{ ...d, occurrences: d.occurrences.filter((o) => o.date !== "2026-11-17") }} name="Mejson" />);
    expect(within(plan()).getByText("Czytanie", { selector: "b" })).toBeInTheDocument();
  });

  // Ostatni toast o błędzie → „Ponów”
  const ponowOstatni = () => act(async () => toast.error.mock.calls.at(-1)![1].action.onClick());
  const STATUS = { blockId: "ru", date: "2026-11-17", reason: null };
  const COFNIJ = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };

  it.each(["zadanie pierwsze", "nawyk pierwszy"])(
    "dwie ostatnie pozycje naraz, zapis zadania pada (%s wraca): rutyna kończy się dopiero po „Ponów”",
    async (kolejnosc) => {
      let zapisNawyku!: (w: { ok: boolean }) => void;
      let zapisZadania!: (w: { ok: boolean }) => void;
      setHabitCheck.mockImplementation(() => new Promise((r) => (zapisNawyku = r)));
      toggleTask.mockImplementationOnce(() => new Promise((r) => (zapisZadania = r))).mockResolvedValue({ ok: true });
      setBlockStatus.mockResolvedValue({ ok: true });
      const d = zNawykiem();
      d.tasks = [zadanie("t-a", "ru", "2026-11-17", "Śniadanie", false, 1)];
      render(<TodayView data={d} name="Mejson" />);
      await userEvent.click(screen.getByRole("button", { name: "Odhacz: Śniadanie" }));
      await userEvent.click(tabela().getByRole("button", { name: "Odhacz: Czytanie" }));
      const koniec = [() => zapisZadania({ ok: false }), () => zapisNawyku({ ok: true })];
      if (kolejnosc === "nawyk pierwszy") koniec.reverse();
      for (const k of koniec) await act(async () => k());
      expect(wiersze()[1]).toHaveTextContent("1/2");
      expect(setBlockStatus).not.toHaveBeenCalled();
      await ponowOstatni();
      await waitFor(() => expect(setBlockStatus).toHaveBeenCalledExactlyOnceWith({ ...STATUS, status: "done" }));
    },
  );

  it("„Ponów” po nieudanym odhaczeniu kończy rutynę, a po nieudanym odznaczeniu zdejmuje status", async () => {
    setHabitCheck
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    render(<TodayView data={zNawykiem()} name="Mejson" />);
    await userEvent.click(tabela().getByRole("button", { name: "Odhacz: Czytanie" }));
    expect(setBlockStatus).not.toHaveBeenCalled();
    await ponowOstatni();
    await waitFor(() => expect(setBlockStatus).toHaveBeenCalledExactlyOnceWith({ ...STATUS, status: "done" }));
    await userEvent.click(tabela().getByRole("button", { name: "Odznacz: Czytanie" }));
    expect(setBlockStatus).toHaveBeenCalledTimes(1);
    await ponowOstatni();
    await waitFor(() => expect(setBlockStatus).toHaveBeenLastCalledWith({ ...STATUS, status: null }));
  });

  it("okno: odhaczony tylko nawyk, zadanie na jutro; „Cofnij” odznacza nawyk i cofa zakończenie", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    const undo = { ...COFNIJ, movedIds: ["t-a"] };
    finishBlock.mockResolvedValue({ ok: true, moved: 1, undo });
    undoFinishBlock.mockResolvedValue({ ok: true });
    const d = zNawykiem();
    d.occurrences.push({ ...wyst("ru", "2026-11-18", 10 * 60, 60, "Rutyna"), recurring: true });
    d.tasks = [zadanie("t-a", "ru", "2026-11-17", "Śniadanie", false, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const okno = await screen.findByRole("dialog", { name: "Zakończyć „Rutyna”?" });
    await userEvent.click(within(okno).getByRole("button", { name: "Odhacz: Czytanie" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Zakończ blok" }));
    await waitFor(() =>
      expect(finishBlock).toHaveBeenCalledExactlyOnceWith({
        blockId: "ru",
        date: "2026-11-17",
        status: "partial",
        rest: { kind: "move", to: { blockId: "ru", date: "2026-11-18" } },
      }),
    );
    expect(setHabitCheck).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-17", true);
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Rutyna · częściowo zrobiony · 1 zadanie → jutro", expect.anything()));
    await act(async () => cofnijOstatni());
    expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-17", false);
    expect(undoFinishBlock).toHaveBeenCalledWith({ blockId: "ru", date: "2026-11-17", undo });
    expect(toggleTask).not.toHaveBeenCalled();
  });

  // Okno z odhaczonym nawykiem, którego zapis pada
  async function zakonczZBledem() {
    setHabitCheck.mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo: COFNIJ });
    render(<TodayView data={zNawykiem()} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const okno = await screen.findByRole("dialog", { name: "Zakończyć „Rutyna”?" });
    await userEvent.click(within(okno).getByRole("button", { name: "Odhacz: Czytanie" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Zakończ jako zrobiony" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(finishBlock).not.toHaveBeenCalled();
  }

  it("błąd zapisu nawyku w oknie: „Ponów” zapisuje nawyk i kończy blok", async () => {
    await zakonczZBledem();
    await ponowOstatni();
    await waitFor(() =>
      expect(finishBlock).toHaveBeenCalledExactlyOnceWith({ blockId: "ru", date: "2026-11-17", status: "done", rest: null }),
    );
    expect(setHabitCheck.mock.calls).toEqual([["h1", "2026-11-17", true], ["h1", "2026-11-17", true]]);
  });

  it("stare „Ponów” nie wznawia zakończenia, gdy blok dostał status albo zaczęto nowe", async () => {
    setBlockStatus.mockResolvedValue({ ok: true });
    await zakonczZBledem();
    const ponow = toast.error.mock.calls.at(-1)![1].action.onClick as () => void;
    // Nowe „Zakończ”, zamknięte bez zapisu
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    await userEvent.click(screen.getByRole("button", { name: "Wróć" }));
    await act(async () => ponow());
    expect(finishBlock).not.toHaveBeenCalled();
    expect(setHabitCheck).toHaveBeenCalledTimes(1);
  });

  it("stare „Ponów” nie zmienia bloku, który w międzyczasie pominięto", async () => {
    setBlockStatus.mockResolvedValue({ ok: true });
    await zakonczZBledem();
    const ponow = toast.error.mock.calls.at(-1)![1].action.onClick as () => void;
    await userEvent.click(screen.getByRole("button", { name: "Więcej działań" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Pomiń blok" }));
    await waitFor(() => expect(setBlockStatus).toHaveBeenCalledExactlyOnceWith({ ...STATUS, status: "missed" }));
    await act(async () => ponow());
    expect(finishBlock).not.toHaveBeenCalled();
    expect(setHabitCheck).toHaveBeenCalledTimes(1);
  });

  it("czytanie: więcej minut niż cel zapisuje się w całości", async () => {
    setHabitProgress.mockResolvedValue({ ok: true });
    render(<TodayView data={zNawykiem({ goalQty: 20, goalUnit: "min", links: [] })} name="Mejson" />);
    await userEvent.click(within(plan()).getByRole("button", { name: "Odhacz: Czytanie" }));
    const pole = screen.getByRole("textbox", { name: "Zrobiona ilość" });
    await userEvent.clear(pole);
    await userEvent.type(pole, "45{Enter}");
    expect(setHabitProgress).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-17", 45);
  });

  it("nawyk ilościowy z własnym wierszem: pole i nazwa otwierają okienko, część ilości zostaje", async () => {
    setHabitProgress.mockResolvedValue({ ok: true });
    const d = zNawykiem({ goalQty: 2, goalUnit: "l", links: [] });
    d.progress = [{ habitId: "h1", date: "2026-11-17", qty: 1.5 }];
    render(<TodayView data={d} name="Mejson" />);
    const pole = () => screen.getByRole("textbox", { name: "Zrobiona ilość" });
    await userEvent.click(within(plan()).getByRole("button", { name: "Odhacz: Czytanie" }));
    expect(pole()).toHaveValue("1,5");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(within(plan()).getByRole("button", { name: /^Czytanie/ }));
    expect(pole()).toHaveValue("1,5");
    // Drugi klik w nazwę zamyka okienko, trzeci znów otwiera
    await userEvent.click(within(plan()).getByRole("button", { name: /^Czytanie/ }));
    expect(screen.queryByRole("textbox", { name: "Zrobiona ilość" })).toBeNull();
    await userEvent.click(within(plan()).getByRole("button", { name: /^Czytanie/ }));
    expect(pole()).toHaveValue("1,5");
    expect(setHabitCheck).not.toHaveBeenCalled();
    expect(setHabitProgress).not.toHaveBeenCalled();
  });

  it.each(["pointerLeave", "pointerCancel"] as const)("wciśnięcie nazwy bez kliknięcia (%s) nie połyka następnego kliknięcia", async (zdarzenie) => {
    render(<TodayView data={zNawykiem({ goalQty: 2, goalUnit: "l", links: [] })} name="Mejson" />);
    const nazwa = within(plan()).getByRole("button", { name: /^Czytanie/ });
    await userEvent.click(nazwa);
    fireEvent.pointerDown(nazwa);
    fireEvent[zdarzenie](nazwa);
    await userEvent.keyboard("{Escape}");
    // Enter na nazwie to klik bez wciśnięcia myszy
    fireEvent.click(nazwa);
    expect(screen.getByRole("textbox", { name: "Zrobiona ilość" })).toBeInTheDocument();
  });

  it("stare „Ponów” zadania nic nie robi, gdy zadanie kliknięto później", async () => {
    toggleTask.mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    const d = zNawykiem();
    d.tasks = [zadanie("t-a", "ru", "2026-11-17", "Śniadanie", false, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Śniadanie" }));
    const ponow = toast.error.mock.calls.at(-1)![1].action.onClick as () => void;
    await userEvent.click(await screen.findByRole("button", { name: "Odhacz: Śniadanie" }));
    await userEvent.click(await screen.findByRole("button", { name: "Odznacz: Śniadanie" }));
    await act(async () => ponow());
    expect(toggleTask).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("button", { name: "Odhacz: Śniadanie" })).toBeInTheDocument();
  });
});

describe("TodayView — wyjazd", () => {
  function wWyjezdzie(now: string): TodayData {
    vi.setSystemTime(new Date(now));
    const trip = todayTripData(now);
    const d = dane();
    return {
      ...d,
      trip,
      today: trip?.trip.today ?? "2027-02-17",
      nowMin: trip?.trip.nowMin ?? 600,
      profile: { ...d.profile, timezone: trip?.trip.timezone ?? "Europe/Warsaw" },
      weekStartDate: "2027-02-08",
      renewal: { name: "Netflix", price: 4300, days: 1 } as TodayData["renewal"],
    };
  }

  it("w trakcie: czas celu, bloki wyjazdu poza liczbami dnia, pominięte z „Zmień”, bez wolnego dnia", () => {
    render(<TodayView data={wWyjezdzie("2027-02-14T11:20:00Z")} name="Mejson" />);
    expect(screen.getByText("11:20 · Lizbona, −1 h")).toBeInTheDocument();
    const przebieg = screen.getByRole("region", { name: /Przebieg dnia/ });
    expect(within(przebieg).getByText("dziś tylko wyjazd", { exact: false })).toBeInTheDocument();
    expect(within(przebieg).getByText("Pałac Pena")).toBeInTheDocument();
    expect(within(przebieg).queryByRole("button", { name: /^(Zrobione|Niezrobione|Zakończ)/ })).not.toBeInTheDocument();
    expect(within(przebieg).getByText("Pominięte na czas wyjazdu: Framer — strona klienta")).toBeInTheDocument();
    expect(within(przebieg).getByRole("link", { name: "Zmień" })).toHaveAttribute("href", "/podroze/lis?okno=edycja");
    expect(screen.queryByText("Wolny dzień")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Podsumuj dzień/ })).toHaveTextContent("0");
    expect(screen.queryByText("Netflix")).not.toBeInTheDocument();
  });

  it("segment wyjazdu filtruje „Podróże”", async () => {
    render(<TodayView data={wWyjezdzie("2027-02-14T11:20:00Z")} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Pokaż tylko: Podróże (Pałac Pena)" }));
    expect(screen.getByText("Pociąg do Sintry", { selector: "b" }).closest("li")).not.toHaveAttribute("inert");
    expect(screen.getAllByText("Sen", { selector: "li b" })[0].closest("li")).toHaveAttribute("inert");
    expect(screen.getAllByRole("button", { name: "Usuń filtr: Podróże" }).length).toBeGreaterThan(0);
  });

  it("dzień po powrocie karty nie ma, a odnowienie wraca", () => {
    render(<TodayView data={wWyjezdzie("2027-02-17T09:00:00Z")} name="Mejson" />);
    expect(screen.queryByRole("region", { name: /Wyjazd/ })).not.toBeInTheDocument();
    expect(screen.getByText("Netflix")).toBeInTheDocument();
  });

  it("po lądowaniu ekran odświeża się na czas celu", () => {
    vi.useFakeTimers();
    render(<TodayView data={wWyjezdzie("2027-02-12T10:19:30Z")} name="Mejson" />);
    act(() => void vi.advanceTimersByTime(30_000));
    expect(refresh).toHaveBeenCalled();
  });
});
