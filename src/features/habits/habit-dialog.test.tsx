import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  createHabit: vi.fn(),
  discardHabit: vi.fn(),
  updateHabit: vi.fn(),
  undoHabitEdit: vi.fn(),
  setHabitArchived: vi.fn(),
  undoHabitArchive: vi.fn(),
}));
const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("./actions", () => actions);
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import type { BlockSeries } from "./block-items";
import { HabitDialog } from "./habit-dialog";
import type { Habit } from "./model";

const MORNING: BlockSeries = { id: "b1", title: "Poranna rutyna", startMin: 420, durationMin: 30, color: null, weekdays: [1, 2, 3, 4, 5], until: null };
const EVENING: BlockSeries = { id: "b2", title: "Wieczór", startMin: 1260, durationMin: 60, color: null, weekdays: [1, 2, 3, 4, 5, 6, 7], until: null };

const HABIT: Habit = {
  id: "h1",
  name: "Rozciąganie",
  remindAt: null,
  showOnToday: true,
  createdAt: "",
  countsReading: false,
  icon: "moon",
  color: "grafit",
  links: [{ blockId: "b1", from: "2026-11-01", to: null }],
  schedules: [{ validFrom: "2026-11-01", type: "weekdays", weekdays: [1, 3, 5], timesPerWeek: null }],
};

function renderDialog(props: Partial<Parameters<typeof HabitDialog>[0]> = {}) {
  const onOpenChange = vi.fn();
  render(
    <HabitDialog
      open
      onOpenChange={onOpenChange}
      weekStart="mon"
      clock="24"
      today="2026-11-17"
      series={[MORNING, EVENING]}
      archived={[]}
      othersOnToday={0}
      {...props}
    />,
  );
  return { onOpenChange, u: userEvent.setup() };
}
const next = (u: ReturnType<typeof userEvent.setup>) => u.click(screen.getByRole("button", { name: "Dalej" }));
const clickUndo = () => toast.mock.lastCall?.[1].action.onClick();

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true });
});

