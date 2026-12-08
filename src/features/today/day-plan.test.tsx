import {
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createBlock, changeOccurrence, toggleTask, refresh, toastError } =
  vi.hoisted(() => ({
    createBlock: vi.fn(),
    changeOccurrence: vi.fn(),
    toggleTask: vi.fn(),
    refresh: vi.fn(),
    toastError: vi.fn(),
  }));
vi.mock("@/features/calendar/actions", () => ({
  createBlock,
  changeOccurrence,
}));
vi.mock("@/features/categories/actions", () => ({ createCategory: vi.fn() }));
vi.mock("@/features/tasks/actions", () => ({
  toggleTask,
  addTask: vi.fn(),
  deleteTask: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import type { Occurrence } from "@/features/calendar/occurrences";
import type { SportItem } from "@/features/sport/model";
import type { TaskRow } from "@/features/tasks/model";
import { DayPlan } from "./day-plan";
import type { TodayData } from "./load-today";
import { useTodayStore } from "./use-today-store";

function wystapienie(
  blockId: string,
  startMin: number,
  durationMin: number,
  title: string,
): Occurrence {
  return {
    key: `${blockId}:2026-11-17`,
    blockId,
    date: "2026-11-17",
    startMin,
    durationMin,
    title,
    categoryId: "c1",
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
  };
}

function zadanie(id: string, blockId: string, done: boolean): TaskRow {
  return {
    id,
    user_id: "u1",
    title: `Zadanie ${id}`,
    done,
    done_at: null,
    due_date: "2026-11-17",
    block_id: blockId,
    occurrence_date: "2026-11-17",
    position: 0,
    created_at: null,
  };
}

const biegPlan: SportItem = {
  key: "t:tp1:2026-11-17",
  kind: "run",
  sessionId: null,
  templateId: "tp1",
  title: "Bieg 10 km",
  date: "2026-11-17",
  startMin: 16 * 60,
  durationMin: 60,
  planned: true,
  showInCalendar: true,
  distanceKm: 10,
  durationS: null,
  kcal: null,
  difficulty: null,
  runKind: "easy",
  note: null,
};

// Wtorek 17.11.2026, 10:20
function dane(nadpisz: Partial<TodayData> = {}): TodayData {
  return {
    templates: [],
    firstSteps: { hidden: true, done: { profil: true, blok: true, nawyk: true, trening: true, push: true, strona: true } },
    hasStats: true,
    activityKinds: [],
    profile: {
      timezone: "Europe/Warsaw",
      weekStart: "mon",
      clock: "24",
      displayName: null,
      avatarPath: null,
      sleepGoalMin: 480,
      kmGoalOn: false,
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
    occurrences: [],
    tracked: { run: { on: true, goal: null }, gym: { on: true, goal: null } },
    occurrencesToday: [
      wystapienie("b1", 8 * 60, 90, "Matematyka"),
      wystapienie("b2", 10 * 60, 150, "rhytm — kod"),
    ],
    categories: [
      {
        id: "c1",
        name: "Projekty",
        color: "#15803d",
        hidden: false,
        is_system: false,
        position: 1,
        user_id: "u1",
        created_at: null,
      },
    ],
    tasks: [
      zadanie("t1", "b2", true),
      zadanie("t2", "b2", false),
      zadanie("t3", "b2", false),
    ],
    habits: [],
    checks: new Map(),
    sleepLogs: [],
    sportItems: [biegPlan],
    ...nadpisz,
  };
}

const onNewBlock = vi.fn();

// DayPlan z prawdziwym magazynem Dziś (jak w TodayView)
function Plan({ d }: { d: TodayData }) {
  const { data, applyOptimistic } = useTodayStore(d);
  return (
    <DayPlan
      data={data}
      nowMin={data.nowMin}
      applyOptimistic={applyOptimistic}
      onNewBlock={onNewBlock}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-17T09:20:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("DayPlan", () => {
  it("nagłówek „Plan dnia” z licznikiem wpisów (trening się liczy) i linkiem do kalendarza", () => {
    render(<Plan d={dane()} />);
    expect(screen.getByRole("heading", { name: /Plan dnia/ })).toHaveTextContent("Plan dnia3");
    expect(screen.getByRole("link", { name: "Otwórz kalendarz" })).toHaveAttribute("href", "/kalendarz");
  });

  it("tabela: kolumny i wiersz bloku ze statusem, kategorią, godzinami, zadaniami i czasem", () => {
    render(<Plan d={dane()} />);
    const kolumny = screen.getAllByRole("columnheader").map((c) => c.textContent);
    expect(kolumny).toEqual(["", "Blok", "Status", "Kategoria", "Godziny", "Zadania", "Czas", "Przypomnienie"]);
    const wiersz = screen.getByRole("button", { name: /rhytm — kod/ }).closest("tr")!;
    const komorki = within(wiersz).getAllByRole("cell").map((c) => c.textContent);
    // Dziś 10:20: blok 10:00–12:30 trwa; 1 z 3 zadań
    expect(komorki.slice(1)).toEqual(["RKrhytm — kod", "W toku", "Projekty", "10:00–12:30", "1/3", "2 h 30 min", "—"]);
  });

  it("wiersz „W toku” ma pasek #1d4ed8, pozostałe nie", () => {
    render(<Plan d={dane()} />);
    const wiersze = screen.getAllByTestId("wiersz-planu");
    const wToku = wiersze.filter((w) => w.className.includes("#1d4ed8"));
    expect(wToku).toHaveLength(1);
    expect(wToku[0]).toHaveTextContent("W toku");
  });

  it("status bloku: po czasie bez zadań zrobiony, z zadaniami bez zrobionych pominięty, przed startem zaplanowany", () => {
    const d = dane({
      nowMin: 13 * 60,
      occurrencesToday: [
        wystapienie("b1", 8 * 60, 90, "Matematyka"),
        wystapienie("b2", 10 * 60, 150, "rhytm — kod"),
        wystapienie("b4", 18 * 60, 60, "Kolokwium"),
      ],
      tasks: [zadanie("t1", "b2", false), zadanie("t2", "b2", false)],
    });
    render(<Plan d={d} />);
    const st = (n: RegExp) => within(screen.getByRole("button", { name: n }).closest("tr")!).getAllByRole("cell")[2].textContent;
    expect(st(/Matematyka/)).toBe("Zrobiony");
    expect(st(/rhytm — kod/)).toBe("Pominięty");
    expect(st(/Kolokwium/)).toBe("Zaplanowany");
  });

  it("zaznaczony blok (dymek otwarty) ma aria-pressed", async () => {
    render(<Plan d={dane()} />);
    const przycisk = screen.getByRole("button", { name: /Matematyka/ });
    expect(przycisk).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(przycisk);
    expect(przycisk).toHaveAttribute("aria-pressed", "true");
  });

  it("trening jest linkiem do podglądu na /sport, zaplanowany ma status „Zaplanowany”", () => {
    render(<Plan d={dane()} />);
    const link = screen.getByRole("link", { name: /Bieg 10 km/ });
    expect(link).toHaveAttribute("href", "/sport?miesiac=2026-11&wybrany=t:tp1:2026-11-17");
    const wiersz = link.closest("tr")!;
    expect(within(wiersz).getByText("Zaplanowany")).toBeInTheDocument();
    expect(within(wiersz).getByText("Sport")).toBeInTheDocument();
    // Trening tylko do odczytu: bez pola zaznaczenia
    expect(within(wiersz).queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("wykonany trening ma status „Zrobiony”", () => {
    render(<Plan d={dane({ sportItems: [{ ...biegPlan, planned: false }] })} />);
    const wiersz = screen.getByRole("link", { name: /Bieg 10 km/ }).closest("tr")!;
    expect(within(wiersz).getByText("Zrobiony")).toBeInTheDocument();
  });

  it("zaznaczenie: pasek akcji z liczbą, „Zaznacz wszystkie” i odznaczenie", async () => {
    render(<Plan d={dane()} />);
    expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Zaznacz blok Matematyka" }));
    const pasek = screen.getByRole("toolbar", { name: "Akcje dla zaznaczonych bloków" });
    expect(within(pasek).getByText("1 zaznaczony")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Zaznacz wszystkie bloki" }));
    expect(within(pasek).getByText("2 zaznaczone")).toBeInTheDocument();
    await userEvent.click(within(pasek).getByRole("button", { name: "Odznacz wszystkie" }));
    expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
  });

  it("„Przesuń na jutro” przesuwa tylko to wystąpienie i odświeża plan", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    render(<Plan d={dane()} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Zaznacz blok Matematyka" }));
    await userEvent.click(screen.getByRole("button", { name: "Przesuń na jutro" }));
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-17",
      scope: "this",
      patch: { date: "2026-11-18" },
    });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
  });

  it("„Duplikuj” tworzy kopię na dziś", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "n" });
    render(<Plan d={dane()} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Zaznacz blok Matematyka" }));
    await userEvent.click(screen.getByRole("button", { name: "Duplikuj" }));
    expect(createBlock).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Matematyka", date: "2026-11-17", startMin: 8 * 60, recurrence: null }),
    );
  });

  it("„Usuń” zbiorczo pyta o potwierdzenie, a błąd jednego pokazuje toast", async () => {
    changeOccurrence.mockResolvedValue({ ok: false, message: "x" });
    render(<Plan d={dane()} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Zaznacz blok Matematyka" }));
    await userEvent.click(screen.getByRole("button", { name: "Usuń" }));
    expect(changeOccurrence).not.toHaveBeenCalled();
    const okno = await screen.findByRole("alertdialog");
    await userEvent.click(within(okno).getByRole("button", { name: "Usuń" }));
    expect(changeOccurrence).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-17", scope: "this", delete: true });
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie."));
  });

  it("filtr po statusie ukrywa pozostałe wiersze", async () => {
    render(<Plan d={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: "Filtruj" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "Zaplanowany" }));
    expect(screen.getByRole("link", { name: /Bieg 10 km/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Matematyka/ })).not.toBeInTheDocument();
  });

  it("sortowanie po nazwie zmienia kolejność wierszy", async () => {
    render(<Plan d={dane()} />);
    const nazwy = () => screen.getAllByTestId("wiersz-planu").map((w) => within(w).getAllByRole("cell")[1].textContent);
    expect(nazwy()).toEqual(["MAMatematyka", "RKrhytm — kod", "BIBieg 10 km"]);
    await userEvent.click(screen.getByRole("button", { name: "Sortuj" }));
    await userEvent.click(await screen.findByRole("button", { name: "Nazwa" }));
    expect(nazwy()).toEqual(["BIBieg 10 km", "MAMatematyka", "RKrhytm — kod"]);
  });

  it("klik w blok otwiera dymek; odhaczenie zadania zmienia „x/y” na liście od razu", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    render(<Plan d={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: /rhytm — kod/ }));
    const dymek = await screen.findByRole("dialog", {
      name: "Szczegóły bloku",
    });
    // Blok zajmuje całą szerokość listy, więc dymek otwiera się pod blokiem (nie w prawo, poza stronę)
    expect(dymek).toHaveAttribute("data-side", "bottom");
    await userEvent.click(within(dymek).getByLabelText("Zadanie t2"));
    expect(toggleTask).toHaveBeenCalledWith({ id: "t2", done: true });
    expect(
      within(
        screen.getByRole("button", { name: /rhytm — kod/, pressed: true }).closest("tr")!,
      ).getByText("2/3"),
    ).toBeInTheDocument();
  });

  it("błąd odhaczenia w dymku cofa „x/y” i pokazuje toast", async () => {
    toggleTask.mockResolvedValue({ ok: false, message: "x" });
    render(<Plan d={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: /rhytm — kod/ }));
    const dymek = await screen.findByRole("dialog", {
      name: "Szczegóły bloku",
    });
    await userEvent.click(within(dymek).getByLabelText("Zadanie t2"));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "Nie udało się zapisać. Spróbuj ponownie.",
      ),
    );
    expect(
      within(
        screen.getByRole("button", { name: /rhytm — kod/, pressed: true }).closest("tr")!,
      ).getByText("1/3"),
    ).toBeInTheDocument();
  });

  it("„Edytuj” w dymku otwiera okno edycji bloku", async () => {
    render(<Plan d={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: /Matematyka/ }));
    const dymek = await screen.findByRole("dialog", {
      name: "Szczegóły bloku",
    });
    await userEvent.click(
      within(dymek).getByRole("button", { name: "Edytuj" }),
    );
    const okno = await screen.findByRole("dialog", { name: "Edytuj blok" });
    expect(within(okno).getByRole("button", { name: "Od" })).toHaveTextContent(
      "08:00",
    );
  });

  it("„Usuń” w dymku pyta o potwierdzenie, a usunięcie odświeża plan", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    render(<Plan d={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: /Matematyka/ }));
    const dymek = await screen.findByRole("dialog", {
      name: "Szczegóły bloku",
    });
    await userEvent.click(within(dymek).getByRole("button", { name: "Usuń" }));
    const okno = await screen.findByRole("alertdialog");
    await userEvent.click(within(okno).getByRole("button", { name: "Usuń" }));
    expect(changeOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "b1", delete: true }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("„Usuń” bloku cyklicznego pyta o zakres, usuwa z oryginalną datą i odświeża plan", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const cykliczny: Occurrence = {
      ...wystapienie("b3", 18 * 60, 90, "Bazy danych"),
      // Wystąpienie z 16.11 przesunięte na dziś (wyjątek)
      key: "b3:2026-11-16",
      recurring: true,
      recurrence: { freq: "daily" },
      modified: true,
    };
    render(
      <Plan
        d={dane({
          occurrencesToday: [...dane().occurrencesToday, cykliczny],
        })}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /Bazy danych/ }));
    const dymek = await screen.findByRole("dialog", {
      name: "Szczegóły bloku",
    });
    await userEvent.click(within(dymek).getByRole("button", { name: "Usuń" }));
    const okno = await screen.findByRole("dialog", {
      name: "Usuwasz blok, który się powtarza",
    });
    await userEvent.click(within(okno).getByLabelText(/To i następne/));
    await userEvent.click(within(okno).getByRole("button", { name: "Usuń" }));
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b3",
      date: "2026-11-16",
      scope: "following",
      delete: true,
    });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(
      screen.queryByRole("dialog", {
        name: "Usuwasz blok, który się powtarza",
      }),
    ).not.toBeInTheDocument();
  });

  it("pusty dzień: ramka „Brak bloków na dziś” zamiast listy, „Dodaj pierwszy blok”", async () => {
    render(<Plan d={dane({ occurrencesToday: [], sportItems: [] })} />);
    expect(screen.getByText("Brak bloków na dziś")).toBeInTheDocument();
    expect(screen.queryByTestId("plan-dnia-lista")).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Dodaj pierwszy blok" }),
    );
    expect(onNewBlock).toHaveBeenCalled();
  });
});
