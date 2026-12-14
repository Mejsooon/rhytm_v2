import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { toastError, setHabitCheck } = vi.hoisted(() => ({ toastError: vi.fn(), setHabitCheck: vi.fn() }));
vi.mock("@/features/habits/actions", () => ({ setHabitCheck, setHabitProgress: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import type { TaskRow } from "@/features/tasks/model";
import type { TodayData } from "./load-today";
import { useTodayStore, type TodayChange } from "./use-today-store";

function zadanie(id: string, done: boolean): TaskRow {
  return {
    id,
    user_id: "u1",
    title: id,
    done,
    done_at: null,
    due_date: "2026-11-17",
    block_id: "b1",
    occurrence_date: "2026-11-17",
    position: 0,
    created_at: null,
    project_task_id: null,
  };
}

function dane(tasks: TaskRow[]): TodayData {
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
      displayName: null,
      avatarPath: null,
      sleepGoalMin: 480,
      kmGoalOn: false,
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
    nowMin: 600,
    weekStartDate: "2026-11-16",
    renewal: null,
    statuses: [],
    statusSince: "2026-01-01",
    blocks: [],
    occurrencesToday: [],
    categories: [],
    tasks,
    habits: [],
    checks: new Map(),
    sleepLogs: [],
    occurrences: [],
    tracked: { run: { on: true, goal: null }, gym: { on: true, goal: null } },
    sportItems: [],
  };
}

const odhacz: TodayChange = (d) => ({
  ...d,
  tasks: d.tasks.map((t) => (t.id === "t1" ? { ...t, done: true } : t)),
});

beforeEach(() => vi.clearAllMocks());

describe("useTodayStore", () => {
  it("zmiana jest widoczna od razu, a po sukcesie zostaje", async () => {
    let zakoncz: (v: { ok: true }) => void = () => {};
    // Stała tożsamość danych — nowe dane przy każdym renderze to „nowy serwer”
    const d = dane([zadanie("t1", false)]);
    const { result } = renderHook(() => useTodayStore(d));
    let obietnica: Promise<boolean> = Promise.resolve(false);
    act(() => {
      obietnica = result.current.applyOptimistic(
        odhacz,
        () => new Promise((r) => (zakoncz = r)),
      );
    });
    expect(result.current.data.tasks[0].done).toBe(true);
    await act(async () => {
      zakoncz({ ok: true });
      await obietnica;
    });
    expect(result.current.data.tasks[0].done).toBe(true);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("błąd akcji cofa zmianę i pokazuje toast", async () => {
    // Stała tożsamość danych — nowe dane przy każdym renderze to „nowy serwer”
    const d = dane([zadanie("t1", false)]);
    const { result } = renderHook(() => useTodayStore(d));
    let udane = true;
    await act(async () => {
      udane = await result.current.applyOptimistic(odhacz, async () => ({
        ok: false,
        message: "x",
      }));
    });
    expect(udane).toBe(false);
    expect(result.current.data.tasks[0].done).toBe(false);
    expect(toastError).toHaveBeenCalledWith(
      "Nie udało się zapisać. Spróbuj ponownie.",
      expect.objectContaining({ action: expect.objectContaining({ label: "Ponów" }) }),
    );
  });

  it("Ponów po nowych danych serwera nakłada zmianę dokładnie raz i jej nie gubi", async () => {
    const dodaj: TodayChange = (d) => ({ ...d, tasks: [...d.tasks, zadanie("t2", false)] });
    const akcja = vi.fn().mockResolvedValueOnce({ ok: false, message: "x" }).mockResolvedValue({ ok: true });
    const d1 = dane([zadanie("t1", false)]);
    const { result, rerender } = renderHook(({ d }) => useTodayStore(d), { initialProps: { d: d1 } });
    await act(async () => {
      await result.current.applyOptimistic(dodaj, akcja);
    });
    expect(result.current.data.tasks).toHaveLength(1);
    // Przed kliknięciem „Ponów” przychodzą nowe dane serwera (np. po router.refresh innej akcji)
    rerender({ d: dane([zadanie("t1", false)]) });
    const ponow = toastError.mock.calls.at(-1)![1].action.onClick as () => void;
    await act(async () => {
      ponow();
    });
    expect(result.current.data.tasks.map((t) => t.id)).toEqual(["t1", "t2"]);
  });

  it("wyjątek akcji też cofa zmianę", async () => {
    // Stała tożsamość danych — nowe dane przy każdym renderze to „nowy serwer”
    const d = dane([zadanie("t1", false)]);
    const { result } = renderHook(() => useTodayStore(d));
    await act(async () => {
      await result.current.applyOptimistic(odhacz, async () => {
        throw new Error("sieć");
      });
    });
    expect(result.current.data.tasks[0].done).toBe(false);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("nowe dane z serwera zastępują bazę, a trwająca zmiana zostaje nałożona", async () => {
    let zakoncz: (v: { ok: true }) => void = () => {};
    const { result, rerender } = renderHook(
      ({ d }: { d: TodayData }) => useTodayStore(d),
      { initialProps: { d: dane([zadanie("t1", false)]) } },
    );
    act(() => {
      void result.current.applyOptimistic(
        odhacz,
        () => new Promise((r) => (zakoncz = r)),
      );
    });
    rerender({ d: dane([zadanie("t1", false), zadanie("t2", false)]) });
    expect(result.current.data.tasks.map((t) => [t.id, t.done])).toEqual([
      ["t1", true],
      ["t2", false],
    ]);
    await act(async () => zakoncz({ ok: true }));
  });
});

describe("useTodayStore: nawyki", () => {
  const DZIS = "2026-11-17";
  const odhaczony = (d: TodayData) => d.checks.get("h1")?.has(DZIS) ?? false;
  const wybor = (done: boolean) => ({ done, qty: null });

  it("szybkie kliknięcia idą po kolei i zostaje ostatni wybór, także gdy dane z pierwszego już przyszły", async () => {
    const koniec: ((w: { ok: boolean }) => void)[] = [];
    setHabitCheck.mockImplementation(() => new Promise((r) => koniec.push(r)));
    const { result, rerender } = renderHook(({ d }) => useTodayStore(d), { initialProps: { d: dane([]) } });
    act(() => {
      void result.current.saveHabit("h1", DZIS, wybor(true));
      void result.current.saveHabit("h1", DZIS, wybor(false));
    });
    expect(setHabitCheck).toHaveBeenCalledTimes(1);
    await act(async () => koniec[0]({ ok: true }));
    rerender({ d: { ...dane([]), checks: new Map([["h1", new Set([DZIS])]]) } });
    expect(odhaczony(result.current.data)).toBe(false);
    await act(async () => koniec[1]({ ok: true }));
    expect(setHabitCheck).toHaveBeenLastCalledWith("h1", DZIS, false);
    expect(odhaczony(result.current.data)).toBe(false);
  });

  it("„Ponów” zapisuje nieudany wybór, ale nie przywraca go po nowszym kliknięciu", async () => {
    const d = dane([]);
    const { result } = renderHook(() => useTodayStore(d));
    setHabitCheck.mockReset().mockResolvedValueOnce({ ok: false, message: "x" }).mockResolvedValue({ ok: true });
    await act(async () => void (await result.current.saveHabit("h1", DZIS, wybor(true))));
    expect(odhaczony(result.current.data)).toBe(false);
    const ponow = toastError.mock.calls[0][1].action.onClick as () => void;
    await act(async () => ponow());
    expect(odhaczony(result.current.data)).toBe(true);
    await act(async () => void (await result.current.saveHabit("h1", DZIS, wybor(false))));
    await act(async () => ponow());
    expect(setHabitCheck).toHaveBeenCalledTimes(3);
    expect(odhaczony(result.current.data)).toBe(false);
  });
});
