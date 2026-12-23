import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn(), success: vi.fn() }),
  actions: {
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
vi.mock("./actions", () => actions);

import { HealthProvider } from "@/features/health/health-gate";
import { HabitsView } from "./habits-view";
import type { HabitsPageData } from "./load-habits";
import type { Habit } from "./model";

const makeHabit = (id: string, name: string, changes: Partial<Habit> = {}): Habit => ({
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
  ...changes,
});

// 17 November 2026 is a Tuesday
function pageData(changes: Partial<HabitsPageData> = {}): HabitsPageData {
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
    habits: [makeHabit("h1", "Suplementy"), makeHabit("h2", "Czytanie", { remindAt: "21:30" })],
    checks: [{ habitId: "h1", date: "2026-11-17" }],
    sleepLogs: [],
    ...changes,
  };
}

const show = (d = pageData(), openOnLoad: "nawyk" | "czytanie" | "sen" | null = null) =>
  render(<HabitsView data={d} initialTab={null} openOnLoad={openOnLoad} />);
const row = (name: string) => screen.getByRole("row", { name: new RegExp(name) });
const field = (name: string) => within(row(name)).getByRole("checkbox");
const day = (name: string, date: string) => within(row(name)).getByRole("button", { name: new RegExp(`^${date}:`) });
const onAxis = (name: string) => within(screen.getByRole("region", { name: /oś dnia/ })).getByRole("checkbox", { name: new RegExp(name) });
const clickUndo = () => {
  const options = toast.mock.calls.at(-1)![1] as { action: { onClick: () => void } };
  return act(async () => options.action.onClick());
};

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true });
});
afterEach(() => vi.useRealTimers());

