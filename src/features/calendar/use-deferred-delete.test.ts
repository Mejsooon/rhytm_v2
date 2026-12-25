import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toast } = vi.hoisted(() => {
  const toast = Object.assign(vi.fn<(...args: unknown[]) => string | number>(() => "toast-1"), { error: vi.fn(), dismiss: vi.fn() });
  return { toast };
});
vi.mock("sonner", () => ({ toast }));

import type { Occurrence } from "./occurrences";
import { type DeleteJob, isHiddenByJob } from "./scope";
import { useDeferredDelete } from "./use-deferred-delete";

const job = (id: string, over: Partial<DeleteJob> = {}): DeleteJob => ({
  id,
  blockId: "b1",
  date: "2026-11-17",
  scope: "all",
  ...over,
});

describe("useDeferredDelete", () => {
  const commit = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    commit.mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.useRealTimers());

  function hook(onCommitted = vi.fn()) {
    return renderHook(() => useDeferredDelete({ commit, onCommitted }));
  }

  it("deletes after 5 s, and until then the block is hidden without calling the action", async () => {
    const { result } = hook();
    act(() => result.current.schedule(job("a"), "Usunięto „Fryzjer”"));
    expect(result.current.hidden).toHaveLength(1);
    expect(commit).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4999);
    });
    expect(commit).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(commit).toHaveBeenCalledWith(job("a"));
    expect(result.current.hidden).toHaveLength(1);
  });

  it("the Undo toast lasts as long as the countdown; Undo before it ends cancels the action and restores the block", async () => {
    const { result } = hook();
    act(() => result.current.schedule(job("a"), "Usunięto „Fryzjer”"));
    const [text, options] = toast.mock.calls[0] as unknown as [string, { duration: number; action: { label: string; onClick: () => void } }];
    expect(text).toBe("Usunięto „Fryzjer”");
    expect(options).toMatchObject({ duration: 5000, action: { label: "Cofnij" } });
    act(() => options.action.onClick());
    expect(result.current.hidden).toHaveLength(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(commit).not.toHaveBeenCalled();
  });

  it("two jobs have separate countdowns and separate Undo", async () => {
    const { result } = hook();
    act(() => result.current.schedule(job("a"), "A"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    act(() => result.current.schedule(job("b", { blockId: "b2" }), "B"));
    act(() => (toast.mock.calls[0] as unknown as [string, { action: { onClick: () => void } }])[1].action.onClick());
    expect(result.current.hidden.map((j) => j.id)).toEqual(["b"]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(job("b", { blockId: "b2" }));
  });

  it("an action error after 5 s restores the block and shows an error toast", async () => {
    commit.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
    const { result } = hook();
    act(() => result.current.schedule(job("a"), "A"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(result.current.hidden).toHaveLength(0);
    expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać.");
  });

  it("an exception in the action also restores the block", async () => {
    commit.mockRejectedValue(new Error("sieć"));
    const { result } = hook();
    act(() => result.current.schedule(job("a"), "A"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(result.current.hidden).toHaveLength(0);
    expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  });

  it("a success calls onCommitted (a data refresh)", async () => {
    const onCommitted = vi.fn();
    const { result } = hook(onCommitted);
    act(() => result.current.schedule(job("a"), "A"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(onCommitted).toHaveBeenCalledWith(job("a"));
  });

  it("once the delete runs (the time is up or flush) the Undo toast is closed, so that it cannot be clicked too late", async () => {
    const { result } = hook();
    act(() => result.current.schedule(job("a"), "A"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(toast.dismiss).toHaveBeenCalledWith("toast-1");
    toast.dismiss.mockClear();
    act(() => result.current.schedule(job("b"), "B"));
    await act(async () => {
      await result.current.flush();
    });
    expect(toast.dismiss).toHaveBeenCalledWith("toast-1");
  });

  it("flush runs the waiting ones at once and starts nothing twice", async () => {
    const { result } = hook();
    act(() => result.current.schedule(job("a"), "A"));
    await act(async () => {
      await result.current.flush();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("flush also waits for a delete already sent and says whether everything succeeded", async () => {
    let finish: (result: { ok: false; message: string }) => void = () => {};
    commit.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const { result } = hook();
    act(() => result.current.schedule(job("a"), "A"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    let outcome: boolean | null = null;
    void result.current.flush().then((r) => (outcome = r));
    await act(async () => {});
    expect(outcome).toBeNull();
    await act(async () => finish({ ok: false, message: "Błąd" }));
    expect(outcome).toBe(false);
    expect(await result.current.flush()).toBe(true);
  });

  it("unmounting flushes the waiting ones, and so does closing the tab (pagehide)", async () => {
    const a = hook();
    act(() => a.result.current.schedule(job("a"), "A"));
    a.unmount();
    expect(commit).toHaveBeenCalledTimes(1);
    commit.mockClear();
    const b = hook();
    act(() => b.result.current.schedule(job("b"), "B"));
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(commit).toHaveBeenCalledTimes(1);
    b.unmount();
    expect(commit).toHaveBeenCalledTimes(1);
  });
});

describe("isHiddenByJob", () => {
  const o = (key: string, blockId = "b1"): Occurrence => ({
    key,
    blockId,
    date: "2026-11-18",
    startMin: 600,
    durationMin: 60,
    title: "x",
    categoryId: null,
    note: null,
    remind: false,
    recurring: true,
    recurrence: null,
    modified: false,
  });
  it("\"this\" hides only that key (by the original date)", () => {
    const j = job("a", { scope: "this", date: "2026-11-17" });
    expect(isHiddenByJob(o("b1:2026-11-17"), j)).toBe(true);
    expect(isHiddenByJob(o("b1:2026-11-18"), j)).toBe(false);
    expect(isHiddenByJob(o("b2:2026-11-17", "b2"), j)).toBe(false);
  });
  it("\"following\" hides from the date, \"all\" the whole block", () => {
    const following = job("a", { scope: "following", date: "2026-11-17" });
    expect(isHiddenByJob(o("b1:2026-11-16"), following)).toBe(false);
    expect(isHiddenByJob(o("b1:2026-11-24"), following)).toBe(true);
    expect(isHiddenByJob(o("b1:2026-11-01"), job("a", { scope: "all" }))).toBe(true);
  });
});
