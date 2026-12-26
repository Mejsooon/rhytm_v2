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
  loadSlotBusy: vi.fn(async () => ({ ok: true, busy: [] })),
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
vi.mock("@/features/sport/gym-actions", async (original) => ({ ...(await original<object>()), openGymLog }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace }),
}));

import type { Occurrence } from "@/features/calendar/occurrences";
import type { Habit } from "@/features/habits/model";
import type { TodayData } from "./load-today";
import { todayTripData } from "./test-trip";
import { TodayView } from "./today-view";

// Tuesday 17.11.2026, 10:20, the week from Monday 16.11
function todayData(): TodayData {
  return {
    trip: null,
    meals: [],
    projects: [],
    blockProjects: new Map(),
    templates: [],
    firstSteps: { hidden: true, done: { blok: true, nawyk: true, sen: true, trening: true, push: true } },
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
    renewals: null,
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
    sportItems: [],
  };
}

function habit(id: string, name: string): Habit {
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

function occurrence(blockId: string, date: string, startMin: number, durationMin: number, title: string, categoryId: string | null = null): Occurrence {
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

// "Bieg 10 km" is running (10:00–11:00), "Wykład — Systemy operacyjne" from yesterday and "rhytm — kod" from this
// morning wait for confirmation, "Nauka" is planned for the afternoon
function fullDay(): TodayData {
  const d = todayData();
  d.statusSince = "2026-11-01";
  d.categories = [
    { id: "sport", name: "Sport", color: "#C2410C", created_at: null, hidden: false, is_system: false, position: 0, user_id: "u1" },
  ];
  d.occurrences = [
    occurrence("w1", "2026-11-16", 9 * 60, 90, "Wykład — Systemy operacyjne"),
    occurrence("k1", "2026-11-17", 7 * 60, 60, "rhytm — kod"),
    occurrence("r1", "2026-11-17", 10 * 60, 60, "Bieg 10 km", "sport"),
    occurrence("n1", "2026-11-17", 16 * 60, 60, "Nauka"),
  ];
  d.occurrencesToday = d.occurrences.filter((o) => o.date === "2026-11-17");
  return d;
}

beforeEach(() => {
  vi.clearAllMocks();
  // The clock: 17.11.2026 10:20 in Warsaw (09:20 UTC); only Date is faked, so that userEvent works
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-17T09:20:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("TodayView — \"?szybko=blok\"", () => {
  it("opens the new block dialog on the web and clears the address", async () => {
    render(<TodayView data={todayData()} name="Mejson" openOnLoad="blok" />);
    expect(
      await screen.findByRole("dialog", { name: "Nowy blok" }),
    ).toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith("/dzis");
  });

  it("\"?szybko=dodaj\" asks the shell for quick add with the text from the search dialog", async () => {
    sessionStorage.setItem("rhytm_szybko", "bieg 10 km");
    const listener = vi.fn();
    window.addEventListener("rhytm:quick-add", listener);
    render(<TodayView data={todayData()} name="Mejson" openOnLoad="dodaj" />);
    await waitFor(() => expect(listener).toHaveBeenCalledTimes(1));
    window.removeEventListener("rhytm:quick-add", listener);
    expect(listener.mock.calls[0][0].detail).toEqual({ text: "bieg 10 km" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(sessionStorage.getItem("rhytm_szybko")).toBeNull();
  });

  it("\"?szybko=trening\" without a request from the app (the address alone) creates nothing", () => {
    sessionStorage.clear();
    render(<TodayView data={todayData()} name="Mejson" openOnLoad="trening" />);
    expect(openGymLog).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith("/dzis");
  });

  it("without the parameter nothing opens and the address stays", () => {
    render(<TodayView data={todayData()} name="Mejson" />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});

function task(id: string, blockId: string, date: string, title: string, done: boolean, position: number) {
  return { id, user_id: "u1", title, done, due_date: date, block_id: blockId, position, done_at: null, occurrence_date: date, created_at: null, project_task_id: null };
}

describe("TodayView — blocks under the buttons", () => {
  const netflix = {
    rowId: "s1", name: "Netflix", initials: "N", kind: { id: null, label: "Inne" }, price: 4300, cycle: "month" as const, anchor: "2026-11-18",
    next: "2026-11-18", days: 1, active: true, soon: true, remind: true, accountId: null, createdOn: "2026-10-05",
  };

  it("\"Odnowienia\" opens the list with amounts in the profile currency", async () => {
    const d = todayData();
    render(<TodayView data={{ ...d, profile: { ...d.profile, currency: "€" }, renewals: { due: [netflix], hasAny: true } }} name="Mejson" />);
    expect(screen.queryByText("Netflix")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Odnowienia/ }));
    expect(screen.getByRole("link", { name: /Netflix/ })).toHaveTextContent("43,00 €");
  });

  it("without data a button is disabled and says why; with the setting off it is gone", () => {
    const { rerender } = render(<TodayView data={{ ...todayData(), renewals: { due: [], hasAny: false } }} name="Mejson" />);
    expect(screen.getByRole("button", { name: "Odnowienia" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Odnowienia" })).toHaveAttribute("title", "Pojawią się, gdy dodasz subskrypcje w Pieniądzach");
    expect(screen.getByRole("button", { name: "Wniosek" })).toBeDisabled();
    rerender(<TodayView data={{ ...todayData(), renewals: null }} name="Mejson" />);
    expect(screen.queryByRole("button", { name: "Odnowienia" })).not.toBeInTheDocument();
  });

  it("\"Wniosek\" moves tonight's block: its block closes and \"Wybierz termin\" opens on the suggested slot", async () => {
    const d = todayData();
    const days = Array.from({ length: 20 }, (_, i) => `2026-${i < 4 ? `10-${28 + i}` : `11-${String(i - 3).padStart(2, "0")}`}`);
    render(
      <TodayView
        data={{
          ...d,
          occurrences: [...days.map((day) => occurrence("rano", day, 600, 60, "Rano")), occurrence("wieczor", "2026-11-17", 1110, 90, "Nauka do kolokwium")],
          statuses: days.map((date) => ({ blockId: "rano", date, status: "done", reason: null, moves: 0, movedAt: null, decidedAt: null })),
        }}
        name="Mejson"
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Wniosek" }));
    const insight = screen.getByRole("dialog", { name: "Wniosek" });
    expect(insight).toHaveTextContent("„Nauka do kolokwium” stoi dziś na 18:30");
    await userEvent.click(within(insight).getByRole("button", { name: /^Przenieś na / }));
    expect(screen.queryByRole("dialog", { name: "Wniosek" })).not.toBeInTheDocument();
    const picker = screen.getByRole("dialog", { name: "Przenieś „Nauka do kolokwium”" });
    expect(within(picker).getByRole("button", { name: "Przenieś na wt. 17.11, 11:00" })).toBeEnabled();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Wniosek" })).toHaveFocus());
  });
});

describe("TodayView — day flow", () => {
  it("what is over folds into \"Do tej pory\"; the undecided block stays, a category shows its folded blocks", async () => {
    const d = todayData();
    d.categories = [{ id: "c1", name: "Nauka", color: "#3f7350" } as TodayData["categories"][number]];
    d.occurrences = [
      { ...occurrence("a", "2026-11-17", 360, 60, "Bieg"), categoryId: "c1" },
      occurrence("b", "2026-11-17", 430, 60, "Śniadanie"),
      occurrence("c", "2026-11-17", 500, 60, "Wykład"),
    ];
    d.statuses = ["a", "b"].map((blockId) => ({ blockId, date: "2026-11-17", status: "done", reason: null, moves: 0, movedAt: null, decidedAt: null }));
    render(<TodayView data={d} name="Mejson" />);
    const isShown = (title: string) => !screen.getByText(title, { selector: "b" }).closest("li")!.hasAttribute("inert");
    const fold = screen.getByRole("button", { name: /^do 10:20 ?Do tej pory/ });
    expect(fold).toHaveTextContent("2 bloki");
    expect(["Bieg", "Śniadanie", "Wykład"].map(isShown)).toEqual([false, false, true]);
    await userEvent.click(screen.getByRole("button", { name: "Pokaż tylko: Nauka (Bieg)" }));
    expect(["Bieg", "Śniadanie", "Wykład"].map(isShown)).toEqual([true, false, false]);
    await userEvent.click(fold);
    expect(["Bieg", "Śniadanie", "Wykład"].map(isShown)).toEqual([true, true, true]);
    await userEvent.click(fold);
    expect(isShown("Bieg")).toBe(false);
  });

  it("blocks without a category can be filtered too", async () => {
    render(<TodayView data={fullDay()} name="Mejson" />);
    const row = (name: RegExp) => screen.getByText(name, { selector: "b" }).closest("li")!;
    const segment = screen.getByRole("button", { name: "Pokaż tylko: Bez kategorii (Nauka)" });
    expect(segment).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(segment);
    expect(row(/^Nauka/)).not.toHaveAttribute("aria-hidden");
    expect(row(/^Bieg 10 km/)).toHaveAttribute("aria-hidden", "true");
  });

  it("a bar segment filters the rows to one category, \"Usuń filtr\" brings all back", async () => {
    render(<TodayView data={fullDay()} name="Mejson" />);
    const row = (name: RegExp) => screen.getByText(name, { selector: "b" }).closest("li")!;
    await userEvent.click(screen.getByRole("button", { name: "Pokaż tylko: Sport (Bieg 10 km)" }));
    expect(row(/^Bieg 10 km/)).not.toHaveAttribute("aria-hidden");
    expect(row(/^Nauka/)).toHaveAttribute("aria-hidden", "true");
    // The pressed segment has the same label; the button in the header has no aria-pressed
    const clear = screen.getAllByRole("button", { name: "Usuń filtr: Sport" }).find((el) => !el.hasAttribute("aria-pressed"))!;
    await userEvent.click(clear);
    expect(row(/^Nauka/)).not.toHaveAttribute("aria-hidden");
  });

  it("✓ on yesterday's block saves done and shows a toast with \"Cofnij\", which restores the previous status", async () => {
    setBlockStatus.mockResolvedValue({ ok: true });
    render(<TodayView data={fullDay()} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zrobione: Wykład — Systemy operacyjne" }));
    expect(setBlockStatus).toHaveBeenCalledWith({ blockId: "w1", date: "2026-11-16", status: "done", reason: null });
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Wykład — Systemy operacyjne (wczoraj) · zrobione", expect.anything()),
    );
    // Yesterday's row disappears at once (optimistically)
    expect(screen.queryByRole("button", { name: "Zrobione: Wykład — Systemy operacyjne" })).not.toBeInTheDocument();
    const clickUndo = toast.mock.calls[0][1].action.onClick as () => void;
    act(() => clickUndo());
    expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "w1", date: "2026-11-16", status: null, reason: null });
  });

  it("a click on the name expands the block's tasks (one open at a time), checking calls toggleTask", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    const d = fullDay();
    d.tasks = [
      task("r-a", "r1", "2026-11-17", "Rozgrzewka", true, 1),
      task("n-a", "n1", "2026-11-17", "Fiszki", false, 1),
    ];
    render(<TodayView data={d} name="Mejson" />);
    // The running block is expanded at the start
    const runButton = screen.getByRole("button", { name: /^Bieg 10 km/ });
    const studyButton = screen.getByRole("button", { name: /^Nauka/ });
    expect(runButton).toHaveAttribute("aria-expanded", "true");
    expect(studyButton).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(studyButton);
    expect(studyButton).toHaveAttribute("aria-expanded", "true");
    expect(runButton).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Fiszki" }));
    expect(toggleTask).toHaveBeenCalledWith({ id: "n-a", done: true });
    expect(screen.getByRole("button", { name: "Odznacz: Fiszki" })).toHaveAttribute("aria-pressed", "true");
  });

  it("\"Zakończ\" with an open task: the dialog, \"Przenieś na jutro\" and \"Częściowo\" → finishBlock; \"Cofnij\" → undoFinishBlock", async () => {
    const undo = { status: null, movedIds: ["r-b"], dueDate: "2026-11-17", deleted: [] };
    finishBlock.mockResolvedValue({ ok: true, moved: 1, undo });
    undoFinishBlock.mockResolvedValue({ ok: true });
    const d = fullDay();
    // The same block tomorrow: the target of "Przenieś na jutro"
    d.occurrences.push(occurrence("r1", "2026-11-18", 10 * 60, 60, "Bieg 10 km", "sport"));
    d.tasks = [
      task("r-a", "r1", "2026-11-17", "Rozgrzewka", true, 1),
      task("r-b", "r1", "2026-11-17", "8 km w tempie", false, 2),
    ];
    render(<TodayView data={d} name="Mejson" />);

    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const dialog = await screen.findByRole("dialog", { name: "Zakończyć „Bieg 10 km”?" });
    expect(within(dialog).getByRole("radio", { name: /^Przenieś na jutro/ })).toBeChecked();
    await userEvent.click(within(dialog).getByRole("button", { name: "Zakończ blok" }));

    expect(finishBlock).toHaveBeenCalledWith({
      blockId: "r1",
      date: "2026-11-17",
      status: "partial",
      rest: { kind: "move", to: { blockId: "r1", date: "2026-11-18" } },
    });
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Bieg 10 km · częściowo zrobiony · 1 zadanie → jutro", expect.anything()),
    );
    const clickUndo = toast.mock.calls.at(-1)![1].action.onClick as () => void;
    act(() => clickUndo());
    expect(undoFinishBlock).toHaveBeenCalledWith({ blockId: "r1", date: "2026-11-17", undo });
  });

  it("an error saving the block status: a toast with \"Ponów\", which calls the action again", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };
    finishBlock.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, moved: 0, undo });
    const d = fullDay();
    d.tasks = [task("r-a", "r1", "2026-11-17", "Rozgrzewka", true, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ action: expect.objectContaining({ label: "Ponów" }) })));
    const retry = toast.error.mock.calls.at(-1)![1].action.onClick as () => void;
    act(() => retry());
    await waitFor(() => expect(finishBlock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Bieg 10 km · zrobione, 40 min przed czasem", expect.anything()));
  });

  it("a check error in the \"Zakończyć…?\" dialog: \"Ponów\" completes the checks and ends the block", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };
    toggleTask.mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo });
    const d = fullDay();
    d.tasks = [task("r-a", "r1", "2026-11-17", "Rozgrzewka", false, 1), task("r-b", "r1", "2026-11-17", "Bieg", false, 2)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const dialog = await screen.findByRole("dialog", { name: "Zakończyć „Bieg 10 km”?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Odhacz: Rozgrzewka" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Odhacz: Bieg" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Zakończ jako zrobiony" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(finishBlock).not.toHaveBeenCalled();
    act(() => toast.error.mock.calls.at(-1)![1].action.onClick());
    await waitFor(() => expect(finishBlock).toHaveBeenCalledTimes(1));
    expect(toggleTask).toHaveBeenCalledTimes(3);
  });

  it("a task checked in the \"Zakończyć…?\" dialog is saved before finishBlock, and \"Cofnij\" unchecks it", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };
    toggleTask.mockResolvedValue({ ok: true });
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo });
    undoFinishBlock.mockResolvedValue({ ok: true });
    const d = fullDay();
    d.tasks = [task("r-a", "r1", "2026-11-17", "Rozgrzewka", false, 1)];
    render(<TodayView data={d} name="Mejson" />);

    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const dialog = await screen.findByRole("dialog", { name: "Zakończyć „Bieg 10 km”?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Odhacz: Rozgrzewka" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Zakończ jako zrobiony" }));

    expect(toggleTask).toHaveBeenCalledWith({ id: "r-a", done: true });
    await waitFor(() =>
      expect(finishBlock).toHaveBeenCalledWith({ blockId: "r1", date: "2026-11-17", status: "done", rest: null }),
    );
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Bieg 10 km · zrobiony", expect.anything()));
    const clickUndo = toast.mock.calls.at(-1)![1].action.onClick as () => void;
    act(() => clickUndo());
    expect(toggleTask).toHaveBeenLastCalledWith({ id: "r-a", done: false });
    expect(undoFinishBlock).toHaveBeenCalledWith({ blockId: "r1", date: "2026-11-17", undo });
  });

  it("\"Zakończ\" with all tasks done ends the block at once as done", async () => {
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo: { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] } });
    const d = fullDay();
    d.tasks = [task("r-a", "r1", "2026-11-17", "Rozgrzewka", true, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(finishBlock).toHaveBeenCalledWith({ blockId: "r1", date: "2026-11-17", status: "done", rest: null });
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Bieg 10 km · zrobione, 40 min przed czasem", expect.anything()),
    );
  });

  it("checking a habit with a time in the table calls setHabitCheck", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    const d = todayData();
    d.habits = [{ ...habit("h1", "Czytanie"), remindAt: "21:30" }];
    render(<TodayView data={d} name="Mejson" />);
    const list = within(screen.getByRole("list", { name: "Plan dnia w kolejności godzin" }));
    await userEvent.click(list.getByRole("button", { name: "Odhacz: Czytanie" }));
    expect(setHabitCheck).toHaveBeenCalledWith("h1", "2026-11-17", true);
    expect(list.getByRole("button", { name: "Odznacz: Czytanie" })).toHaveAttribute("aria-pressed", "true");
  });

  it("\"Dodaj blok\" opens the dialog at the nearest full hour, and saving refreshes the page", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    render(<TodayView data={todayData()} name="Mejson" />);
    // The first one is the top bar button (the second may be in the free day banner)
    await userEvent.click(screen.getAllByRole("button", { name: "Dodaj blok" })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Nowy blok" });
    expect(within(dialog).getByRole("button", { name: "Od" })).toHaveTextContent("11:00");
    await userEvent.type(within(dialog).getByLabelText("Tytuł"), "Algebra");
    await userEvent.click(within(dialog).getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Algebra", date: "2026-11-17", startMin: 11 * 60, durationMin: 60 }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("the clock ticks every minute; one refresh after midnight", () => {
    vi.useFakeTimers();
    // 10:20:45: the next full minute is in 15 s
    vi.setSystemTime(new Date("2026-11-17T09:20:45Z"));
    const d = todayData();
    // A 10:00–10:22 block: at 10:22 it stops running and waits for confirmation
    d.occurrences = [occurrence("b1", "2026-11-17", 10 * 60, 22, "rhytm — kod")];
    render(<TodayView data={d} name="Mejson" />);
    expect(screen.getByRole("button", { name: "Zakończ" })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(75_000);
    });
    expect(screen.getByRole("button", { name: "Później" })).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();

    // A jump past midnight (Warsaw): the next tick sees another day → one refresh
    vi.setSystemTime(new Date("2026-11-17T23:00:30Z"));
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

function undoLast() {
  const withAction = toast.mock.calls.filter((c: unknown[]) => (c[1] as { action?: unknown } | undefined)?.action).at(-1);
  return (withAction![1] as { action: { onClick: () => unknown } }).action.onClick();
}

describe("TodayView — modes", () => {
  it("end of a block: the \"Sugestia\" panel, \"Później\" hides it and leaves \"potwierdź później\"", async () => {
    const d = todayData();
    d.statusSince = "2026-11-01";
    d.occurrences = [occurrence("k1", "2026-11-17", 9 * 60, 60, "rhytm — kod")];
    render(<TodayView data={d} name="Mejson" />);
    expect(screen.getByText("Sugestia: zrobiony.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Później" }));
    expect(toast).toHaveBeenCalledWith("Później zapytamy ponownie", { duration: 6000 });
    expect(screen.queryByRole("button", { name: "Później" })).not.toBeInTheDocument();
    expect(screen.getByText("potwierdź później")).toBeInTheDocument();
  });

  it("free day: \"Na dziś\" moves a planned block to today, \"Dodane\" undoes the move", async () => {
    moveOccurrence.mockResolvedValue({ ok: true });
    restoreOccurrence.mockResolvedValue({ ok: true });
    const d = todayData();
    d.statusSince = "2026-11-01";
    d.occurrences = [occurrence("b1", "2026-11-18", 18 * 60, 60, "Bieg 10 km")];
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
    const addedButton = screen.getByRole("button", { name: "Dodane" });
    expect(addedButton).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(addedButton);
    expect(restoreOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "b1", date: "2026-11-17", to: { date: "2026-11-18", startMin: 18 * 60, durationMin: 60 } }),
    );
    expect(await screen.findByRole("button", { name: "Na dziś" })).toBeInTheDocument();
  });

  it("free day: \"Cofnij\" in the toast after \"Na dziś\" undoes the move", async () => {
    moveOccurrence.mockResolvedValue({ ok: true });
    restoreOccurrence.mockResolvedValue({ ok: true });
    const d = todayData();
    d.statusSince = "2026-11-01";
    d.occurrences = [occurrence("b1", "2026-11-18", 18 * 60, 60, "Bieg 10 km")];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Na dziś" }));
    await act(async () => {
      await undoLast();
    });
    expect(restoreOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "b1", date: "2026-11-17", to: { date: "2026-11-18", startMin: 18 * 60, durationMin: 60 } }),
    );
  });

  it("a block planned for today: no \"Wolny dzień\" banner", () => {
    const d = todayData();
    d.statusSince = "2026-11-01";
    d.occurrences = [occurrence("b1", "2026-11-17", 20 * 60, 60, "Nauka C#")];
    render(<TodayView data={d} name="Mejson" />);
    expect(screen.queryByText("Wolny dzień")).not.toBeInTheDocument();
  });

  it("free day: \"Z szablonu dnia\" inserts only the selected blocks from a week earlier", async () => {
    insertFromTemplate.mockResolvedValue({ ok: true, ids: ["x1"] });
    const d = todayData();
    d.statusSince = "2026-11-01";
    d.occurrences = [occurrence("a", "2026-11-10", 8 * 60, 60, "Poranna rutyna"), occurrence("b", "2026-11-10", 12 * 60, 90, "Wykład")];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Z szablonu dnia" }));
    const dialog = screen.getByRole("dialog", { name: "Szablon „Wtorek”" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Odznacz: Wykład" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Wstaw (1)" }));
    expect(insertFromTemplate).toHaveBeenCalledWith({ items: [{ blockId: "a", date: "2026-11-10" }] });
    expect(toast).toHaveBeenCalledWith("Wstawiono 1 blok z szablonu „Wtorek”", expect.objectContaining({ duration: 6000 }));
    // "Cofnij" deletes exactly the inserted blocks
    changeOccurrence.mockResolvedValue({ ok: true });
    await act(async () => undoLast());
    expect(changeOccurrence).toHaveBeenCalledTimes(1);
    expect(changeOccurrence).toHaveBeenCalledWith({ blockId: "x1", date: "2026-11-17", scope: "this", delete: true, discard: true });
  });

  it("\"Podsumuj dzień\" with a move: \"Cofnij\" restores the slot and the previous status", async () => {
    saveDaySummary.mockResolvedValue({ ok: true });
    restoreOccurrence.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    const d = fullDay();
    const prev = { blockId: "w1", date: "2026-11-16", status: null, reason: null, moves: 1, movedAt: "2026-11-15T10:00:00Z", decidedAt: null };
    d.statuses = [prev];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: /^Podsumuj dzień/ }));
    const dialog = screen.getByRole("dialog", { name: "Podsumuj dzień" });
    await userEvent.click(within(within(dialog).getByRole("radiogroup", { name: "Status: Wykład — Systemy operacyjne" })).getByRole("radio", { name: "Przenieś" }));
    await userEvent.click(within(dialog).getByRole("button", { name: /^Zapisz/ }));
    const moved = saveDaySummary.mock.calls[0][0].items.find((i: { blockId: string }) => i.blockId === "w1");
    await act(async () => undoLast());
    expect(restoreOccurrence).toHaveBeenCalledWith({
      blockId: "w1",
      date: moved.to.date,
      to: { date: "2026-11-16", startMin: 9 * 60, durationMin: 90 },
      status: { status: null, reason: null, decidedAt: null, moves: 1, movedAt: "2026-11-15T10:00:00Z" },
    });
  });

  describe("meals in \"Podsumuj dzień\"", () => {
    // 22:00, the blocks from fullDay() wait for a decision, one meal unchecked
    function evening() {
      saveDaySummary.mockResolvedValue({ ok: true });
      setBlockStatus.mockResolvedValue({ ok: true });
      changeEntries.mockResolvedValue({ ok: true, undo: { upsert: [], remove: [] } });
      undoEntries.mockResolvedValue({ ok: true });
      const d = fullDay();
      d.nowMin = 22 * 60;
      d.meals = [{ id: "m1", meal: "Kolacja", name: "Sałatka", kcal: 378 }];
      return d;
    }
    async function save() {
      await userEvent.click(screen.getAllByRole("button", { name: /^Podsumuj dzień/ })[0]);
      await userEvent.click(screen.getByRole("radio", { name: "Zjedzone" }));
      await userEvent.click(screen.getByRole("button", { name: "Resztę oznacz jako zrobione" }));
      await userEvent.click(screen.getByRole("button", { name: /^Zapisz \(/ }));
    }

    it("saved in one call next to the blocks; \"Cofnij\" undoes both", async () => {
      render(<TodayView data={evening()} name="Mejson" />);
      await save();
      expect(changeEntries).toHaveBeenCalledExactlyOnceWith([{ op: "status", id: "m1", status: "eaten" }]);
      expect(saveDaySummary).toHaveBeenCalledOnce();
      expect(toast.mock.calls.at(-1)![0]).toMatch(/zrobione, posiłki zjedzone: 1$/);
      await act(async () => undoLast());
      expect(undoEntries).toHaveBeenCalledWith({ upsert: [], remove: [] });
      expect(setBlockStatus).toHaveBeenCalled();
    });

    it("blocks failed: the meals stay, the message says what, the dialog waits with the blocks only", async () => {
      const d = evening();
      saveDaySummary.mockResolvedValue({ ok: false, message: "Zapisano 1 z 2. Spróbuj ponownie." });
      render(<TodayView data={d} name="Mejson" />);
      await save();
      expect(toast.error).toHaveBeenCalledWith("Posiłki zapisane. Bloki: Zapisano 1 z 2. Spróbuj ponownie.");
      const dialog = within(screen.getByRole("dialog", { name: "Podsumuj dzień" }));
      expect(dialog.queryByText("Posiłki do potwierdzenia")).not.toBeInTheDocument();
      setBlockStatus.mockClear();
      await act(async () => undoLast());
      expect(undoEntries).toHaveBeenCalled();
      expect(setBlockStatus).not.toHaveBeenCalled();
    });

    it("before the evening there are no meals in the dialog or in the counter", async () => {
      const d = evening();
      d.nowMin = 20 * 60;
      render(<TodayView data={d} name="Mejson" />);
      await userEvent.click(screen.getByRole("button", { name: /^Podsumuj dzień/ }));
      expect(screen.queryByText("Posiłki do potwierdzenia")).not.toBeInTheDocument();
    });
  });

  it("moving a whole block from \"Zostaw albo przenieś\": \"Cofnij\" goes back to the old slot", async () => {
    moveOccurrence.mockResolvedValue({ ok: true });
    restoreOccurrence.mockResolvedValue({ ok: true });
    render(<TodayView data={fullDay()} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione: Wykład — Systemy operacyjne" }));
    const dialog = screen.getByRole("dialog", { name: "Wykład — Systemy operacyjne — niezrobione?" });
    await userEvent.click(within(dialog).getByRole("button", { name: /^Przenieś na / }));
    const { to } = moveOccurrence.mock.calls[0][0];
    expect(moveOccurrence.mock.calls[0][0]).toMatchObject({ blockId: "w1", date: "2026-11-16", scope: "all" });
    await act(async () => undoLast());
    expect(restoreOccurrence).toHaveBeenCalledWith({
      blockId: "w1",
      date: to.date,
      to: { date: "2026-11-16", startMin: 9 * 60, durationMin: 90 },
      status: null,
    });
  });
});

