import * as React from "react";
import { act, fireEvent, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { getVault, createVault, rewrapVaultAction, resetVault } = vi.hoisted(() => ({
  getVault: vi.fn(),
  createVault: vi.fn(),
  rewrapVaultAction: vi.fn(),
  resetVault: vi.fn(),
}));

vi.mock("./get-vault", () => ({ getVault }));
vi.mock("./actions", () => ({ createVault, rewrapVault: rewrapVaultAction, resetVault }));

// unwrapDataKey owinięty w vi.fn, żeby w wybranych testach ręcznie odroczyć odwijanie klucza
vi.mock("./crypto", async (importOriginal) => {
  const oryginal = await importOriginal<typeof import("./crypto")>();
  return { ...oryginal, unwrapDataKey: vi.fn(oryginal.unwrapDataKey) };
});

import { createVaultMaterial, unwrapDataKey, type VaultMaterial } from "./crypto";
import { LOCK_MS, readAttempts } from "./attempts";
import { useVault, VaultProvider } from "./vault-provider";

const HASLO = "poprawne-haslo-glowne";
const PIEC_MIN = 5 * 60 * 1000;
const prawdziweOdwijanie = vi.mocked(unwrapDataKey).getMockImplementation()!;
let material: VaultMaterial;
let material2: VaultMaterial;
let kluczTestowy: CryptoKey;
const HASLO2 = "inne-haslo-glowne-2";

function wrapper({ children }: { children: React.ReactNode }) {
  return <VaultProvider>{children}</VaultProvider>;
}

// Renderuje provider i czeka, aż skończy się wstępne getVault
async function zamontuj() {
  const widok = renderHook(() => useVault(), { wrapper });
  await act(async () => {});
  await act(async () => {});
  return widok;
}

beforeAll(async () => {
  // Prawdziwa kryptografia (PBKDF2 600 000 iteracji): materiał liczymy raz
  const pierwszy = await createVaultMaterial(HASLO);
  material = pierwszy.material;
  kluczTestowy = pierwszy.key;
  material2 = (await createVaultMaterial(HASLO2)).material;
}, 30000);

beforeEach(() => {
  getVault.mockResolvedValue({
    ok: true,
    userId: "u1",
    vault: { ...material, generation: 3, created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z" },
  });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  getVault.mockReset();
  createVault.mockReset();
  rewrapVaultAction.mockReset();
  resetVault.mockReset();
  localStorage.clear();
  vi.mocked(unwrapDataKey).mockReset().mockImplementation(prawdziweOdwijanie);
});

// Odpowiedź serwera po zmianie hasła na innym urządzeniu (nowszy materiał, hasło HASLO2)
const nowszySejf = () => ({
  ok: true,
  userId: "u1",
  vault: { ...material2, generation: 3, created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-05T10:00:00Z" },
});
const BLAD = { ok: false, message: "Nie udało się połączyć z sejfem. Spróbuj ponownie." };

describe("VaultProvider", () => {
  it("po unlock status odblokowany, po 5 min bez aktywności zablokowany", async () => {
    const widok = await zamontuj();
    expect(widok.result.current.status).toBe("zablokowany");
    expect(widok.result.current.generation).toBe(3);

    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.unlock(HASLO);
    });
    expect(wynik).toEqual({ ok: true });
    expect(widok.result.current.status).toBe("odblokowany");

    await act(async () => {
      vi.advanceTimersByTime(PIEC_MIN - 2000);
    });
    expect(widok.result.current.status).toBe("odblokowany");
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(widok.result.current.status).toBe("zablokowany");
    expect(widok.result.current.idleLock.current).toBe(true);
    // Kolejna blokada, już z przycisku
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    act(() => widok.result.current.lock());
    expect(widok.result.current.idleLock.current).toBe(false);
  });

  it("aktywność (zdarzenie zaufane) resetuje licznik", async () => {
    // jsdom nie tworzy zdarzeń z isTrusted = true, więc wywołujemy nasłuch bezpośrednio
    const nasluchy: { typ: string; fn: EventListener }[] = [];
    const dodaj = window.addEventListener.bind(window);
    vi.spyOn(window, "addEventListener").mockImplementation((typ, fn, opcje) => {
      if (typeof fn === "function") nasluchy.push({ typ, fn });
      dodaj(typ, fn, opcje);
    });
    const widok = await zamontuj();
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    await act(async () => {
      vi.advanceTimersByTime(4 * 60 * 1000);
    });
    act(() => {
      for (const n of nasluchy.filter((x) => x.typ === "pointerdown")) n.fn({ isTrusted: true } as Event);
    });
    await act(async () => {
      vi.advanceTimersByTime(4 * 60 * 1000);
    });
    expect(widok.result.current.status).toBe("odblokowany");
    await act(async () => {
      vi.advanceTimersByTime(61 * 1000);
    });
    expect(widok.result.current.status).toBe("zablokowany");
  });

  it("zdarzenie syntetyczne (isTrusted = false) nie resetuje licznika", async () => {
    const widok = await zamontuj();
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    await act(async () => {
      vi.advanceTimersByTime(4 * 60 * 1000);
    });
    act(() => {
      // dispatchEvent ze skryptu daje isTrusted = false
      for (const typ of ["pointerdown", "keydown", "wheel", "touchstart", "scroll"]) window.dispatchEvent(new Event(typ));
    });
    await act(async () => {
      vi.advanceTimersByTime(61 * 1000);
    });
    expect(widok.result.current.status).toBe("zablokowany");
  });

  it("ukryta karta: po powrocie po 6 min od razu zablokowany", async () => {
    const widok = await zamontuj();
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    // Skok zegara bez odpalania timerów (uśpiona karta), potem powrót na kartę
    vi.setSystemTime(Date.now() + 6 * 60 * 1000);
    expect(widok.result.current.status).toBe("odblokowany");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(widok.result.current.status).toBe("zablokowany");
  });

  it("lock czyści klucz (encrypt rzuca)", async () => {
    const widok = await zamontuj();
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    const szyfrogram = await widok.result.current.encrypt("tajne");
    expect(szyfrogram.g).toBe(3);
    expect(await widok.result.current.decrypt(szyfrogram)).toBe("tajne");

    act(() => {
      widok.result.current.lock();
    });
    expect(widok.result.current.status).toBe("zablokowany");
    await expect(widok.result.current.encrypt("tajne")).rejects.toThrow("Nie zapisano. Sejf musi być odblokowany.");
    expect(await widok.result.current.decrypt(szyfrogram)).toBeNull();
  });

  it("złe hasło → Nieprawidłowe hasło główne.", async () => {
    const widok = await zamontuj();
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.unlock("zle-haslo");
    });
    expect(wynik).toEqual({ ok: false, reason: "wrong", message: "Nieprawidłowe hasło główne. Zostały 4 próby." });
    expect(widok.result.current.status).toBe("zablokowany");
  });

  it("brak WebCrypto → nieobslugiwany", async () => {
    vi.stubGlobal("crypto", undefined);
    const widok = await zamontuj();
    expect(widok.result.current.status).toBe("nieobslugiwany");
    expect(getVault).not.toHaveBeenCalled();
  });

  it("brak sejfu → status brak", async () => {
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    const widok = await zamontuj();
    expect(widok.result.current.status).toBe("brak");
    expect(widok.result.current.generation).toBeNull();
  });

  it("onStaleGeneration blokuje i odświeża sejf", async () => {
    const widok = await zamontuj();
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    getVault.mockResolvedValue({
      ok: true,
      userId: "u1",
      vault: { ...material, generation: 4, created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-02T10:00:00Z" },
    });
    await act(async () => {
      widok.result.current.onStaleGeneration();
    });
    await act(async () => {});
    expect(widok.result.current.status).toBe("zablokowany");
    expect(widok.result.current.generation).toBe(4);
    await expect(widok.result.current.encrypt("x")).rejects.toThrow();
  });

  it("reset czyści klucz i wraca do brak", async () => {
    resetVault.mockResolvedValue({ ok: true, cleared: 2 });
    const widok = await zamontuj();
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.reset();
    });
    expect(wynik).toEqual({ ok: true, cleared: 2 });
    expect(widok.result.current.status).toBe("brak");
    await expect(widok.result.current.encrypt("x")).rejects.toThrow();
  });

  it("changePassword przekazuje updated_at i zapamiętuje nowy", async () => {
    rewrapVaultAction.mockResolvedValue({ ok: true, updated_at: "2026-11-03T10:00:00Z" });
    const widok = await zamontuj();
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.changePassword(HASLO, "nowe-haslo-glowne");
    });
    expect(wynik).toEqual({ ok: true });
    expect(rewrapVaultAction).toHaveBeenCalledTimes(1);
    expect(rewrapVaultAction.mock.calls[0][1]).toBe("2026-11-01T10:00:00Z");

    rewrapVaultAction.mockResolvedValue({ ok: true, updated_at: "2026-11-04T10:00:00Z" });
    await act(async () => {
      await widok.result.current.changePassword("nowe-haslo-glowne", "jeszcze-inne-haslo");
    });
    expect(rewrapVaultAction.mock.calls[1][1]).toBe("2026-11-03T10:00:00Z");
  });

  it("changePassword ze złym starym hasłem → Nieprawidłowe hasło główne.", async () => {
    const widok = await zamontuj();
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.changePassword("zle", "nowe-haslo-glowne");
    });
    expect(wynik).toEqual({ ok: false, reason: "wrong", message: "Nieprawidłowe hasło główne. Zostały 4 próby." });
    expect(rewrapVaultAction).not.toHaveBeenCalled();
  });

  it("nic nie trafia do localStorage/sessionStorage", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const widok = await zamontuj();
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    await widok.result.current.encrypt("tajne");
    act(() => {
      widok.result.current.lock();
    });
    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it("zmiana hasła w innej karcie: stare hasło + nowszy updated_at → sukces", async () => {
    const widok = await zamontuj();
    getVault.mockResolvedValue({
      ok: true,
      userId: "u1",
      vault: { ...material2, generation: 3, created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-05T10:00:00Z" },
    });
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.unlock(HASLO2);
    });
    expect(wynik).toEqual({ ok: true });
    expect(widok.result.current.status).toBe("odblokowany");
  });

  it("złe hasło i ten sam updated_at → Nieprawidłowe hasło główne. (bez ponawiania)", async () => {
    const widok = await zamontuj();
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.unlock(HASLO2);
    });
    expect(wynik).toEqual({ ok: false, reason: "wrong", message: "Nieprawidłowe hasło główne. Zostały 4 próby." });
  });

  it("changePassword: nowszy updated_at z innym materiałem → sukces z nowym oczekiwanym updated_at", async () => {
    rewrapVaultAction.mockResolvedValue({ ok: true, updated_at: "2026-11-06T10:00:00Z" });
    const widok = await zamontuj();
    getVault.mockResolvedValue({
      ok: true,
      userId: "u1",
      vault: { ...material2, generation: 3, created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-05T10:00:00Z" },
    });
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.changePassword(HASLO2, "nowe-haslo-glowne");
    });
    expect(wynik).toEqual({ ok: true });
    expect(rewrapVaultAction.mock.calls[0][1]).toBe("2026-11-05T10:00:00Z");
  });

  it("za słabe hasło: setup i changePassword nie wołają serwera", async () => {
    const widok = await zamontuj();
    let a: unknown;
    let b: unknown;
    await act(async () => {
      a = await widok.result.current.setup("krotkie");
      b = await widok.result.current.changePassword(HASLO, "krotkie");
    });
    // „Średnie” (12 znaków, 2 rodzaje) też jest poniżej progu „Mocne”
    let c: unknown;
    await act(async () => {
      c = await widok.result.current.setup("abcdefghijk1");
    });
    expect(c).toEqual({ ok: false, message: "Hasło główne jest za słabe. Wymagane co najmniej „Mocne”." });
    const komunikat = "Hasło główne jest za słabe. Wymagane co najmniej „Mocne”.";
    expect(a).toEqual({ ok: false, message: komunikat });
    expect(b).toEqual({ ok: false, message: komunikat });
    expect(createVault).not.toHaveBeenCalled();
    expect(rewrapVaultAction).not.toHaveBeenCalled();
  });

  it("lock() w trakcie unlock: klucz się nie odradza", async () => {
    const widok = await zamontuj();
    let rozwiaz!: (k: CryptoKey) => void;
    vi.mocked(unwrapDataKey).mockImplementationOnce(() => new Promise((r) => (rozwiaz = r)));
    let obietnica!: Promise<unknown>;
    await act(async () => {
      obietnica = widok.result.current.unlock(HASLO);
    });
    act(() => {
      widok.result.current.lock();
    });
    let wynik: unknown;
    await act(async () => {
      rozwiaz(kluczTestowy);
      wynik = await obietnica;
    });
    expect(wynik).toEqual({ ok: false, message: "Sejf został zablokowany. Spróbuj ponownie." });
    expect(widok.result.current.status).toBe("zablokowany");
    await expect(widok.result.current.encrypt("x")).rejects.toThrow();
  });

  it("reset() w trakcie unlock: klucz się nie odradza", async () => {
    resetVault.mockResolvedValue({ ok: true, cleared: 0 });
    const widok = await zamontuj();
    let rozwiaz!: (k: CryptoKey) => void;
    vi.mocked(unwrapDataKey).mockImplementationOnce(() => new Promise((r) => (rozwiaz = r)));
    let obietnica!: Promise<unknown>;
    await act(async () => {
      obietnica = widok.result.current.unlock(HASLO);
    });
    await act(async () => {
      await widok.result.current.reset();
    });
    let wynik: unknown;
    await act(async () => {
      rozwiaz(kluczTestowy);
      wynik = await obietnica;
    });
    expect(wynik).toMatchObject({ ok: false });
    expect(widok.result.current.status).toBe("brak");
    await expect(widok.result.current.encrypt("x")).rejects.toThrow();
  });

  it("odmontowanie w trakcie unlock: klucz nie zostaje ustawiony", async () => {
    const widok = await zamontuj();
    const encrypt = widok.result.current.encrypt;
    let rozwiaz!: (k: CryptoKey) => void;
    vi.mocked(unwrapDataKey).mockImplementationOnce(() => new Promise((r) => (rozwiaz = r)));
    let obietnica!: Promise<unknown>;
    await act(async () => {
      obietnica = widok.result.current.unlock(HASLO);
    });
    widok.unmount();
    let wynik: unknown;
    await act(async () => {
      rozwiaz(kluczTestowy);
      wynik = await obietnica;
    });
    expect(wynik).toMatchObject({ ok: false });
    await expect(encrypt("x")).rejects.toThrow();
  });

  it("lock() w trakcie setup: klucz się nie odradza", async () => {
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    const widok = await zamontuj();
    let rozwiaz!: (r: unknown) => void;
    createVault.mockImplementationOnce(() => new Promise((r) => (rozwiaz = r)));
    let obietnica!: Promise<unknown>;
    await act(async () => {
      obietnica = widok.result.current.setup("bardzo-dobre-haslo-123");
      // createVaultMaterial liczy PBKDF2; czekamy, aż setup dojdzie do createVault
      while (!rozwiaz) await new Promise((r) => setImmediate(r));
    });
    act(() => {
      widok.result.current.lock();
    });
    let wynik: unknown;
    await act(async () => {
      rozwiaz({ ok: true, generation: 1 });
      wynik = await obietnica;
    });
    expect(wynik).toMatchObject({ ok: false });
    await expect(widok.result.current.encrypt("x")).rejects.toThrow();
  });

  it("zmiana generacji na serwerze przy odblokowanej karcie → zablokowany", async () => {
    const widok = await zamontuj();
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    getVault.mockResolvedValue({
      ok: true,
      userId: "u1",
      vault: { ...material, generation: 4, created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-02T10:00:00Z" },
    });
    // Złe stare hasło wymusza doczytanie sejfu (odswiez) przy odblokowanym kluczu
    await act(async () => {
      await widok.result.current.changePassword("zle-haslo-glowne", "nowe-haslo-glowne");
    });
    expect(widok.result.current.status).toBe("zablokowany");
    expect(widok.result.current.generation).toBe(4);
    await expect(widok.result.current.encrypt("x")).rejects.toThrow();
  });

  it.each([
    ["serwer odmawia, bo sejf jest", () => createVault.mockResolvedValue({ ok: false, message: "Sejf już istnieje." })],
    ["zginęła odpowiedź", () => createVault.mockRejectedValue(new Error("siec"))],
  ])("setup: %s → zablokowany, do odblokowania", async (_, ustaw) => {
    const zSejfem = await getVault();
    getVault.mockResolvedValueOnce({ ok: true, userId: "u1", vault: null });
    const widok = await zamontuj();
    expect(widok.result.current.status).toBe("brak");
    ustaw();
    getVault.mockResolvedValue(zSejfem);
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.setup("bardzo-dobre-haslo-123");
    });
    expect(wynik).toEqual({ ok: false, reason: "exists", message: "Sejf już istnieje. Odblokuj go hasłem głównym." });
    expect(widok.result.current.status).toBe("zablokowany");
  });

  it("setup: błąd zapisu bez sejfu na serwerze zostawia tworzenie", async () => {
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    createVault.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
    const widok = await zamontuj();
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.setup("bardzo-dobre-haslo-123");
    });
    expect(wynik).toEqual({ ok: false, message: "Nie udało się zapisać." });
    expect(widok.result.current.status).toBe("brak");
  });

  it("pierwszy getVault rzuca: status ladowanie, unlock ponawia pobranie", async () => {
    getVault.mockRejectedValueOnce(new Error("siec"));
    const widok = await zamontuj();
    expect(widok.result.current.status).toBe("ladowanie");
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.unlock(HASLO);
    });
    expect(wynik).toEqual({ ok: true });
    expect(widok.result.current.status).toBe("odblokowany");
  });

  it("wyjątek akcji serwerowej → komunikat zamiast rzucenia", async () => {
    resetVault.mockRejectedValue(new Error("siec"));
    const widok = await zamontuj();
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.reset();
    });
    expect(wynik).toEqual({ ok: false, message: "Nie udało się połączyć z sejfem. Spróbuj ponownie." });
  });

  it("odmontowanie: wcześniej pobrane encrypt rzuca", async () => {
    const widok = await zamontuj();
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    const encrypt = widok.result.current.encrypt;
    widok.unmount();
    await expect(encrypt("x")).rejects.toThrow();
  });
});

