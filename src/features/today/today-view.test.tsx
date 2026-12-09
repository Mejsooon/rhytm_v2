import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  replace,
  createBlock,
  changeOccurrence,
  createCategory,
  refresh,
  toggleTask,
  setHabitCheck,
  createHabit,
  createGymSession,
  setBlockStatus,
  moveOccurrence,
  saveDaySummary,
  toast,
} = vi.hoisted(() => ({
  setBlockStatus: vi.fn(),
  moveOccurrence: vi.fn(),
  saveDaySummary: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
  createGymSession: vi.fn(),
  replace: vi.fn(),
  createBlock: vi.fn(),
  changeOccurrence: vi.fn(),
  createCategory: vi.fn(),
  refresh: vi.fn(),
  toggleTask: vi.fn(),
  setHabitCheck: vi.fn(),
  createHabit: vi.fn(),
}));
vi.mock("@/features/calendar/actions", () => ({
  createBlock,
  changeOccurrence,
}));
vi.mock("@/features/categories/actions", () => ({ createCategory }));
vi.mock("@/features/tasks/actions", () => ({
  toggleTask,
  addTask: vi.fn(),
  deleteTask: vi.fn(),
}));
vi.mock("@/features/habits/actions", () => ({
  setHabitCheck,
  createHabit,
  updateHabit: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("./status-actions", () => ({ setBlockStatus, moveOccurrence, saveDaySummary }));
vi.mock("@/features/sport/actions", async (oryginal) => ({ ...(await oryginal<object>()), createGymSession }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace }),
}));

import type { Occurrence } from "@/features/calendar/occurrences";
import type { Habit } from "@/features/habits/model";
import type { TodayData } from "./load-today";
import { TodayView } from "./today-view";