describe("TodayView — confirming blocks by the settings", () => {
  // "Bieg 10 km" is running (10:00–11:00); recurring when isRoutine = true. The last open task is "Bieg".
  function withRoutine(isRoutine: boolean) {
    const d = fullDay();
    d.occurrences = d.occurrences.map((o) => (o.blockId === "r1" ? { ...o, recurring: isRoutine } : o));
    d.tasks = [
      task("r-a", "r1", "2026-11-17", "Rozgrzewka", true, 1),
      task("r-b", "r1", "2026-11-17", "Bieg", false, 2),
    ];
    return d;
  }

  it("the last task of a running routine → the block is done with a toast; \"Cofnij\" removes the status", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    render(<TodayView data={withRoutine(true)} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bieg" }));
    expect(toggleTask).toHaveBeenCalledWith({ id: "r-b", done: true });
    await waitFor(() =>
      expect(setBlockStatus).toHaveBeenCalledWith({ blockId: "r1", date: "2026-11-17", status: "done", reason: null }),
    );
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Bieg 10 km · zrobione automatycznie", expect.anything()),
    );
    const clickUndo = toast.mock.calls.find((c) => c[0] === "Bieg 10 km · zrobione automatycznie")![1].action.onClick as () => void;
    act(() => clickUndo());
    expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "r1", date: "2026-11-17", status: null, reason: null });
  });

  it("unchecking a task after an automatic routine also removes the block status", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    render(<TodayView data={withRoutine(true)} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bieg" }));
    await waitFor(() => expect(setBlockStatus).toHaveBeenCalledTimes(1));
    // A done block is no longer expanded: expand it to uncheck the task
    const runButton = screen.getByRole("button", { name: /^Bieg 10 km/ });
    if (runButton.getAttribute("aria-expanded") !== "true") await userEvent.click(runButton);
    await userEvent.click(screen.getByRole("button", { name: "Odznacz: Bieg" }));
    expect(toggleTask).toHaveBeenLastCalledWith({ id: "r-b", done: false });
    await waitFor(() =>
      expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "r1", date: "2026-11-17", status: null, reason: null }),
    );
  });

  it("unchecking before the done save returns: the status is removed, without the routine toast", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    let release!: (result: { ok: boolean }) => void;
    setBlockStatus
      .mockImplementationOnce(() => new Promise((r) => (release = r)))
      .mockResolvedValue({ ok: true });
    render(<TodayView data={withRoutine(true)} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bieg" }));
    await waitFor(() => expect(setBlockStatus).toHaveBeenCalledTimes(1));
    const runButton = screen.getByRole("button", { name: /^Bieg 10 km/ });
    if (runButton.getAttribute("aria-expanded") !== "true") await userEvent.click(runButton);
    await userEvent.click(screen.getByRole("button", { name: "Odznacz: Bieg" }));
    await waitFor(() =>
      expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "r1", date: "2026-11-17", status: null, reason: null }),
    );
    await act(async () => release({ ok: true }));
    expect(toast).not.toHaveBeenCalledWith("Bieg 10 km · zrobione automatycznie", expect.anything());
  });

  it("an error saving the automatic status → \"Ponów\" saves and shows a toast with \"Cofnij\"", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    render(<TodayView data={withRoutine(true)} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bieg" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast).not.toHaveBeenCalledWith("Bieg 10 km · zrobione automatycznie", expect.anything());
    const retry = toast.error.mock.calls.at(-1)![1].action.onClick as () => void;
    act(() => retry());
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Bieg 10 km · zrobione automatycznie", expect.anything()),
    );
    expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "r1", date: "2026-11-17", status: "done", reason: null });
  });

  it("yesterday's routine to confirm: a toast with \"(wczoraj)\" added", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    const d = fullDay();
    d.occurrences = d.occurrences.map((o) => (o.blockId === "w1" ? { ...o, recurring: true } : o));
    d.tasks = [task("w-a", "w1", "2026-11-16", "Notatki", false, 1)];
    render(<TodayView data={d} name="Mejson" />);
    const lectureButton = screen.getByRole("button", { name: /^Wykład — Systemy operacyjne/ });
    if (lectureButton.getAttribute("aria-expanded") !== "true") await userEvent.click(lectureButton);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Notatki" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Wykład — Systemy operacyjne (wczoraj) · zrobione automatycznie", expect.anything()),
    );
  });

  it("a one-off block: no automatic status, only the \"Zakończyć blok?\" hint", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    render(<TodayView data={withRoutine(false)} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bieg" }));
    expect(await screen.findByText(/Wszystkie zadania zrobione/)).toBeInTheDocument();
    expect(setBlockStatus).not.toHaveBeenCalled();
  });

  it("a routine with autoRoutines off: no automatic status", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    const d = withRoutine(true);
    d.profile.autoRoutines = false;
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Bieg" }));
    expect(await screen.findByText(/Wszystkie zadania zrobione/)).toBeInTheDocument();
    expect(setBlockStatus).not.toHaveBeenCalled();
  });

  it("evening summary off: no evening banner, \"Podsumuj dzień\" still opens the dialog", async () => {
    const d = fullDay();
    d.nowMin = 22 * 60;
    d.profile.eveningSummary = false;
    render(<TodayView data={d} name="Mejson" />);
    expect(screen.queryByText("Czas na podsumowanie")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Podsumuj dzień/ }));
    expect(screen.getByRole("dialog", { name: "Podsumuj dzień" })).toBeInTheDocument();
  });

  it("summary on at 20:00: the evening banner from that time", () => {
    const d = fullDay();
    d.nowMin = 20 * 60;
    d.profile.eveningSummaryMin = 1200;
    render(<TodayView data={d} name="Mejson" />);
    expect(screen.getByText("Czas na podsumowanie")).toBeInTheDocument();
  });
});