describe("licznik prób hasła głównego", () => {
  // Złe hasła bez liczenia PBKDF2: odwinięcie klucza zwraca null
  async function pomyl(widok: Awaited<ReturnType<typeof zamontuj>>, ile: number) {
    let wynik: unknown;
    for (let i = 0; i < ile; i++) {
      vi.mocked(unwrapDataKey).mockResolvedValueOnce(null);
      await act(async () => {
        wynik = await widok.result.current.unlock("zle-haslo");
      });
    }
    return wynik;
  }

  it("odmiana liczby prób, piąty błąd blokuje; blokada odmawia wszędzie bez PBKDF2 i bez żądania, po 5 min mija", async () => {
    const widok = await zamontuj();
    expect(widok.result.current.userId).toBe("u1");
    expect(widok.result.current.attempts).toEqual({ left: 5, until: null });
    await pomyl(widok, 1);
    expect(widok.result.current.attempts).toEqual({ left: 4, until: null });
    expect(await pomyl(widok, 3)).toMatchObject({ message: "Nieprawidłowe hasło główne. Została 1 próba." });
    expect(await pomyl(widok, 1)).toEqual({
      ok: false,
      reason: "wrong",
      message: "Nieprawidłowe hasło główne. Sejf zablokowany na 5 min.",
    });
    expect(widok.result.current.attempts).toEqual({ left: 0, until: Date.now() + LOCK_MS });

    const pbkdf2 = vi.spyOn(crypto.subtle, "deriveKey");
    vi.mocked(unwrapDataKey).mockClear();
    getVault.mockClear();
    vi.setSystemTime(Date.now() + 55_000);
    const odmowa = { ok: false, reason: "blocked", message: "Za dużo błędnych prób. Spróbuj za 4:05." };
    await act(async () => {
      expect(await widok.result.current.unlock(HASLO)).toEqual(odmowa);
      expect(await widok.result.current.changePassword(HASLO, "nowe-haslo-glowne")).toEqual(odmowa);
    });
    expect(pbkdf2).not.toHaveBeenCalled();
    expect(unwrapDataKey).not.toHaveBeenCalled();
    expect(getVault).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(LOCK_MS);
    });
    expect(widok.result.current.attempts).toEqual({ left: 5, until: null });
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.unlock(HASLO);
    });
    expect(wynik).toEqual({ ok: true });
  });

  it("dobre hasło i reset zerują licznik", async () => {
    resetVault.mockResolvedValue({ ok: true, cleared: 0 });
    const widok = await zamontuj();
    await pomyl(widok, 2);
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    expect(widok.result.current.attempts.left).toBe(5);
    expect(readAttempts("u1").left).toBe(5);
    act(() => widok.result.current.lock());
    await pomyl(widok, 5);
    await act(async () => {
      await widok.result.current.reset();
    });
    expect(widok.result.current.attempts).toEqual({ left: 5, until: null });
    expect(readAttempts("u1").left).toBe(5);
  });

  it.each([
    ["wyjątek sieci", () => getVault.mockRejectedValue(new Error("siec"))],
    ["błąd serwera", () => getVault.mockResolvedValue({ ok: false, message: "x" })],
    ["brak sejfu na serwerze", () => getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null })],
  ])("ponowny odczyt: %s → błąd sejfu, a nie złe hasło; licznik bez zmian", async (_nazwa, awaria) => {
    const widok = await zamontuj();
    awaria();
    expect(await pomyl(widok, 1)).toEqual(BLAD);
    expect(readAttempts("u1").left).toBe(5);
  });

  it("uszkodzony materiał z serwera: błąd sejfu bez PBKDF2 i bez zabranej próby; po naprawie odblokowuje", async () => {
    const dobry = await getVault();
    const zly = { ...dobry, vault: { ...dobry.vault, kdf: { ...material.kdf, iterations: 1 } } };
    getVault.mockResolvedValue(zly);
    const widok = await zamontuj();
    await act(async () => {
      expect(await widok.result.current.unlock(HASLO)).toEqual(BLAD);
      expect(await widok.result.current.changePassword(HASLO, "nowe-haslo-glowne")).toEqual(BLAD);
    });
    expect(unwrapDataKey).not.toHaveBeenCalled();
    getVault.mockResolvedValue(dobry);
    await act(async () => {
      expect(await widok.result.current.unlock(HASLO)).toEqual({ ok: true });
    });
    // Uszkodzony dopiero przy doczytaniu po nieudanej próbie
    getVault.mockResolvedValue(zly);
    expect(await pomyl(widok, 1)).toEqual(BLAD);
    expect(readAttempts("u1").left).toBe(5);
  });

  it("wynik z inną kartą jest wspólny: zapis drugiej karty odświeża stan", async () => {
    const widok = await zamontuj();
    localStorage.setItem("rhytm-vault-tries:u1", JSON.stringify({ left: 2, until: null }));
    act(() => void window.dispatchEvent(new StorageEvent("storage")));
    expect(widok.result.current.attempts).toEqual({ left: 2, until: null });
  });

  it("blokada w trakcie próby: ani zabranej próby, ani zerowania", async () => {
    const widok = await zamontuj();
    await pomyl(widok, 2);
    let rozwiaz!: (k: CryptoKey | null) => void;
    for (const klucz of [null, kluczTestowy]) {
      vi.mocked(unwrapDataKey).mockImplementationOnce(() => new Promise((r) => (rozwiaz = r)));
      let obietnica!: Promise<unknown>;
      await act(async () => {
        obietnica = widok.result.current.unlock("x");
      });
      act(() => widok.result.current.lock());
      await act(async () => {
        rozwiaz(klucz);
        await obietnica;
      });
    }
    expect(readAttempts("u1").left).toBe(3);
  });

  describe("pytanie o hasło przy podglądzie", () => {
    async function odblokowanyZPytaniem() {
      getVault.mockResolvedValue({
        ...(await getVault()),
        settings: { lockMin: 5, clearClipboard: true, askOnReveal: true },
      });
      const widok = await zamontuj();
      vi.mocked(unwrapDataKey).mockResolvedValueOnce(kluczTestowy);
      await act(async () => {
        await widok.result.current.unlock(HASLO);
      });
      return widok;
    }
    const potwierdz = async (haslo: string) => {
      fireEvent.change(screen.getByLabelText("Hasło główne"), { target: { value: haslo } });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Potwierdź" }));
      });
    };

    it("pokazuje złe hasło z liczbą prób, błąd połączenia i blokadę; okno zostaje", async () => {
      const widok = await odblokowanyZPytaniem();
      const wynik = vi.fn();
      await act(async () => void widok.result.current.confirmReveal().then(wynik));

      vi.mocked(unwrapDataKey).mockResolvedValue(null);
      await potwierdz("zle");
      expect(screen.getByText("Nieprawidłowe hasło główne. Zostały 4 próby.")).toBeInTheDocument();
      getVault.mockRejectedValueOnce(new Error("siec"));
      await potwierdz("zle");
      expect(screen.getByText(BLAD.message)).toBeInTheDocument();
      for (let i = 0; i < 4; i++) await potwierdz("zle");
      expect(screen.getByText("Nieprawidłowe hasło główne. Sejf zablokowany na 5 min.")).toBeInTheDocument();
      vi.mocked(unwrapDataKey).mockResolvedValue(kluczTestowy);
      await potwierdz(HASLO);
      expect(screen.getByText("Za dużo błędnych prób. Spróbuj za 5:00.")).toBeInTheDocument();
      expect(wynik).not.toHaveBeenCalled();
      act(() => widok.result.current.lock());
      await act(async () => {});
      expect(wynik).toHaveBeenCalledWith(false);
    });

    it("hasło zmienione na innym urządzeniu: nowe przechodzi po doczytaniu, licznik bez zmian", async () => {
      const widok = await odblokowanyZPytaniem();
      getVault.mockResolvedValue(nowszySejf());
      const wynik = vi.fn();
      await act(async () => void widok.result.current.confirmReveal().then(wynik));
      vi.mocked(unwrapDataKey).mockImplementation(async (_h, m) => (m.wrapped_key === material2.wrapped_key ? kluczTestowy : null));
      await potwierdz(HASLO2);
      expect(wynik).toHaveBeenCalledWith(true);
      expect(readAttempts("u1").left).toBe(5);
    });

    it("drugie pytanie przy otwartym oknie zaczyna z pustym polem i bez starego błędu", async () => {
      const widok = await odblokowanyZPytaniem();
      const pierwsze = vi.fn();
      await act(async () => void widok.result.current.confirmReveal().then(pierwsze));
      vi.mocked(unwrapDataKey).mockResolvedValueOnce(null);
      await potwierdz("zle");
      fireEvent.change(screen.getByLabelText("Hasło główne"), { target: { value: "wpisane" } });
      await act(async () => void widok.result.current.confirmReveal());
      expect(pierwsze).toHaveBeenCalledWith(false);
      expect(screen.getByLabelText("Hasło główne")).toHaveValue("");
      expect(screen.queryByText(/Nieprawidłowe hasło główne/)).not.toBeInTheDocument();
    });

    it("sprawdzenie z anulowanego pytania nie odpowiada na następne", async () => {
      const widok = await odblokowanyZPytaniem();
      const pierwsze = vi.fn();
      const drugie = vi.fn();
      let rozwiaz!: (k: CryptoKey) => void;
      vi.mocked(unwrapDataKey).mockImplementationOnce(() => new Promise((r) => (rozwiaz = r)));
      await act(async () => void widok.result.current.confirmReveal().then(pierwsze));
      await potwierdz(HASLO);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Anuluj" }));
      });
      await act(async () => void widok.result.current.confirmReveal().then(drugie));
      await act(async () => rozwiaz(kluczTestowy));
      expect(pierwsze).toHaveBeenCalledWith(false);
      expect(drugie).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Potwierdź" })).toBeInTheDocument();
    });
  });

  it("changePassword: nowe hasło z innego urządzenia przechodzi, licznik bez zmian", async () => {
    rewrapVaultAction.mockResolvedValue({ ok: true, updated_at: "2026-11-06T10:00:00Z" });
    const widok = await zamontuj();
    getVault.mockResolvedValue(nowszySejf());
    await act(async () => {
      expect(await widok.result.current.changePassword(HASLO2, "nowe-haslo-glowne")).toEqual({ ok: true });
    });
    expect(readAttempts("u1").left).toBe(5);
  });
});

