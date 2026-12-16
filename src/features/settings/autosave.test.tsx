import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AutosaveBadge, AutosaveProvider, useAutosave, type SaveOutcome } from "./autosave";

type W = { a: number; b: number };
const save = vi.fn<(p: Partial<W>) => Promise<SaveOutcome>>();

function Karta({ saved }: { saved: W }) {
  const { value, set, error } = useAutosave(saved, save);
  return (
    <>
      <span data-testid="wartosci">{`${value.a}/${value.b}`}</span>
      <p>{error}</p>
      <button onClick={() => set({ a: value.a + 1 })}>a</button>
      <button onClick={() => set({ b: value.b + 1 })}>b</button>
    </>
  );
}
const ekran = (saved: W) => (
  <AutosaveProvider>
    <AutosaveBadge />
    <Karta saved={saved} />
  </AutosaveProvider>
);
const klik = (nazwa: string) => act(() => screen.getByRole("button", { name: nazwa }).click());
const minie = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const wartosci = () => screen.getByTestId("wartosci").textContent;

describe("autozapis", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    save.mockReset().mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.useRealTimers());

  it("kilka szybkich zmian idzie jednym zapisem, tylko ze zmienionymi polami", async () => {
    render(ekran({ a: 1, b: 1 }));
    await klik("a");
    await klik("a");
    expect(wartosci()).toBe("3/1");
    expect(save).not.toHaveBeenCalled();
    await minie(500);
    expect(save).toHaveBeenCalledExactlyOnceWith({ a: 3 });
    expect(screen.getByRole("status")).toHaveTextContent("Zapisano");
  });

  it("zmiana w trakcie zapisu czeka na swoją kolej, a błąd cofa tylko pola nieudanego zapisu", async () => {
    let odpowiedz!: (w: SaveOutcome) => void;
    save.mockImplementationOnce(() => new Promise((r) => (odpowiedz = r)));
    render(ekran({ a: 1, b: 1 }));
    await klik("a");
    await minie(500);
    await klik("b");
    await minie(500);
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => odpowiedz({ ok: false, message: "Nie wyszło." }));
    expect(save).toHaveBeenLastCalledWith({ b: 2 });
    expect(wartosci()).toBe("1/2");
    expect(screen.getByText("Nie wyszło.")).toBeInTheDocument();
  });

  it("wyjście z ekranu wysyła zmianę od razu", async () => {
    const { unmount } = render(ekran({ a: 1, b: 1 }));
    await klik("a");
    unmount();
    expect(save).toHaveBeenCalledExactlyOnceWith({ a: 2 });
  });

  it("nowe dane z serwera nie kasują zmiany, która jeszcze czeka", async () => {
    const { rerender } = render(ekran({ a: 1, b: 1 }));
    await klik("a");
    rerender(ekran({ a: 1, b: 9 }));
    expect(wartosci()).toBe("2/9");
  });

  it("wyjątek zapisu to też błąd", async () => {
    save.mockRejectedValueOnce(new Error("sieć"));
    render(ekran({ a: 1, b: 1 }));
    await klik("a");
    await minie(500);
    expect(wartosci()).toBe("1/1");
    expect(screen.getByRole("status")).toHaveTextContent("Nie zapisano");
  });
});
