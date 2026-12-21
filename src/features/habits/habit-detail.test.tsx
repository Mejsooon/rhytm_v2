import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  actions: {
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
vi.mock("./actions", () => actions);

import { HabitDetail } from "./habit-detail";
import type { HabitDetailData } from "./load-habits";
import type { Habit, ScheduleVersion } from "./model";

const version = (validFrom: string, type: ScheduleVersion["type"], weekdays: number[] = [], timesPerWeek: number | null = null) => ({
  validFrom,
  type,
  weekdays,
  timesPerWeek,
});

// 17 November 2026 is a Tuesday; from 1 November the plan is Mon, Wed, Fri, earlier 3 times a week
function detailData(habit: Partial<Habit> = {}, changes: Partial<HabitDetailData> = {}): HabitDetailData {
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
        schedules: [version("2026-10-01", "times_per_week", [], 3), version("2026-11-01", "weekdays", [1, 3, 5])],
        ...habit,
      },
    ],
    checks: ["2026-10-30", "2026-11-04", "2026-11-06", "2026-11-11", "2026-11-13", "2026-11-16"].map((date) => ({ habitId: "h1", date })),
    sleepLogs: [],
    notes: [{ id: "n1", date: "2026-11-16", text: "Po bieganiu idzie dużo łatwiej." }],
    ...changes,
  };
}

const day = (label: string) => screen.getByRole("button", { name: new RegExp(`^${label}`) });
const status = (name: string) => screen.getByRole("radio", { name });
const card = (name: string) => screen.getByRole("group", { name });
const field = () => screen.getByRole("textbox", { name: "Notatka do dnia" });
const clickUndo = () => act(async () => (toast.mock.calls.at(-1)![1] as { action: { onClick: () => void } }).action.onClick());
const menu = async (item: RegExp) => {
  await userEvent.click(screen.getByRole("button", { name: "Więcej akcji" }));
  await userEvent.click(screen.getByRole("menuitem", { name: item }));
};

// Numbers without animation, so that a new value is there at once
vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} }));

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true });
});

