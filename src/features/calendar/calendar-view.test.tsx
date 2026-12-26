import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  setCategoryHidden,
  createCategory,
  toastError,
  toastShow,
  toastDismiss,
  push,
  replace,
  refresh,
  createBlock,
  changeOccurrence,
  updateField,
  saveCalendarSettings,
  setBlockStatus,
  moveOccurrence,
  restoreOccurrence,
  loadMoveBusy,
  loadSlotBusy,
  sessions,
  setHabitCheck,
  setHabitProgress,
  toggleTask,
  setPointCalendar,
} = vi.hoisted(() => ({
  setHabitCheck: vi.fn(),
  setHabitProgress: vi.fn(),
  toggleTask: vi.fn(),
  setPointCalendar: vi.fn(),
  loadMoveBusy: vi.fn(),
  loadSlotBusy: vi.fn(),
  sessions: { duplicateSession: vi.fn(), moveSession: vi.fn(), undoSession: vi.fn() },
  setBlockStatus: vi.fn(),
  moveOccurrence: vi.fn(),
  restoreOccurrence: vi.fn(),
  toastShow: vi.fn(),
  toastDismiss: vi.fn(),
  updateField: vi.fn(),
  saveCalendarSettings: vi.fn(),
  setCategoryHidden: vi.fn(),
  createCategory: vi.fn(),
  toastError: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  createBlock: vi.fn(),
  changeOccurrence: vi.fn(),
}));
vi.mock("@/features/categories/actions", () => ({
  setCategoryHidden,
  createCategory,
}));
vi.mock("./settings-actions", () => ({ saveCalendarSettings }));
vi.mock("./actions", () => ({ createBlock, changeOccurrence, loadMoveBusy, loadSlotBusy }));
vi.mock("@/features/sport/session-actions", () => sessions);
vi.mock("@/features/habits/actions", () => ({ setHabitCheck, setHabitProgress }));
vi.mock("@/features/pages/actions", () => ({ updateField }));
vi.mock("@/features/travel/actions", () => ({
  movePoint: vi.fn(), restoreSkipped: vi.fn(), setBookingCalendar: vi.fn(), setPointCalendar, undoTrip: vi.fn(), addItem: vi.fn(), addTripExpense: vi.fn(), deleteBooking: vi.fn(), deletePoint: vi.fn(), deleteTripExpense: vi.fn(),
  markPackingSeen: vi.fn(), payBooking: vi.fn(), refundBooking: vi.fn(), saveBooking: vi.fn(), savePoint: vi.fn(), toggleItem: vi.fn(), uncheckItems: vi.fn(), updateTrip: vi.fn(),
}));
vi.mock("@/features/today/status-actions", () => ({ setBlockStatus, moveOccurrence, restoreOccurrence }));
vi.mock("@/features/tasks/actions", () => ({
  addTask: vi.fn(),
  toggleTask,
  deleteTask: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: Object.assign(toastShow, { error: toastError, dismiss: toastDismiss }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace, refresh }) }));


import { CalendarView } from "./calendar-view";
import type { Habit } from "@/features/habits/model";
import type { CalendarData, PageDate, RenewalsData, TermItem } from "./load-calendar";
import { templatePlan, workout } from "./fixtures";
import { lisbon } from "@/features/travel/test-data";

function block(id: string, title: string, categoryId: string) {
  return {
    id,
    user_id: "u1",
    title,
    start_local: "2026-11-18T08:00:00",
    duration_min: 60,
    category_id: categoryId,
    note: null,
    recurrence: null,
    remind: false,
    timezone: "Europe/Warsaw",
    created_at: null,
    updated_at: null,
  };
}

function calendarData(): CalendarData {
  return {
    projects: [],
    blockProjects: new Map(),
    statuses: [],
    statusSince: "2026-11-17",
    blocks: [block("b1", "Algebra", "c1"), block("b2", "Sprzątanie", "c2")],
    exceptions: [],
    tasks: [],
    categories: [
      {
        id: "c1",
        name: "Studia",
        color: "#0070f3",
        hidden: false,
        is_system: false,
        position: 1,
        user_id: "u1",
        created_at: null,
      },
      {
        id: "c2",
        name: "Dom",
        color: "#a16207",
        hidden: false,
        is_system: false,
        position: 2,
        user_id: "u1",
        created_at: null,
      },
    ],
    profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", currency: "zł" },
    sport: [],
  };
}

it("after \"Usuń z Kalendarza\" the focus returns to the trip bar, and a refusal shows the server message", async () => {
  setPointCalendar.mockResolvedValue({ ok: false, message: "Tego punktu już nie ma." });
  const data: CalendarData = { ...calendarData(), trips: { context: { timezone: "Europe/Warsaw", currency: "zł", clock: "24" }, trips: [lisbon()], skips: {} } };
  render(<CalendarView view="tydzien" date="2027-02-12" today="2026-11-17" nowMinutes={600} data={data} />);
  screen.getByRole("button", { name: /^Zameldowanie/ }).focus();
  await userEvent.keyboard("{Enter}");
  within(await screen.findByRole("dialog")).getByRole("button", { name: "Usuń z Kalendarza" }).focus();
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(screen.getByRole("button", { name: /^Wyjazd Lizbona/ })).toHaveFocus());
  await waitFor(() => expect(toastError).toHaveBeenCalledWith("Tego punktu już nie ma."));
});

