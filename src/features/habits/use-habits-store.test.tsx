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

function pageData(checks: HabitsPageData["checks"] = []): HabitsPageData {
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
  it("a check shows at once, and success keeps it", async () => {
    let finish!: (v: { ok: true }) => void;
    setHabitCheck.mockReturnValue(new Promise((r) => (finish = r)));
    const d = pageData();
    const { result } = renderHook(() => useHabitsStore(d));

    act(() => {
      void result.current.toggle("h1", "2026-11-17");
    });
    expect(result.current.checks.get("h1")?.has("2026-11-17")).toBe(true);
    expect(setHabitCheck).toHaveBeenCalledWith("h1", "2026-11-17", true);

    await act(async () => finish({ ok: true }));
    expect(result.current.checks.get("h1")?.has("2026-11-17")).toBe(true);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("unchecking sends done=false", () => {
    setHabitCheck.mockReturnValue(new Promise(() => {}));
    const d = pageData([{ habitId: "h1", date: "2026-11-16" }]);
    const { result } = renderHook(() => useHabitsStore(d));
    act(() => {
      void result.current.toggle("h1", "2026-11-16");
    });
    expect(result.current.checks.get("h1")?.has("2026-11-16")).toBe(false);
    expect(setHabitCheck).toHaveBeenCalledWith("h1", "2026-11-16", false);
  });

  it("an action error reverts the change and shows a toast", async () => {
    setHabitCheck.mockResolvedValue({ ok: false, message: "x" });
    const d = pageData();
    const { result } = renderHook(() => useHabitsStore(d));
    await act(async () => result.current.toggle("h1", "2026-11-17"));
    expect(result.current.checks.get("h1")?.has("2026-11-17") ?? false).toBe(
      false,
    );
    expect(toastError).toHaveBeenCalledWith(
      "Nie udało się zapisać. Spróbuj ponownie.",
    );
  });

  it("new server data replace the base", () => {
    const { result, rerender } = renderHook(({ d }) => useHabitsStore(d), {
      initialProps: { d: pageData() },
    });
    expect(result.current.checks.get("h1")).toBeUndefined();
    rerender({ d: pageData([{ habitId: "h1", date: "2026-11-15" }]) });
    expect(result.current.checks.get("h1")?.has("2026-11-15")).toBe(true);
  });

  it("three quick changes of one day: they go in order, the middle one drops out", async () => {
    const responses: ((result: { ok: boolean }) => void)[] = [];
    setHabitCheck.mockImplementation(() => new Promise((r) => responses.push(r)));
    const { result } = renderHook(({ d }) => useHabitsStore(d), { initialProps: { d: pageData() } });
    for (let i = 0; i < 3; i++) act(() => void result.current.toggle("h1", "2026-11-17"));
    act(() => void result.current.toggle("h1", "2026-11-16"));
    // Another day does not wait
    expect(setHabitCheck.mock.calls).toEqual([["h1", "2026-11-17", true], ["h1", "2026-11-16", true]]);
    await act(async () => responses[0]({ ok: true }));
    expect(setHabitCheck.mock.calls.slice(2)).toEqual([["h1", "2026-11-17", true]]);
    await act(async () => responses[2]({ ok: true }));
    expect(result.current.checks.get("h1")?.has("2026-11-17")).toBe(true);
  });

  it("new data during a save do not lose the last choice, and an error returns to the saved state", async () => {
    const responses: ((result: { ok: boolean }) => void)[] = [];
    setHabitCheck.mockImplementation(() => new Promise((r) => responses.push(r)));
    const { result, rerender } = renderHook(({ d }) => useHabitsStore(d), { initialProps: { d: pageData() } });
    act(() => void result.current.toggle("h1", "2026-11-17"));
    act(() => void result.current.toggle("h1", "2026-11-17"));
    await act(async () => responses[0]({ ok: true }));
    rerender({ d: pageData([{ habitId: "h1", date: "2026-11-17" }]) });
    expect(result.current.checks.get("h1")?.has("2026-11-17")).toBe(false);
    await act(async () => responses[1]({ ok: false }));
    expect(result.current.checks.get("h1")?.has("2026-11-17")).toBe(true);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("an amount: a partial one stays after saving, an ordinary check deletes it", async () => {
    setHabitProgress.mockResolvedValue({ ok: true });
    setHabitCheck.mockResolvedValue({ ok: true });
    const d = pageData();
    const { result } = renderHook(() => useHabitsStore(d));
    await act(async () => void (await result.current.save("h1", "2026-11-17", { done: false, qty: 1.5 })));
    expect(setHabitProgress).toHaveBeenCalledWith("h1", "2026-11-17", 1.5);
    expect(result.current.progress).toEqual([{ habitId: "h1", date: "2026-11-17", qty: 1.5 }]);
    await act(async () => void (await result.current.toggle("h1", "2026-11-17")));
    expect(result.current.progress).toEqual([]);
    expect(result.current.checks.get("h1")?.has("2026-11-17")).toBe(true);
  });
});