describe("HabitDialog", () => {
  it("an empty name and no days block the next step with a message", async () => {
    const { u } = renderDialog();
    await next(u);
    expect(screen.getByRole("alert")).toHaveTextContent(/nazwę/);

    // Enter in a field goes on like the button
    await u.type(screen.getByLabelText(/^Nazwa/), "Woda{Enter}");
    await u.click(screen.getByRole("radio", { name: "Wybrane dni" }));
    for (const d of ["poniedziałek", "wtorek", "środa", "czwartek", "piątek"]) await u.click(screen.getByRole("button", { name: d }));
    await next(u);
    expect(screen.getByRole("alert")).toHaveTextContent(/dzień/);
    expect(screen.queryByRole("button", { name: "Dodaj nawyk" })).toBeNull();
  });

  it("an empty unit blocks the next step, a bad reminder time blocks saving", async () => {
    const { u } = renderDialog({ preset: { name: "Woda", icon: "water", color: "lupek" } });
    await next(u);
    await u.click(screen.getByRole("radio", { name: "Ilość" }));
    await u.clear(screen.getByLabelText("Jednostka"));
    await next(u);
    expect(screen.getByLabelText("Jednostka")).toHaveFocus();
    await u.type(screen.getByLabelText("Jednostka"), "l");
    await next(u);

    const timeField = screen.getByLabelText("Godzina przypomnienia");
    await u.clear(timeField);
    await u.type(timeField, "25:00");
    await u.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(timeField).toHaveFocus();
    expect(actions.createHabit).not.toHaveBeenCalled();
  });

  it("going back to a step keeps what was entered", async () => {
    const { u } = renderDialog({ preset: { name: "Woda", icon: "water", color: "lupek" } });
    await next(u);
    await u.click(screen.getByRole("radio", { name: "X razy w tygodniu" }));
    await next(u);
    await u.click(screen.getByRole("button", { name: "Zmień: Woda" }));
    expect(screen.getByLabelText(/^Nazwa/)).toHaveValue("Woda");
    expect(screen.getByLabelText(/^Nazwa/)).toHaveFocus();
    await next(u);
    expect(screen.getByRole("radio", { name: "X razy w tygodniu" })).toBeChecked();
  });

  it("an added habit carries the icon, color, goal and block, and the undo deletes it", async () => {
    actions.createHabit.mockResolvedValue({ ok: true, id: "new" });
    const { u, onOpenChange } = renderDialog({ preset: { name: "Woda", icon: "water", color: "lupek" } });
    await next(u);
    await u.click(screen.getByRole("radio", { name: "Ilość" }));
    await u.clear(screen.getByLabelText("Ilość"));
    await u.type(screen.getByLabelText("Ilość"), "1,5");
    await u.clear(screen.getByLabelText("Jednostka"));
    await u.type(screen.getByLabelText("Jednostka"), "l");
    await next(u);
    await u.click(screen.getByRole("radio", { name: /Zadanie w bloku/ }));
    await u.click(screen.getByRole("radio", { name: /Wieczór/ }));
    await u.clear(screen.getByLabelText("Godzina przypomnienia"));
    await u.type(screen.getByLabelText("Godzina przypomnienia"), "7:05");
    await u.click(screen.getByRole("button", { name: "Dodaj nawyk" }));

    expect(actions.createHabit).toHaveBeenCalledWith({
      name: "Woda",
      schedule: { type: "daily", weekdays: [], timesPerWeek: null },
      remindAt: "07:05",
      showOnToday: true,
      goal: { qty: 1.5, unit: "l" },
      icon: "water",
      color: "lupek",
      blockId: "b2",
      countsReading: false,
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await clickUndo();
    expect(actions.discardHabit).toHaveBeenCalledWith("new");
  });

  it("\"Licz jako czytanie\" only with a goal in minutes; changing the unit to pages turns it off", async () => {
    const { u } = renderDialog({ preset: { name: "Czytanie", icon: "book", color: "szalwia" } });
    await next(u);
    const readingSwitch = () => screen.queryByRole("switch", { name: "Licz jako czytanie" });
    expect(readingSwitch()).toBeNull();
    await u.click(screen.getByRole("radio", { name: "Ilość" }));
    expect(readingSwitch()).not.toBeChecked();
    await u.click(readingSwitch()!);
    expect(readingSwitch()).toBeChecked();
    await u.clear(screen.getByLabelText("Jednostka"));
    await u.type(screen.getByLabelText("Jednostka"), "stron");
    expect(readingSwitch()).toBeNull();
    await next(u);
    await u.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(actions.createHabit.mock.calls[0][0]).toMatchObject({ goal: { qty: 20, unit: "stron" }, countsReading: false });
  });

  it("a bad goal blocks the next step with a single message", async () => {
    const { u } = renderDialog({ preset: { name: "Czytanie", icon: "book", color: "szalwia", goal: { qty: 20, unit: "min" } } });
    await u.clear(screen.getByLabelText("Ilość"));
    await u.type(screen.getByLabelText("Ilość"), "0");
    await next(u);
    expect(screen.getByRole("alert")).toHaveTextContent("Wpisz liczbę większą od zera i jednostkę.");
    expect(screen.getByLabelText("Ilość")).toHaveFocus();
  });

  it("editing a reading habit keeps the switch", async () => {
    const { u } = renderDialog({ habit: { ...HABIT, goalQty: 20, goalUnit: "min", countsReading: true } });
    expect(screen.getByRole("switch", { name: "Licz jako czytanie" })).toBeChecked();
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(actions.updateHabit.mock.calls[0][1].countsReading).toBe(true);
  });

  it("a sixth habit does not turn the today switch on", async () => {
    const { u } = renderDialog({ othersOnToday: 5, preset: { name: "Woda", icon: "water", color: "lupek" } });
    await next(u);
    await next(u);
    const todaySwitch = screen.getByRole("switch", { name: "Pokazuj na ekranie Dziś" });
    await u.click(todaySwitch);
    expect(todaySwitch).not.toBeChecked();
    // A locked one still takes the focus and explains why
    expect(todaySwitch).toHaveFocus();
    expect(todaySwitch).toHaveAccessibleDescription(/jest już 5 z 5/);
    await u.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(actions.createHabit.mock.calls[0][0].showOnToday).toBe(false);
  });

  it("a habit already shown on today can be turned off and on again with a full list", async () => {
    const { u } = renderDialog({ habit: HABIT, othersOnToday: 6 });
    const todaySwitch = screen.getByRole("switch", { name: "Pokazuj na ekranie Dziś" });
    await u.click(todaySwitch);
    await u.click(todaySwitch);
    expect(todaySwitch).toBeChecked();
  });

  it("a name from the archive offers restoring, and the undo returns the state from before it", async () => {
    const undo = { day: "2026-11-17", schedules: [], showOnToday: true };
    actions.setHabitArchived.mockResolvedValue({ ok: true, undo, hiddenFromToday: true });
    const { u, onOpenChange } = renderDialog({ archived: [{ id: "a1", name: "Medytacja", note: "78 odhaczeń" }] });
    await u.type(screen.getByLabelText(/^Nazwa/), " medyTACJA ");
    await u.click(screen.getByRole("button", { name: "Przywróć z historią" }));

    expect(actions.setHabitArchived).toHaveBeenCalledWith("a1", false, { fitToday: true });
    expect(actions.createHabit).not.toHaveBeenCalled();
    expect(toast.mock.lastCall?.[0]).toMatch(/na Dziś/);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await clickUndo();
    expect(actions.undoHabitArchive).toHaveBeenCalledWith("a1", undo);
  });

  it("a reading preset starts at its goal, but at the name when the same habit is in the archive", () => {
    const preset = { name: "Czytanie 20 min", icon: "book" as const, color: "szalwia" as const, goal: { qty: 20, unit: "min" } };
    renderDialog({ preset });
    expect(screen.getByLabelText("Ilość")).toBeInTheDocument();
    cleanup();
    renderDialog({ preset, archived: [{ id: "a1", name: "Czytanie 20 min", note: "78 odhaczeń" }] });
    expect(screen.getByRole("button", { name: "Przywróć z historią" })).toBeInTheDocument();
  });

  it("an edit starts from the habit values, leaves an unchanged block alone and can be undone", async () => {
    const undo = { input: {} };
    actions.updateHabit.mockResolvedValue({ ok: true, undo });
    const { u } = renderDialog({ habit: HABIT });
    expect(screen.getByRole("radio", { name: /Poranna rutyna/ })).toBeChecked();
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));

    const [id, input] = actions.updateHabit.mock.calls[0];
    expect(id).toBe("h1");
    expect(input).toMatchObject({ icon: "moon", color: "grafit", remindAt: null, schedule: { type: "weekdays", weekdays: [1, 3, 5] } });
    expect(input.blockId).toBeUndefined();
    await clickUndo();
    expect(actions.undoHabitEdit).toHaveBeenCalledWith("h1", undo);
  });

  it("unlinking from a block sends blockId null", async () => {
    const { u } = renderDialog({ habit: HABIT });
    await u.click(screen.getByRole("radio", { name: /Osobno na liście/ }));
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(actions.updateHabit.mock.calls[0][1].blockId).toBeNull();
  });

  it("a link to an ended series opens as a separate habit with an explanation", () => {
    renderDialog({ habit: HABIT, series: [EVENING] });
    expect(screen.getByRole("radio", { name: /Osobno na liście/ })).toBeChecked();
    expect(screen.getByText(/już się skończył/)).toBeInTheDocument();
  });

  it("a block that does not cover all days of the habit explains the remaining days", async () => {
    const { u } = renderDialog({ habit: { ...HABIT, links: [], schedules: [{ ...HABIT.schedules[0], type: "daily", weekdays: [] }] } });
    await u.click(screen.getByRole("radio", { name: /Zadanie w bloku/ }));
    expect(screen.getByText(/W pozostałe dni/)).toBeInTheDocument();
    await u.click(screen.getByRole("radio", { name: /Wieczór/ }));
    expect(screen.queryByText(/W pozostałe dni/)).not.toBeInTheDocument();
  });

  it("without block series it leads to the calendar", () => {
    renderDialog({ habit: HABIT, series: [] });
    expect(screen.getByRole("radio", { name: /Zadanie w bloku/ })).toBeDisabled();
    expect(screen.getByRole("link", { name: /Kalendarzu/ })).toHaveAttribute("href", "/kalendarz");
  });

  it("an old 7 times a week stays until someone changes it", async () => {
    const { u } = renderDialog({
      habit: { ...HABIT, schedules: [{ validFrom: "2026-11-01", type: "times_per_week", weekdays: [], timesPerWeek: 7 }] },
    });
    expect(screen.getByRole("button", { name: "Więcej" })).toBeDisabled();
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(actions.updateHabit.mock.calls[0][1].schedule.timesPerWeek).toBe(7);
  });

  it("an archived habit: the schedule cannot be changed, but the block can", async () => {
    const { u } = renderDialog({
      habit: { ...HABIT, schedules: [...HABIT.schedules, { validFrom: "2026-11-10", type: "paused", weekdays: [], timesPerWeek: null }] },
    });
    for (const d of [...screen.getAllByRole("button", { name: /^(poniedziałek|niedziela)$/ }), screen.getByRole("radio", { name: "Codziennie" })])
      expect(d).toBeDisabled();
    expect(screen.getByText(/po przywróceniu/)).toBeInTheDocument();
    await u.click(screen.getByRole("radio", { name: /Wieczór/ }));
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(actions.updateHabit.mock.calls[0][1]).toMatchObject({ schedule: { type: "weekdays", weekdays: [1, 3, 5] }, blockId: "b2" });
  });

  it("while saving it cannot be saved again or closed, and an error stays in the dialog", async () => {
    let respond: (result: unknown) => void = () => {};
    actions.createHabit.mockReturnValue(new Promise((r) => (respond = r)));
    const { u, onOpenChange } = renderDialog({ preset: { name: "Woda", icon: "water", color: "lupek" } });
    await next(u);
    await next(u);
    await u.dblClick(screen.getByRole("button", { name: "Dodaj nawyk" }));
    await u.keyboard("{Escape}");
    expect(actions.createHabit).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
    respond({ ok: false, message: "Brak połączenia" });
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Brak połączenia"));
    expect(toast).not.toHaveBeenCalled();
  });
});