function renderUi(data = calendarData()) {
  return render(
    <CalendarView
      view="tydzien"
      date="2026-11-18"
      today="2026-11-17"
      nowMinutes={600}
      data={data}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

const layerSwitch = (name: string) => screen.getByRole("switch", { name });

// A daily "Rutyna" block at 8:00 with a habit; today = Tuesday 17 Nov
function dataWithHabit(habit: Partial<Habit> = {}, checkedDays: string[] = []): CalendarData {
  const h: Habit = {
    id: "h1",
    name: "Czytanie",
    remindAt: null,
    showOnToday: true,
    createdAt: "",
    countsReading: false,
    schedules: [{ validFrom: "2026-10-01", type: "daily", weekdays: [], timesPerWeek: null }],
    icon: "book",
    color: "szalwia",
    links: [{ blockId: "b1", from: "2026-10-01", to: null }],
    ...habit,
  };
  return {
    ...calendarData(),
    blocks: [{ ...block("b1", "Rutyna", "c1"), start_local: "2026-10-01T08:00:00", recurrence: { freq: "daily" } }],
    habits: { habits: [h], checks: new Map([["h1", new Set(checkedDays)]]), progress: [{ habitId: "h1", date: "2026-11-16", qty: 1.5 }] },
  };
}
const agenda = (data: CalendarData) => (
  <CalendarView agenda view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={data} />
);
const dayRow = (day: string) =>
  within(screen.getByTestId(`agenda-${day}`)).getByRole("button", { name: /^Rutyna/, hidden: true });

describe("CalendarView: habits in blocks", () => {
  it("a check is saved for the day the occurrence is on and changes the progress at once", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    const d = dataWithHabit();
    // Tuesday's occurrence is on Monday, and Monday's is deleted
    const exception = { user_id: "u1", block_id: "b1", new_duration_min: null, new_title: null, new_start_local: null, trip_id: null };
    d.exceptions = [
      { ...exception, occurrence_date: "2026-11-16", kind: "cancelled" },
      { ...exception, occurrence_date: "2026-11-17", kind: "modified", new_start_local: "2026-11-16T09:00:00" },
    ];
    render(agenda(d));
    expect(dayRow("2026-11-16")).toHaveTextContent("0/1");
    await userEvent.click(dayRow("2026-11-16"));
    await userEvent.click(screen.getByRole("checkbox", { name: "Czytanie" }));
    expect(setHabitCheck).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-16", true);
    expect(toggleTask).not.toHaveBeenCalled();
    expect(dayRow("2026-11-16")).toHaveTextContent("1/1");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("two quick clicks run in order and the state after the last one stays, also when the data of the first has already arrived", async () => {
    const finish: ((result: { ok: boolean }) => void)[] = [];
    setHabitCheck.mockImplementation(() => new Promise((r) => finish.push(r)));
    const { rerender } = render(agenda(dataWithHabit()));
    await userEvent.click(dayRow("2026-11-17"));
    const checkbox = () => screen.getByRole("checkbox", { name: "Czytanie" });
    await userEvent.click(checkbox());
    await userEvent.click(checkbox());
    expect(checkbox()).not.toBeChecked();
    expect(setHabitCheck.mock.calls).toEqual([["h1", "2026-11-17", true]]);
    await act(async () => finish[0]({ ok: true }));
    expect(setHabitCheck.mock.calls[1]).toEqual(["h1", "2026-11-17", false]);
    rerender(agenda(dataWithHabit({}, ["2026-11-17"])));
    expect(checkbox()).not.toBeChecked();
    await act(async () => finish[1]({ ok: true }));
    expect(checkbox()).not.toBeChecked();
  });

  it("three quick clicks: the middle one is not sent to the server, and the error toast is only about the last one", async () => {
    const finish: ((result: { ok: boolean }) => void)[] = [];
    setHabitCheck.mockImplementation(() => new Promise((r) => finish.push(r)));
    render(agenda(dataWithHabit()));
    await userEvent.click(dayRow("2026-11-17"));
    const checkbox = () => screen.getByRole("checkbox", { name: "Czytanie" });
    for (let i = 0; i < 3; i++) await userEvent.click(checkbox());
    await act(async () => finish[0]({ ok: false }));
    expect(setHabitCheck.mock.calls).toEqual([["h1", "2026-11-17", true], ["h1", "2026-11-17", true]]);
    expect(checkbox()).toBeChecked();
    expect(toastError).not.toHaveBeenCalled();
    await act(async () => finish[1]({ ok: false }));
    expect(checkbox()).not.toBeChecked();
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("a save error reverts the check and shows a toast", async () => {
    setHabitCheck.mockResolvedValue({ ok: false, message: "x" });
    render(agenda(dataWithHabit()));
    await userEvent.click(dayRow("2026-11-17"));
    await userEvent.click(screen.getByRole("checkbox", { name: "Czytanie" }));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.getByRole("checkbox", { name: "Czytanie" })).not.toBeChecked();
  });

  it("\"X times a week\": the check that meets the goal stays in the popover and disappears from the following days", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    render(
      agenda(
        dataWithHabit(
          { schedules: [{ validFrom: "2026-10-01", type: "times_per_week", weekdays: [], timesPerWeek: 2 }] },
          ["2026-11-16"],
        ),
      ),
    );
    expect(dayRow("2026-11-19")).toHaveTextContent("0/1");
    await userEvent.click(dayRow("2026-11-17"));
    await userEvent.click(screen.getByRole("checkbox", { name: "Czytanie" }));
    expect(screen.getByRole("checkbox", { name: "Czytanie" })).toBeChecked();
    expect(dayRow("2026-11-19")).not.toHaveTextContent("0/1");
  });

  it("a habit with an amount on a past day: a small popover with the saved amount, saved by setHabitProgress", async () => {
    setHabitProgress.mockResolvedValue({ ok: true });
    render(agenda(dataWithHabit({ goalQty: 2, goalUnit: "l" })));
    await userEvent.click(dayRow("2026-11-16"));
    await userEvent.click(screen.getByRole("checkbox", { name: "Czytanie, 1,5 z 2 l" }));
    expect(screen.getByRole("textbox", { name: "Zrobiona ilość" })).toHaveValue("1,5");
    await userEvent.click(screen.getByRole("button", { name: "Cały cel" }));
    expect(setHabitProgress).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-16", 2);
    expect(screen.getByRole("checkbox", { name: "Czytanie, 2 z 2 l" })).toBeChecked();
  });

  it("reading: more minutes than the goal are saved in full", async () => {
    setHabitProgress.mockResolvedValue({ ok: true });
    render(agenda(dataWithHabit({ goalQty: 20, goalUnit: "min" })));
    await userEvent.click(dayRow("2026-11-16"));
    await userEvent.click(screen.getByRole("checkbox", { name: /^Czytanie/ }));
    const input = screen.getByRole("textbox", { name: "Zrobiona ilość" });
    await userEvent.clear(input);
    await userEvent.type(input, "45{Enter}");
    expect(setHabitProgress).toHaveBeenCalledExactlyOnceWith("h1", "2026-11-16", 45);
  });
});

describe("CalendarView", () => {
  it("no category panel and no day plan; the hint from the mockup below the grid", () => {
    render(
      <CalendarView view="dzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={calendarData()} />,
    );
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.queryByRole("region", { name: "Kategorie" })).toBeNull();
    expect(
      screen.getByText(
        "Przeciągnij blok, żeby zmienić dzień lub godzinę (blok cykliczny zapyta o zakres). Kliknij puste pole, żeby dodać blok.",
      ),
    ).toBeInTheDocument();
  });

  it("`?widok=agenda`: the \"Agenda\" tab is active, a list of days instead of the grid, no dragging hint", async () => {
    render(
      <CalendarView agenda view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={calendarData()} />,
    );
    expect(screen.getByRole("tab", { name: "Agenda" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByTestId("grid-scroll")).toBeNull();
    expect(screen.queryByText(/^Przeciągnij blok/)).toBeNull();
    const wednesday = screen.getByTestId("agenda-2026-11-18");
    expect(within(wednesday).getByRole("heading", { name: "Środa" })).toBeInTheDocument();
    const row = within(wednesday).getByRole("button", { name: /^Algebra/ });
    await userEvent.click(row);
    expect(screen.getByRole("dialog", { name: "Szczegóły bloku" })).toBeInTheDocument();
    expect(row).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(row);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("a click on another block with a popover open: the popover of the new block stays open", async () => {
    const d = calendarData();
    const algebra = d.blocks.find((b) => b.title === "Algebra")!;
    d.blocks = [algebra, { ...algebra, id: "second", title: "Fizyka", start_local: "2026-11-18T14:00:00" }];
    render(<CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={d} />);
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Fizyka/, hidden: true }));
    // A closing popover returns the focus on the next tick; it must not take it from the new one and close that
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(
      within(screen.getByRole("dialog", { name: "Szczegóły bloku" })).getByRole("heading", { name: "Fizyka" }),
    ).toBeInTheDocument();
  });

  it("the agenda covers the 7 days of the week with the selected date; empty state without entries", () => {
    const d = calendarData();
    d.blocks = [
      { ...block("b3", "Niedziela", "c1"), start_local: "2026-11-22T08:00:00" },
      { ...block("b4", "Za daleko", "c1"), start_local: "2026-11-23T08:00:00" },
      { ...block("b5", "Poniedzialek", "c1"), start_local: "2026-11-16T08:00:00" },
    ];
    const { unmount } = render(
      <CalendarView agenda view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={d} />,
    );
    expect(screen.getByRole("button", { name: /^Niedziela/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Poniedzialek/ })).toBeInTheDocument();
    expect(screen.queryByText("Za daleko")).toBeNull();
    unmount();
    render(
      <CalendarView agenda view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={{ ...calendarData(), blocks: [] }} />,
    );
    expect(screen.getByText(/Brak bloków w tym tygodniu/)).toBeInTheDocument();
  });

  it("hidden categories: their number and a link to the settings below the grid; nothing when none are hidden", () => {
    const d = calendarData();
    d.categories[1].hidden = true;
    const { unmount } = render(
      <CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={d} />,
    );
    expect(screen.getByText(/Ukryte kategorie: 1/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pokaż w ustawieniach" })).toHaveAttribute("href", "/ustawienia/kalendarz");
    expect(screen.queryByText("Sprzątanie")).not.toBeInTheDocument();
    unmount();
    renderUi();
    expect(screen.queryByText(/Ukryte kategorie/)).toBeNull();
  });

  it("a click on a block opens the popover, a second click and Esc close it", async () => {
    renderUi();
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    expect(
      screen.getByRole("dialog", { name: "Szczegóły bloku" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("a click on the empty 10:00 slot shows \"Nowy wpis\" with 10:00; \"Blok\" opens the dialog with 10:00–11:00", async () => {
    renderUi();
    // The 20th half-hour (24 px each) = 10:00
    fireEvent.click(screen.getByTestId("column-2026-11-19"), { clientY: 480 });
    const popover = await screen.findByRole("dialog", { name: "Nowy wpis" });
    expect(within(popover).getByText("cz 19.11 · 10:00")).toBeInTheDocument();
    await userEvent.click(within(popover).getByRole("button", { name: /Blok/ }));
    const dialog = await screen.findByRole("dialog", { name: "Nowy blok" });
    expect(
      within(dialog).getByRole("button", { name: "Dzień" }),
    ).toHaveTextContent("czw. 19 lis");
    expect(within(dialog).getByRole("button", { name: "Od" })).toHaveTextContent(
      "10:00",
    );
    expect(within(dialog).getByRole("button", { name: "Do" })).toHaveTextContent(
      "11:00",
    );
    expect(
      screen.queryByRole("dialog", { name: "Nowy wpis" }),
    ).not.toBeInTheDocument();
  });

  it("a second click on the same slot closes \"Nowy wpis\"", async () => {
    renderUi();
    fireEvent.click(screen.getByTestId("column-2026-11-19"), { clientY: 480 });
    await screen.findByRole("dialog", { name: "Nowy wpis" });
    fireEvent.click(screen.getByTestId("column-2026-11-19"), { clientY: 480 });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("\"Dodaj blok\" in the header takes today and the next full hour for 60 min", async () => {
    renderUi();
    await userEvent.click(
      screen.getByRole("button", { name: "Dodaj blok" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Nowy blok" });
    // today = 2026-11-17, nowMinutes = 600 (10:00) -> 11:00–12:00
    expect(
      within(dialog).getByRole("button", { name: "Dzień" }),
    ).toHaveTextContent("wt. 17 lis");
    expect(within(dialog).getByRole("button", { name: "Od" })).toHaveTextContent(
      "11:00",
    );
    expect(within(dialog).getByRole("button", { name: "Do" })).toHaveTextContent(
      "12:00",
    );
  });

  it("Undo in the toast after adding a block deletes it and refreshes the grid at once", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi();
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    const dialog = await screen.findByRole("dialog", { name: "Nowy blok" });
    await userEvent.type(within(dialog).getByLabelText("Tytuł"), "Algebra");
    await userEvent.click(within(dialog).getByRole("button", { name: "Dodaj blok" }));
    await waitFor(() =>
      expect(toastShow).toHaveBeenCalledWith(
        expect.stringMatching(/^Dodano „Algebra”/),
        expect.anything(),
      ),
    );
    const options = toastShow.mock.calls.find((c) => String(c[0]).startsWith("Dodano"))![1];
    options.action.onClick();
    expect(changeOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "b9", scope: "all", delete: true }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("Cancel and ✕ close the block dialog without changing the address", async () => {
    renderUi();
    await userEvent.click(
      screen.getByRole("button", { name: "Dodaj blok" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Anuluj" }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Dodaj blok" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Zamknij" }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("\"Edytuj\" in the popover opens the block dialog with the data of the occurrence", async () => {
    renderUi();
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "Szczegóły bloku" })).getByRole(
        "button",
        { name: "Edytuj" },
      ),
    );
    const dialog = await screen.findByRole("dialog", { name: "Edytuj blok" });
    expect(within(dialog).getByLabelText("Tytuł")).toHaveValue("Algebra");
    expect(
      within(dialog).getByRole("button", { name: "Dzień" }),
    ).toHaveTextContent("śr. 18 lis");
    expect(
      screen.queryByRole("dialog", { name: "Szczegóły bloku" }),
    ).not.toBeInTheDocument();
  });

  // In the popover of a one-off block "Usuń" deletes at once, without a confirmation
  async function deleteAlgebra() {
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "Szczegóły bloku" })).getByRole(
        "button",
        { name: "Usuń" },
      ),
    );
  }

  it("\"Usuń\" in the popover of a one-off block: no dialog, the block disappears at once, the action runs only when the view closes (flush) or after 5 s", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const { unmount } = renderUi();
    await deleteAlgebra();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Szczegóły bloku" })).toBeNull();
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /^Algebra/ })).not.toBeInTheDocument();
    expect(toastShow).toHaveBeenCalledWith("Usunięto „Algebra”", expect.objectContaining({ duration: 5000 }));
    unmount();
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "all",
      delete: true,
    });
  });

  it("deleting a one-off block hides the Undo of its earlier edit", async () => {
    renderUi();
    await deleteAlgebra();
    expect(toastDismiss).toHaveBeenCalledWith("edit-block-b1");
  });

  it("Undo in the toast restores the block with its tasks and calls no action", async () => {
    const withTask = calendarData();
    withTask.tasks = [
      { id: "t1", user_id: "u1", title: "Zadanie 7", done: false, done_at: null, due_date: "2026-11-18", block_id: "b1", occurrence_date: "2026-11-18", position: 0, created_at: null, project_task_id: null },
    ];
    const { unmount } = renderUi(withTask);
    await deleteAlgebra();
    expect(screen.queryByRole("button", { name: /^Algebra/ })).toBeNull();
    act(() => toastShow.mock.calls[0][1].action.onClick());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    expect(
      within(screen.getByRole("dialog", { name: "Szczegóły bloku" })).getByRole("checkbox", { name: "Zadanie 7" }),
    ).toBeInTheDocument();
    unmount();
    expect(changeOccurrence).not.toHaveBeenCalled();
  });
});

describe("CalendarView — dragging", () => {
  // jsdom has no layout: the columns of the week from 2026-11-16 are 100 px wide from x=60, an hour is 48 px, and the
  // scrolled grid takes 0–800 × 0–2000
  const WEEK_START = "2026-11-16";
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        if (this.dataset.testid === "grid-scroll") {
          return new DOMRect(0, 0, 800, 2000);
        }
        const day = this.dataset.column;
        if (day) {
          const dayOffset = Math.round(
            (Date.parse(day) - Date.parse(WEEK_START)) / 86_400_000,
          );
          return new DOMRect(60 + dayOffset * 100, 0, 100, 1152);
        }
        return new DOMRect(0, 0, 0, 0);
      },
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // The middle of a day column (Wednesday 18 Nov = index 2)
  const WEDNESDAY_X = 60 + 2 * 100 + 50;

  function dragTo(
    el: Element,
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) {
    fireEvent.pointerDown(el, {
      clientX: from.x,
      clientY: from.y,
      button: 0,
      pointerId: 1,
    });
    fireEvent.pointerMove(el, {
      buttons: 1,
      clientX: to.x,
      clientY: to.y,
      pointerId: 1,
    });
    fireEvent.pointerUp(el, {
      clientX: to.x,
      clientY: to.y,
      pointerId: 1,
    });
  }

  function recurringData(start: string, freq = "weekly") {
    const d = calendarData();
    d.blocks[0] = {
      ...d.blocks[0],
      start_local: `${start}T08:00:00`,
      recurrence: { freq },
    } as never;
    return d;
  }

  it("a 2 px move is a click: it opens the popover and saves nothing", async () => {
    renderUi();
    const block = screen.getByRole("button", { name: /^Algebra/ });
    dragTo(block, { x: WEDNESDAY_X, y: 394 }, { x: WEDNESDAY_X + 1, y: 396 });
    fireEvent.click(block);
    expect(
      await screen.findByRole("dialog", { name: "Szczegóły bloku" }),
    ).toBeInTheDocument();
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("moving a one-off block by an hour saves the new startMin at once", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi();
    const block = screen.getByRole("button", { name: /^Algebra/ });
    dragTo(block, { x: WEDNESDAY_X, y: 394 }, { x: WEDNESDAY_X, y: 394 + 48 });
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "all",
      patch: { startMin: 540 },
    });
    expect(screen.getByTestId("block-b1:2026-11-18").style.top).toBe("432px");
    // The click after releasing does not open a popover
    fireEvent.click(block);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("dragging a one-off block saves the time and shows a toast whose Undo restores the previous one", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi();
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X + 100, y: 394 + 48 },
    );
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "all",
      patch: { date: "2026-11-19", startMin: 540 },
    });
    await waitFor(() =>
      expect(toastShow).toHaveBeenCalledWith(
        "„Algebra” przeniesiony na czw. 09:00",
        expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }),
      ),
    );
    const options = toastShow.mock.calls.find((c) => String(c[0]).includes("przeniesiony"))![1];
    act(() => options.action.onClick());
    expect(changeOccurrence).toHaveBeenLastCalledWith({
      blockId: "b1",
      date: "2026-11-19",
      scope: "all",
      patch: { date: "2026-11-18", startMin: 480 },
      undo: true,
    });
    expect(screen.getByTestId("block-b1:2026-11-18").style.top).toBe("384px");
  });

  it("Undo after refreshed server data still restores the original time", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const { rerender } = renderUi();
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X + 100, y: 394 + 48 },
    );
    await waitFor(() => expect(toastShow).toHaveBeenCalled());
    // router.refresh() brings new data: the block is already on Thursday 09:00
    const refreshed = calendarData();
    refreshed.blocks[0] = { ...refreshed.blocks[0], start_local: "2026-11-19T09:00:00" };
    rerender(
      <CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={refreshed} />,
    );
    const options = toastShow.mock.calls.find((c) => String(c[0]).includes("przeniesiony"))![1];
    act(() => options.action.onClick());
    expect(changeOccurrence).toHaveBeenLastCalledWith({
      blockId: "b1",
      date: "2026-11-19",
      scope: "all",
      patch: { date: "2026-11-18", startMin: 480 },
      undo: true,
    });
  });

  it("a done one-off block dragged to another day keeps its status before the refresh", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const d = calendarData();
    d.statuses = [
      { blockId: "b1", date: "2026-11-18", status: "done", reason: null, moves: 0, movedAt: null, decidedAt: "2026-11-17T09:00:00Z" },
    ];
    renderUi(d);
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X + 100, y: 394 },
    );
    await waitFor(() => expect(toastShow).toHaveBeenCalled());
    await userEvent.click(within(screen.getByTestId("block-b1:2026-11-19")).getAllByRole("button")[0]);
    const popover = screen.getByRole("dialog", { name: "Szczegóły bloku" });
    expect(within(popover).getByText("Zrobione")).toBeInTheDocument();
    expect(within(popover).queryByText("Do potwierdzenia")).not.toBeInTheDocument();
  });

  it("moving to another day changes date in the patch", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi();
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X + 100, y: 394 },
    );
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "all",
      patch: { date: "2026-11-19" },
    });
  });

  it("an action error returns the block to its old place and shows a toast", async () => {
    changeOccurrence.mockResolvedValue({ ok: false, message: "Blok już nie istnieje." });
    renderUi();
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X, y: 394 + 48 },
    );
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Blok już nie istnieje."));
    expect(screen.getByTestId("block-b1:2026-11-18").style.top).toBe("384px");
  });

  it("the bottom resize handle changes durationMin", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi();
    dragTo(
      screen.getByTestId("resize-handle-b1:2026-11-18"),
      { x: WEDNESDAY_X, y: 440 },
      { x: WEDNESDAY_X, y: 440 + 48 },
    );
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "all",
      patch: { durationMin: 120 },
    });
  });

  it("resizing a one-off block: a toast with the new end time, Undo restores the duration", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi();
    dragTo(
      screen.getByTestId("resize-handle-b1:2026-11-18"),
      { x: WEDNESDAY_X, y: 440 },
      { x: WEDNESDAY_X, y: 440 + 48 },
    );
    await waitFor(() =>
      expect(toastShow).toHaveBeenCalledWith(
        "„Algebra” do 10:00",
        expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }),
      ),
    );
    const options = toastShow.mock.calls.find((c) => c[0] === "„Algebra” do 10:00")![1];
    act(() => options.action.onClick());
    expect(changeOccurrence).toHaveBeenLastCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "all",
      patch: { durationMin: 60 },
      undo: true,
    });
  });

  it("a recurring block: the scope dialog, \"Anuluj\" returns the block to its old place", async () => {
    renderUi(recurringData("2026-11-11"));
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X, y: 394 + 48 },
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    expect(screen.getByTestId("block-b1:2026-11-18").style.top).toBe("432px");
    await userEvent.click(within(dialog).getByRole("button", { name: "Anuluj" }));
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(screen.getByTestId("block-b1:2026-11-18").style.top).toBe("384px");
  });

  it("a recurring block: picking a scope calls changeOccurrence with the original date", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi(recurringData("2026-11-11"));
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X, y: 394 + 48 },
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Przenieś" }),
    );
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "this",
      patch: { startMin: 540 },
    });
  });

  it("a day change of an occurrence that is not the first disables \"To i następne\"", async () => {
    renderUi(recurringData("2026-11-11"));
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X + 100, y: 394 },
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    expect(
      within(dialog).getByRole("radio", { name: /To i następne/ }),
    ).toBeDisabled();
    expect(
      within(dialog).getByText(
        "Zmiana dnia działa dla tego wystąpienia albo dla całej serii.",
      ),
    ).toBeInTheDocument();
  });

  it("a day change in a daily series leaves only \"Tylko to wystąpienie\"", async () => {
    renderUi(recurringData("2026-11-11", "daily"));
    dragTo(
      within(screen.getByTestId("block-b1:2026-11-18")).getAllByRole(
        "button",
      )[0],
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X + 100, y: 394 },
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    expect(
      within(dialog).getByRole("radio", { name: /Tylko to wystąpienie/ }),
    ).toBeEnabled();
    expect(
      within(dialog).getByRole("radio", { name: /To i następne/ }),
    ).toBeDisabled();
    expect(
      within(dialog).getByRole("radio", { name: /Wszystkie wystąpienia/ }),
    ).toBeDisabled();
    expect(
      within(dialog).getByText(
        "Zmiana dnia działa dla tego wystąpienia albo dla całej serii tygodniowej.",
      ),
    ).toBeInTheDocument();
  });

  it("a day change of the first occurrence keeps \"To i następne\" available", async () => {
    renderUi(recurringData("2026-11-18"));
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X + 100, y: 394 },
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    expect(
      within(dialog).getByRole("radio", { name: /To i następne/ }),
    ).toBeEnabled();
  });

  it("dragging on the empty grid opens \"Nowy blok\" with the range", async () => {
    renderUi();
    // 10:00 (480 px) → 11:00 (528 px) on Friday 20 Nov
    const column = screen.getByTestId("column-2026-11-20");
    dragTo(
      column,
      { x: 60 + 4 * 100 + 50, y: 480 },
      { x: 60 + 4 * 100 + 50, y: 528 },
    );
    const dialog = await screen.findByRole("dialog", { name: "Nowy blok" });
    expect(
      within(dialog).getByRole("button", { name: "Dzień" }),
    ).toHaveTextContent("pt. 20 lis");
    expect(within(dialog).getByRole("button", { name: "Od" })).toHaveTextContent(
      "10:00",
    );
    expect(within(dialog).getByRole("button", { name: "Do" })).toHaveTextContent(
      "11:00",
    );
    expect(
      screen.queryByRole("dialog", { name: "Nowy wpis" }),
    ).not.toBeInTheDocument();
  });

  it("Esc while dragging cancels the save", async () => {
    renderUi();
    const block = screen.getByRole("button", { name: /^Algebra/ });
    fireEvent.pointerDown(block, {
      clientX: WEDNESDAY_X,
      clientY: 394,
      button: 0,
      pointerId: 1,
    });
    fireEvent.pointerMove(block, {
      buttons: 1,
      clientX: WEDNESDAY_X,
      clientY: 442,
      pointerId: 1,
    });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(block, { clientX: WEDNESDAY_X, clientY: 442, pointerId: 1 });
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(screen.getByTestId("block-b1:2026-11-18").style.top).toBe("384px");
  });

  it("releasing outside the grid cancels the save", async () => {
    renderUi();
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: 5000, y: 442 },
    );
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(screen.getByTestId("block-b1:2026-11-18").style.top).toBe("384px");
  });

  it("a lost pointerup: a move without a pressed button ends the gesture, and the next one works", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi();
    const block = screen.getByRole("button", { name: /^Algebra/ });
    fireEvent.pointerDown(block, {
      clientX: WEDNESDAY_X,
      clientY: 394,
      button: 0,
      pointerId: 1,
    });
    fireEvent.pointerMove(block, {
      buttons: 1,
      clientX: WEDNESDAY_X,
      clientY: 442,
      pointerId: 1,
    });
    expect(screen.getByTestId("drag-preview")).toBeInTheDocument();
    fireEvent.pointerMove(block, {
      buttons: 0,
      clientX: WEDNESDAY_X,
      clientY: 490,
      pointerId: 1,
    });
    expect(
      screen.queryByTestId("drag-preview"),
    ).not.toBeInTheDocument();
    expect(changeOccurrence).not.toHaveBeenCalled();
    dragTo(block, { x: WEDNESDAY_X, y: 394 }, { x: WEDNESDAY_X, y: 442 });
    expect(changeOccurrence).toHaveBeenCalledTimes(1);
  });

  it("a window blur cancels the gesture", () => {
    renderUi();
    const block = screen.getByRole("button", { name: /^Algebra/ });
    fireEvent.pointerDown(block, {
      clientX: WEDNESDAY_X,
      clientY: 394,
      button: 0,
      pointerId: 1,
    });
    fireEvent.pointerMove(block, {
      buttons: 1,
      clientX: WEDNESDAY_X,
      clientY: 442,
      pointerId: 1,
    });
    fireEvent.blur(window);
    expect(
      screen.queryByTestId("drag-preview"),
    ).not.toBeInTheDocument();
    fireEvent.pointerUp(block, { clientX: WEDNESDAY_X, clientY: 442, pointerId: 1 });
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("touch does not drag (it still scrolls the grid)", () => {
    renderUi();
    const block = screen.getByRole("button", { name: /^Algebra/ });
    fireEvent.pointerDown(block, {
      clientX: WEDNESDAY_X,
      clientY: 394,
      button: 0,
      pointerId: 1,
      pointerType: "touch",
    });
    fireEvent.pointerMove(block, {
      buttons: 1,
      clientX: WEDNESDAY_X,
      clientY: 442,
      pointerId: 1,
      pointerType: "touch",
    });
    expect(
      screen.queryByTestId("drag-preview"),
    ).not.toBeInTheDocument();
    fireEvent.pointerUp(block, {
      clientX: WEDNESDAY_X,
      clientY: 442,
      pointerId: 1,
      pointerType: "touch",
    });
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("unmounting while dragging removes the window listeners", () => {
    const removeListener = vi.spyOn(window, "removeEventListener");
    const { unmount } = renderUi();
    const block = screen.getByRole("button", { name: /^Algebra/ });
    fireEvent.pointerDown(block, {
      clientX: WEDNESDAY_X,
      clientY: 394,
      button: 0,
      pointerId: 1,
    });
    unmount();
    const types = removeListener.mock.calls.map((c) => c[0]);
    expect(types).toEqual(
      expect.arrayContaining([
        "pointermove",
        "pointerup",
        "pointercancel",
        "keydown",
        "blur",
      ]),
    );
  });

  it("releasing over the hour gutter (before the first column) cancels", () => {
    renderUi();
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: 30, y: 442 },
    );
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("a move below a full step does not change a block that is off the 15-minute grid", () => {
    const d = calendarData();
    d.blocks[0] = { ...d.blocks[0], start_local: "2026-11-18T08:07:00" };
    renderUi(d);
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X, y: 399 },
    );
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("a block shorter than 30 min has no resize handle", () => {
    const d = calendarData();
    d.blocks[0] = { ...d.blocks[0], duration_min: 15 };
    renderUi(d);
    expect(
      screen.queryByTestId("resize-handle-b1:2026-11-18"),
    ).not.toBeInTheDocument();
  });

  it("moving a one-off block closes an open \"Nowy wpis\"", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi();
    fireEvent.click(screen.getByTestId("column-2026-11-19"), { clientY: 480 });
    await screen.findByRole("dialog", { name: "Nowy wpis" });
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X, y: 442 },
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Nowy wpis" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("a series split (\"To i następne\"): the block stays in the new place until new server data", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const { rerender } = renderUi(recurringData("2026-11-11"));
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: WEDNESDAY_X, y: 394 },
      { x: WEDNESDAY_X, y: 442 },
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    await userEvent.click(
      within(dialog).getByRole("radio", { name: /To i następne/ }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Przenieś" }),
    );
    await waitFor(() => expect(changeOccurrence).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByTestId("block-b1:2026-11-18").style.top).toBe("432px");
    rerender(
      <CalendarView
        view="tydzien"
        date="2026-11-18"
        today="2026-11-17"
        nowMinutes={600}
        data={recurringData("2026-11-11")}
      />,
    );
    expect(screen.getByTestId("block-b1:2026-11-18").style.top).toBe("384px");
  });

  it("an occurrence moved earlier can be dragged again (the date comes from the key)", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const d = recurringData("2026-11-11");
    d.exceptions = [
      {
        block_id: "b1",
        user_id: "u1",
        occurrence_date: "2026-11-18",
        kind: "modified",
        new_start_local: "2026-11-19T09:00:00",
        new_duration_min: 60,
        new_title: null,
      },
    ] as never;
    renderUi(d);
    const THURSDAY_X = 60 + 3 * 100 + 50;
    dragTo(
      screen.getByRole("button", { name: /^Algebra/ }),
      { x: THURSDAY_X, y: 442 },
      { x: THURSDAY_X, y: 490 },
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Przenieść blok cykliczny?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Przenieś" }),
    );
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-18",
      scope: "this",
      patch: { startMin: 600 },
    });
  });
});

