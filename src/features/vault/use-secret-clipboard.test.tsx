import { Activity, useEffect } from "react";
import { act, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toast, vault } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  vault: { status: "", settings: { clearClipboard: true } },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("./vault-provider", () => ({ useVault: () => ({ ...vault }) }));

import { useSecretClipboard } from "./use-secret-clipboard";

const HASLO = "jawne-haslo-A";
const haslo = async () => HASLO;

// Schowek z atrapą zapisu i fokusem okna
function schowek(focus = true) {
  const writeText = vi.fn<(t: string) => Promise<void>>(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  vi.spyOn(document, "hasFocus").mockReturnValue(focus);
  return writeText;
}
// Wynik odszyfrowania albo zapisu, który przychodzi na polecenie testu
function odroczony<T>() {
  let koniec!: (t: T) => void;
  return { obietnica: new Promise<T>((r) => (koniec = r)), koniec };
}
function zablokuj(rerender: () => void) {
  vault.status = "zablokowany";
  rerender();
}

describe("useSecretClipboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vault.status = "odblokowany";
    vault.settings = { clearClipboard: true };
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("kopiuje, mówi o czyszczeniu i czyści schowek po 30 s; jawnego tekstu nie ma w komunikacie", async () => {
    const writeText = schowek();
    vi.useFakeTimers();
    const { result } = renderHook(() => useSecretClipboard(toast));
    await act(async () => expect(await result.current(haslo, "hasło do GitHub")).toBe(true));
    expect(writeText).toHaveBeenCalledWith(HASLO);
    expect(toast).toHaveBeenCalledExactlyOnceWith("Skopiowano hasło do GitHub · schowek wyczyścimy za 30 s");
    act(() => vi.advanceTimersByTime(29_000));
    expect(writeText).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTime(1_000));
    expect(writeText).toHaveBeenLastCalledWith("");
    expect(toast).toHaveBeenLastCalledWith("Schowek wyczyszczony");
  });

  it("wyłączone czyszczenie: komunikat go nie obiecuje, a schowek zostaje także po blokadzie", async () => {
    vault.settings = { clearClipboard: false };
    const writeText = schowek();
    vi.useFakeTimers();
    const { result, rerender } = renderHook(() => useSecretClipboard(toast));
    await act(async () => void (await result.current(haslo, "login")));
    expect(toast).toHaveBeenCalledExactlyOnceWith("Skopiowano login");
    act(() => vi.advanceTimersByTime(60_000));
    zablokuj(rerender);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(HASLO);
  });

  it("blokada w trakcie odszyfrowania: nic nie trafia do schowka", async () => {
    const writeText = schowek();
    const { obietnica, koniec } = odroczony<string | null>();
    const { result, rerender } = renderHook(() => useSecretClipboard(toast));
    const wynik = result.current(() => obietnica, "hasło");
    zablokuj(rerender);
    await act(async () => koniec(HASLO));
    expect(await wynik).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([true, false])("blokada w trakcie zapisu do schowka czyści go od razu, bez komunikatu (czyszczenie: %s)", async (clearClipboard) => {
    vault.settings = { clearClipboard };
    const writeText = schowek();
    const { obietnica, koniec } = odroczony<void>();
    writeText.mockReturnValueOnce(obietnica);
    const { result, rerender } = renderHook(() => useSecretClipboard(toast));
    let wynik!: Promise<boolean>;
    await act(async () => void (wynik = result.current(haslo, "hasło")));
    expect(writeText).toHaveBeenCalledWith(HASLO);
    zablokuj(rerender);
    await act(async () => koniec());
    expect(await wynik).toBe(false);
    expect(writeText).toHaveBeenLastCalledWith("");
    expect(toast).not.toHaveBeenCalled();
  });

  it("blokada i odmontowanie przed upływem 30 s czyszczą schowek od razu", async () => {
    const writeText = schowek();
    const { result, rerender } = renderHook(() => useSecretClipboard(toast));
    await act(async () => void (await result.current(haslo, "hasło")));
    zablokuj(rerender);
    expect(writeText.mock.calls).toEqual([[HASLO], [""]]);

    vault.status = "odblokowany";
    const drugi = renderHook(() => useSecretClipboard(toast));
    await act(async () => void (await drugi.result.current(haslo, "hasło")));
    drugi.unmount();
    expect(writeText.mock.calls).toEqual([[HASLO], [""], [HASLO], [""]]);
  });

  // Next chowa opuszczoną trasę w <Activity>: ten sam hook znika i wraca
  it("wyjście z ekranu i powrót: schowek czyści się, kopiowanie w toku przepada, a następne działa", async () => {
    const writeText = schowek();
    let mode: "visible" | "hidden" = "visible";
    const wynik = { kopiuj: (() => {}) as unknown as ReturnType<typeof useSecretClipboard> };
    const Ekran = () => {
      const kopiuj = useSecretClipboard(toast);
      useEffect(() => {
        wynik.kopiuj = kopiuj;
      });
      return null;
    };
    const drzewo = () => (
      <Activity mode={mode}>
        <Ekran />
      </Activity>
    );
    const { rerender } = render(drzewo());
    const przelacz = (m: typeof mode) => {
      mode = m;
      rerender(drzewo());
    };
    await act(async () => void (await wynik.kopiuj(haslo, "hasło")));
    const { obietnica, koniec } = odroczony<string | null>();
    const wToku = wynik.kopiuj(() => obietnica, "hasło");
    przelacz("hidden");
    expect(writeText.mock.calls).toEqual([[HASLO], [""]]);
    przelacz("visible");
    await act(async () => koniec(HASLO));
    expect(await wToku).toBe(false);
    expect(writeText).toHaveBeenCalledTimes(2);
    await act(async () => expect(await wynik.kopiuj(haslo, "hasło")).toBe(true));
    expect(writeText).toHaveBeenLastCalledWith(HASLO);
  });

  it("bez fokusu okna czyszczenie czeka na powrót do karty", async () => {
    const writeText = schowek(false);
    vi.useFakeTimers();
    const { result } = renderHook(() => useSecretClipboard(toast));
    await act(async () => void (await result.current(haslo, "hasło")));
    act(() => vi.advanceTimersByTime(30_000));
    expect(writeText).toHaveBeenCalledTimes(1);
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(writeText).toHaveBeenLastCalledWith("");
  });

  it("wolniejsze wcześniejsze kopiowanie nie nadpisuje nowszego", async () => {
    const writeText = schowek();
    const { obietnica, koniec } = odroczony<string | null>();
    const { result } = renderHook(() => useSecretClipboard(toast));
    const pierwsze = result.current(() => obietnica, "hasło do A");
    await act(async () => void (await result.current(async () => "hasło-B", "hasło do B")));
    await act(async () => koniec(HASLO));
    expect(await pierwsze).toBe(false);
    expect(writeText).toHaveBeenCalledExactlyOnceWith("hasło-B");
  });

  it("błąd odszyfrowania albo schowka: komunikat bez treści błędu", async () => {
    const writeText = schowek();
    const { result } = renderHook(() => useSecretClipboard(toast));
    await act(async () => expect(await result.current(() => Promise.reject(new Error(HASLO)), "hasło")).toBe(false));
    expect(writeText).not.toHaveBeenCalled();
    writeText.mockRejectedValueOnce(new Error(HASLO));
    await act(async () => expect(await result.current(haslo, "hasło")).toBe(false));
    expect(toast.error.mock.calls).toEqual([["Nie udało się skopiować."], ["Nie udało się skopiować."]]);
    expect(toast).not.toHaveBeenCalled();
  });
});