describe("habit details: day", () => {
  it("starts with the last planned day selected; skipping and the undo", async () => {
    render(<HabitDetail data={detailData()} />);
    expect(day("16 listopada")).toHaveAttribute("aria-pressed", "true");
    expect(within(card("Obecna seria")).getByText("3 razy")).toBeInTheDocument();

    await userEvent.click(status("Pominięte"));
    expect(actions.setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-16", false);
    expect(day("16 listopada, pominięte")).toBeInTheDocument();
    expect(within(card("Obecna seria")).getByText("0 razy")).toBeInTheDocument();

    await clickUndo();
    expect(actions.setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-16", true);
    expect(status("Zrobione")).toBeChecked();
  });

  it("a future day and a day outside the plan have no switch, and the future one has no note", async () => {
    render(<HabitDetail data={detailData()} />);
    await userEvent.click(day("18 listopada, przed Tobą"));
    expect(screen.queryByRole("radiogroup", { name: "Status dnia" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(day("12 listopada, poza harmonogramem"));
    expect(screen.queryByRole("radiogroup", { name: "Status dnia" })).toBeNull();
    expect(field()).toBeInTheDocument();
  });

  it("a check outside the plan can be removed, but without an undo", async () => {
    render(<HabitDetail data={detailData({}, { checks: [{ habitId: "h1", date: "2026-11-12" }] })} />);
    await userEvent.click(day("12 listopada, zrobione"));
    await userEvent.click(status("Niezrobione"));
    expect(actions.setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-12", false);
    expect(day("12 listopada, poza harmonogramem")).toBeInTheDocument();
    expect(toast.mock.calls.at(-1)![1]).toMatchObject({ action: undefined });
  });

  it("a habit with an amount: the undo returns the partial amount", async () => {
    render(<HabitDetail data={detailData({ goalQty: 2, goalUnit: "l" }, { progress: [{ habitId: "h1", date: "2026-11-09", qty: 1.5 }] })} />);
    await userEvent.click(day("9 listopada, pominięte, 1,5 z 2 l"));
    await userEvent.click(status("Zrobione"));
    expect(actions.setHabitProgress).toHaveBeenLastCalledWith("h1", "2026-11-09", 2);
    await clickUndo();
    expect(actions.setHabitProgress).toHaveBeenLastCalledWith("h1", "2026-11-09", 1.5);
    expect(day("9 listopada, pominięte, 1,5 z 2 l")).toBeInTheDocument();
  });

  it("an unchecked reading day: the undo returns the saved minutes", async () => {
    actions.setHabitProgress.mockResolvedValue({ ok: true, removedMinutes: 45 });
    render(<HabitDetail data={detailData({ goalQty: 20, goalUnit: "min" })} />);
    await userEvent.click(status("Pominięte"));
    expect(actions.setHabitProgress).toHaveBeenLastCalledWith("h1", "2026-11-16", 0);
    await clickUndo();
    expect(actions.setHabitCheck).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-16", true, 45);
  });

  it("partial amount → skipped → the undo returns the partial amount", async () => {
    render(<HabitDetail data={detailData({ goalQty: 2, goalUnit: "l" }, { progress: [{ habitId: "h1", date: "2026-11-09", qty: 1.5 }] })} />);
    await userEvent.click(day("9 listopada, pominięte, 1,5 z 2 l"));
    await userEvent.click(status("Pominięte"));
    expect(actions.setHabitProgress).toHaveBeenLastCalledWith("h1", "2026-11-09", 0);
    await clickUndo();
    expect(actions.setHabitProgress).toHaveBeenLastCalledWith("h1", "2026-11-09", 1.5);
    expect(day("9 listopada, pominięte, 1,5 z 2 l")).toBeInTheDocument();
  });

  it("midnight does not change the day under a note being written or after a status change", async () => {
    const daily = { schedules: [version("2026-11-01", "daily")] };
    const tomorrow = () => detailData(daily, { today: "2026-11-18" });
    const writing = render(<HabitDetail data={detailData(daily)} />);
    await userEvent.type(field(), "Le");
    writing.rerender(<HabitDetail data={tomorrow()} />);
    await userEvent.type(field(), "kko");
    expect(day("17 listopada")).toHaveAttribute("aria-pressed", "true");
    expect(field()).toHaveValue("Lekko");
    writing.unmount();

    const clicking = render(<HabitDetail data={detailData(daily)} />);
    await userEvent.click(status("Zrobione"));
    clicking.rerender(<HabitDetail data={tomorrow()} />);
    expect(day("17 listopada")).toHaveAttribute("aria-pressed", "true");
  });

  it("months: from the start of the habit to the current one, selecting a planned day", async () => {
    render(<HabitDetail data={detailData()} />);
    const previous = screen.getByRole("button", { name: "Poprzedni miesiąc" });
    const next = screen.getByRole("button", { name: "Następny miesiąc" });
    await userEvent.click(next);
    expect(day("16 listopada")).toBeInTheDocument();
    await userEvent.click(previous);
    expect(day("31 października")).toHaveAttribute("aria-pressed", "true");
    expect(status("Niezrobione")).toBeChecked();
    await userEvent.click(previous);
    expect(day("31 października")).toBeInTheDocument();
  });
});

describe("habit details: notes", () => {
  it("an empty note gives an error and saves nothing", async () => {
    render(<HabitDetail data={detailData()} />);
    await userEvent.click(day("13 listopada"));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj notatkę" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Wpisz treść notatki.");
    expect(actions.addHabitNote).not.toHaveBeenCalled();
  });

  it("the text survives an error and a click on another day; a second click while saving does not duplicate", async () => {
    let respond!: (result: { ok: boolean; message?: string }) => void;
    actions.addHabitNote.mockImplementation(() => new Promise((r) => (respond = r)));
    render(<HabitDetail data={detailData()} />);
    await userEvent.click(day("13 listopada"));
    await userEvent.type(field(), "Lekko");
    await userEvent.click(screen.getByRole("button", { name: "Dodaj notatkę" }));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj notatkę" }));
    expect(actions.addHabitNote.mock.calls).toEqual([["h1", "2026-11-13", "Lekko"]]);
    await act(async () => respond({ ok: false, message: "Nie wyszło." }));
    expect(toast.error).toHaveBeenCalledWith("Nie wyszło.");
    await userEvent.click(day("11 listopada"));
    expect(field()).toHaveValue("");
    await userEvent.click(day("13 listopada"));
    expect(field()).toHaveValue("Lekko");
  });

  it("deletes at once, the undo adds the note back to its day", async () => {
    render(<HabitDetail data={detailData()} />);
    await userEvent.click(screen.getByRole("button", { name: /^Usuń notatkę/ }));
    expect(actions.deleteHabitNote).toHaveBeenCalledWith("n1");
    expect(screen.queryByText(/Po bieganiu/)).toBeNull();
    // The button is gone, so the focus stays in the day panel
    expect(screen.getByRole("group", { name: "Dzień 16 listopada" })).toHaveFocus();
    await clickUndo();
    expect(actions.addHabitNote).toHaveBeenCalledWith("h1", "2026-11-16", "Po bieganiu idzie dużo łatwiej.");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("a failed delete brings the note back; several notes of a day have separate delete buttons", async () => {
    actions.deleteHabitNote.mockResolvedValue({ ok: false, message: "Nie wyszło." });
    const notes = [
      { id: "n1", date: "2026-11-16", text: "Pierwsza" },
      { id: "n2", date: "2026-11-16", text: "Druga" },
    ];
    render(<HabitDetail data={detailData({}, { notes })} />);
    await userEvent.click(screen.getByRole("button", { name: "Usuń notatkę „Druga”" }));
    expect(actions.deleteHabitNote).toHaveBeenCalledWith("n2");
    expect(screen.getAllByRole("button", { name: /^Usuń notatkę/ })).toHaveLength(2);
  });
});

describe("habit details: menu, delete dialog and plan", () => {
  it("deleting: an error stays in the dialog, success goes back to the list", async () => {
    actions.deleteHabit.mockResolvedValueOnce({ ok: false, message: "Nie wyszło." });
    render(<HabitDetail data={detailData()} />);
    await menu(/Usuń nawyk/);
    const dialog = screen.getByRole("alertdialog", { name: "Usunąć „Rozciąganie”?" });
    expect(dialog).toHaveTextContent("6 odhaczeń i notatki (1)");
    expect(dialog).toHaveTextContent("z bloku Poranna rutyna");
    await userEvent.click(within(dialog).getByRole("button", { name: "Usuń nawyk" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Nie wyszło.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Usuń nawyk" }));
    expect(router.push).toHaveBeenCalledWith("/nawyki");
  });

  it("archiving in the dialog archives instead of deleting, the undo returns the previous state", async () => {
    const undo = { day: "2026-11-17", schedules: [], showOnToday: true };
    actions.setHabitArchived.mockResolvedValue({ ok: true, undo });
    render(<HabitDetail data={detailData()} />);
    await menu(/Usuń nawyk/);
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Archiwizuj" }));
    expect(actions.setHabitArchived.mock.calls[0].slice(0, 2)).toEqual(["h1", true]);
    expect(actions.deleteHabit).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await clickUndo();
    expect(actions.undoHabitArchive).toHaveBeenCalledWith("h1", undo);
  });

  it("from the archive: restoring says that the habit is not visible on today", async () => {
    actions.setHabitArchived.mockResolvedValue({ ok: true, undo: {}, hiddenFromToday: true });
    const schedules = [version("2026-11-01", "daily"), version("2026-11-14", "paused")];
    render(<HabitDetail data={detailData({ schedules })} />);
    await menu(/Przywróć/);
    expect(actions.setHabitArchived).toHaveBeenCalledWith("h1", false, { fitToday: true });
    expect(toast.mock.calls.at(-1)![0]).toMatch(/Nie pokazujemy go na Dziś/);
  });

  it("next time: a block with its time, and after checking today the following day", async () => {
    render(<HabitDetail data={detailData({ schedules: [version("2026-11-01", "daily")] })} />);
    const nextTime = () => screen.getByRole("group", { name: "Następny raz" });
    const schedule = () => userEvent.click(screen.getByRole("button", { name: "Harmonogram" }));
    await schedule();
    expect(nextTime()).toHaveTextContent("Wtorek, 17 listopada");
    expect(nextTime()).toHaveTextContent("Poranna rutyna · 07:00");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(status("Zrobione"));
    await schedule();
    expect(nextTime()).toHaveTextContent("Środa, 18 listopada");
  });

  it("next time: no block after the series has ended", async () => {
    const blocks = detailData().series.map((s) => ({ ...s, until: "2026-11-17" }));
    render(<HabitDetail data={detailData({}, { series: blocks })} />);
    await userEvent.click(screen.getByRole("button", { name: "Harmonogram" }));
    const nextTime = screen.getByRole("group", { name: "Następny raz" });
    expect(nextTime).toHaveTextContent("Środa, 18 listopada");
    expect(nextTime).not.toHaveTextContent("Poranna rutyna");
  });

  it("8 weeks: no single goal for all after a plan change", () => {
    const { unmount } = render(<HabitDetail data={detailData({ schedules: [version("2026-09-01", "weekdays", [1, 3, 5])] })} />);
    expect(screen.getByRole("region", { name: /Ostatnie 8 tygodni/ })).toHaveTextContent(/kompletem 3 z 3/);
    unmount();
    render(<HabitDetail data={detailData({ schedules: [version("2026-09-01", "daily"), version("2026-11-17", "weekdays", [1, 3, 5])] })} />);
    const weeksPanel = screen.getByRole("region", { name: /Ostatnie 8 tygodni/ });
    expect(weeksPanel).not.toHaveTextContent(/kompletem \d/);
    // The current week has two schedules, so the header gives no goal
    expect(weeksPanel).not.toHaveTextContent(/cel \d/);
  });

  it("the rate change only against a whole previous period", async () => {
    const checks = ["2026-11-15", "2026-11-16", "2026-11-17"].map((date) => ({ habitId: "h1", date }));
    const startingOn = (start: string) => detailData({ schedules: [version(start, "daily")] }, { checks });
    const { rerender } = render(<HabitDetail data={startingOn("2026-11-05")} />);
    await userEvent.click(screen.getByRole("radio", { name: "7 dni" }));
    expect(within(card("Skuteczność")).queryByRole("img")).toBeNull();
    rerender(<HabitDetail data={startingOn("2026-11-04")} />);
    expect(within(card("Skuteczność")).getByRole("img")).toBeInTheDocument();
  });

  it("the range changes only the rate; a drop waits for checking today's plan", async () => {
    const checks = Array.from({ length: 16 }, (_, i) => ({ habitId: "h1", date: `2026-11-${String(i + 1).padStart(2, "0")}` }));
    render(<HabitDetail data={detailData({ schedules: [version("2026-11-01", "daily")] }, { checks: checks.filter((c) => c.date !== "2026-11-12") })} />);
    const totalText = card("Odhaczone łącznie").textContent;
    await userEvent.click(screen.getByRole("radio", { name: "7 dni" }));
    expect(within(card("Skuteczność")).getByText("71%")).toBeInTheDocument();
    expect(within(card("Skuteczność")).queryByRole("img")).toBeNull();
    await userEvent.click(status("Zrobione"));
    expect(within(card("Skuteczność")).getByRole("img")).toHaveAccessibleName(/mniej niż w poprzednich 7 dniach/);
    await userEvent.click(status("Niezrobione"));
    await userEvent.click(screen.getByRole("radio", { name: "Od początku" }));
    expect(within(card("Skuteczność")).queryByRole("img")).toBeNull();
    expect(card("Odhaczone łącznie").textContent).toBe(totalText);
  });

  it("a one-day habit without checks: numbers only, no NaN", () => {
    render(<HabitDetail data={detailData({ links: [], schedules: [version("2026-11-17", "daily")] }, { checks: [], notes: [] })} />);
    expect(screen.getByTestId("web-habit").textContent).not.toMatch(/NaN|undefined|Infinity/);
  });
});