describe("wczytanie, szkic i zmiana konta", () => {
  const SZKIC = { v: 1, g: 3, iv: "AAAAAAAAAAAAAAAA", ct: "AAAAAAAAAAAAAAAAAAAAAA==" } as const;

  it("nieudane pierwsze wczytanie → loadFailed, retry() wczytuje", async () => {
    getVault.mockRejectedValueOnce(new Error("siec")).mockResolvedValueOnce({ ok: false, message: "x" });
    const widok = await zamontuj();
    expect(widok.result.current.loadFailed).toBe(true);
    await act(async () => widok.result.current.retry());
    expect(widok.result.current.loadFailed).toBe(true);
    await act(async () => widok.result.current.retry());
    expect(widok.result.current.loadFailed).toBe(false);
    expect(widok.result.current.status).toBe("zablokowany");
  });

  it("nieudane odświeżenie wczytanego sejfu nie jest błędem wczytania", async () => {
    const widok = await zamontuj();
    getVault.mockRejectedValue(new Error("siec"));
    await act(async () => widok.result.current.onStaleGeneration());
    expect(widok.result.current.loadFailed).toBe(false);
  });

  it("szkic przeżywa lock(), znika po reset() i po odmontowaniu", async () => {
    resetVault.mockResolvedValue({ ok: true, cleared: 0 });
    const widok = await zamontuj();
    const szkic = widok.result.current.draft;
    szkic.current = SZKIC;
    act(() => widok.result.current.lock());
    expect(szkic.current).toEqual(SZKIC);
    await act(async () => {
      await widok.result.current.reset();
    });
    expect(szkic.current).toBeNull();
    szkic.current = SZKIC;
    widok.unmount();
    expect(szkic.current).toBeNull();
  });

  it("saveDraft i readDraft: szkic zaszyfrowany, najnowszy wygrywa, null go kasuje także w trakcie szyfrowania", async () => {
    const widok = await zamontuj();
    const v = () => widok.result.current;
    await act(async () => void (await v().unlock(HASLO)));
    // Pierwsze szyfrowanie kończy się ostatnie
    const szyfruj = crypto.subtle.encrypt.bind(crypto.subtle);
    let pusc!: () => void;
    const czekaj = new Promise<void>((r) => (pusc = r));
    vi.spyOn(crypto.subtle, "encrypt").mockImplementationOnce(async (...a) => {
      await czekaj;
      return szyfruj(...a);
    });
    const stary = v().saveDraft("stary");
    await v().saveDraft("nowy-tekst");
    pusc();
    await stary;
    expect(JSON.stringify(v().draft.current)).not.toContain("nowy-tekst");
    expect(v().draft.current).toMatchObject({ v: 1, g: 3 });
    expect(await v().readDraft()).toBe("nowy-tekst");

    const wToku = v().saveDraft("po-zapisie");
    await v().saveDraft(null);
    await wToku;
    expect(v().draft.current).toBeNull();

    v().draft.current = SZKIC;
    expect(await v().readDraft()).toBeNull();
    expect(v().draft.current).toBeNull();
  });

  it("blokada w trakcie szyfrowania szkicu zostawia najnowszy, a późniejszy bez klucza go nie unieważnia", async () => {
    const widok = await zamontuj();
    const v = () => widok.result.current;
    await act(async () => void (await v().unlock(HASLO)));
    const wToku = v().saveDraft("ostatni");
    await act(async () => {
      v().lock();
      await Promise.all([wToku, v().saveDraft("za późno")]);
    });
    expect(v().draft.current).not.toBeNull();
    expect(await v().readDraft()).toBeNull();
    expect(v().draft.current).not.toBeNull();
    await act(async () => void (await v().unlock(HASLO)));
    expect(await v().readDraft()).toBe("ostatni");
  });

  it("reset w trakcie szyfrowania: szkic poprzedniego sejfu nie zostaje", async () => {
    resetVault.mockResolvedValue({ ok: true, cleared: 0 });
    const widok = await zamontuj();
    await act(async () => void (await widok.result.current.unlock(HASLO)));
    let pusc!: () => void;
    const czekaj = new Promise<void>((r) => (pusc = r));
    const szyfruj = crypto.subtle.encrypt.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "encrypt").mockImplementationOnce(async (...a) => {
      await czekaj;
      return szyfruj(...a);
    });
    const wToku = widok.result.current.saveDraft("stary sejf");
    await act(async () => void (await widok.result.current.reset()));
    pusc();
    await act(async () => wToku);
    expect(widok.result.current.draft.current).toBeNull();
  });

  it("inne konto z tą samą generacją: klucz i szkic poprzedniego znikają, licznik nowego konta", async () => {
    const widok = await zamontuj();
    await act(async () => {
      await widok.result.current.unlock(HASLO);
    });
    widok.result.current.draft.current = SZKIC;
    localStorage.setItem("rhytm-vault-tries:u2", JSON.stringify({ left: 3, until: null }));
    getVault.mockResolvedValue({ ...nowszySejf(), userId: "u2" });
    let wynik: unknown;
    await act(async () => {
      wynik = await widok.result.current.changePassword("zle", "nowe-haslo-glowne");
    });
    expect(wynik).toEqual({ ok: false, message: "Sejf został zablokowany. Spróbuj ponownie." });
    expect(widok.result.current.status).toBe("zablokowany");
    expect(widok.result.current.userId).toBe("u2");
    expect(widok.result.current.draft.current).toBeNull();
    expect(widok.result.current.attempts.left).toBe(3);
    expect(readAttempts("u1").left).toBe(5);
    await expect(widok.result.current.encrypt("x")).rejects.toThrow();
  });

  it("sejf założony od nowa w trakcie próby: klucz starej generacji nie wchodzi", async () => {
    const widok = await zamontuj();
    let rozwiaz!: (k: CryptoKey) => void;
    vi.mocked(unwrapDataKey).mockImplementationOnce(() => new Promise((r) => (rozwiaz = r)));
    let obietnica!: Promise<unknown>;
    await act(async () => {
      obietnica = widok.result.current.unlock(HASLO);
    });
    getVault.mockResolvedValue({ ...nowszySejf(), vault: { ...nowszySejf().vault, generation: 4 } });
    await act(async () => widok.result.current.retry());
    let wynik: unknown;
    await act(async () => {
      rozwiaz(kluczTestowy);
      wynik = await obietnica;
    });
    expect(wynik).toMatchObject({ ok: false });
    expect(widok.result.current.status).toBe("zablokowany");
    await expect(widok.result.current.encrypt("x")).rejects.toThrow();
  });
});

