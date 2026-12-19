import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AutosaveBadge, AutosaveProvider, useAutosave, type SaveOutcome } from "./autosave";

type W = { a: number; b: number };
const save = vi.fn<(p: Partial<W>) => Promise<SaveOutcome>>();

function Card({ saved }: { saved: W }) {
  const { value, set, error } = useAutosave(saved, save);
  return (
    <>
      <span data-testid="values">{`${value.a}/${value.b}`}</span>
      <p>{error}</p>
      <button onClick={() => set({ a: value.a + 1 })}>a</button>
      <button onClick={() => set({ b: value.b + 1 })}>b</button>
    </>
  );
}
const tree = (saved: W) => (
  <AutosaveProvider>
    <AutosaveBadge />
    <Card saved={saved} />
  </AutosaveProvider>
);
const click = (name: string) => act(() => screen.getByRole("button", { name }).click());
const elapse = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const values = () => screen.getByTestId("values").textContent;

describe("autosave", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    save.mockReset().mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.useRealTimers());

  it("several quick changes go in one save, only with the changed fields", async () => {
    render(tree({ a: 1, b: 1 }));
    await click("a");
    await click("a");
    expect(values()).toBe("3/1");
    expect(save).not.toHaveBeenCalled();
    await elapse(500);
    expect(save).toHaveBeenCalledExactlyOnceWith({ a: 3 });
    expect(screen.getByRole("status")).toHaveTextContent("Zapisano");
  });

  it("a change during a save waits its turn, and an error reverts only the fields of the failed save", async () => {
    let respond!: (result: SaveOutcome) => void;
    save.mockImplementationOnce(() => new Promise((r) => (respond = r)));
    render(tree({ a: 1, b: 1 }));
    await click("a");
    await elapse(500);
    await click("b");
    await elapse(500);
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => respond({ ok: false, message: "Nie wyszło." }));
    expect(save).toHaveBeenLastCalledWith({ b: 2 });
    expect(values()).toBe("1/2");
    expect(screen.getByText("Nie wyszło.")).toBeInTheDocument();
  });

  it("leaving the screen sends the change at once", async () => {
    const { unmount } = render(tree({ a: 1, b: 1 }));
    await click("a");
    unmount();
    expect(save).toHaveBeenCalledExactlyOnceWith({ a: 2 });
  });

  it("new data from the server does not erase a change that still waits", async () => {
    const { rerender } = render(tree({ a: 1, b: 1 }));
    await click("a");
    rerender(tree({ a: 1, b: 9 }));
    expect(values()).toBe("2/9");
  });

  it("server data that came during a failing save is not lost", async () => {
    let respond!: (result: SaveOutcome) => void;
    save.mockImplementationOnce(() => new Promise((r) => (respond = r)));
    const { rerender } = render(tree({ a: 1, b: 1 }));
    await click("a");
    await elapse(500);
    rerender(tree({ a: 7, b: 7 }));
    await act(async () => respond({ ok: false, message: "Nie wyszło." }));
    expect(values()).toBe("7/7");
  });

  it("a save exception is an error too", async () => {
    save.mockRejectedValueOnce(new Error("sieć"));
    render(tree({ a: 1, b: 1 }));
    await click("a");
    await elapse(500);
    expect(values()).toBe("1/1");
    expect(screen.getByRole("status")).toHaveTextContent("Nie zapisano");
  });
});
