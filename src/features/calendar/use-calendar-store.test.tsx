import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import type { CalendarData } from "./load-calendar";
import { useCalendarStore } from "./use-calendar-store";

function calendarData(hidden = false): CalendarData {
  return {
    projects: [],
    blockProjects: new Map(),
    statuses: [],
    statusSince: "2026-11-17",
    blocks: [],
    exceptions: [],
    tasks: [],
    categories: [
      {
        id: "c1",
        name: "Studia",
        color: "#0070f3",
        hidden,
        is_system: false,
        position: 1,
        user_id: "u1",
        created_at: null,
      },
    ],
    profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", currency: "zł" },
    sport: [],
  };
}

const hideFirst = (d: CalendarData): CalendarData => ({
  ...d,
  categories: d.categories.map((c) => ({ ...c, hidden: true })),
});

beforeEach(() => vi.clearAllMocks());

describe("useCalendarStore", () => {
  it("an optimistic change is visible at once, before the action ends", async () => {
    const initial = calendarData();
    const { result } = renderHook(() => useCalendarStore(initial));
    let finish!: (v: { ok: true }) => void;
    const action = () => new Promise<{ ok: true }>((r) => (finish = r));

    let promise!: Promise<boolean>;
    act(() => {
      promise = result.current.applyOptimistic(hideFirst, action);
    });
    expect(result.current.data.categories[0].hidden).toBe(true);
    expect(result.current.pending).toBe(1);

    await act(async () => {
      finish({ ok: true });
      await promise;
    });
    expect(result.current.data.categories[0].hidden).toBe(true);
    expect(result.current.pending).toBe(0);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("after a refused action the state returns and there is a toast", async () => {
    const initial = calendarData();
    const { result } = renderHook(() => useCalendarStore(initial));
    await act(async () => {
      const ok = await result.current.applyOptimistic(hideFirst, async () => ({
        ok: false as const,
        message: "Wybierz inną kategorię.",
      }));
      expect(ok).toBe(false);
    });
    expect(result.current.data.categories[0].hidden).toBe(false);
    expect(result.current.pending).toBe(0);
    expect(toastError).toHaveBeenCalledWith("Wybierz inną kategorię.");
  });

  it("an exception thrown by the action also reverts the change", async () => {
    const initial = calendarData();
    const { result } = renderHook(() => useCalendarStore(initial));
    await act(async () => {
      await result.current.applyOptimistic(hideFirst, async () => {
        throw new Error("sieć");
      });
    });
    expect(result.current.data.categories[0].hidden).toBe(false);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("new server data keeps the pending changes until their actions end", async () => {
    const twoCategories = (hidden1: boolean): CalendarData => {
      const d = calendarData(hidden1);
      return {
        ...d,
        categories: [
          d.categories[0],
          { ...d.categories[0], id: "c2", name: "Dom", hidden: false },
        ],
      };
    };
    const hideById =
      (id: string) =>
      (d: CalendarData): CalendarData => ({
        ...d,
        categories: d.categories.map((c) =>
          c.id === id ? { ...c, hidden: true } : c,
        ),
      });
    let input = twoCategories(false);
    const { result, rerender } = renderHook(() => useCalendarStore(input));
    let finishFirst!: (v: { ok: true }) => void;
    let finishSecond!: (v: { ok: true }) => void;
    let p1!: Promise<boolean>;
    let p2!: Promise<boolean>;
    act(() => {
      p1 = result.current.applyOptimistic(
        hideById("c1"),
        () => new Promise((r) => (finishFirst = r)),
      );
      p2 = result.current.applyOptimistic(
        hideById("c2"),
        () => new Promise((r) => (finishSecond = r)),
      );
    });
    expect(result.current.pending).toBe(2);

    // The first action ends and the server sends new data (c1 already hidden)
    await act(async () => {
      finishFirst({ ok: true });
      await p1;
    });
    input = twoCategories(true);
    rerender();
    expect(result.current.data.categories[0].hidden).toBe(true);
    // The second change is still visible although the server data does not have it yet
    expect(result.current.data.categories[1].hidden).toBe(true);
    expect(result.current.pending).toBe(1);

    await act(async () => {
      finishSecond({ ok: true });
      await p2;
    });
    expect(result.current.pending).toBe(0);

    // The refresh caused by this action brings data with both changes
    input = {
      ...twoCategories(true),
      categories: twoCategories(true).categories.map((c) => ({ ...c, hidden: true })),
    };
    rerender();
    expect(result.current.data.categories[1].hidden).toBe(true);
  });

  it("a pending change survives new data and disappears after its action fails", async () => {
    let input = calendarData();
    const { result, rerender } = renderHook(() => useCalendarStore(input));
    let fail!: (v: { ok: false; message: string }) => void;
    let p!: Promise<boolean>;
    act(() => {
      p = result.current.applyOptimistic(
        hideFirst,
        () => new Promise((r) => (fail = r)),
      );
    });
    input = calendarData(false); // a new identity
    rerender();
    expect(result.current.data.categories[0].hidden).toBe(true);
    expect(result.current.pending).toBe(1);

    await act(async () => {
      fail({ ok: false, message: "x" });
      await p;
    });
    expect(result.current.data.categories[0].hidden).toBe(false);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it.each([
    [false, false],
    [true, true],
  ])("data arrived during the save, repeatable = %s: the change stays = %s", async (repeatable, stays) => {
    const { result, rerender } = renderHook(({ d }) => useCalendarStore(d), { initialProps: { d: calendarData() } });
    let finish!: (v: { ok: true }) => void;
    act(() => {
      void result.current.applyOptimistic(hideFirst, () => new Promise((r) => (finish = r)), repeatable);
    });
    // Data of an earlier save, still without this change
    rerender({ d: calendarData() });
    expect(result.current.data.categories[0].hidden).toBe(true);
    await act(async () => finish({ ok: true }));
    expect(result.current.data.categories[0].hidden).toBe(stays);
  });
});
