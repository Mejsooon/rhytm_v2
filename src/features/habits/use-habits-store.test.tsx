import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { toastError, setHabitCheck, setHabitProgress } = vi.hoisted(() => ({
  toastError: vi.fn(),
  setHabitCheck: vi.fn(),
  setHabitProgress: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("./actions", () => ({ setHabitCheck, setHabitProgress }));

import type { HabitsPageData } from "./load-habits";
import { useHabitsStore } from "./use-habits-store";

function dane(checks: HabitsPageData["checks"] = []): HabitsPageData {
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
    todayCount: 1,
    habits: [],
    checks,
    sleepLogs: [],
  };
}

beforeEach(() => vi.clearAllMocks());

describe("useHabitsStore", () => {
  it("odhaczenie widać od razu, a sukces je zostawia", async () => {
    let zakoncz!: (v: { ok: true }) => void;
    setHabitCheck.mockReturnValue(new Promise((r) => (zakoncz = r)));
    const d = dane();
    const { result } = renderHook(() => useHabitsStore(d));

    act(() => {
      void result.current.toggle("h1", "2026-11-17");
    });
    expect(result.current.checks.get("h1")?.has("2026-11-17")).toBe(true);
    expect(setHabitCheck).toHaveBeenCalledWith("h1", "2026-11-17", true);

    await act(async () => zakoncz({ ok: true }));
    expect(result.current.checks.get("h1")?.has("2026-11-17")).toBe(true);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("odznaczenie wysyła done=false", () => {
    setHabitCheck.mockReturnValue(new Promise(() => {}));
    const d = dane([{ habitId: "h1", date: "2026-11-16" }]);
    const { result } = renderHook(() => useHabitsStore(d));
    act(() => {
      void result.current.toggle("h1", "2026-11-16");
    });
    expect(result.current.checks.get("h1")?.has("2026-11-16")).toBe(false);
    expect(setHabitCheck).toHaveBeenCalledWith("h1", "2026-11-16", false);
  });

  it("błąd akcji cofa zmianę i pokazuje toast", async () => {
    setHabitCheck.mockResolvedValue({ ok: false, message: "x" });
    const d = dane();
    const { result } = renderHook(() => useHabitsStore(d));
    await act(async () => result.current.toggle("h1", "2026-11-17"));
    expect(result.current.checks.get("h1")?.has("2026-11-17") ?? false).toBe(
      false,
    );
    expect(toastError).toHaveBeenCalledWith(
      "Nie udało się zapisać. Spróbuj ponownie.",
    );
  });

  it("nowe dane z serwera zastępują bazę", () => {
    const { result, rerender } = renderHook(({ d }) => useHabitsStore(d), {
      initialProps: { d: dane() },
    });
    expect(result.current.checks.get("h1")).toBeUndefined();
    rerender({ d: dane([{ habitId: "h1", date: "2026-11-15" }]) });
    expect(result.current.checks.get("h1")?.has("2026-11-15")).toBe(true);
  });

  it("trzy szybkie zmiany jednego dnia: idą po kolei, środkowa odpada", async () => {
    const odpowiedzi: ((w: { ok: boolean }) => void)[] = [];
    setHabitCheck.mockImplementation(() => new Promise((r) => odpowiedzi.push(r)));
    const { result } = renderHook(({ d }) => useHabitsStore(d), { initialProps: { d: dane() } });
    for (let i = 0; i < 3; i++) act(() => void result.current.toggle("h1", "2026-11-17"));
    act(() => void result.current.toggle("h1", "2026-11-16"));
    // Inny dzień nie czeka
    expect(setHabitCheck.mock.calls).toEqual([["h1", "2026-11-17", true], ["h1", "2026-11-16", true]]);
    await act(async () => odpowiedzi[0]({ ok: true }));
    expect(setHabitCheck.mock.calls.slice(2)).toEqual([["h1", "2026-11-17", true]]);
    await act(async () => odpowiedzi[2]({ ok: true }));
    expect(result.current.checks.get("h1")?.has("2026-11-17")).toBe(true);
  });

  it("nowe dane w trakcie zapisu nie gubią ostatniego wyboru, a błąd wraca do zapisanego stanu", async () => {
    const odpowiedzi: ((w: { ok: boolean }) => void)[] = [];
    setHabitCheck.mockImplementation(() => new Promise((r) => odpowiedzi.push(r)));
    const { result, rerender } = renderHook(({ d }) => useHabitsStore(d), { initialProps: { d: dane() } });
    act(() => void result.current.toggle("h1", "2026-11-17"));
    act(() => void result.current.toggle("h1", "2026-11-17"));
    await act(async () => odpowiedzi[0]({ ok: true }));
    rerender({ d: dane([{ habitId: "h1", date: "2026-11-17" }]) });
    expect(result.current.checks.get("h1")?.has("2026-11-17")).toBe(false);
    await act(async () => odpowiedzi[1]({ ok: false }));
    expect(result.current.checks.get("h1")?.has("2026-11-17")).toBe(true);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("ilość: część zostaje po zapisie, zwykłe odhaczenie ją kasuje", async () => {
    setHabitProgress.mockResolvedValue({ ok: true });
    setHabitCheck.mockResolvedValue({ ok: true });
    const d = dane();
    const { result } = renderHook(() => useHabitsStore(d));
    await act(async () => void (await result.current.save("h1", "2026-11-17", { done: false, qty: 1.5 })));
    expect(setHabitProgress).toHaveBeenCalledWith("h1", "2026-11-17", 1.5);
    expect(result.current.progress).toEqual([{ habitId: "h1", date: "2026-11-17", qty: 1.5 }]);
    await act(async () => void (await result.current.toggle("h1", "2026-11-17")));
    expect(result.current.progress).toEqual([]);
    expect(result.current.checks.get("h1")?.has("2026-11-17")).toBe(true);
  });
});