describe("checking on the habits dashboard", () => {
  it("a click in the table and right after on the axis leaves the state of the last click", async () => {
    const responses: ((result: { ok: boolean }) => void)[] = [];
    actions.setHabitCheck.mockImplementation(() => new Promise((r) => responses.push(r)));
    show();

    await userEvent.click(field("Czytanie"));
    expect(onAxis("Czytanie")).toBeChecked();
    await userEvent.click(onAxis("Czytanie"));
    expect(field("Czytanie")).not.toBeChecked();

    // The second save waits for the first, so the server cannot swap them
    expect(actions.setHabitCheck.mock.calls).toEqual([["h2", "2026-11-17", true]]);
    await act(async () => responses[0]({ ok: true }));
    expect(actions.setHabitCheck).toHaveBeenLastCalledWith("h2", "2026-11-17", false);
    expect(field("Czytanie")).not.toBeChecked();
    await act(async () => responses[1]({ ok: true }));
    expect(actions.setHabitCheck).toHaveBeenCalledTimes(2);
    expect(field("Czytanie")).not.toBeChecked();
    expect(onAxis("Czytanie")).not.toBeChecked();
  });

  it("a past day: the undo restores it", async () => {
    show();
    await userEvent.click(day("Suplementy", "pon. 16.11"));
    expect(actions.setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-16", true);
    expect(day("Suplementy", "pon. 16.11")).toHaveAttribute("aria-pressed", "true");
    await clickUndo();
    expect(actions.setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-16", false);
    expect(day("Suplementy", "pon. 16.11")).toHaveAttribute("aria-pressed", "false");
  });

  it("today's square checks without a message and changes the numbers", async () => {
    show();
    await userEvent.click(day("Czytanie", "wt. 17.11"));
    expect(field("Czytanie")).toBeChecked();
    expect(toast).not.toHaveBeenCalled();
    expect(within(screen.getByRole("group", { name: "Nawyki na dziś" })).getByText("2 z 2")).toBeInTheDocument();
  });

  it("a day outside the plan does not react", async () => {
    show(
      pageData({
        habits: [makeHabit("h3", "Rozciąganie", { schedules: [{ validFrom: "2026-10-01", type: "weekdays", weekdays: [1], timesPerWeek: null }] })],
        checks: [],
      }),
    );
    await userEvent.click(field("Rozciąganie"));
    await userEvent.click(day("Rozciąganie", "niedz. 15.11"));
    expect(actions.setHabitCheck).not.toHaveBeenCalled();
    await userEvent.click(day("Rozciąganie", "pon. 16.11"));
    expect(actions.setHabitCheck).toHaveBeenCalledWith("h3", "2026-11-16", true);
  });

  it("X per week: a past day can be filled in", async () => {
    show(
      pageData({
        habits: [makeHabit("h4", "Basen", { schedules: [{ validFrom: "2026-10-01", type: "times_per_week", weekdays: [], timesPerWeek: 2 }] })],
        checks: [],
      }),
    );
    await userEvent.click(day("Basen", "niedz. 15.11"));
    expect(actions.setHabitCheck).toHaveBeenCalledWith("h4", "2026-11-15", true);
  });

  it("a failed save reverts the check and removes the message with the undo", async () => {
    actions.setHabitCheck.mockResolvedValue({ ok: false, message: "x" });
    show();
    await userEvent.click(field("Czytanie"));
    expect(field("Czytanie")).not.toBeChecked();
    expect(toast.error).toHaveBeenCalled();
    expect(toast.dismiss).toHaveBeenCalledWith("h2|2026-11-17");
  });
});

describe("a habit with an amount", () => {
  const water = () =>
    pageData({
      habits: [makeHabit("w", "Woda", { goalQty: 2, goalUnit: "l", remindAt: "20:00" })],
      checks: [],
      progress: [{ habitId: "w", date: "2026-11-16", qty: 1.5 }],
    });

  it("a partial amount from yesterday shows in the popover and comes back after the undo", async () => {
    show(water());
    await userEvent.click(day("Woda", "pon. 16.11"));
    expect(screen.getByLabelText("Zrobiona ilość")).toHaveValue("1,5");
    await userEvent.click(screen.getByRole("button", { name: "Cały cel" }));
    expect(actions.setHabitProgress).toHaveBeenLastCalledWith("w", "2026-11-16", 2);
    expect(day("Woda", "pon. 16.11")).toHaveAttribute("aria-pressed", "true");
    await clickUndo();
    expect(actions.setHabitProgress).toHaveBeenLastCalledWith("w", "2026-11-16", 1.5);
    expect(day("Woda", "pon. 16.11")).toHaveAccessibleName("pon. 16.11: 1,5 z 2 l");
  });

  it("unchecking a reading day: the undo returns minutes from the server, also when clicked before the response", async () => {
    let respond!: (result: unknown) => void;
    actions.setHabitProgress.mockImplementation(() => new Promise((r) => (respond = r)));
    show(pageData({ habits: [makeHabit("c", "Książka", { goalQty: 20, goalUnit: "min" })], checks: [{ habitId: "c", date: "2026-11-16" }] }));
    await userEvent.click(day("Książka", "pon. 16.11"));
    await userEvent.clear(screen.getByLabelText("Zrobiona ilość"));
    await userEvent.type(screen.getByLabelText("Zrobiona ilość"), "0{Enter}");
    expect(actions.setHabitProgress).toHaveBeenLastCalledWith("c", "2026-11-16", 0);
    await clickUndo();
    expect(day("Książka", "pon. 16.11")).toHaveAttribute("aria-pressed", "true");
    expect(actions.setHabitCheck).not.toHaveBeenCalled();
    await act(async () => respond({ ok: true, removedMinutes: 45 }));
    expect(actions.setHabitCheck).toHaveBeenCalledExactlyOnceWith("c", "2026-11-16", true, 45);
  });

  it("a checked reading day accepts more minutes than the goal and a correction back to the goal", async () => {
    show(pageData({ habits: [makeHabit("c", "Książka", { goalQty: 20, goalUnit: "min" })], checks: [{ habitId: "c", date: "2026-11-16" }] }));
    await userEvent.click(day("Książka", "pon. 16.11"));
    await userEvent.clear(screen.getByLabelText("Zrobiona ilość"));
    await userEvent.type(screen.getByLabelText("Zrobiona ilość"), "45{Enter}");
    expect(actions.setHabitProgress).toHaveBeenLastCalledWith("c", "2026-11-16", 45);
    await userEvent.click(day("Książka", "pon. 16.11"));
    await userEvent.click(screen.getByRole("button", { name: "Cały cel" }));
    expect(actions.setHabitProgress).toHaveBeenLastCalledWith("c", "2026-11-16", 20);
  });

  it("saving without changing the amount on a checked day only closes the popover; it shows the saved minutes, not the goal", async () => {
    show(pageData({ habits: [makeHabit("c", "Książka", { goalQty: 20, goalUnit: "min" })], checks: [{ habitId: "c", date: "2026-11-16" }], progress: [{ habitId: "c", date: "2026-11-16", qty: 45 }] }));
    await userEvent.click(day("Książka", "pon. 16.11"));
    expect(screen.getByLabelText("Zrobiona ilość")).toHaveValue("45");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(screen.queryByLabelText("Zrobiona ilość")).toBeNull();
    expect(actions.setHabitProgress).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it("an amount saved on the axis is in the table at once", async () => {
    show(water());
    await userEvent.click(onAxis("Woda"));
    await userEvent.clear(screen.getByLabelText("Zrobiona ilość"));
    await userEvent.type(screen.getByLabelText("Zrobiona ilość"), "0,5");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(actions.setHabitProgress).toHaveBeenLastCalledWith("w", "2026-11-17", 0.5);
    expect(field("Woda")).toHaveAccessibleName("Woda: 0,5 z 2 l");
    expect(field("Woda")).not.toBeChecked();
  });
});

describe("row menu and dialogs", () => {
  const menu = async (name: string, item: string) => {
    await userEvent.click(screen.getByRole("button", { name: `Akcje: ${name}` }));
    await userEvent.click(screen.getByRole("menuitem", { name: item }));
  };

  it("the undo after deleting does not call deleteHabit", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    show();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole("button", { name: "Akcje: Czytanie" }));
    await user.click(screen.getByRole("menuitem", { name: "Usuń nawyk" }));
    // It disappears at once from the table, the axis and the numbers
    expect(screen.queryByRole("row", { name: /Czytanie/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Czytanie/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Nawyki na dziś" })).getByText("1 z 1")).toBeInTheDocument();
    await clickUndo();
    await act(async () => vi.advanceTimersByTime(10_000));
    expect(actions.deleteHabit).not.toHaveBeenCalled();
    expect(row("Czytanie")).toBeInTheDocument();
    expect(onAxis("Czytanie")).toBeInTheDocument();
  });

  it("a failed delete brings the habit back", async () => {
    vi.useFakeTimers();
    actions.deleteHabit.mockResolvedValue({ ok: false, message: "x" });
    show();
    fireEvent.keyDown(screen.getByRole("button", { name: "Akcje: Czytanie" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Usuń nawyk" }));
    expect(screen.queryByRole("row", { name: /Czytanie/ })).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(actions.deleteHabit).toHaveBeenCalledWith("h2");
    expect(row("Czytanie")).toBeInTheDocument();
  });

  it("pinning and its undo", async () => {
    show();
    await menu("Suplementy", "Przypnij w pasku bocznym");
    expect(actions.setHabitPinned).toHaveBeenLastCalledWith("h1", true);
    await clickUndo();
    expect(actions.setHabitPinned).toHaveBeenLastCalledWith("h1", false);
  });

  it("the undo after archiving returns the remembered state", async () => {
    const undo = { remembered: true };
    actions.setHabitArchived.mockResolvedValue({ ok: true, undo });
    show();
    await menu("Suplementy", "Archiwizuj");
    expect(actions.setHabitArchived).toHaveBeenCalledWith("h1", true);
    await clickUndo();
    expect(actions.undoHabitArchive).toHaveBeenCalledWith("h1", undo);
  });

  it("the today and left tabs filter the rows", async () => {
    show();
    await userEvent.click(screen.getByRole("tab", { name: /Do zrobienia/ }));
    expect(screen.queryByRole("row", { name: /Suplementy/ })).not.toBeInTheDocument();
    await userEvent.click(field("Czytanie"));
    expect(screen.queryByRole("row", { name: /Czytanie/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: /Na dziś/ }));
    expect(row("Czytanie")).toBeInTheDocument();
    expect(row("Suplementy")).toBeInTheDocument();
  });

  it("`?nowy=` opens a dialog, also in a running view, and clears the address keeping tab", () => {
    const { rerender } = show();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    rerender(<HabitsView data={pageData()} initialTab={null} openOnLoad="nawyk" />);
    expect(screen.getByRole("dialog", { name: "Jaki nawyk?" })).toBeInTheDocument();
    expect(router.replace).toHaveBeenCalledWith("/nawyki");
    rerender(<HabitsView data={pageData()} initialTab="sen" openOnLoad="sen" />);
    expect(screen.getByRole("dialog", { name: "Od której do której?" })).toBeInTheDocument();
    expect(router.replace).toHaveBeenLastCalledWith("/nawyki?tab=sen");
  });

  it("`?nowy=czytanie` opens a filled-in reading habit", async () => {
    show(pageData(), "czytanie");
    await userEvent.click(screen.getByRole("button", { name: "Dalej" }));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(actions.createHabit).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Czytanie 20 min", icon: "book", goal: { qty: 20, unit: "min" }, countsReading: true, remindAt: "21:30" }),
    );
    expect(router.replace).toHaveBeenCalledWith("/nawyki");
  });

  it("the reading preset of the empty state opens the dialog with a 20 min goal and the switch on", async () => {
    show(pageData({ habits: [], checks: [] }));
    await userEvent.click(screen.getByRole("button", { name: "Czytanie 20 min" }));
    expect(screen.getByLabelText("Ilość")).toHaveValue("20");
    expect(screen.getByLabelText("Jednostka")).toHaveValue("min");
    expect(screen.getByRole("switch", { name: "Licz jako czytanie" })).toBeChecked();
  });

  it("the range changes the period of average sleep", async () => {
    show(
      pageData({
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
    const sleepCard = within(screen.getByRole("group", { name: "Średni sen" }));
    expect(sleepCard.getByText("8:00 h")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "30 dni" }));
    expect(sleepCard.getByText("7:00 h")).toBeInTheDocument();
  });
});

describe("sleep, insight and empty state", () => {
  const night = (date: string, wokeAt = "07:00") => ({ date, sleptAt: "23:00", wokeAt, wakeups: null, feeling: null, tags: [], note: null });
  // 12 nights: after six evenings with "Czytanie" sleep is an hour longer
  const withInsight = (changes: Partial<HabitsPageData> = {}) => {
    const dayNumbers = Array.from({ length: 12 }, (_, i) => String(17 - i).padStart(2, "0"));
    return pageData({
      sleepBedtime: "23:00",
      checks: dayNumbers.slice(0, 6).map((d) => ({ habitId: "h2", date: `2026-11-${String(Number(d) - 1).padStart(2, "0")}` })),
      sleepLogs: dayNumbers.map((d, i) => night(`2026-11-${d}`, i < 6 ? "08:00" : "07:00")),
      ...changes,
    });
  };
  const openInsight = () => userEvent.click(screen.getByRole("button", { name: "Wniosek" }));
  const selectedNight = () => within(screen.getByRole("dialog")).getByRole("radio", { checked: true, name: /\d+\.11$/ });

  it("a click on an empty bar opens the dialog with that night, also an older one", async () => {
    show(pageData({ sleepLogs: [night("2026-11-17")] }));
    await userEvent.click(screen.getByRole("button", { name: /^Noc na 6\.11: brak wpisu/ }));
    expect(screen.getByRole("dialog", { name: "Od której do której?" })).toBeInTheDocument();
    expect(selectedNight()).toHaveAccessibleName("pt. 6.11");
  });

  it("a bar works from the keyboard and opens a saved night for editing", async () => {
    show(pageData({ sleepLogs: [night("2026-11-16")] }));
    screen.getByRole("button", { name: /^Noc na 16\.11: 8:00 h/ }).focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Edytuj wpis snu" })).toBeInTheDocument();
  });

  it("a new entry with today's night saved opens the latest night without an entry", async () => {
    show(pageData({ sleepLogs: [night("2026-11-17"), night("2026-11-15")] }));
    await userEvent.click(screen.getByRole("button", { name: "Wpis snu" }));
    expect(screen.getByRole("dialog", { name: "Od której do której?" })).toBeInTheDocument();
    expect(selectedNight()).toHaveAccessibleName("pn. 16.11");
  });

  it("one night: the sleep panel without NaN, and without today's night a button to save sleep", () => {
    const { container } = show(pageData({ sleepLogs: [night("2026-11-16")] }));
    expect(container).not.toHaveTextContent(/NaN|Infinity/);
    expect(screen.getByRole("button", { name: "Zapisz sen" })).toBeInTheDocument();
  });

  it("the undo after a reminder brings back the old time", async () => {
    show(withInsight());
    await openInsight();
    await userEvent.click(screen.getByRole("button", { name: "Przypomnij o 22:30" }));
    expect(actions.setHabitReminder).toHaveBeenLastCalledWith("h2", "22:30");
    expect(toast).toHaveBeenCalledTimes(1);
    await clickUndo();
    expect(actions.setHabitReminder).toHaveBeenLastCalledWith("h2", "21:30");
  });

  it("with notifications off the toast leads to Settings", async () => {
    show(withInsight({ habitPushOn: false }));
    await openInsight();
    await userEvent.click(screen.getByRole("button", { name: "Przypomnij o 22:30" }));
    await clickUndo();
    expect(router.push).toHaveBeenCalledWith("/ustawienia/powiadomienia");
    const { cancel } = toast.mock.calls.at(-1)![1] as { cancel: { label: string; onClick: () => void } };
    expect(cancel.label).toBe("Cofnij");
    await act(async () => cancel.onClick());
    expect(actions.setHabitReminder).toHaveBeenLastCalledWith("h2", "21:30");
  });

  it("the reminder button closes the block and the focus returns to \"Wniosek\"", async () => {
    show(withInsight());
    await openInsight();
    screen.getByRole("button", { name: "Przypomnij o 22:30" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wniosek" })).toHaveFocus();
  });

  it("without enough nights \"Wniosek\" is disabled and says why", () => {
    show(pageData({ sleepLogs: [night("2026-11-17")] }));
    const button = screen.getByRole("button", { name: "Wniosek" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("title", expect.stringMatching(/po 10 nocach.*Masz już 1/));
  });

  it("a late bedtime: the button and the save have the same time of the same evening", async () => {
    show(withInsight({ sleepBedtime: "01:00" }));
    await openInsight();
    await userEvent.click(screen.getByRole("button", { name: "Przypomnij o 23:55" }));
    expect(actions.setHabitReminder).toHaveBeenLastCalledWith("h2", "23:55");
  });

  it("\"Dziś jeszcze nieodhaczony.\" only for a habit planned today and unchecked", async () => {
    const { unmount } = show(withInsight());
    await openInsight();
    expect(screen.getByText(/Dziś jeszcze nieodhaczony\./)).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(field("Czytanie"));
    await openInsight();
    expect(screen.queryByText(/Dziś jeszcze nieodhaczony\./)).not.toBeInTheDocument();
    unmount();

    const allButTuesday = { validFrom: "2026-10-01", type: "weekdays" as const, weekdays: [1, 3, 4, 5, 6, 7], timesPerWeek: null };
    show(withInsight({ habits: [makeHabit("h2", "Czytanie", { schedules: [allButTuesday] })] }));
    await openInsight();
    expect(screen.getByText(/śpisz średnio o/)).toBeInTheDocument();
    expect(screen.queryByText(/Dziś jeszcze nieodhaczony\./)).not.toBeInTheDocument();
  });

  it("a habit that already has this time gets no button", async () => {
    show(withInsight({ habits: [makeHabit("h2", "Czytanie", { remindAt: "22:30" })] }));
    await openInsight();
    expect(screen.getByRole("button", { name: "Skąd to wiem?" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Przypomnij o/ })).not.toBeInTheDocument();
  });

  it("a preset of the empty state fills the dialog", async () => {
    show(pageData({ habits: [], checks: [] }));
    await userEvent.click(screen.getByRole("button", { name: "Medytacja 10 min" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByDisplayValue("Medytacja 10 min")).toBeInTheDocument();
    expect(dialog.getByRole("radio", { name: "Liść" })).toBeChecked();
  });

  it("history: the fourth habit is in the menu, and the pinned one among the tabs", async () => {
    show(pageData({ habits: [makeHabit("a", "A1"), makeHabit("b", "B1"), makeHabit("c", "C1"), makeHabit("d", "D1", { pinned: true })], checks: [] }));
    const history = within(screen.getByRole("region", { name: /Historia nawyków/ }));
    expect(history.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Wszystkie", "D1", "A1", "B1"]);
    await userEvent.click(history.getByRole("button", { name: "Więcej" }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: "C1" }));
    expect(history.getByText("dni z odhaczonym nawykiem")).toBeInTheDocument();
    // Going through the tabs with Tab does not change the choice
    expect(history.getByRole("button", { name: /wybrany: C1/ })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(history.getAllByRole("tab")).toContain(document.activeElement);
    expect(history.getByRole("button", { name: /wybrany: C1/ })).toBeInTheDocument();
  });

  it("history: deleting the selected habit falls back to all habits", async () => {
    show();
    const history = within(screen.getByRole("region", { name: /Historia nawyków/ }));
    await userEvent.click(history.getByRole("tab", { name: "Czytanie" }));
    expect(history.getByRole("tab", { name: "Czytanie" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("button", { name: "Akcje: Czytanie" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Usuń nawyk" }));
    expect(history.queryByRole("tab", { name: "Czytanie" })).not.toBeInTheDocument();
    expect(history.getByRole("tab", { name: "Wszystkie" })).toHaveAttribute("aria-selected", "true");
    expect(history.getByText("średnio zrobionych nawyków dziennie")).toBeInTheDocument();
    await clickUndo();
  });

  it("checking from the keyboard in the left tab does not lose the focus", async () => {
    show();
    await userEvent.click(screen.getByRole("tab", { name: /Do zrobienia/ }));
    field("Czytanie").focus();
    await userEvent.keyboard(" ");
    await vi.waitFor(() => expect(document.activeElement).toContainElement(screen.getByRole("tab", { name: /Do zrobienia/ })));
    expect(document.body).not.toHaveFocus();
  });
});

it("mentions no sleep on the empty screen without the consent to health data", () => {
  render(
    <HealthProvider value={false}>
      <HabitsView data={pageData({ habits: [], checks: [], todayCount: 0 })} initialTab={null} openOnLoad={null} />
    </HealthProvider>,
  );
  expect(screen.getByText("Heatmapa nawyków")).toBeInTheDocument();
  expect(screen.queryByText("Sen")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /sen|snu/i })).not.toBeInTheDocument();
});
