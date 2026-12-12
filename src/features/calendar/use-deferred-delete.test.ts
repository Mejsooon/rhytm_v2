import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toast } = vi.hoisted(() => {
  const toast = Object.assign(vi.fn<(...args: unknown[]) => string | number>(() => "toast-1"), { error: vi.fn(), dismiss: vi.fn() });
  return { toast };
});
vi.mock("sonner", () => ({ toast }));

import type { Occurrence } from "./occurrences";
import { isHiddenByJob, useDeferredDelete, type DeleteJob } from "./use-deferred-delete";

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

  it("po 5 s wykonuje usunięcie, a do tego czasu blok jest ukryty bez wołania akcji", async () => {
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

  it("toast z „Cofnij” trwa tyle co odliczanie; Cofnij przed upływem anuluje akcję i przywraca blok", async () => {
    const { result } = hook();
    act(() => result.current.schedule(job("a"), "Usunięto „Fryzjer”"));
    const [tekst, opcje] = toast.mock.calls[0] as unknown as [string, { duration: number; action: { label: string; onClick: () => void } }];
    expect(tekst).toBe("Usunięto „Fryzjer”");
    expect(opcje).toMatchObject({ duration: 5000, action: { label: "Cofnij" } });
    act(() => opcje.action.onClick());
    expect(result.current.hidden).toHaveLength(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(commit).not.toHaveBeenCalled();
  });

  it("dwa zadania mają niezależne odliczanie i osobne Cofnij", async () => {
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

  it("błąd akcji po 5 s przywraca blok i pokazuje toast błędu", async () => {
    commit.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
    const { result } = hook();
    act(() => result.current.schedule(job("a"), "A"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(result.current.hidden).toHaveLength(0);
    expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać.");
  });

  it("wyjątek akcji też przywraca blok", async () => {
    commit.mockRejectedValue(new Error("sieć"));
    const { result } = hook();
    act(() => result.current.schedule(job("a"), "A"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(result.current.hidden).toHaveLength(0);
    expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  });

  it("sukces woła onCommitted (odświeżenie danych)", async () => {
    const onCommitted = vi.fn();
    const { result } = hook(onCommitted);
    act(() => result.current.schedule(job("a"), "A"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(onCommitted).toHaveBeenCalledWith(job("a"));
  });

  it("po wykonaniu usunięcia (upływ czasu albo flush) toast z „Cofnij” jest zamykany, żeby nie dało się kliknąć za późno", async () => {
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

  it("flush wykonuje oczekujące od razu i nic nie odpala drugi raz", async () => {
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

  it("flush czeka też na usunięcie już wysłane i mówi, czy wszystko się udało", async () => {
    let zakoncz: (w: { ok: false; message: string }) => void = () => {};
    commit.mockReturnValueOnce(new Promise((r) => (zakoncz = r)));
    const { result } = hook();
    act(() => result.current.schedule(job("a"), "A"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    let wynik: boolean | null = null;
    void result.current.flush().then((w) => (wynik = w));
    await act(async () => {});
    expect(wynik).toBeNull();
    await act(async () => zakoncz({ ok: false, message: "Błąd" }));
    expect(wynik).toBe(false);
    expect(await result.current.flush()).toBe(true);
  });

  it("odmontowanie flushuje oczekujące, zamknięcie karty (pagehide) też", async () => {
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
  it("„to wystąpienie” ukrywa tylko ten klucz (po oryginalnej dacie)", () => {
    const j = job("a", { scope: "this", date: "2026-11-17" });
    expect(isHiddenByJob(o("b1:2026-11-17"), j)).toBe(true);
    expect(isHiddenByJob(o("b1:2026-11-18"), j)).toBe(false);
    expect(isHiddenByJob(o("b2:2026-11-17", "b2"), j)).toBe(false);
  });
  it("„to i następne” ukrywa od daty, „wszystkie” cały blok", () => {
    const nast = job("a", { scope: "following", date: "2026-11-17" });
    expect(isHiddenByJob(o("b1:2026-11-16"), nast)).toBe(false);
    expect(isHiddenByJob(o("b1:2026-11-24"), nast)).toBe(true);
    expect(isHiddenByJob(o("b1:2026-11-01"), job("a", { scope: "all" }))).toBe(true);
  });
});
