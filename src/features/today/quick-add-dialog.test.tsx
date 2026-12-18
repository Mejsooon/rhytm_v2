import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createHabit, saveSleepLog, saveActivity, saveRun, createBlock, refresh, push, planGymSession, openGymLog } = vi.hoisted(() => ({
  createHabit: vi.fn(),
  saveSleepLog: vi.fn(),
  saveActivity: vi.fn(),
  saveRun: vi.fn(),
  createBlock: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  planGymSession: vi.fn(),
  openGymLog: vi.fn(),
}));
vi.mock("@/features/sport/activity-actions", () => ({ saveActivity }));
vi.mock("@/features/sport/actions", () => ({ saveRun, planGymSession }));
vi.mock("@/features/sport/gym-actions", () => ({ openGymLog }));
vi.mock("@/features/calendar/actions", () => ({ createBlock }));
vi.mock("@/features/habits/actions", () => ({ createHabit, saveSleepLog }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/plan/limits", () => ({ showLimit: vi.fn() }));

import { toast } from "sonner";

import { activityKinds } from "@/features/sport/activities";
import { QuickAddDialog } from "./quick-add-dialog";

// Tuesday 17.11.2026
const props = {
  today: "2026-11-17" as const,
  nowMin: 620,
  templates: [],
  kinds: activityKinds([]),
  sleepLogs: [],
  onClose: vi.fn(),
  onFullForm: vi.fn(),
};

describe("QuickAddDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveActivity.mockResolvedValue({ ok: true });
    saveRun.mockResolvedValue({ ok: true });
  });

  it("recognizes a sport from the list: type, day, times and duration", async () => {
    render(<QuickAddDialog {...props} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co chcesz dodać?" }), "pole dance sob 18:00–19:30");
    const understood = screen.getByTestId("recognized");
    expect(within(understood).getAllByText("Pole dance")).not.toHaveLength(0);
    expect(within(understood).getByText("sb 21.11")).toBeInTheDocument();
    expect(within(understood).getByText("18:00–19:30")).toBeInTheDocument();
    expect(within(understood).getByText("1 h 30 min")).toBeInTheDocument();
    expect(screen.getByText("Zapiszemy jako trening „Pole dance” w Sporcie, w jej kolorze.")).toBeInTheDocument();
  });

  it("Enter saves the sport with the existing activity action and refreshes the page", async () => {
    render(<QuickAddDialog {...props} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co chcesz dodać?" }), "tenis sob 10–12{Enter}");
    expect(saveActivity).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "Tenis", date: "2026-11-21", start: "10:00", durationS: 7200, done: false }),
    );
    expect(refresh).toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalled();
  });

  it("a run with a distance is saved as a planned run", async () => {
    render(<QuickAddDialog {...props} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co chcesz dodać?" }), "bieg 10 km jutro 18:00{Enter}");
    expect(saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-18", start: "18:00", distanceKm: 10 }));
    expect(toast.success).toHaveBeenCalledWith("Dodano: bieg · jutro, śr 18.11, 18:00", { duration: 6000 });
  });

  it("gym in the future plans a workout from a template, also across midnight", async () => {
    planGymSession.mockResolvedValue({ ok: true, id: "plan", before: null });
    render(<QuickAddDialog {...props} templates={[{ id: "t1", name: "Push" }]} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co chcesz dodać?" }), "siłownia push jutro 23:00{Enter}");
    expect(planGymSession).toHaveBeenCalledWith({
      templateId: "t1",
      date: "2026-11-18",
      start: "23:00",
      end: "00:30",
      endDate: "2026-11-19",
      showInCalendar: true,
    });
    expect(openGymLog).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("gym today opens the workout log", async () => {
    openGymLog.mockResolvedValue({ ok: true, id: "log" });
    render(<QuickAddDialog {...props} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co chcesz dodać?" }), "siłownia dziś 9:00{Enter}");
    expect(openGymLog).toHaveBeenCalledWith({ date: "2026-11-17", start: "09:00", templateId: undefined });
    expect(push).toHaveBeenCalledWith("/sport/trening/log?data=2026-11-17&godzina=09:00");
    expect(planGymSession).not.toHaveBeenCalled();
  });

  it("gym today at a later time is a plan, and without a time a log", async () => {
    planGymSession.mockResolvedValue({ ok: true, id: "plan", before: null });
    openGymLog.mockResolvedValue({ ok: true, id: "log" });
    const { unmount } = render(<QuickAddDialog {...props} />);
    const field = () => screen.getByRole("textbox", { name: "Co chcesz dodać?" });
    await userEvent.type(field(), "siłownia dziś 18:00–19:15{Enter}");
    expect(planGymSession).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-17", start: "18:00", end: "19:15", endDate: "2026-11-17" }));
    expect(openGymLog).not.toHaveBeenCalled();
    unmount();
    render(<QuickAddDialog {...props} />);
    await userEvent.type(field(), "siłownia dziś{Enter}");
    expect(openGymLog).toHaveBeenCalledWith({ date: "2026-11-17", start: undefined, templateId: undefined });
    expect(planGymSession).toHaveBeenCalledTimes(1);
  });

  it("quick sleep keeps the wake-ups", async () => {
    saveSleepLog.mockResolvedValue({ ok: true });
    const log = { date: "2026-11-17", sleptAt: "23:00", wokeAt: "06:30", feeling: 4, tags: ["Stres"], note: "x", wakeups: 2 };
    render(<QuickAddDialog {...props} sleepLogs={[log]} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co chcesz dodać?" }), "sen 23:40–7:10{Enter}");
    expect(saveSleepLog).toHaveBeenCalledWith({ ...log, sleptAt: "23:40", wokeAt: "07:10" });
  });

  it("a habit with a full list on Today is saved without it, and the toast says so", async () => {
    createHabit.mockResolvedValue({ ok: true, id: "n", hiddenFromToday: true });
    render(<QuickAddDialog {...props} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co chcesz dodać?" }), "nawyk joga{Enter}");
    expect(createHabit).toHaveBeenCalledWith(expect.objectContaining({ showOnToday: true }), { fitToday: true });
    expect(toast.success).toHaveBeenCalledWith(expect.any(String), {
      duration: 6000,
      description: "Bez ekranu Dziś: jest tam już 5 nawyków.",
    });
  });

  it("empty field: no \"Rozpoznane\", \"Dodaj\" disabled, the full form passes the type", async () => {
    render(<QuickAddDialog {...props} />);
    expect(screen.queryByText("Rozpoznane")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Otwórz pełny formularz" }));
    expect(props.onFullForm).toHaveBeenCalledWith("block");
  });

  it("a block without a name shows an error and saves nothing", async () => {
    render(<QuickAddDialog {...props} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co chcesz dodać?" }), "blok jutro 9:00{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Dopisz nazwę.");
    expect(createBlock).not.toHaveBeenCalled();
  });
});
