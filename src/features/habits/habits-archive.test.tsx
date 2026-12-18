import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), push: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: { setHabitArchived: vi.fn(), undoHabitArchive: vi.fn(), discardHabit: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => actions);

import { LIMIT_EVENT } from "@/features/plan/limits";
import { HabitsArchive } from "./habits-archive";
import type { HabitsPageData } from "./load-habits";
import type { Habit } from "./model";

const makeHabit = (id: string, name: string, archivedOn?: string): Habit => ({
  id,
  name,
  remindAt: null,
  showOnToday: true,
  createdAt: "",
  countsReading: false,
  icon: "act",
  color: "szalwia",
  links: [],
  schedules: [
    { validFrom: "2025-09-01", type: "daily", weekdays: [], timesPerWeek: null },
    ...(archivedOn ? [{ validFrom: archivedOn, type: "paused" as const, weekdays: [], timesPerWeek: null }] : []),
  ],
});

function pageData(activeCount = 6, archived = [makeHabit("med", "Medytacja", "2026-11-02"), makeHabit("cw", "Ćwiczenia", "2025-10-18")]): HabitsPageData {
  return {
    today: "2026-11-17",
    nowMin: 980,
    timezone: "Europe/Warsaw",
    weekStart: "mon",
    clock: "24",
    sleepGoalMin: 480,
    habits: [...Array.from({ length: activeCount }, (_, i) => makeHabit(`a${i}`, `Aktywny ${i}`)), ...archived],
    checks: ["2026-10-30", "2026-10-31", "2026-11-01"].map((date) => ({ habitId: "med", date })),
    sleepLogs: [],
    progress: [],
    series: [],
    habitPushOn: true,
    todayCount: 5,
  };
}

const row = (name: string) => screen.queryByRole("link", { name });
const restore = (name: string) => userEvent.click(screen.getByRole("button", { name: `Przywróć „${name}”` }));
const card = (name: string) => screen.getByRole("group", { name });
const table = () => screen.getByRole("region", { name: /Archiwum/ });

// Numbers without animation, so that a new value is there at once
vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} }));

beforeEach(() => {
  vi.clearAllMocks();
  actions.setHabitArchived.mockResolvedValue({ ok: true, undo: { day: "2026-11-17" } });
  actions.undoHabitArchive.mockResolvedValue({ ok: true });
  actions.discardHabit.mockResolvedValue({ ok: true });
});

describe("habit archive", () => {
  it("search ignores case and surrounding spaces and handles Polish letters", async () => {
    render(<HabitsArchive data={pageData()} plan="free" />);
    const field = screen.getByRole("textbox", { name: "Szukaj w archiwum" });
    await userEvent.type(field, "  ćWIcz ");
    expect(row("Ćwiczenia")).toBeInTheDocument();
    expect(row("Medytacja")).toBeNull();
    await userEvent.clear(field);
    await userEvent.type(field, "joga");
    expect(screen.getByRole("status")).toHaveTextContent("„joga”");
  });

  it("restoring shows at once, the undo brings the row back; after new data the row does not stay hidden", async () => {
    const { rerender } = render(<HabitsArchive data={pageData()} plan="free" />);
    await restore("Medytacja");
    expect(actions.setHabitArchived).toHaveBeenCalledWith("med", false, { fitToday: true });
    expect(row("Medytacja")).toBeNull();
    expect(within(card("W archiwum")).getByText("1")).toBeInTheDocument();
    expect(within(card("Limit Free")).getByText("7")).toBeInTheDocument();
    expect(table()).toHaveFocus();

    await act(async () => toast.mock.calls[0][1].action.onClick());
    expect(actions.undoHabitArchive).toHaveBeenCalledWith("med", { day: "2026-11-17" });
    expect(row("Medytacja")).toBeInTheDocument();

    // Restored, refreshed and archived again on another screen
    await restore("Medytacja");
    rerender(<HabitsArchive data={pageData(6, [makeHabit("med", "Medytacja"), makeHabit("cw", "Ćwiczenia", "2025-10-18")])} plan="free" />);
    expect(within(card("Limit Free")).getByText("7")).toBeInTheDocument();
    rerender(<HabitsArchive data={pageData()} plan="free" />);
    expect(row("Medytacja")).toBeInTheDocument();
  });

  it("a failed restore brings the row back with a message", async () => {
    actions.setHabitArchived.mockResolvedValue({ ok: false, message: "Nie wyszło." });
    render(<HabitsArchive data={pageData()} plan="free" />);
    await restore("Medytacja");
    expect(toast.error).toHaveBeenCalledWith("Nie wyszło.");
    expect(row("Medytacja")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Przywróć „Medytacja”" })).toHaveFocus();
  });

  it("full today list: the toast says whether the habit was hidden or is still there", async () => {
    actions.setHabitArchived.mockResolvedValueOnce({ ok: true, hiddenFromToday: true }).mockResolvedValueOnce({ ok: true, hiddenFromToday: false });
    render(<HabitsArchive data={pageData()} plan="free" />);
    await restore("Medytacja");
    expect(toast.mock.lastCall![0]).toMatch(/Nie pokazujemy go na Dziś/);
    await restore("Ćwiczenia");
    expect(toast.mock.lastCall![0]).toMatch(/Widać go też na Dziś/);
  });

  it("two quick restores with one free place: the second one opens the limit dialog", async () => {
    const limit = vi.fn();
    window.addEventListener(LIMIT_EVENT, limit);
    actions.setHabitArchived.mockReturnValue(new Promise(() => {}));
    render(<HabitsArchive data={pageData(9)} plan="free" />);
    await restore("Medytacja");
    await restore("Ćwiczenia");
    expect(actions.setHabitArchived).toHaveBeenCalledOnce();
    expect(limit).toHaveBeenCalledOnce();
    expect(row("Ćwiczenia")).toBeInTheDocument();
    window.removeEventListener(LIMIT_EVENT, limit);
  });

  it("a full Free limit opens the limit dialog and changes nothing; Pro restores", async () => {
    const limit = vi.fn();
    window.addEventListener(LIMIT_EVENT, limit);
    const { rerender } = render(<HabitsArchive data={pageData(10)} plan="free" />);
    await restore("Medytacja");
    expect(limit).toHaveBeenCalledOnce();
    expect(actions.setHabitArchived).not.toHaveBeenCalled();
    expect(row("Medytacja")).toBeInTheDocument();

    rerender(<HabitsArchive data={pageData(10)} plan="pro" />);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(card("Aktywne nawyki")).toHaveTextContent("bez limitu w Pro");
    await restore("Medytacja");
    expect(actions.setHabitArchived).toHaveBeenCalledOnce();
    window.removeEventListener(LIMIT_EVENT, limit);
  });

  it("permanent deletion only after consent; the row disappears, no undo", async () => {
    render(<HabitsArchive data={pageData()} plan="free" />);
    await userEvent.click(screen.getByRole("button", { name: "Usuń na zawsze „Medytacja”" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("3 odhaczenia");
    const deleteButton = within(dialog).getByRole("button", { name: "Usuń na zawsze" });
    expect(deleteButton).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(deleteButton);
    expect(actions.discardHabit).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Rozumiem, historia zniknie" }));
    await userEvent.click(deleteButton);
    expect(actions.discardHabit).toHaveBeenCalledWith("med");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(row("Medytacja")).toBeNull();
    expect(toast.mock.calls[0][1]?.action).toBeUndefined();
    await vi.waitFor(() => expect(table()).toHaveFocus());
  });
});