describe("CalendarView — clock", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("the now line starts from the server value and moves every minute", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    // 09:05 UTC = 10:05 in Warsaw; the server sent 10:00 (600 min)
    vi.setSystemTime(new Date("2026-11-17T09:05:00Z"));
    renderUi();
    expect(screen.getByTestId("now-line").style.top).toBe("480px");
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    // 10:06 → 606 min → 484.8 px
    expect(screen.getByTestId("now-line").style.top).toBe("484.8px");
  });

  it("at midnight today becomes the next day", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    // 22:59:30 UTC = 23:59:30 in Warsaw
    vi.setSystemTime(new Date("2026-11-17T22:59:30Z"));
    render(
      <CalendarView
        view="tydzien"
        date="2026-11-18"
        today="2026-11-17"
        nowMinutes={1439}
        data={calendarData()}
      />,
    );
    expect(
      within(screen.getByTestId("column-2026-11-17")).getByTestId(
        "now-line",
      ),
    ).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(
      within(screen.getByTestId("column-2026-11-18")).getByTestId(
        "now-line",
      ).style.top,
    ).toBe("0px");
    expect(
      within(screen.getByTestId("column-2026-11-17")).queryByTestId(
        "now-line",
      ),
    ).toBeNull();
  });
});

describe("CalendarView — month", () => {
  function renderMonth(data = calendarData()) {
    return render(
      <CalendarView
        view="miesiac"
        date="2026-11-18"
        today="2026-11-17"
        nowMinutes={600}
        data={data}
      />,
    );
  }

  it("a click on a day cell opens \"Nowy wpis\" with that day and 09:00", async () => {
    renderMonth();
    fireEvent.click(screen.getByTestId("cell-2026-11-19"));
    const popover = await screen.findByRole("dialog", { name: "Nowy wpis" });
    expect(within(popover).getByText("cz 19.11 · 09:00")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("cell-2026-11-19"));
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Nowy wpis" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("a click on an entry opens the block popover, a second click closes it", async () => {
    renderMonth();
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(
      screen.getByRole("dialog", { name: "Szczegóły bloku" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("CalendarView — workouts", () => {
  // Data with the system "Sport" category (hidden or not) and two workouts in the week
  function dataWithSport(hidden: boolean | null): CalendarData {
    const d = calendarData();
    if (hidden !== null) {
      d.categories.push({
        id: "c-sport",
        name: "Sport",
        color: "#c2410c",
        hidden,
        is_system: true,
        position: 3,
        user_id: "u1",
        created_at: null,
      });
    }
    d.sport = [workout(), templatePlan()];
    return d;
  }

  it("week and month show a run and a template plan with a link to /sport", () => {
    const { unmount } = renderUi(dataWithSport(false));
    expect(screen.getByRole("link", { name: /Spokojny/ })).toHaveAttribute(
      "href",
      "/sport?miesiac=2026-11&wybrany=s:s1",
    );
    expect(screen.getByRole("link", { name: /Push/ })).toHaveAttribute(
      "data-planned",
      "true",
    );
    unmount();
    render(
      <CalendarView
        view="miesiac"
        date="2026-11-18"
        today="2026-11-17"
        nowMinutes={600}
        data={dataWithSport(false)}
      />,
    );
    expect(screen.getByRole("link", { name: /^Spokojny/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Push/ })).toBeInTheDocument();
  });

  it("the \"Treningi\" layer hides workouts at once; a hidden \"Sport\" category does not affect them", async () => {
    saveCalendarSettings.mockResolvedValue({ ok: true });
    renderUi(dataWithSport(true));
    expect(screen.getByRole("link", { name: /Spokojny/ })).toBeInTheDocument();
    await userEvent.click(layerSwitch("Treningi"));
    expect(screen.queryByRole("link", { name: /Spokojny/ })).not.toBeInTheDocument();
    expect(saveCalendarSettings).toHaveBeenCalledWith({ showSport: false });
    expect(setCategoryHidden).not.toHaveBeenCalled();
  });

  it("without a \"Sport\" category workouts are still visible", () => {
    renderUi(dataWithSport(null));
    expect(screen.getByRole("link", { name: /Spokojny/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Push/ })).toBeInTheDocument();
  });

  it("a click on a workout opens a popover with a link to Sport", async () => {
    renderUi(dataWithSport(false));
    await userEvent.click(screen.getByRole("link", { name: /^Spokojny/ }));
    const popover = await screen.findByRole("dialog", { name: "Trening Spokojny" });
    expect(within(popover).getByRole("link", { name: "Otwórz trening" })).toHaveAttribute(
      "href",
      "/sport?miesiac=2026-11&wybrany=s:s1",
    );
    expect(popover).toHaveTextContent("Zrobione");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Trening Spokojny" })).toBeNull());
  });

  it("going from a block popover to a workout keeps the new popover open", async () => {
    renderUi(dataWithSport(false));
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await screen.findByRole("dialog", { name: "Szczegóły bloku" });
    await userEvent.click(screen.getByRole("link", { name: /^Push/, hidden: true }));
    // A closing popover returns the focus on the next tick; it must not take it from the new one and close that
    await waitFor(() => {
      const popover = screen.getByRole("dialog", { name: "Trening Push" });
      expect(popover).toContainElement(document.activeElement as HTMLElement);
      expect(screen.queryByRole("dialog", { name: "Szczegóły bloku" })).toBeNull();
    });
  });

  it("Ctrl + click on a workout stays a plain link (no popover), a plain click is intercepted", () => {
    renderUi(dataWithSport(false));
    const entry = screen.getByRole("link", { name: /^Spokojny/ });
    // fireEvent returns false when somebody called preventDefault
    expect(fireEvent.click(entry, { ctrlKey: true })).toBe(true);
    expect(screen.queryByRole("dialog", { name: "Trening Spokojny" })).toBeNull();
    expect(fireEvent.click(entry)).toBe(false);
  });

  it("month: a click on a workout opens a popover with a link to Sport", async () => {
    render(
      <CalendarView view="miesiac" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={dataWithSport(false)} />,
    );
    await userEvent.click(screen.getByRole("link", { name: /^Push/ }));
    const popover = await screen.findByRole("dialog", { name: "Trening Push" });
    expect(within(popover).getByRole("link", { name: "Otwórz trening" })).toHaveAttribute(
      "href",
      "/sport?miesiac=2026-11&wybrany=t:t1:2026-11-19",
    );
  });

  describe("`?nowy=blok`", () => {
    afterEach(() => window.history.replaceState(null, "", "/"));

    function openedFromUrl(rerender?: ReturnType<typeof render>["rerender"]) {
      const view = (
        <CalendarView
          view="tydzien"
          date="2026-11-20"
          today="2026-11-17"
          nowMinutes={600}
          data={calendarData()}
          newBlock={{
            date: "2026-11-20",
            startMin: 18 * 60,
            title: "Nauka SQL",
          }}
        />
      );
      return rerender ? rerender(view) : render(view);
    }

    it("opens the dialog with the date, time and title; closing clears the address (view and date stay)", async () => {
      window.history.replaceState(
        null,
        "",
        "/kalendarz?widok=tydzien&nowy=blok&data=2026-11-20&godzina=18:00&tytul=Nauka%20SQL",
      );
      openedFromUrl();
      const dialog = await screen.findByRole("dialog", { name: "Nowy blok" });
      expect(within(dialog).getByLabelText("Tytuł")).toHaveValue("Nauka SQL");
      expect(
        within(dialog).getByRole("button", { name: "Dzień" }),
      ).toHaveTextContent("pt. 20 lis");
      expect(
        within(dialog).getByRole("button", { name: "Od" }),
      ).toHaveTextContent("18:00");
      expect(
        within(dialog).getByRole("button", { name: "Do" }),
      ).toHaveTextContent("19:00");

      await userEvent.click(
        within(dialog).getByRole("button", { name: "Anuluj" }),
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(replace).toHaveBeenCalledWith(
        "/kalendarz?widok=tydzien&data=2026-11-20",
        { scroll: false },
      );
    });

    it("the same address does not open the dialog twice (for example with new server data)", async () => {
      const { rerender } = openedFromUrl() as ReturnType<typeof render>;
      const dialog = await screen.findByRole("dialog", { name: "Nowy blok" });
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Anuluj" }),
      );
      openedFromUrl(rerender);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("a plain close of the block dialog without `?nowy=blok` does not change the address", async () => {
      renderUi();
      fireEvent.click(screen.getByTestId("column-2026-11-19"), {
        clientY: 480,
      });
      const popover = await screen.findByRole("dialog", { name: "Nowy wpis" });
      await userEvent.click(
        within(popover).getByRole("button", { name: /Blok/ }),
      );
      const dialog = await screen.findByRole("dialog", { name: "Nowy blok" });
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Anuluj" }),
      );
      expect(replace).not.toHaveBeenCalled();
    });
  });
});

describe("CalendarView: block project", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  const dataWithProject = (): CalendarData => ({
    ...calendarData(),
    projects: [{ id: "p1", title: "rhytm v3", status: "wip", color: 0 }],
    blockProjects: new Map([["b1", { id: "p1", title: "rhytm v3", status: "wip", color: 0, origin: "series" }]]),
  });

  it.each([
    ["tydzien", false],
    ["miesiac", false],
    ["tydzien", true],
  ] as const)("the popover in the %s view (agenda: %s) links to the project; a block without a project has no link", async (view, agenda) => {
    render(<CalendarView view={view} agenda={agenda} date="2026-11-18" today="2026-11-17" nowMinutes={600} data={dataWithProject()} />);
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(await screen.findByRole("link", { name: "Projekt: rhytm v3" })).toHaveAttribute("href", "/projekty/p1");
    await userEvent.click(screen.getByRole("button", { name: /Sprzątanie/ }));
    await screen.findByRole("heading", { name: "Sprzątanie" });
    expect(screen.queryByRole("link", { name: /^Projekt: / })).not.toBeInTheDocument();
  });

  it("editing from the popover opens the dialog with the block's project", async () => {
    renderUi(dataWithProject());
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Edytuj" }));
    expect(await screen.findByRole("combobox", { name: "Projekt: rhytm v3" })).toBeInTheDocument();
  });

  it("`?projekt=`: the dialog opens once with the project and category, and closing clears the address", async () => {
    window.history.replaceState(null, "", "/kalendarz?widok=tydzien&projekt=p1");
    const view = (startMin: number) => (
      <CalendarView
        view="tydzien"
        date="2026-11-17"
        today="2026-11-17"
        nowMinutes={600}
        data={dataWithProject()}
        newBlock={{
          date: "2026-11-18",
          startMin,
          title: "rhytm v3",
          categoryId: "c2",
          project: { id: "p1", title: "rhytm v3", status: "wip", color: 0, origin: "project" },
        }}
      />
    );
    const { rerender } = render(view(17 * 60));
    const dialog = await screen.findByRole("dialog", { name: "Nowy blok" });
    expect(within(dialog).getByLabelText("Tytuł")).toHaveValue("rhytm v3");
    expect(within(dialog).getByRole("radio", { name: "Dom" })).toBeChecked();
    expect(within(dialog).getByRole("combobox", { name: "Projekt: rhytm v3" })).toBeInTheDocument();
    // Server data after the full hour: the suggested time is different, but the dialog stays as it is
    await userEvent.type(within(dialog).getByLabelText("Tytuł"), " — UI");
    rerender(view(18 * 60));
    expect(screen.getByLabelText("Tytuł")).toHaveValue("rhytm v3 — UI");
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(replace).toHaveBeenCalledWith("/kalendarz?widok=tydzien", { scroll: false });
    rerender(view(18 * 60));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("CalendarView: subscription renewals", () => {
  function renewalsData(shown = true): RenewalsData {
    return {
      items: [
        {
          key: "f-ren:r1:2026-11-21",
          fieldId: "f-ren",
          pageId: "p1",
          pageTitle: "Subscriptions",
          rowId: "r1",
          date: "2026-11-21",
          next: "2026-12-21",
          title: "Netflix",
          amount: 43,
          cycle: "month",
          categoryName: "Kategoria",
          categoryLabel: "Rozrywka",
        },
      ],
      sources: [
        {
          fieldId: "f-ren",
          pageId: "p1",
          config: { cycle_field_id: "f-kw", show_in_calendar: shown },
          name: "Subscriptions",
          shown,
        },
      ],
    };
  }

  function renderWithRenewal(
    view: "tydzien" | "dzien" | "miesiac" = "tydzien",
    date = "2026-11-18",
  ) {
    return render(
      <CalendarView
        view={view}
        date={date}
        today="2026-11-17"
        nowMinutes={600}
        data={calendarData()}
        renewals={renewalsData()}
      />,
    );
  }

  it("week: an entry on Saturday, a click opens a popover with \"Następne odnowienie 21 grudnia\" and a link; Esc closes", async () => {
    renderWithRenewal();
    const entry = within(screen.getByTestId("all-day-2026-11-21")).getByRole(
      "button",
      { name: "Netflix · 43,00 zł" },
    );
    await userEvent.click(entry);
    const popover = await screen.findByRole("dialog", {
      name: "Odnowienie Netflix",
    });
    expect(popover).toHaveTextContent("Następne odnowienie21 grudnia");
    expect(popover).toHaveTextContent("sobota, 21 listopada");
    expect(
      within(popover).getByRole("link", { name: "Otwórz w Subskrypcjach" }),
    ).toHaveAttribute("href", "/strony/p1");
    expect(entry).toHaveAttribute("aria-expanded", "true");

    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Odnowienie Netflix" }),
      ).toBeNull(),
    );
  });

  it("opening a renewal closes the block popover and the other way round", async () => {
    renderWithRenewal();
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(
      await screen.findByRole("dialog", { name: "Szczegóły bloku" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Netflix · 43,00 zł" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Odnowienie Netflix" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Szczegóły bloku" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(
      await screen.findByRole("dialog", { name: "Szczegóły bloku" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Odnowienie Netflix" }),
    ).toBeNull();
  });

  it("the \"Odnowienia\" layer hides entries and is saved on the account", async () => {
    saveCalendarSettings.mockResolvedValue({ ok: true });
    renderWithRenewal();
    await userEvent.click(layerSwitch("Odnowienia"));
    expect(saveCalendarSettings).toHaveBeenCalledWith({ showRenewals: false });
    expect(screen.queryByText("Netflix · 43,00 zł")).toBeNull();
    expect(updateField).not.toHaveBeenCalled();
  });

  it("\"Ukryj odnowienia\" in the popover turns the layer off, and Undo in the toast brings it back", async () => {
    saveCalendarSettings.mockResolvedValue({ ok: true });
    renderWithRenewal();
    await userEvent.click(screen.getByRole("button", { name: "Netflix · 43,00 zł" }));
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Odnowienie Netflix" })).getByRole("button", { name: "Ukryj odnowienia" }),
    );
    expect(saveCalendarSettings).toHaveBeenCalledWith({ showRenewals: false });
    expect(screen.queryByText("Netflix · 43,00 zł")).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Odnowienie Netflix" })).toBeNull();
    expect(layerSwitch("Odnowienia")).toHaveAttribute("aria-checked", "false");
    expect(toastShow).toHaveBeenCalledWith("Ukryto warstwę „Odnowienia”", expect.anything());
    await act(async () => toastShow.mock.calls[0][1].action.onClick());
    expect(saveCalendarSettings).toHaveBeenLastCalledWith({ showRenewals: true });
    expect(screen.getByRole("button", { name: "Netflix · 43,00 zł" })).toBeInTheDocument();
    expect(layerSwitch("Odnowienia")).toHaveAttribute("aria-checked", "true");
  });

  it("an error saving a layer reverts the change and shows a message", async () => {
    saveCalendarSettings.mockResolvedValue({ ok: false, message: "x" });
    renderWithRenewal();
    await userEvent.click(layerSwitch("Odnowienia"));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Netflix · 43,00 zł" })).toBeInTheDocument();
  });

  it("month: \"Netflix · 43,00 zł\" in a day cell opens the same popover", async () => {
    renderWithRenewal("miesiac");
    const cell = screen.getByTestId("cell-2026-11-21");
    await userEvent.click(
      within(cell).getByRole("button", { name: "Netflix · 43,00 zł" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Odnowienie Netflix" }),
    ).toHaveTextContent("Kwota43,00 zł");
  });

  it("agenda: a renewal as an all-day row opens the same popover", async () => {
    render(
      <CalendarView agenda view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={calendarData()} renewals={renewalsData()} />,
    );
    const row = within(screen.getByTestId("agenda-2026-11-21")).getByRole("button", { name: /Netflix · 43,00 zł/ });
    expect(row).toHaveTextContent("cały dzień");
    await userEvent.click(row);
    expect(await screen.findByRole("dialog", { name: "Odnowienie Netflix" })).toBeInTheDocument();
  });

  it("day: an entry in the all-day row", () => {
    renderWithRenewal("dzien", "2026-11-21");
    expect(
      within(screen.getByTestId("all-day-2026-11-21")).getByRole("button", {
        name: "Netflix · 43,00 zł",
      }),
    ).toBeInTheDocument();
  });
});

describe("CalendarView: course terms", () => {
  const term = (id: string, name: string, over: Partial<TermItem> = {}): TermItem => ({
    key: `term:${id}`,
    id,
    courseId: "c1",
    courseTitle: "Sieci komputerowe",
    name,
    date: "2026-11-19",
    startMin: 17 * 60,
    done: false,
    ...over,
  });
  const TERMS = [term("t1", "Test modułu 7"), term("t2", "Egzamin próbny")];

  it("with the \"Odnowienia\" layer off a term stays at the top of the day", async () => {
    saveCalendarSettings.mockResolvedValue({ ok: true });
    render(<CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={calendarData()} terms={TERMS} />);
    await userEvent.click(layerSwitch("Odnowienia"));
    expect(within(screen.getByTestId("all-day-2026-11-19")).getByRole("button", { name: "Test modułu 7" })).toBeInTheDocument();
  });

  it("two terms on one day, switching the popover with a single click", async () => {
    render(<CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={calendarData()} terms={TERMS} />);
    const allDay = within(screen.getByTestId("all-day-2026-11-19"));
    await userEvent.click(allDay.getByRole("button", { name: "Test modułu 7" }));
    expect(await screen.findByRole("dialog", { name: "Termin kursu Test modułu 7" })).toBeInTheDocument();
    await userEvent.click(allDay.getByRole("button", { name: "Egzamin próbny" }));
    expect(await screen.findByRole("dialog", { name: "Termin kursu Egzamin próbny" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Termin kursu Test modułu 7" })).toBeNull();
  });

  it("a term closes the block popover, and a block closes the term popover", async () => {
    render(<CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={calendarData()} terms={TERMS} />);
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(await screen.findByRole("dialog", { name: "Szczegóły bloku" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Test modułu 7" }));
    expect(await screen.findByRole("dialog", { name: "Termin kursu Test modułu 7" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Szczegóły bloku" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(await screen.findByRole("dialog", { name: "Szczegóły bloku" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Termin kursu Test modułu 7" })).toBeNull();
  });

  it("month and agenda: the term is there, in the agenda with a time or as all-day", async () => {
    const { unmount } = render(
      <CalendarView view="miesiac" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={calendarData()} terms={TERMS} />,
    );
    expect(within(screen.getByTestId("cell-2026-11-19")).getByRole("button", { name: "Test modułu 7" })).toBeInTheDocument();
    unmount();
    render(
      <CalendarView
        agenda
        view="tydzien"
        date="2026-11-18"
        today="2026-11-17"
        nowMinutes={600}
        data={calendarData()}
        terms={[term("t1", "Test modułu 7"), term("t3", "Oddanie projektu", { startMin: null })]}
      />,
    );
    const agenda = within(screen.getByTestId("agenda-2026-11-19"));
    expect(agenda.getByRole("button", { name: /Test modułu 7/ })).toHaveTextContent("17:00");
    expect(agenda.getByRole("button", { name: /Oddanie projektu/ })).toHaveTextContent("cały dzień");
  });

  it("in the month a term counts towards the entry limit like a renewal", () => {
    const d = calendarData();
    d.blocks = ["a", "b", "c"].map((id, i) => ({ ...block(id, `Blok ${id}`, "c1"), start_local: `2026-11-19T0${8 + i}:00:00` }));
    render(<CalendarView view="miesiac" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={d} terms={[term("t1", "Test modułu 7")]} />);
    expect(within(screen.getByTestId("cell-2026-11-19")).getByText("+1 więcej")).toBeInTheDocument();
  });

  it("a term that is done is still visible", () => {
    render(<CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={calendarData()} terms={[term("t1", "Test modułu 7", { done: true })]} />);
    expect(screen.getByRole("button", { name: "Test modułu 7" })).toBeInTheDocument();
  });
});

describe("CalendarView: Pages dates", () => {
  const pageDate = (id: string, title: string): PageDate => ({
    key: `page:f1:${id}`, rowId: id, pageId: "p1", pageTitle: "Zakupy", fieldId: "f1", fieldName: "Termin", title, date: "2026-11-20",
  });
  const renderUi = (props: Partial<Parameters<typeof CalendarView>[0]> = {}) =>
    render(
      <CalendarView view="tydzien" date="2026-11-18" today="2026-11-17" nowMinutes={600} data={calendarData()} pageDates={[pageDate("r1", "Krzesło")]} {...props} />,
    );

  it("\"Ukryj daty ze Stron\" hides the layer and saves it on the account, and Undo restores it", async () => {
    saveCalendarSettings.mockResolvedValue({ ok: true });
    renderUi();
    await userEvent.click(within(screen.getByTestId("all-day-2026-11-20")).getByRole("button", { name: "Krzesło" }));
    const popover = within(await screen.findByRole("dialog", { name: "Data ze Stron Krzesło" }));
    expect(popover.getByRole("link", { name: "Otwórz w Stronach" })).toHaveAttribute("href", "/strony/p1?wiersz=r1");
    await userEvent.click(popover.getByRole("button", { name: "Ukryj daty ze Stron" }));
    expect(saveCalendarSettings).toHaveBeenLastCalledWith({ showPages: false });
    expect(screen.queryByRole("button", { name: "Krzesło" })).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Data ze Stron Krzesło" })).toBeNull();
    expect(layerSwitch("Strony")).toHaveAttribute("aria-checked", "false");
    expect(toastShow).toHaveBeenCalledWith("Ukryto warstwę „Strony”", expect.anything());
    await waitFor(() => expect(layerSwitch("Strony")).toHaveFocus());
    await act(async () => toastShow.mock.calls[0][1].action.onClick());
    expect(saveCalendarSettings).toHaveBeenLastCalledWith({ showPages: true });
    expect(screen.getByRole("button", { name: "Krzesło" })).toBeInTheDocument();
  });

  it("agenda: the all-day row opens the same popover", async () => {
    renderUi({ agenda: true });
    const row = within(screen.getByTestId("agenda-2026-11-20")).getByRole("button", { name: /Krzesło/ });
    expect(row).toHaveTextContent("cały dzień");
    await userEvent.click(row);
    expect(await screen.findByRole("dialog", { name: "Data ze Stron Krzesło" })).toHaveTextContent("KolumnaTermin");
  });

  it("month: dates above the daily limit go to \"+N więcej\" together with blocks", () => {
    const d = calendarData();
    d.blocks = ["a", "b", "c"].map((id, i) => ({ ...block(id, `Blok ${id}`, "c1"), start_local: `2026-11-20T0${8 + i}:00:00` }));
    renderUi({ view: "miesiac", data: d, pageDates: ["r1", "r2", "r3", "r4"].map((id) => pageDate(id, `Wiersz ${id}`)) });
    const cell = within(screen.getByTestId("cell-2026-11-20"));
    expect(cell.getAllByRole("button", { name: /^Wiersz/ })).toHaveLength(2);
    expect(cell.getByText("+3 więcej")).toBeInTheDocument();
  });
});

describe("CalendarView — status in the block popover", () => {
  // Algebra on 17 Nov 08:00–09:00, now 10:00: finished and unconfirmed = "Do potwierdzenia"
  function pendingData() {
    const d = calendarData();
    d.blocks = [{ ...block("b1", "Algebra", "c1"), start_local: "2026-11-17T08:00:00" }];
    return d;
  }
  const undoOf = (text: string) =>
    toastShow.mock.calls.find((c) => String(c[0]).includes(text))![1].action.onClick;

  beforeEach(() => {
    setBlockStatus.mockResolvedValue({ ok: true });
    moveOccurrence.mockResolvedValue({ ok: true });
    restoreOccurrence.mockResolvedValue({ ok: true });
    loadMoveBusy.mockResolvedValue({ ok: true, busy: [] });
    loadSlotBusy.mockResolvedValue({ ok: true, busy: [] });
  });

  it("\"Duplikuj\" makes a one-off copy with the block's own tasks to do again, and Undo deletes it", async () => {
    const d = pendingData();
    d.blocks[0] = { ...d.blocks[0], start_local: "2026-11-10T08:00:00", recurrence: { freq: "weekly" } } as never;
    const makeTask = (id: string, position: number, projectTask: string | null) => ({
      id, user_id: "u1", title: id, done: true, done_at: null, due_date: "2026-11-17", block_id: "b1",
      occurrence_date: "2026-11-17", position, created_at: null, project_task_id: projectTask,
    });
    d.tasks = [makeTask("Drugie", 2, null), makeTask("Pierwsze", 1, null), makeTask("Z projektu", 3, "p1")];
    createBlock.mockResolvedValue({ ok: true, id: "new" });
    changeOccurrence.mockResolvedValue({ ok: true });
    renderUi(d);
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Duplikuj" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Duplikuj „Algebra”" }));
    await userEvent.click(await dialog.findByRole("button", { name: "Duplikuj na śr. 18.11, 08:00" }));
    expect(createBlock).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Algebra", date: "2026-11-18", startMin: 480, durationMin: 60, recurrence: null, tasks: ["Pierwsze", "Drugie"] }),
    );
    await waitFor(() => expect(toastShow).toHaveBeenCalledWith("Skopiowano „Algebra” na śr. 18.11, 08:00", expect.anything()));
    expect(screen.queryByRole("dialog", { name: "Duplikuj „Algebra”" })).toBeNull();
    await act(async () => undoOf("Skopiowano")());
    expect(changeOccurrence).toHaveBeenCalledWith({ blockId: "new", date: "2026-11-18", scope: "all", delete: true, discard: true });
  });

  it("\"Przenieś\" changes the day and the time; a taken slot only warns", async () => {
    loadSlotBusy.mockResolvedValue({ ok: true, busy: [{ key: "x", title: "Fizyka", color: "#112233", day: "2026-11-19", startMin: 990, endMin: 1050 }] });
    renderUi(pendingData());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Przenieś" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Przenieś „Algebra”" }));
    expect(loadSlotBusy).toHaveBeenCalledWith("b1:2026-11-17", "2026-11-16");
    const preview = await dialog.findByRole("button", { name: /^Algebra, śr\. 18\.11/ });
    preview.focus();
    await userEvent.keyboard("{ArrowRight}");
    const time = dialog.getByRole("textbox", { name: "Godzina startu" });
    await userEvent.clear(time);
    await userEvent.type(time, "16:40");
    expect(dialog.getByRole("status")).toHaveTextContent("Masz już „Fizyka” (16:30–17:30). Możesz zapisać mimo to.");
    await userEvent.click(dialog.getByRole("button", { name: "Przenieś na czw. 19.11, 16:40" }));
    expect(moveOccurrence).toHaveBeenCalledWith(expect.objectContaining({ blockId: "b1", to: { date: "2026-11-19", startMin: 1000 }, scope: "all" }));
    await waitFor(() => expect(toastShow).toHaveBeenCalledWith("„Algebra” przeniesiony na czw. 19.11, 16:40", expect.anything()));
  });

  it("a wrong time blocks saving", async () => {
    renderUi(pendingData());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Przenieś" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Przenieś „Algebra”" }));
    await dialog.findByRole("button", { name: /^Przenieś na/ });
    const time = dialog.getByRole("textbox", { name: "Godzina startu" });
    for (const [text, message] of [["7:0", "Wpisz godzinę"], ["23:30", "północ"]]) {
      await userEvent.clear(time);
      await userEvent.type(time, text);
      expect(dialog.getByRole("status")).toHaveTextContent(message);
      expect(dialog.getByRole("button", { name: /^Przenieś( na|$)/ })).toBeDisabled();
    }
  });

  it("\"Do potwierdzenia\": \"Zrobione\" saves the status and Undo removes it", async () => {
    renderUi(pendingData());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    const popover = screen.getByRole("dialog", { name: "Szczegóły bloku" });
    expect(within(popover).getByText("Do potwierdzenia")).toBeInTheDocument();
    await userEvent.click(within(popover).getByRole("button", { name: "Zrobione" }));
    expect(setBlockStatus).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-17", status: "done", reason: null });
    expect(within(popover).queryByRole("button", { name: "Niezrobione" })).not.toBeInTheDocument();
    await waitFor(() => expect(toastShow).toHaveBeenCalledWith("„Algebra” — zrobione", expect.anything()));
    expect(refresh).toHaveBeenCalled();
    await act(async () => undoOf("zrobione")());
    expect(setBlockStatus).toHaveBeenLastCalledWith({ blockId: "b1", date: "2026-11-17", status: null, reason: null });
    expect(within(popover).getByRole("button", { name: "Niezrobione" })).toBeInTheDocument();
  });

  it("\"Niezrobione\" opens the move dialog; \"Zostaw\" saves missed with a reason", async () => {
    renderUi(pendingData());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    const dialog = await screen.findByRole("dialog", { name: "Algebra — niezrobione?" });
    expect(loadMoveBusy).toHaveBeenCalledWith("b1:2026-11-17");
    await userEvent.click(within(dialog).getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    await userEvent.click(within(dialog).getByRole("radio", { name: "Zmęczenie" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Zostaw jako niezrobiony" }));
    expect(setBlockStatus).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-17", status: "missed", reason: "tired" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Algebra — niezrobione?" })).not.toBeInTheDocument());
    expect(toastShow).toHaveBeenCalledWith("„Algebra” niezrobione · zmęczenie", expect.anything());
  });

  it("moving from the dialog calls moveOccurrence and Undo restores the time", async () => {
    renderUi(pendingData());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    const dialog = await screen.findByRole("dialog", { name: "Algebra — niezrobione?" });
    await userEvent.click(within(dialog).getByRole("button", { name: /^Przenieś na/ }));
    expect(moveOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "b1", date: "2026-11-17", scope: "all" }),
    );
    await waitFor(() => expect(toastShow).toHaveBeenCalledWith(expect.stringContaining("przeniesiony na"), expect.anything()));
    await act(async () => undoOf("przeniesiony na")());
    // A moved one-off block has a key with the new date; it returns to 17 Nov 08:00 with the old status
    const target = moveOccurrence.mock.calls[0][0].to;
    expect(restoreOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: target.date,
      to: { date: "2026-11-17", startMin: 480, durationMin: 60 },
      status: null,
    });
  });

  it("a series with some tasks done: \"Tylko niezrobione\" calls moveOccurrence with the rest scope and without Undo", async () => {
    const d = pendingData();
    d.blocks[0] = { ...d.blocks[0], start_local: "2026-11-10T08:00:00", recurrence: { freq: "weekly" } } as never;
    const makeTask = (id: string, done: boolean) => ({
      id, user_id: "u1", title: id, done, done_at: null, due_date: "2026-11-17", block_id: "b1",
      occurrence_date: "2026-11-17", position: 0, created_at: null,
      project_task_id: null,
    });
    d.tasks = [makeTask("Zrobione zadanie", true), makeTask("Otwarte zadanie", false)];
    renderUi(d);
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    const dialog = await screen.findByRole("dialog", { name: "Algebra — niezrobione?" });
    await userEvent.click(within(dialog).getByRole("button", { name: /^Przenieś na/ }));
    expect(moveOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ blockId: "b1", date: "2026-11-17", scope: "rest" }),
    );
    await waitFor(() => expect(toastShow).toHaveBeenCalledWith(expect.stringContaining("przeniesiony na"), expect.anything()));
    const options = toastShow.mock.calls.find((c) => String(c[0]).includes("przeniesiony na"))![1];
    expect(options.action).toBeUndefined();
  });

  it("suggestions avoid the busy times from the server (outside the view and in hidden categories)", async () => {
    const { unmount } = renderUi(pendingData());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    let dialog = await screen.findByRole("dialog", { name: "Algebra — niezrobione?" });
    await userEvent.click(within(dialog).getByRole("button", { name: /^Przenieś na/ }));
    const slot = moveOccurrence.mock.calls[0][0].to;
    unmount();
    // The server reports X as busy (for example a block in a hidden category or outside the visible week)
    loadMoveBusy.mockResolvedValue({ ok: true, busy: [{ day: slot.date, startMin: slot.startMin, endMin: slot.startMin + 60 }] });
    renderUi(pendingData());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    dialog = await screen.findByRole("dialog", { name: "Algebra — niezrobione?" });
    await userEvent.click(within(dialog).getByRole("button", { name: /^Przenieś na/ }));
    expect(moveOccurrence.mock.calls[1][0].to).not.toEqual(slot);
  });

  it("an error loading the busy times: a toast, the dialog does not open", async () => {
    loadMoveBusy.mockResolvedValue({ ok: false });
    renderUi(pendingData());
    await userEvent.click(screen.getByRole("button", { name: /^Algebra/ }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.queryByRole("dialog", { name: "Algebra — niezrobione?" })).not.toBeInTheDocument();
  });
});