describe("TodayView — habits in blocks", () => {
  // "Rutyna" every day: yesterday's waits for confirmation, today's is running (10:00–11:00); "Czytanie" belongs to the
  // block
  function withHabit(overrides: Partial<Habit> = {}): TodayData {
    const d = fullDay();
    d.occurrences = ["2026-11-16", "2026-11-17"].map((day) => ({
      ...occurrence("ru", day, 10 * 60, 60, "Rutyna"),
      recurring: true,
    }));
    d.tasks = [];
    d.habits = [
      { ...habit("h1", "Czytanie"), remindAt: "21:30", links: [{ blockId: "ru", from: "2026-11-01", to: null }], ...overrides },
    ];
    return d;
  }
  const plan = () => screen.getByRole("list", { name: "Plan dnia w kolejności godzin" });
  const habitsTable = () => within(screen.getByRole("region", { name: /· Nawyki · / }));
  // Rows of the block: [yesterday, today]
  const rows = () => screen.getAllByText("Rutyna", { selector: "b" }).map((b) => b.closest("li")!);

  it("checking in the table changes the block's progress", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    const d = withHabit();
    d.profile.autoRoutines = false;
    d.tasks = [task("t-a", "ru", "2026-11-17", "Śniadanie", true, 1)];
    render(<TodayView data={d} name="Mejson" />);
    expect(rows()[1]).toHaveTextContent("1/2");
    await userEvent.click(habitsTable().getByRole("button", { name: "Odhacz: Czytanie" }));
    expect(rows()[1]).toHaveTextContent("2/2");
    expect(within(rows()[1]).getByRole("button", { name: "Odznacz: Czytanie" })).toBeInTheDocument();
    // Nothing changes in yesterday's block
    expect(rows()[0]).toHaveTextContent("0/1");
    expect(toggleTask).not.toHaveBeenCalled();
    expect(setBlockStatus).not.toHaveBeenCalled();
  });

  it("yesterday's block checks yesterday", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    render(<TodayView data={withHabit()} name="Mejson" />);
    const yesterdayRow = rows()[0];
    await userEvent.click(within(yesterdayRow).getByRole("button", { name: /^Rutyna/ }));
    await userEvent.click(within(yesterdayRow).getByRole("button", { name: "Odhacz: Czytanie" }));
    expect(setHabitCheck).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-16", true);
    expect(habitsTable().getByRole("button", { name: "Odhacz: Czytanie" })).toBeInTheDocument();
    // Only yesterday's routine completes
    await waitFor(() =>
      expect(setBlockStatus).toHaveBeenCalledExactlyOnceWith({ blockId: "ru", date: "2026-11-16", status: "done", reason: null }),
    );
  });

  it("tasks 2/2 and an open habit: \"Zakończ\" ends the block without an error", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo });
    const d = withHabit();
    d.tasks = [task("t-a", "ru", "2026-11-17", "Śniadanie", true, 1), task("t-b", "ru", "2026-11-17", "Plan", true, 2)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const dialog = await screen.findByRole("dialog", { name: "Zakończyć „Rutyna”?" });
    expect(within(dialog).getByRole("button", { name: "Odhacz: Czytanie" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("radiogroup", { name: "Co z niezrobionymi zadaniami" })).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Zakończ jako zrobiony" }));
    expect(finishBlock).toHaveBeenCalledWith({ blockId: "ru", date: "2026-11-17", status: "done", rest: null });
    expect(setHabitCheck).not.toHaveBeenCalled();
    expect(toggleTask).not.toHaveBeenCalled();
  });

  it("a habit checked in the dialog is saved before finishBlock, and \"Cofnij\" gives back the previous amount", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };
    let finishSave!: (result: { ok: boolean }) => void;
    setHabitCheck.mockImplementation(() => new Promise((r) => (finishSave = r)));
    setHabitProgress.mockResolvedValue({ ok: true });
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo });
    undoFinishBlock.mockResolvedValue({ ok: true });
    const d = withHabit({ goalQty: 2, goalUnit: "l" });
    d.tasks = [task("t-a", "ru", "2026-11-17", "Śniadanie", true, 1)];
    d.progress = [{ habitId: "h1", date: "2026-11-17", qty: 1.5 }];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const dialog = await screen.findByRole("dialog", { name: "Zakończyć „Rutyna”?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Odhacz: Czytanie" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Zakończ jako zrobiony" }));
    expect(setHabitCheck).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-17", true);
    expect(finishBlock).not.toHaveBeenCalled();
    await act(async () => finishSave({ ok: true }));
    expect(finishBlock).toHaveBeenCalledWith({ blockId: "ru", date: "2026-11-17", status: "done", rest: null });
    await act(async () => undoLast());
    expect(setHabitProgress).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-17", 1.5);
    expect(undoFinishBlock).toHaveBeenCalled();
  });

  it("a block of one habit checks it when confirmed or finished; \"Cofnij\" takes back both", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };
    setHabitCheck.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo });
    render(<TodayView data={withHabit()} name="Mejson" />);
    await userEvent.click(within(rows()[0]).getByRole("button", { name: "Zrobione: Rutyna" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Rutyna (wczoraj) · zrobione, nawyk też", expect.anything()));
    expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-16", true);
    await act(async () => undoLast());
    expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-16", false);
    expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "ru", date: "2026-11-16", status: null, reason: null });
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    await waitFor(() => expect(finishBlock).toHaveBeenCalledWith({ blockId: "ru", date: "2026-11-17", status: "done", rest: null }));
    expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-17", true);
  });

  it("4 of 10 pages: finishing or confirming the block leaves the habit alone, and so does \"Cofnij\"", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };
    setBlockStatus.mockResolvedValue({ ok: true });
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo });
    undoFinishBlock.mockResolvedValue({ ok: true });
    const d = withHabit({ goalQty: 10, goalUnit: "stron" });
    d.progress = ["2026-11-16", "2026-11-17"].map((date) => ({ habitId: "h1", date, qty: 4 }));
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(within(rows()[0]).getByRole("button", { name: "Zrobione: Rutyna" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Rutyna (wczoraj) · zrobione", expect.anything()));
    await act(async () => undoLast());
    expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "ru", date: "2026-11-16", status: null, reason: null });

    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(finishBlock).toHaveBeenCalledWith({ blockId: "ru", date: "2026-11-17", status: "done", rest: null }));
    await waitFor(() => expect(toast).toHaveBeenLastCalledWith(expect.stringMatching(/^Rutyna · zrobione, (?!nawyk)/), expect.anything()));
    await act(async () => undoLast());
    expect(undoFinishBlock).toHaveBeenCalledOnce();
    expect(setHabitCheck).not.toHaveBeenCalled();
    expect(setHabitProgress).not.toHaveBeenCalled();
  });

  it("10 of 10 pages: the block counts the habit as done", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo: { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] } });
    const d = withHabit({ goalQty: 10, goalUnit: "stron" });
    d.progress = [{ habitId: "h1", date: "2026-11-17", qty: 10 }];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    await waitFor(() => expect(finishBlock).toHaveBeenCalledOnce());
    expect(setHabitCheck).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-17", true);
  });

  it("a second \"Zakończ\" before the habit is saved does not finish the block twice", async () => {
    let finishSave!: (result: { ok: boolean }) => void;
    setHabitCheck.mockImplementation(() => new Promise((r) => (finishSave = r)));
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo: { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] } });
    render(<TodayView data={withHabit()} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Zakończ" })[0]);
    expect(finishBlock).not.toHaveBeenCalled();
    await act(async () => finishSave({ ok: true }));
    expect(finishBlock).toHaveBeenCalledOnce();
  });

  it("the last habit completes the routine, unchecking removes the status", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    render(<TodayView data={withHabit()} name="Mejson" />);
    await userEvent.click(habitsTable().getByRole("button", { name: "Odhacz: Czytanie" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Rutyna · zrobione automatycznie", expect.anything()));
    expect(setBlockStatus).toHaveBeenCalledExactlyOnceWith({ blockId: "ru", date: "2026-11-17", status: "done", reason: null });
    await userEvent.click(habitsTable().getByRole("button", { name: "Odznacz: Czytanie" }));
    await waitFor(() =>
      expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "ru", date: "2026-11-17", status: null, reason: null }),
    );
  });

  it("checking and unchecking before the first save returns: the routine is not completed", async () => {
    const finishers: ((result: { ok: boolean }) => void)[] = [];
    setHabitCheck.mockImplementation(() => new Promise((r) => finishers.push(r)));
    render(<TodayView data={withHabit()} name="Mejson" />);
    await userEvent.click(habitsTable().getByRole("button", { name: "Odhacz: Czytanie" }));
    await userEvent.click(within(plan()).getAllByRole("button", { name: "Odznacz: Czytanie" })[0]);
    await act(async () => finishers[0]({ ok: true }));
    await act(async () => finishers[1]({ ok: true }));
    expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-17", false);
    expect(setBlockStatus).not.toHaveBeenCalled();
  });

  it("unchecking another item before the last one's save returns: the routine is not completed", async () => {
    let finishSave!: (result: { ok: boolean }) => void;
    let finishUncheck!: (result: { ok: boolean }) => void;
    setHabitCheck.mockImplementation(() => new Promise((r) => (finishSave = r)));
    toggleTask.mockImplementation(() => new Promise((r) => (finishUncheck = r)));
    setBlockStatus.mockResolvedValue({ ok: true });
    const d = withHabit();
    d.tasks = [task("t-a", "ru", "2026-11-17", "Śniadanie", true, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(habitsTable().getByRole("button", { name: "Odhacz: Czytanie" }));
    await userEvent.click(screen.getByRole("button", { name: "Odznacz: Śniadanie" }));
    await act(async () => finishSave({ ok: true }));
    await act(async () => finishUncheck({ ok: true }));
    expect(setBlockStatus).not.toHaveBeenCalled();
  });

  it("the last task does not complete the routine while a habit is left", async () => {
    toggleTask.mockResolvedValue({ ok: true });
    const d = withHabit();
    d.tasks = [task("t-a", "ru", "2026-11-17", "Śniadanie", false, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Śniadanie" }));
    expect(rows()[1]).toHaveTextContent("1/2");
    expect(setBlockStatus).not.toHaveBeenCalled();
  });

  it("a quantity habit in a block: the popover with that day's amount, the whole goal shows in the table at once", async () => {
    setHabitProgress.mockReturnValue(new Promise(() => {}));
    const d = withHabit({ goalQty: 2, goalUnit: "l" });
    d.progress = [
      { habitId: "h1", date: "2026-11-16", qty: 1.5 },
      { habitId: "h1", date: "2026-11-17", qty: 0.5 },
    ];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(within(rows()[1]).getByRole("button", { name: "Odhacz: Czytanie" }));
    expect(screen.getByRole("textbox", { name: "Zrobiona ilość" })).toHaveValue("0,5");
    await userEvent.click(screen.getByRole("button", { name: "Cały cel" }));
    expect(setHabitProgress).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-17", 2);
    expect(habitsTable().getByRole("button", { name: "Odznacz: Czytanie" })).toBeInTheDocument();
  });

  it("the habit comes back as a row when the block is cancelled", () => {
    const d = withHabit();
    const { rerender } = render(<TodayView data={d} name="Mejson" />);
    expect(within(plan()).queryByText("Czytanie", { selector: "b" })).not.toBeInTheDocument();
    rerender(<TodayView data={{ ...d, occurrences: d.occurrences.filter((o) => o.date !== "2026-11-17") }} name="Mejson" />);
    expect(within(plan()).getByText("Czytanie", { selector: "b" })).toBeInTheDocument();
  });

  const retryLast = () => act(async () => toast.error.mock.calls.at(-1)![1].action.onClick());
  const STATUS = { blockId: "ru", date: "2026-11-17", reason: null };
  const UNDO = { status: null, movedIds: [], dueDate: "2026-11-17", deleted: [] };

  it.each(["zadanie pierwsze", "nawyk pierwszy"])(
    "the last two items at once, the task save fails (%s returns): the routine completes only after \"Ponów\"",
    async (order) => {
      let finishHabitSave!: (result: { ok: boolean }) => void;
      let finishTaskSave!: (result: { ok: boolean }) => void;
      setHabitCheck.mockImplementation(() => new Promise((r) => (finishHabitSave = r)));
      toggleTask.mockImplementationOnce(() => new Promise((r) => (finishTaskSave = r))).mockResolvedValue({ ok: true });
      setBlockStatus.mockResolvedValue({ ok: true });
      const d = withHabit();
      d.tasks = [task("t-a", "ru", "2026-11-17", "Śniadanie", false, 1)];
      render(<TodayView data={d} name="Mejson" />);
      await userEvent.click(screen.getByRole("button", { name: "Odhacz: Śniadanie" }));
      await userEvent.click(habitsTable().getByRole("button", { name: "Odhacz: Czytanie" }));
      const finishers = [() => finishTaskSave({ ok: false }), () => finishHabitSave({ ok: true })];
      if (order === "nawyk pierwszy") finishers.reverse();
      for (const finish of finishers) await act(async () => finish());
      expect(rows()[1]).toHaveTextContent("1/2");
      expect(setBlockStatus).not.toHaveBeenCalled();
      await retryLast();
      await waitFor(() => expect(setBlockStatus).toHaveBeenCalledExactlyOnceWith({ ...STATUS, status: "done" }));
    },
  );

  it("\"Ponów\" after a failed check completes the routine, and after a failed uncheck removes the status", async () => {
    setHabitCheck
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValue({ ok: true });
    setBlockStatus.mockResolvedValue({ ok: true });
    render(<TodayView data={withHabit()} name="Mejson" />);
    await userEvent.click(habitsTable().getByRole("button", { name: "Odhacz: Czytanie" }));
    expect(setBlockStatus).not.toHaveBeenCalled();
    await retryLast();
    await waitFor(() => expect(setBlockStatus).toHaveBeenCalledExactlyOnceWith({ ...STATUS, status: "done" }));
    await userEvent.click(habitsTable().getByRole("button", { name: "Odznacz: Czytanie" }));
    expect(setBlockStatus).toHaveBeenCalledTimes(1);
    await retryLast();
    await waitFor(() => expect(setBlockStatus).toHaveBeenLastCalledWith({ ...STATUS, status: null }));
  });

  it("the dialog: only the habit checked, the task for tomorrow; \"Cofnij\" unchecks the habit and undoes the finish", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    const undo = { ...UNDO, movedIds: ["t-a"] };
    finishBlock.mockResolvedValue({ ok: true, moved: 1, undo });
    undoFinishBlock.mockResolvedValue({ ok: true });
    const d = withHabit();
    d.occurrences.push({ ...occurrence("ru", "2026-11-18", 10 * 60, 60, "Rutyna"), recurring: true });
    d.tasks = [task("t-a", "ru", "2026-11-17", "Śniadanie", false, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const dialog = await screen.findByRole("dialog", { name: "Zakończyć „Rutyna”?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Odhacz: Czytanie" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Zakończ blok" }));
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
    await act(async () => undoLast());
    expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-17", false);
    expect(undoFinishBlock).toHaveBeenCalledWith({ blockId: "ru", date: "2026-11-17", undo });
    expect(toggleTask).not.toHaveBeenCalled();
  });

  // A dialog with a checked habit whose save fails
  async function finishWithError() {
    setHabitCheck.mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    finishBlock.mockResolvedValue({ ok: true, moved: 0, undo: UNDO });
    const d = withHabit();
    d.tasks = [task("t-a", "ru", "2026-11-17", "Śniadanie", true, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    const dialog = await screen.findByRole("dialog", { name: "Zakończyć „Rutyna”?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Odhacz: Czytanie" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Zakończ jako zrobiony" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(finishBlock).not.toHaveBeenCalled();
  }

  it("an error saving a habit in the dialog: \"Ponów\" saves the habit and ends the block", async () => {
    await finishWithError();
    await retryLast();
    await waitFor(() =>
      expect(finishBlock).toHaveBeenCalledExactlyOnceWith({ blockId: "ru", date: "2026-11-17", status: "done", rest: null }),
    );
    expect(setHabitCheck.mock.calls).toEqual([["h1", "2026-11-17", true], ["h1", "2026-11-17", true]]);
  });

  it("an old \"Ponów\" does not resume the finish when the block got a status or a new finish was started", async () => {
    setBlockStatus.mockResolvedValue({ ok: true });
    await finishWithError();
    const retry = toast.error.mock.calls.at(-1)![1].action.onClick as () => void;
    // A new "Zakończ", closed without saving
    await userEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    await userEvent.click(screen.getByRole("button", { name: "Wróć" }));
    await act(async () => retry());
    expect(finishBlock).not.toHaveBeenCalled();
    expect(setHabitCheck).toHaveBeenCalledTimes(1);
  });

  it("an old \"Ponów\" does not change a block skipped in the meantime", async () => {
    setBlockStatus.mockResolvedValue({ ok: true });
    await finishWithError();
    const retry = toast.error.mock.calls.at(-1)![1].action.onClick as () => void;
    await userEvent.click(screen.getByRole("button", { name: "Więcej działań" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Pomiń blok" }));
    await waitFor(() => expect(setBlockStatus).toHaveBeenCalledExactlyOnceWith({ ...STATUS, status: "missed" }));
    await act(async () => retry());
    expect(finishBlock).not.toHaveBeenCalled();
    expect(setHabitCheck).toHaveBeenCalledTimes(1);
  });

  it("reading: more minutes than the goal are saved in full", async () => {
    setHabitProgress.mockResolvedValue({ ok: true });
    render(<TodayView data={withHabit({ goalQty: 20, goalUnit: "min", links: [] })} name="Mejson" />);
    await userEvent.click(within(plan()).getByRole("button", { name: "Odhacz: Czytanie" }));
    const field = screen.getByRole("textbox", { name: "Zrobiona ilość" });
    await userEvent.clear(field);
    await userEvent.type(field, "45{Enter}");
    expect(setHabitProgress).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-17", 45);
  });

  it("a quantity habit with its own row: the field and the name open the popover, a partial amount stays", async () => {
    setHabitProgress.mockResolvedValue({ ok: true });
    const d = withHabit({ goalQty: 2, goalUnit: "l", links: [] });
    d.progress = [{ habitId: "h1", date: "2026-11-17", qty: 1.5 }];
    render(<TodayView data={d} name="Mejson" />);
    const field = () => screen.getByRole("textbox", { name: "Zrobiona ilość" });
    await userEvent.click(within(plan()).getByRole("button", { name: "Odhacz: Czytanie" }));
    expect(field()).toHaveValue("1,5");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(within(plan()).getByRole("button", { name: /^Czytanie/ }));
    expect(field()).toHaveValue("1,5");
    // The second click on the name closes the popover, the third opens it again
    await userEvent.click(within(plan()).getByRole("button", { name: /^Czytanie/ }));
    expect(screen.queryByRole("textbox", { name: "Zrobiona ilość" })).toBeNull();
    await userEvent.click(within(plan()).getByRole("button", { name: /^Czytanie/ }));
    expect(field()).toHaveValue("1,5");
    expect(setHabitCheck).not.toHaveBeenCalled();
    expect(setHabitProgress).not.toHaveBeenCalled();
  });

  it.each(["pointerLeave", "pointerCancel"] as const)("a press on the name without a click (%s) does not swallow the next click", async (event) => {
    render(<TodayView data={withHabit({ goalQty: 2, goalUnit: "l", links: [] })} name="Mejson" />);
    const name = within(plan()).getByRole("button", { name: /^Czytanie/ });
    await userEvent.click(name);
    fireEvent.pointerDown(name);
    fireEvent[event](name);
    await userEvent.keyboard("{Escape}");
    // Enter on the name is a click without a mouse press
    fireEvent.click(name);
    expect(screen.getByRole("textbox", { name: "Zrobiona ilość" })).toBeInTheDocument();
  });

  it("an old \"Ponów\" of a task does nothing when the task was clicked later", async () => {
    toggleTask.mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    const d = withHabit();
    d.tasks = [task("t-a", "ru", "2026-11-17", "Śniadanie", false, 1)];
    render(<TodayView data={d} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Odhacz: Śniadanie" }));
    const retry = toast.error.mock.calls.at(-1)![1].action.onClick as () => void;
    await userEvent.click(await screen.findByRole("button", { name: "Odhacz: Śniadanie" }));
    await userEvent.click(await screen.findByRole("button", { name: "Odznacz: Śniadanie" }));
    await act(async () => retry());
    expect(toggleTask).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("button", { name: "Odhacz: Śniadanie" })).toBeInTheDocument();
  });
});

describe("TodayView — trip", () => {
  function onTrip(now: string): TodayData {
    vi.setSystemTime(new Date(now));
    const trip = todayTripData(now);
    const d = todayData();
    return {
      ...d,
      trip,
      today: trip?.trip.today ?? "2027-02-17",
      nowMin: trip?.trip.nowMin ?? 600,
      profile: { ...d.profile, timezone: trip?.trip.timezone ?? "Europe/Warsaw" },
      weekStartDate: "2027-02-08",

    };
  }

  it("during a trip: destination time, trip blocks outside the day's numbers, skipped ones with \"Zmień\", no free day", async () => {
    render(<TodayView data={onTrip("2027-02-14T11:20:00Z")} name="Mejson" />);
    expect(screen.getByText("11:20 · Lizbona, −1 h")).toBeInTheDocument();
    const flow = screen.getByRole("region", { name: /Przebieg dnia/ });
    expect(within(flow).getByText("dziś tylko wyjazd", { exact: false })).toBeInTheDocument();
    expect(within(flow).getByText("Pałac Pena")).toBeInTheDocument();
    expect(within(flow).queryByRole("button", { name: /^(Zrobione|Niezrobione|Zakończ)/ })).not.toBeInTheDocument();
    expect(within(flow).getByText("Pominięte na czas wyjazdu: Framer — strona klienta")).toBeInTheDocument();
    expect(within(flow).getByRole("link", { name: "Zmień" })).toHaveAttribute("href", "/podroze/lis?okno=edycja");
    expect(screen.queryByText("Wolny dzień")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Podsumuj dzień" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the trip segment filters \"Podróże\"", async () => {
    render(<TodayView data={onTrip("2027-02-14T11:20:00Z")} name="Mejson" />);
    await userEvent.click(screen.getByRole("button", { name: "Pokaż tylko: Podróże (Pałac Pena)" }));
    expect(screen.getByText("Pociąg do Sintry", { selector: "b" }).closest("li")).not.toHaveAttribute("inert");
    expect(screen.getAllByText("Sen", { selector: "li b" })[0].closest("li")).toHaveAttribute("inert");
    expect(screen.getAllByRole("button", { name: "Usuń filtr: Podróże" }).length).toBeGreaterThan(0);
  });

  it("the day after the return the card is gone", () => {
    render(<TodayView data={onTrip("2027-02-17T09:00:00Z")} name="Mejson" />);
    expect(screen.queryByRole("region", { name: /Wyjazd/ })).not.toBeInTheDocument();
  });

  it("after landing the screen refreshes to the destination time", () => {
    vi.useFakeTimers();
    render(<TodayView data={onTrip("2027-02-12T10:19:30Z")} name="Mejson" />);
    act(() => void vi.advanceTimersByTime(30_000));
    expect(refresh).toHaveBeenCalled();
  });
});