// Wtorek 17.11.2026, 10:20, tydzień od poniedziałku 16.11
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
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("TodayView — ?szybko=blok", () => {
  it("na telefonie otwiera arkusz szybkiego dodawania i czyści adres", () => {
    window.matchMedia = vi
      .fn()
      .mockReturnValue({ matches: true, addEventListener: vi.fn() }) as unknown as typeof window.matchMedia;
    render(<TodayView data={dane()} name="Mejson" openOnLoad="blok" />);
    expect(
      screen.getByRole("dialog", { name: "Szybko dodaj" }),
    ).toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith("/dzis");
  });

  it("na webie otwiera okno nowego bloku i czyści adres", async () => {
    window.matchMedia = vi
      .fn()
      .mockReturnValue({ matches: false, addEventListener: vi.fn() }) as unknown as typeof window.matchMedia;
    render(<TodayView data={dane()} name="Mejson" openOnLoad="blok" />);
    expect(
      await screen.findByRole("dialog", { name: "Nowy blok" }),
    ).toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith("/dzis");
  });

  it("?szybko=dodaj otwiera szybkie dodawanie z tekstem z okna szukania", () => {
    sessionStorage.setItem("rhytm_szybko", "bieg 10 km");
    render(<TodayView data={dane()} name="Mejson" openOnLoad="dodaj" />);
    expect(screen.getByDisplayValue("bieg 10 km")).toBeInTheDocument();
    expect(sessionStorage.getItem("rhytm_szybko")).toBeNull();
  });

  it("?szybko=trening bez prośby z aplikacji (sam adres) niczego nie tworzy", () => {
    sessionStorage.clear();
    render(<TodayView data={dane()} name="Mejson" openOnLoad="trening" />);
    expect(createGymSession).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith("/dzis");
  });

  it("bez parametru nic się nie otwiera i adres zostaje", () => {
    render(<TodayView data={dane()} name="Mejson" />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("TodayView — web", () => {
  it("wejście kart (motion): HTML z serwera hydratuje się bez rozjazdu, karty i nagłówek mają data-wejscie", async () => {
    const kontener = document.createElement("div");
    const html = renderToString(<TodayView data={pelne()} name="Mejson" />);
    kontener.innerHTML = html;
    // Treść widoczna przed hydratacją: wejście motion przesuwa karty, ale ich nie ukrywa (motion pisze opacity:0.001)
    const ukryte = [...kontener.querySelectorAll<HTMLElement>("[data-wejscie]")].filter((el) => el.style.opacity !== "");
    expect(ukryte).toHaveLength(0);
    document.body.appendChild(kontener);
    const bledy = vi.fn();
    const konsola = vi.spyOn(console, "error").mockImplementation(() => {});
    let korzen: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      korzen = hydrateRoot(kontener, <TodayView data={pelne()} name="Mejson" />, { onRecoverableError: bledy });
    });
    const rozjazdy = konsola.mock.calls.filter((w) => /hydrat/i.test(String(w[0])));
    konsola.mockRestore();
    expect(bledy).not.toHaveBeenCalled();
    expect(rozjazdy).toEqual([]);
    // Nagłówek, hero, KPI, pierścień, nawyki, rok nawyków, „Teraz” i karty prawej kolumny
    expect(kontener.querySelectorAll("[data-testid='web-dzis'] [data-wejscie]").length).toBeGreaterThanOrEqual(10);
    act(() => korzen!.unmount());
    kontener.remove();
  });

  it("wiersz nagłówka: data, powitanie, chip „Teraz”, „Podsumuj dzień” z licznikiem i zakres wykresu", () => {
    render(<TodayView data={pelne()} name="Mejson" />);
    const web = within(screen.getByTestId("web-dzis"));
    expect(web.getByText("Wtorek, 17 listopada")).toBeInTheDocument();
    expect(web.getByRole("heading", { level: 1, name: "Dzień dobry, Mejson" })).toBeInTheDocument();
    expect(web.getByText("Teraz: Bieg 10 km")).toBeInTheDocument();
    expect(web.getByRole("button", { name: /^Podsumuj dzień/ })).toHaveTextContent("2");
    expect(web.getByRole("radiogroup", { name: "Zakres wykresu" })).toBeInTheDocument();
    // Pasek górny bez zmian: zegar z miastem, zakres tygodnia, „Dodaj blok”
    expect(web.getByText("10:20 · Warszawa")).toBeInTheDocument();
    expect(web.getByRole("link", { name: "16 – 22 lis" })).toHaveAttribute("href", "/kalendarz");
    // Przyciski paska i zakres wykresu na shadcn (Button, ToggleGroup)
    expect(web.getByRole("link", { name: "16 – 22 lis" })).toHaveAttribute("data-slot", "button");
    expect(web.getByRole("button", { name: "Dodaj blok" })).toHaveAttribute("data-slot", "button");
    expect(web.getByRole("button", { name: "Więcej sposobów dodawania" })).toHaveAttribute("data-slot", "button");
    expect(web.getByRole("radiogroup", { name: "Zakres wykresu" })).toHaveAttribute("data-slot", "toggle-group");
  });

  it("od 18:00 „Dobry wieczór”", () => {
    const d = pelne();
    d.nowMin = 18 * 60 + 5;
    render(<TodayView data={d} name="Mejson" />);
    expect(
      within(screen.getByTestId("web-dzis")).getByRole("heading", { level: 1, name: "Dobry wieczór, Mejson" }),
    ).toBeInTheDocument();
  });

  it("siatka 2 kolumn (prawa 330 px), bez starych kart „Plan dnia”, „Ostatnio”, „Subskrypcje miesięcznie”", () => {
    render(<TodayView data={pelne()} name="Mejson" subscriptions="empty" />);
    const webEl = screen.getByTestId("web-dzis");
    const web = within(webEl);
    expect(webEl.querySelector(".grid-cols-\\[minmax\\(0\\,1fr\\)_330px\\]")).not.toBeNull();
    for (const stara of ["Plan dnia", "Ostatnio", "Subskrypcje miesięcznie"]) {
      expect(web.queryByRole("heading", { name: new RegExp(`^${stara}`) })).not.toBeInTheDocument();
    }
    expect(web.getByRole("heading", { name: /^Teraz/ })).toBeInTheDocument();
    expect(web.getByRole("heading", { name: "Bloki w tym tygodniu" })).toBeInTheDocument();
    expect(web.getByRole("heading", { name: "Nawyki · ostatni rok" })).toBeInTheDocument();
    expect(web.getByRole("heading", { name: "Odnowienia" })).toBeInTheDocument();
  });

  it("„Poprzedni” zmienia tytuł hero, pierścień bloków zostaje", async () => {
    render(<TodayView data={pelne()} name="Mejson" />);
    const web = within(screen.getByTestId("web-dzis"));
    expect(web.getByRole("heading", { name: "0 z 3 bloków za Tobą" })).toBeInTheDocument();
    const srodek = web.getByTestId("donut-srodek").textContent;
    await userEvent.click(web.getByRole("radio", { name: "Poprzedni" }));
    expect(web.getByRole("heading", { name: /^Zeszły tydzień: / })).toBeInTheDocument();
    expect(web.getByTestId("donut-srodek").textContent).toBe(srodek);
  });

  it("✓ w „Do potwierdzenia” zapisuje „zrobione”, wiersz znika od razu, toast z „Cofnij”", async () => {
    let zakoncz: (w: { ok: true }) => void = () => {};
    setBlockStatus.mockReturnValue(new Promise((r) => (zakoncz = r)));
    render(<TodayView data={pelne()} name="Mejson" />);
    const web = within(screen.getByTestId("web-dzis"));
    await userEvent.click(web.getByRole("button", { name: "Oznacz „Wykład — Systemy operacyjne” jako zrobione" }));
    expect(setBlockStatus).toHaveBeenCalledWith({ blockId: "w1", date: "2026-11-16", status: "done", reason: null });
    // Optymistycznie: wiersza nie ma jeszcze przed odpowiedzią serwera
    expect(web.queryByRole("button", { name: "Oznacz „Wykład — Systemy operacyjne” jako zrobione" })).not.toBeInTheDocument();
    await act(async () => zakoncz({ ok: true }));
    expect(toast).toHaveBeenCalledWith("„Wykład — Systemy operacyjne” zrobione", expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }));
    expect(web.getByText("Ostatnio: „Wykład — Systemy operacyjne” zrobione")).toBeInTheDocument();

    // „Cofnij” w toaście przywraca poprzedni stan (bez statusu)
    setBlockStatus.mockResolvedValue({ ok: true });
    const { action } = toast.mock.calls[0][1] as { action: { onClick: () => void } };
    await act(async () => action.onClick());
    expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "w1", date: "2026-11-16", status: null, reason: null });
    expect(web.getByRole("button", { name: "Oznacz „Wykład — Systemy operacyjne” jako zrobione" })).toBeInTheDocument();
  });

  it("✗ otwiera „niezrobione?”; błąd akcji zostawia okno otwarte z toastem, sukces zamyka i odświeża", async () => {
    render(<TodayView data={pelne()} name="Mejson" />);
    const web = within(screen.getByTestId("web-dzis"));
    await userEvent.click(web.getByRole("button", { name: "Niezrobione: „Wykład — Systemy operacyjne” — zostaw albo przenieś" }));
    const okno = await screen.findByRole("dialog", { name: "Wykład — Systemy operacyjne — niezrobione?" });

    await userEvent.click(within(okno).getByRole("radio", { name: /^Zostaw jako niezrobiony/ }));
    setBlockStatus.mockResolvedValueOnce({ ok: false, message: "Nie znaleziono tego wystąpienia." });
    await userEvent.click(within(okno).getByRole("button", { name: "Zostaw jako niezrobiony" }));
    expect(toast.error).toHaveBeenCalledWith("Nie znaleziono tego wystąpienia.");
    expect(screen.getByRole("dialog", { name: "Wykład — Systemy operacyjne — niezrobione?" })).toBeInTheDocument();

    setBlockStatus.mockResolvedValueOnce({ ok: true });
    await userEvent.click(within(okno).getByRole("button", { name: "Zostaw jako niezrobiony" }));
    expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "w1", date: "2026-11-16", status: "missed", reason: null });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast).toHaveBeenCalledWith("„Wykład — Systemy operacyjne” niezrobione", expect.anything());
    expect(refresh).toHaveBeenCalled();
  });

  it("przeniesienie: błąd zostawia okno z komunikatem, sukces zamyka, toast i odświeżenie", async () => {
    render(<TodayView data={pelne()} name="Mejson" />);
    const web = within(screen.getByTestId("web-dzis"));
    await userEvent.click(web.getByRole("button", { name: "Niezrobione: „rhytm — kod” — zostaw albo przenieś" }));
    const okno = await screen.findByRole("dialog", { name: "rhytm — kod — niezrobione?" });
    moveOccurrence.mockResolvedValueOnce({ ok: false, message: "Wybierz termin w przyszłości." });
    const przenies = within(okno).getByRole("button", { name: /^Przenieś na / });
    await userEvent.click(przenies);
    expect(toast.error).toHaveBeenCalledWith("Wybierz termin w przyszłości.");
    expect(screen.getByRole("dialog", { name: "rhytm — kod — niezrobione?" })).toBeInTheDocument();

    moveOccurrence.mockRejectedValueOnce(new Error("sieć"));
    await userEvent.click(przenies);
    expect(toast.error).toHaveBeenLastCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
    expect(screen.getByRole("dialog", { name: "rhytm — kod — niezrobione?" })).toBeInTheDocument();

    moveOccurrence.mockResolvedValueOnce({ ok: true });
    await userEvent.click(przenies);
    expect(moveOccurrence).toHaveBeenLastCalledWith(
      expect.objectContaining({ blockId: "k1", date: "2026-11-17", scope: "all" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^„rhytm — kod” przeniesione na /));
    expect(refresh).toHaveBeenCalled();
  });

  it("„Podsumuj dzień” otwiera okno; zapis woła saveDaySummary, zamyka okno i odświeża", async () => {
    saveDaySummary.mockResolvedValue({ ok: true });
    render(<TodayView data={pelne()} name="Mejson" />);
    const web = within(screen.getByTestId("web-dzis"));
    await userEvent.click(web.getByRole("button", { name: /^Podsumuj dzień/ }));
    const okno = await screen.findByRole("dialog", { name: "Podsumuj dzień" });
    await userEvent.click(within(okno).getByRole("button", { name: "Resztę oznacz jako zrobione" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Zapisz (2)" }));
    expect(saveDaySummary).toHaveBeenCalledWith({
      items: [
        { blockId: "k1", date: "2026-11-17", status: "done" },
        { blockId: "w1", date: "2026-11-16", status: "done" },
      ],
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast).toHaveBeenCalledWith("Zapisano podsumowanie: 2 zrobione", expect.anything());
    expect(refresh).toHaveBeenCalled();
  });

  it("„Podsumuj dzień”: błąd zapisu zostawia okno i pokazuje komunikat akcji", async () => {
    saveDaySummary.mockResolvedValue({ ok: false, message: "Zapisano 1 z 2. Spróbuj ponownie." });
    render(<TodayView data={pelne()} name="Mejson" />);
    await userEvent.click(within(screen.getByTestId("web-dzis")).getByRole("button", { name: /^Podsumuj dzień/ }));
    const okno = await screen.findByRole("dialog", { name: "Podsumuj dzień" });
    await userEvent.click(within(okno).getByRole("button", { name: /^Zapisz \(/ }));
    expect(toast.error).toHaveBeenCalledWith("Zapisano 1 z 2. Spróbuj ponownie.");
    expect(screen.getByRole("dialog", { name: "Podsumuj dzień" })).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("nowe konto: „Cześć, Mejson!”, „Nowe konto”, „Pierwsze kroki” 1 z 5, „Wskazówka”", () => {
    const d = dane();
    d.tasks = [];
    d.hasStats = false;
    d.firstSteps = {
      hidden: false,
      done: { profil: true, blok: false, nawyk: false, trening: false, push: false, strona: false },
    };
    render(<TodayView data={d} name="Mejson" />);
    const web = within(screen.getByTestId("web-dzis"));
    expect(web.getByRole("heading", { level: 1, name: "Cześć, Mejson!" })).toBeInTheDocument();
    expect(web.getByText("Kilka kroków i ten ekran pokaże Twój dzień.")).toBeInTheDocument();
    expect(web.getByText("Nowe konto")).toBeInTheDocument();
    expect(within(web.getByRole("region", { name: "Pierwsze kroki" })).getByText("1 z 5")).toBeInTheDocument();
    expect(web.queryByText("Dodaj moduł")).not.toBeInTheDocument();
    expect(web.getByRole("heading", { name: "Wskazówka" })).toBeInTheDocument();
    expect(web.getByText("Brak bloków na dziś")).toBeInTheDocument();
    expect(web.queryByRole("button", { name: /^Podsumuj dzień/ })).not.toBeInTheDocument();
    expect(web.queryByRole("button", { name: "Więcej sposobów dodawania" })).not.toBeInTheDocument();
  });

  it("nowe konto liczy 5 kroków webu: bez „Dodaj moduł” po 5/5 jest zwykły układ", () => {
    const d = dane();
    d.hasStats = false;
    d.firstSteps = {
      hidden: false,
      done: { profil: true, blok: true, nawyk: true, trening: true, push: true, strona: false },
    };
    render(<TodayView data={d} name="Mejson" />);
    const web = within(screen.getByTestId("web-dzis"));
    expect(web.getByRole("heading", { level: 1, name: "Dzień dobry, Mejson" })).toBeInTheDocument();
    expect(web.queryByText("Nowe konto")).not.toBeInTheDocument();
  });

  it("„Zaproponuj termin” po godzinie najlepszego okna proponuje jutro o tej godzinie (15:00, okno 10–13 → jutro 10:00)", async () => {
    vi.setSystemTime(new Date("2026-11-17T14:00:00Z"));
    const d = dane();
    d.tasks = [];
    d.nowMin = 15 * 60;
    d.statusSince = "2026-11-01";
    const dni = ["2026-11-12", "2026-11-13", "2026-11-14"];
    // Rano (10:00) zawsze zrobione, wieczorem (19:00) „Wieczór” zawsze niezrobiony; dziś „Wieczór” o 19:00 w planie
    d.occurrences = [
      ...dni.map((dz) => wyst("r", dz, 10 * 60, 60, "Rano")),
      ...dni.map((dz) => wyst("w", dz, 19 * 60, 60, "Wieczór")),
      wyst("w", "2026-11-17", 19 * 60, 60, "Wieczór"),
    ];
    d.occurrencesToday = d.occurrences.filter((o) => o.date === "2026-11-17");
    d.statuses = [
      ...dni.map((dz) => ({ blockId: "r", date: dz, status: "done" as const, reason: null, moves: 0, movedAt: null, decidedAt: `${dz}T12:00:00Z` })),
      ...dni.map((dz) => ({ blockId: "w", date: dz, status: "missed" as const, reason: null, moves: 0, movedAt: null, decidedAt: `${dz}T21:00:00Z` })),
    ];
    moveOccurrence.mockResolvedValue({ ok: true });
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(within(screen.getByTestId("web-dzis")).getByRole("button", { name: "Zaproponuj termin" }));
    const okno = await screen.findByRole("dialog");
    await userEvent.click(within(okno).getByRole("button", { name: /^Przenieś na / }));
    expect(moveOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "w", date: "2026-11-17", to: { date: "2026-11-18", startMin: 600 } }),
    );
  });

  it("menu dodawania otwiera „Szybko dodaj”, skrót Ctrl+Shift+K też", async () => {
    render(<TodayView data={dane()} name="Mejson" />);
    const web = within(screen.getByTestId("web-dzis"));
    await userEvent.click(web.getByRole("button", { name: "Więcej sposobów dodawania" }));
    await userEvent.click(screen.getByRole("button", { name: /^Szybko dodaj…/ }));
    expect(screen.getByRole("dialog", { name: "Szybkie dodawanie" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Szybkie dodawanie" })).not.toBeInTheDocument();
    await userEvent.keyboard("{Control>}{Shift>}K{/Shift}{/Control}");
    expect(screen.getByRole("dialog", { name: "Szybkie dodawanie" })).toBeInTheDocument();
  });

  it("nawyk na dziś: klik odhacza od razu (kwadrat, licznik)", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    const d = dane();
    d.habits = [nawyk("h1", "Czytanie"), nawyk("h2", "Woda 2 l")];
    render(<TodayView data={d} name="Mejson" />);
    const web = within(screen.getByTestId("web-dzis"));
    expect(web.getByTestId("licznik-nawykow")).toHaveTextContent("0/2");
    const czytanie = web.getByRole("checkbox", { name: "Odhacz nawyk: Czytanie" });
    await userEvent.click(czytanie);
    expect(setHabitCheck).toHaveBeenCalledWith("h1", "2026-11-17", true);
    expect(web.getByRole("checkbox", { name: "Odznacz nawyk: Czytanie" })).toBeChecked();
    expect(web.getByTestId("licznik-nawykow")).toHaveTextContent("1/2");
  });

  it("„Wstaw coś w wolny czas” otwiera „Nowy blok” na dziś od teraz zaokrąglonego do 15 min", async () => {
    const d = pelne();
    // Nic nie trwa ani nie czeka z dziś: stan „wolne” z „Wstaw coś w wolny czas”
    d.occurrences = d.occurrences.filter((o) => o.blockId === "w1" || o.blockId === "n1");
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(within(screen.getByTestId("web-dzis")).getByRole("button", { name: "Wstaw coś w wolny czas" }));
    const okno = await screen.findByRole("dialog", { name: "Nowy blok" });
    expect(within(okno).getByRole("button", { name: "Dzień" })).toHaveTextContent("17.11.2026");
    expect(within(okno).getByRole("button", { name: "Od" })).toHaveTextContent("10:30");
  });

  it("„Dodaj blok” otwiera okno na najbliższą pełną godzinę, a zapis odświeża stronę", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    render(<TodayView data={dane()} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    const okno = await screen.findByRole("dialog", { name: "Nowy blok" });
    expect(within(okno).getByRole("button", { name: "Dzień" })).toHaveTextContent("17.11.2026");
    expect(within(okno).getByRole("button", { name: "Od" })).toHaveTextContent("11:00");
    expect(within(okno).getByRole("button", { name: "Do" })).toHaveTextContent("12:00");
    await userEvent.type(within(okno).getByLabelText("Tytuł"), "Algebra");
    await userEvent.click(within(okno).getByRole("button", { name: "Zapisz blok" }));
    expect(createBlock).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Algebra", date: "2026-11-17", startMin: 11 * 60, durationMin: 60 }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("„Dodaj blok” bierze bieżącą godzinę, a nie tę z chwili wczytania strony", async () => {
    vi.setSystemTime(new Date("2026-11-17T13:05:00Z"));
    render(<TodayView data={dane()} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    const okno = await screen.findByRole("dialog", { name: "Nowy blok" });
    expect(within(okno).getByRole("button", { name: "Od" })).toHaveTextContent("15:00");
  });

  it("odhaczenie zadania w karcie „Teraz” zmienia od razu „x/y” w planie dnia telefonu", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    const d = pelne();
    d.tasks.push({
      id: "t3",
      user_id: "u1",
      title: "Rozgrzewka",
      done: false,
      due_date: "2026-11-17",
      block_id: "r1",
      position: 1,
      done_at: null,
      occurrence_date: "2026-11-17",
      created_at: null,
    });
    render(<TodayView data={d} name="Mejson" />);
    const planTel = () =>
      within(within(screen.getByTestId("m-dzis")).getByRole("region", { name: "Plan dnia" })).getByRole("button", { name: /Bieg 10 km/ });
    expect(planTel()).toHaveTextContent("0/1");
    await userEvent.click(within(screen.getByTestId("web-dzis")).getByRole("checkbox", { name: "Zaznacz: Rozgrzewka" }));
    expect(toggleTask).toHaveBeenCalledWith({ id: "t3", done: true });
    expect(planTel()).toHaveTextContent("1/1");
  });

  it("jeden zegar co minutę dla obu drzew; po północy jedno odświeżenie", () => {
    vi.useFakeTimers();
    // 10:20:45 — następna pełna minuta za 15 s
    vi.setSystemTime(new Date("2026-11-17T09:20:45Z"));
    const d = dane();
    // Blok 10:00–10:22: chip „Teraz” na webie i „teraz” na telefonie znikają o 10:22
    d.occurrences = [wyst("b1", "2026-11-17", 10 * 60, 22, "rhytm — kod")];
    d.occurrencesToday = d.occurrences;
    render(<TodayView data={d} name="Mejson" />);
    const web = within(screen.getByTestId("web-dzis"));
    const tel = within(screen.getByTestId("m-dzis"));
    const blokTel = () =>
      within(tel.getByRole("region", { name: "Plan dnia" })).getByRole("button", { name: /rhytm — kod/ }).closest("li")!;
    expect(web.getByText("Teraz: rhytm — kod")).toBeInTheDocument();
    expect(within(blokTel()).getByText("teraz")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(web.getByText("Teraz: rhytm — kod")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(web.getByText("Koniec dnia")).toBeInTheDocument();
    expect(within(blokTel()).queryByText("teraz")).not.toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();

    // Przeskok za północ (Warszawa): następny tik widzi inny dzień → jedno odświeżenie
    vi.setSystemTime(new Date("2026-11-17T23:00:30Z"));
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    // Do odświeżenia zegar zostaje na wczorajszej godzinie: wczorajsze bloki nie stają się przyszłymi
    expect(web.getByText(/^10:22 · /)).toBeInTheDocument();
    expect(web.getByText("Koniec dnia")).toBeInTheDocument();
  });

  it("pływający „+” otwiera arkusz „Szybko dodaj”, a „Zamknij” go zamyka", async () => {
    render(<TodayView data={dane()} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Szybko dodaj" }));
    const arkusz = await screen.findByRole("dialog", { name: "Szybko dodaj" });
    expect(within(arkusz).getByLabelText("Blok w kalendarzu")).toBeInTheDocument();
    expect(within(arkusz).getByRole("button", { name: "Pn 23.11" })).toBeInTheDocument();
    await userEvent.click(within(arkusz).getByRole("button", { name: "Zamknij" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