it("wylogowanie w innej karcie zabiera klucz", async () => {
  // jsdom nie umie odświeżyć karty i tylko to zgłasza
  const zgloszenia = vi.spyOn(console, "error").mockImplementation(() => {});
  const widok = await zamontuj();
  await act(async () => void (await widok.result.current.unlock(HASLO)));
  expect(widok.result.current.status).toBe("odblokowany");
  getVault.mockResolvedValue({ ok: false, signedOut: true });
  await act(async () => widok.result.current.retry());
  expect(widok.result.current.status).toBe("zablokowany");
  await expect(widok.result.current.encrypt("x")).rejects.toThrow();
  zgloszenia.mockRestore();
});

describe("kilka kart", () => {
  // Wiadomość trafia do pozostałych kanałów o tej nazwie, jak w przeglądarce
  class Kanal {
    static otwarte = new Set<Kanal>();
    onmessage: ((e: { data: unknown }) => void) | null = null;
    constructor(public nazwa: string) {
      Kanal.otwarte.add(this);
    }
    postMessage(data: unknown) {
      for (const k of Kanal.otwarte) if (k !== this && k.nazwa === this.nazwa) k.onmessage?.({ data });
    }
    close() {
      Kanal.otwarte.delete(this);
    }
  }
  beforeEach(() => {
    Kanal.otwarte.clear();
    vi.stubGlobal("BroadcastChannel", Kanal);
  });
  const otworz = async () => {
    const karta = await zamontuj();
    await act(async () => {
      await karta.result.current.unlock(HASLO);
    });
    expect(karta.result.current.status).toBe("odblokowany");
    return karta;
  };

  it("przycisk blokuje sejf we wszystkich kartach", async () => {
    const [a, b] = [await otworz(), await otworz()];
    act(() => a.result.current.lock());
    expect(a.result.current.status).toBe("zablokowany");
    expect(b.result.current.status).toBe("zablokowany");
    expect(await b.result.current.decrypt({ v: 1, g: 3, iv: "", ct: "" })).toBeNull();
  });

  it("bezczynność jednej karty nie blokuje drugiej, w której ktoś pracuje", async () => {
    const a = await otworz();
    await act(async () => void vi.advanceTimersByTime(PIEC_MIN - 2000));
    const b = await otworz();
    await act(async () => void vi.advanceTimersByTime(4000));
    expect(a.result.current.status).toBe("zablokowany");
    expect(b.result.current.status).toBe("odblokowany");
  });

  it("reset w jednej karcie od razu zabiera klucz i sejf w drugiej", async () => {
    const [a, b] = [await otworz(), await otworz()];
    resetVault.mockResolvedValue({ ok: true, cleared: 0 });
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    await act(async () => {
      await a.result.current.reset();
    });
    await act(async () => {});
    expect(b.result.current.status).toBe("brak");
  });

  it("reset w jednej karcie nie kasuje niezapisanego hasła w drugiej", async () => {
    const [a, b] = [await otworz(), await otworz()];
    await act(async () => {
      await b.result.current.saveDraft("jeszcze-niezapisane");
    });
    resetVault.mockResolvedValue({ ok: true, cleared: 0 });
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    await act(async () => {
      await a.result.current.reset();
    });
    await act(async () => {});
    expect(await b.result.current.readDraft()).toBe("jeszcze-niezapisane");
  });

  it("blokada w trakcie pierwszego wczytywania nie zostawia karty na „Wczytywanie…”", async () => {
    const a = await otworz();
    const gotowe = await getVault();
    let oddaj!: (w: unknown) => void;
    getVault.mockReturnValueOnce(new Promise((r) => (oddaj = r)));
    const b = await zamontuj();
    expect(b.result.current.status).toBe("ladowanie");
    act(() => a.result.current.lock());
    await act(async () => oddaj(gotowe));
    await act(async () => {});
    expect(b.result.current.status).toBe("zablokowany");
  });

  it("strona odłożona w pamięci przeglądarki wraca zablokowana", async () => {
    const a = await otworz();
    const ukryj = (persisted: boolean) => act(() => void window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted })));
    ukryj(false);
    expect(a.result.current.status).toBe("odblokowany");
    ukryj(true);
    expect(a.result.current.status).toBe("zablokowany");
  });
});
