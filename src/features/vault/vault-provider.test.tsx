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

// unwrapDataKey wrapped in vi.fn, so that chosen tests can delay unwrapping the key by hand
vi.mock("./crypto", async (importOriginal) => {
  const original = await importOriginal<typeof import("./crypto")>();
  return { ...original, unwrapDataKey: vi.fn(original.unwrapDataKey) };
});

import { createVaultMaterial, unwrapDataKey, type VaultMaterial } from "./crypto";
import { LOCK_MS, readAttempts } from "./attempts";
import { lockVaultTabs } from "./channel";
import { useVault, VaultProvider } from "./vault-provider";

const MASTER_PASSWORD = "poprawne-haslo-glowne";
const FIVE_MIN = 5 * 60 * 1000;
const realUnwrap = vi.mocked(unwrapDataKey).getMockImplementation()!;
let material: VaultMaterial;
let material2: VaultMaterial;
let testKey: CryptoKey;
const OTHER_PASSWORD = "inne-haslo-glowne-2";

function wrapper({ children }: { children: React.ReactNode }) {
  return <VaultProvider>{children}</VaultProvider>;
}

// Renders the provider and waits until the initial getVault ends
async function mount() {
  const view = renderHook(() => useVault(), { wrapper });
  await act(async () => {});
  await act(async () => {});
  return view;
}

beforeAll(async () => {
  // Real cryptography (PBKDF2, 600,000 iterations): the material is computed once
  const first = await createVaultMaterial(MASTER_PASSWORD);
  material = first.material;
  testKey = first.key;
  material2 = (await createVaultMaterial(OTHER_PASSWORD)).material;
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
  vi.mocked(unwrapDataKey).mockReset().mockImplementation(realUnwrap);
});

// The server's answer after a password change on another device (newer material, OTHER_PASSWORD)
const newerVault = () => ({
  ok: true,
  userId: "u1",
  vault: { ...material2, generation: 3, created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-05T10:00:00Z" },
});
const VAULT_ERROR = { ok: false, message: "Nie udało się połączyć z sejfem. Spróbuj ponownie." };

describe("VaultProvider", () => {
  it("after unlock the status is unlocked, after 5 min without activity locked", async () => {
    const view = await mount();
    expect(view.result.current.status).toBe("locked");
    expect(view.result.current.generation).toBe(3);

    let result: unknown;
    await act(async () => {
      result = await view.result.current.unlock(MASTER_PASSWORD);
    });
    expect(result).toEqual({ ok: true });
    expect(view.result.current.status).toBe("unlocked");

    await act(async () => {
      vi.advanceTimersByTime(FIVE_MIN - 2000);
    });
    expect(view.result.current.status).toBe("unlocked");
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(view.result.current.status).toBe("locked");
    expect(view.result.current.idleLock.current).toBe(true);
    // The next lock, this time from the button
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    act(() => view.result.current.lock());
    expect(view.result.current.idleLock.current).toBe(false);
  });

  it("activity (a trusted event) resets the countdown", async () => {
    // jsdom does not create events with isTrusted = true, so the listener is called directly
    const listeners: { type: string; fn: EventListener }[] = [];
    const addListener = window.addEventListener.bind(window);
    vi.spyOn(window, "addEventListener").mockImplementation((type, fn, options) => {
      if (typeof fn === "function") listeners.push({ type, fn });
      addListener(type, fn, options);
    });
    const view = await mount();
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    await act(async () => {
      vi.advanceTimersByTime(4 * 60 * 1000);
    });
    act(() => {
      for (const n of listeners.filter((x) => x.type === "pointerdown")) n.fn({ isTrusted: true } as Event);
    });
    await act(async () => {
      vi.advanceTimersByTime(4 * 60 * 1000);
    });
    expect(view.result.current.status).toBe("unlocked");
    await act(async () => {
      vi.advanceTimersByTime(61 * 1000);
    });
    expect(view.result.current.status).toBe("locked");
  });

  it("a synthetic event (isTrusted = false) does not reset the countdown", async () => {
    const view = await mount();
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    await act(async () => {
      vi.advanceTimersByTime(4 * 60 * 1000);
    });
    act(() => {
      // dispatchEvent from a script gives isTrusted = false
      for (const type of ["pointerdown", "keydown", "wheel", "touchstart", "scroll"]) window.dispatchEvent(new Event(type));
    });
    await act(async () => {
      vi.advanceTimersByTime(61 * 1000);
    });
    expect(view.result.current.status).toBe("locked");
  });

  it("a hidden tab: locked at once on return after 6 min", async () => {
    const view = await mount();
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    // The clock jumps without running timers (a sleeping tab), then a return to the tab
    vi.setSystemTime(Date.now() + 6 * 60 * 1000);
    expect(view.result.current.status).toBe("unlocked");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(view.result.current.status).toBe("locked");
  });

  it("lock clears the key (encrypt throws)", async () => {
    const view = await mount();
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    const ciphertext = await view.result.current.encrypt("tajne");
    expect(ciphertext.g).toBe(3);
    expect(await view.result.current.decrypt(ciphertext)).toBe("tajne");

    act(() => {
      view.result.current.lock();
    });
    expect(view.result.current.status).toBe("locked");
    await expect(view.result.current.encrypt("tajne")).rejects.toThrow("Nie zapisano. Sejf musi być odblokowany.");
    expect(await view.result.current.decrypt(ciphertext)).toBeNull();
  });

  it("a wrong password gives \"Nieprawidłowe hasło główne.\"", async () => {
    const view = await mount();
    let result: unknown;
    await act(async () => {
      result = await view.result.current.unlock("zle-haslo");
    });
    expect(result).toEqual({ ok: false, reason: "wrong", message: "Nieprawidłowe hasło główne. Zostały 4 próby." });
    expect(view.result.current.status).toBe("locked");
  });

  it("no WebCrypto gives unsupported", async () => {
    vi.stubGlobal("crypto", undefined);
    const view = await mount();
    expect(view.result.current.status).toBe("unsupported");
    expect(getVault).not.toHaveBeenCalled();
  });

  it("no vault gives the status none", async () => {
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    const view = await mount();
    expect(view.result.current.status).toBe("none");
    expect(view.result.current.generation).toBeNull();
  });

  it("onStaleGeneration locks and refreshes the vault", async () => {
    const view = await mount();
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    getVault.mockResolvedValue({
      ok: true,
      userId: "u1",
      vault: { ...material, generation: 4, created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-02T10:00:00Z" },
    });
    await act(async () => {
      view.result.current.onStaleGeneration();
    });
    await act(async () => {});
    expect(view.result.current.status).toBe("locked");
    expect(view.result.current.generation).toBe(4);
    await expect(view.result.current.encrypt("x")).rejects.toThrow();
  });

  it("reset clears the key and goes back to none", async () => {
    resetVault.mockResolvedValue({ ok: true, cleared: 2 });
    const view = await mount();
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    let result: unknown;
    await act(async () => {
      result = await view.result.current.reset();
    });
    expect(result).toEqual({ ok: true, cleared: 2 });
    expect(view.result.current.status).toBe("none");
    await expect(view.result.current.encrypt("x")).rejects.toThrow();
  });

  it("changePassword passes updated_at and remembers the new one", async () => {
    rewrapVaultAction.mockResolvedValue({ ok: true, updated_at: "2026-11-03T10:00:00Z" });
    const view = await mount();
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    let result: unknown;
    await act(async () => {
      result = await view.result.current.changePassword(MASTER_PASSWORD, "nowe-zdanie-klucz");
    });
    expect(result).toEqual({ ok: true });
    expect(rewrapVaultAction).toHaveBeenCalledTimes(1);
    expect(rewrapVaultAction.mock.calls[0][1]).toBe("2026-11-01T10:00:00Z");

    rewrapVaultAction.mockResolvedValue({ ok: true, updated_at: "2026-11-04T10:00:00Z" });
    await act(async () => {
      await view.result.current.changePassword("nowe-zdanie-klucz", "jeszcze-inne-haslo");
    });
    expect(rewrapVaultAction.mock.calls[1][1]).toBe("2026-11-03T10:00:00Z");
  });

  it("changePassword with a wrong old password gives \"Nieprawidłowe hasło główne.\"", async () => {
    const view = await mount();
    let result: unknown;
    await act(async () => {
      result = await view.result.current.changePassword("zle", "nowe-zdanie-klucz");
    });
    expect(result).toEqual({ ok: false, reason: "wrong", message: "Nieprawidłowe hasło główne. Zostały 4 próby." });
    expect(rewrapVaultAction).not.toHaveBeenCalled();
  });

  it("nothing reaches localStorage or sessionStorage", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const view = await mount();
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    await view.result.current.encrypt("tajne");
    act(() => {
      view.result.current.lock();
    });
    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it("password changed in another tab: the old password + a newer updated_at gives success", async () => {
    const view = await mount();
    getVault.mockResolvedValue({
      ok: true,
      userId: "u1",
      vault: { ...material2, generation: 3, created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-05T10:00:00Z" },
    });
    let result: unknown;
    await act(async () => {
      result = await view.result.current.unlock(OTHER_PASSWORD);
    });
    expect(result).toEqual({ ok: true });
    expect(view.result.current.status).toBe("unlocked");
  });

  it("a wrong password and the same updated_at give \"Nieprawidłowe hasło główne.\" (no retry)", async () => {
    const view = await mount();
    let result: unknown;
    await act(async () => {
      result = await view.result.current.unlock(OTHER_PASSWORD);
    });
    expect(result).toEqual({ ok: false, reason: "wrong", message: "Nieprawidłowe hasło główne. Zostały 4 próby." });
  });

  it("changePassword: a newer updated_at with other material gives success with the new expected updated_at", async () => {
    rewrapVaultAction.mockResolvedValue({ ok: true, updated_at: "2026-11-06T10:00:00Z" });
    const view = await mount();
    getVault.mockResolvedValue({
      ok: true,
      userId: "u1",
      vault: { ...material2, generation: 3, created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-05T10:00:00Z" },
    });
    let result: unknown;
    await act(async () => {
      result = await view.result.current.changePassword(OTHER_PASSWORD, "nowe-zdanie-klucz");
    });
    expect(result).toEqual({ ok: true });
    expect(rewrapVaultAction.mock.calls[0][1]).toBe("2026-11-05T10:00:00Z");
  });

  it("a password that is too weak: setup and changePassword do not call the server", async () => {
    const view = await mount();
    let a: unknown;
    let b: unknown;
    await act(async () => {
      a = await view.result.current.setup("krotkie");
      b = await view.result.current.changePassword(MASTER_PASSWORD, "krotkie");
    });
    // "Średnie" (12 characters, 2 kinds) is also below the "Mocne" threshold
    let c: unknown;
    await act(async () => {
      c = await view.result.current.setup("abcdefghijk1");
    });
    expect(c).toEqual({ ok: false, message: "Hasło główne jest za słabe. Wymagane co najmniej „Mocne”." });
    const message = "Hasło główne jest za słabe. Wymagane co najmniej „Mocne”.";
    expect(a).toEqual({ ok: false, message });
    expect(b).toEqual({ ok: false, message });
    expect(createVault).not.toHaveBeenCalled();
    expect(rewrapVaultAction).not.toHaveBeenCalled();
  });

  it("lock() during unlock: the key does not come back", async () => {
    const view = await mount();
    let resolve!: (k: CryptoKey) => void;
    vi.mocked(unwrapDataKey).mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    let promise!: Promise<unknown>;
    await act(async () => {
      promise = view.result.current.unlock(MASTER_PASSWORD);
    });
    act(() => {
      view.result.current.lock();
    });
    let result: unknown;
    await act(async () => {
      resolve(testKey);
      result = await promise;
    });
    expect(result).toEqual({ ok: false, message: "Sejf został zablokowany. Spróbuj ponownie." });
    expect(view.result.current.status).toBe("locked");
    await expect(view.result.current.encrypt("x")).rejects.toThrow();
  });

  it("reset() during unlock: the key does not come back", async () => {
    resetVault.mockResolvedValue({ ok: true, cleared: 0 });
    const view = await mount();
    let resolve!: (k: CryptoKey) => void;
    vi.mocked(unwrapDataKey).mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    let promise!: Promise<unknown>;
    await act(async () => {
      promise = view.result.current.unlock(MASTER_PASSWORD);
    });
    await act(async () => {
      await view.result.current.reset();
    });
    let result: unknown;
    await act(async () => {
      resolve(testKey);
      result = await promise;
    });
    expect(result).toMatchObject({ ok: false });
    expect(view.result.current.status).toBe("none");
    await expect(view.result.current.encrypt("x")).rejects.toThrow();
  });

  it("an unmount during unlock: the key is not set", async () => {
    const view = await mount();
    const encrypt = view.result.current.encrypt;
    let resolve!: (k: CryptoKey) => void;
    vi.mocked(unwrapDataKey).mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    let promise!: Promise<unknown>;
    await act(async () => {
      promise = view.result.current.unlock(MASTER_PASSWORD);
    });
    view.unmount();
    let result: unknown;
    await act(async () => {
      resolve(testKey);
      result = await promise;
    });
    expect(result).toMatchObject({ ok: false });
    await expect(encrypt("x")).rejects.toThrow();
  });

  it("lock() during setup: the key does not come back", async () => {
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    const view = await mount();
    let resolve!: (r: unknown) => void;
    createVault.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    let promise!: Promise<unknown>;
    await act(async () => {
      promise = view.result.current.setup("bardzo-dobre-haslo-123");
      // createVaultMaterial runs PBKDF2, so wait until setup reaches createVault
      while (!resolve) await new Promise((r) => setImmediate(r));
    });
    act(() => {
      view.result.current.lock();
    });
    let result: unknown;
    await act(async () => {
      resolve({ ok: true, generation: 1 });
      result = await promise;
    });
    expect(result).toMatchObject({ ok: false });
    await expect(view.result.current.encrypt("x")).rejects.toThrow();
  });

  it("a changed generation on the server with an unlocked tab gives locked", async () => {
    const view = await mount();
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    getVault.mockResolvedValue({
      ok: true,
      userId: "u1",
      vault: { ...material, generation: 4, created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-02T10:00:00Z" },
    });
    // A wrong old password forces the vault to be read again (refresh) with the key unlocked
    await act(async () => {
      await view.result.current.changePassword("zle-haslo-glowne", "nowe-zdanie-klucz");
    });
    expect(view.result.current.status).toBe("locked");
    expect(view.result.current.generation).toBe(4);
    await expect(view.result.current.encrypt("x")).rejects.toThrow();
  });

  it.each([
    ["the server refuses, because the vault exists", () => createVault.mockResolvedValue({ ok: false, message: "Sejf już istnieje." })],
    ["the answer was lost", () => createVault.mockRejectedValue(new Error("siec"))],
  ])("setup: %s → locked, ready to unlock", async (_, apply) => {
    const withVault = await getVault();
    getVault.mockResolvedValueOnce({ ok: true, userId: "u1", vault: null });
    const view = await mount();
    expect(view.result.current.status).toBe("none");
    apply();
    getVault.mockResolvedValue(withVault);
    let result: unknown;
    await act(async () => {
      result = await view.result.current.setup("bardzo-dobre-haslo-123");
    });
    expect(result).toEqual({ ok: false, reason: "exists", message: "Sejf już istnieje. Odblokuj go hasłem głównym." });
    expect(view.result.current.status).toBe("locked");
  });

  it("setup: a save error without a vault on the server leaves the creation screen", async () => {
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    createVault.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
    const view = await mount();
    let result: unknown;
    await act(async () => {
      result = await view.result.current.setup("bardzo-dobre-haslo-123");
    });
    expect(result).toEqual({ ok: false, message: "Nie udało się zapisać." });
    expect(view.result.current.status).toBe("none");
  });

  it("the first getVault throws: the status is loading, unlock fetches again", async () => {
    getVault.mockRejectedValueOnce(new Error("siec"));
    const view = await mount();
    expect(view.result.current.status).toBe("loading");
    let result: unknown;
    await act(async () => {
      result = await view.result.current.unlock(MASTER_PASSWORD);
    });
    expect(result).toEqual({ ok: true });
    expect(view.result.current.status).toBe("unlocked");
  });

  it("an exception in a server action gives a message instead of throwing", async () => {
    resetVault.mockRejectedValue(new Error("siec"));
    const view = await mount();
    let result: unknown;
    await act(async () => {
      result = await view.result.current.reset();
    });
    expect(result).toEqual({ ok: false, message: "Nie udało się połączyć z sejfem. Spróbuj ponownie." });
  });

  it("unmount: an encrypt taken earlier throws", async () => {
    const view = await mount();
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    const encrypt = view.result.current.encrypt;
    view.unmount();
    await expect(encrypt("x")).rejects.toThrow();
  });
});

describe("master password attempt counter", () => {
  // Wrong passwords without running PBKDF2: unwrapping the key returns null
  async function enterWrong(view: Awaited<ReturnType<typeof mount>>, count: number) {
    let result: unknown;
    for (let i = 0; i < count; i++) {
      vi.mocked(unwrapDataKey).mockResolvedValueOnce(null);
      await act(async () => {
        result = await view.result.current.unlock("zle-haslo");
      });
    }
    return result;
  }

  it("wording of the attempt count, the fifth failure locks; the lock refuses everywhere without PBKDF2 and without a request, and ends after 5 min", async () => {
    const view = await mount();
    expect(view.result.current.userId).toBe("u1");
    expect(view.result.current.attempts).toEqual({ left: 5, until: null });
    await enterWrong(view, 1);
    expect(view.result.current.attempts).toEqual({ left: 4, until: null });
    expect(await enterWrong(view, 3)).toMatchObject({ message: "Nieprawidłowe hasło główne. Została 1 próba." });
    expect(await enterWrong(view, 1)).toEqual({
      ok: false,
      reason: "wrong",
      message: "Nieprawidłowe hasło główne. Sejf zablokowany na 5 min.",
    });
    expect(view.result.current.attempts).toEqual({ left: 0, until: Date.now() + LOCK_MS });

    const pbkdf2 = vi.spyOn(crypto.subtle, "deriveKey");
    vi.mocked(unwrapDataKey).mockClear();
    getVault.mockClear();
    vi.setSystemTime(Date.now() + 55_000);
    const refusal = { ok: false, reason: "blocked", message: "Za dużo błędnych prób. Spróbuj za 4:05." };
    await act(async () => {
      expect(await view.result.current.unlock(MASTER_PASSWORD)).toEqual(refusal);
      expect(await view.result.current.changePassword(MASTER_PASSWORD, "nowe-zdanie-klucz")).toEqual(refusal);
    });
    expect(pbkdf2).not.toHaveBeenCalled();
    expect(unwrapDataKey).not.toHaveBeenCalled();
    expect(getVault).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(LOCK_MS);
    });
    expect(view.result.current.attempts).toEqual({ left: 5, until: null });
    let result: unknown;
    await act(async () => {
      result = await view.result.current.unlock(MASTER_PASSWORD);
    });
    expect(result).toEqual({ ok: true });
  });

  it("a right password and a reset clear the counter", async () => {
    resetVault.mockResolvedValue({ ok: true, cleared: 0 });
    const view = await mount();
    await enterWrong(view, 2);
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    expect(view.result.current.attempts.left).toBe(5);
    expect(readAttempts("u1").left).toBe(5);
    act(() => view.result.current.lock());
    await enterWrong(view, 5);
    await act(async () => {
      await view.result.current.reset();
    });
    expect(view.result.current.attempts).toEqual({ left: 5, until: null });
    expect(readAttempts("u1").left).toBe(5);
  });

  it.each([
    ["a network exception", () => getVault.mockRejectedValue(new Error("siec"))],
    ["a server error", () => getVault.mockResolvedValue({ ok: false, message: "x" })],
    ["no vault on the server", () => getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null })],
  ])("reading again: %s → a vault error, not a wrong password; the counter does not change", async (_name, breakReload) => {
    const view = await mount();
    breakReload();
    expect(await enterWrong(view, 1)).toEqual(VAULT_ERROR);
    expect(readAttempts("u1").left).toBe(5);
  });

  it("damaged material from the server: a vault error without PBKDF2 and without a lost attempt; unlocks after the repair", async () => {
    const good = await getVault();
    const broken = { ...good, vault: { ...good.vault, kdf: { ...material.kdf, iterations: 1 } } };
    getVault.mockResolvedValue(broken);
    const view = await mount();
    await act(async () => {
      expect(await view.result.current.unlock(MASTER_PASSWORD)).toEqual(VAULT_ERROR);
      expect(await view.result.current.changePassword(MASTER_PASSWORD, "nowe-zdanie-klucz")).toEqual(VAULT_ERROR);
    });
    expect(unwrapDataKey).not.toHaveBeenCalled();
    getVault.mockResolvedValue(good);
    await act(async () => {
      expect(await view.result.current.unlock(MASTER_PASSWORD)).toEqual({ ok: true });
    });
    // Damaged only in the read after a failed attempt
    getVault.mockResolvedValue(broken);
    expect(await enterWrong(view, 1)).toEqual(VAULT_ERROR);
    expect(readAttempts("u1").left).toBe(5);
  });

  it("the result is shared with another tab: a save in the second tab refreshes the state", async () => {
    const view = await mount();
    localStorage.setItem("rhytm-vault-tries:u1", JSON.stringify({ left: 2, until: null }));
    act(() => void window.dispatchEvent(new StorageEvent("storage")));
    expect(view.result.current.attempts).toEqual({ left: 2, until: null });
  });

  it("a lock during an attempt: no lost attempt and no clearing", async () => {
    const view = await mount();
    await enterWrong(view, 2);
    let resolve!: (k: CryptoKey | null) => void;
    for (const key of [null, testKey]) {
      vi.mocked(unwrapDataKey).mockImplementationOnce(() => new Promise((r) => (resolve = r)));
      let promise!: Promise<unknown>;
      await act(async () => {
        promise = view.result.current.unlock("x");
      });
      act(() => view.result.current.lock());
      await act(async () => {
        resolve(key);
        await promise;
      });
    }
    expect(readAttempts("u1").left).toBe(3);
  });

  describe("password question on reveal", () => {
    async function unlockedWithQuestion() {
      getVault.mockResolvedValue({
        ...(await getVault()),
        settings: { lockMin: 5, clearClipboard: true, askOnReveal: true },
      });
      const view = await mount();
      vi.mocked(unwrapDataKey).mockResolvedValueOnce(testKey);
      await act(async () => {
        await view.result.current.unlock(MASTER_PASSWORD);
      });
      return view;
    }
    const confirm = async (password: string) => {
      fireEvent.change(screen.getByLabelText("Hasło główne"), { target: { value: password } });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Potwierdź" }));
      });
    };

    it("shows a wrong password with the attempt count, a connection error and the lock; the dialog stays", async () => {
      const view = await unlockedWithQuestion();
      const result = vi.fn();
      await act(async () => void view.result.current.confirmReveal().then(result));

      vi.mocked(unwrapDataKey).mockResolvedValue(null);
      await confirm("zle");
      expect(screen.getByText("Nieprawidłowe hasło główne. Zostały 4 próby.")).toBeInTheDocument();
      getVault.mockRejectedValueOnce(new Error("siec"));
      await confirm("zle");
      expect(screen.getByText(VAULT_ERROR.message)).toBeInTheDocument();
      for (let i = 0; i < 4; i++) await confirm("zle");
      expect(screen.getByText("Nieprawidłowe hasło główne. Sejf zablokowany na 5 min.")).toBeInTheDocument();
      vi.mocked(unwrapDataKey).mockResolvedValue(testKey);
      await confirm(MASTER_PASSWORD);
      expect(screen.getByText("Za dużo błędnych prób. Spróbuj za 5:00.")).toBeInTheDocument();
      expect(result).not.toHaveBeenCalled();
      act(() => view.result.current.lock());
      await act(async () => {});
      expect(result).toHaveBeenCalledWith(false);
    });

    it("password changed on another device: the new one passes after a reload, the counter does not change", async () => {
      const view = await unlockedWithQuestion();
      getVault.mockResolvedValue(newerVault());
      const result = vi.fn();
      await act(async () => void view.result.current.confirmReveal().then(result));
      vi.mocked(unwrapDataKey).mockImplementation(async (_password, m) => (m.wrapped_key === material2.wrapped_key ? testKey : null));
      await confirm(OTHER_PASSWORD);
      expect(result).toHaveBeenCalledWith(true);
      expect(readAttempts("u1").left).toBe(5);
    });

    it("a second question with the dialog open starts with an empty field and without the old error", async () => {
      const view = await unlockedWithQuestion();
      const first = vi.fn();
      await act(async () => void view.result.current.confirmReveal().then(first));
      vi.mocked(unwrapDataKey).mockResolvedValueOnce(null);
      await confirm("zle");
      fireEvent.change(screen.getByLabelText("Hasło główne"), { target: { value: "wpisane" } });
      await act(async () => void view.result.current.confirmReveal());
      expect(first).toHaveBeenCalledWith(false);
      expect(screen.getByLabelText("Hasło główne")).toHaveValue("");
      expect(screen.queryByText(/Nieprawidłowe hasło główne/)).not.toBeInTheDocument();
    });

    it("a check from a cancelled question does not answer the next one", async () => {
      const view = await unlockedWithQuestion();
      const first = vi.fn();
      const second = vi.fn();
      let resolve!: (k: CryptoKey) => void;
      vi.mocked(unwrapDataKey).mockImplementationOnce(() => new Promise((r) => (resolve = r)));
      await act(async () => void view.result.current.confirmReveal().then(first));
      await confirm(MASTER_PASSWORD);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Anuluj" }));
      });
      await act(async () => void view.result.current.confirmReveal().then(second));
      await act(async () => resolve(testKey));
      expect(first).toHaveBeenCalledWith(false);
      expect(second).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Potwierdź" })).toBeInTheDocument();
    });
  });

  it("changePassword: a new password from another device passes, the counter does not change", async () => {
    rewrapVaultAction.mockResolvedValue({ ok: true, updated_at: "2026-11-06T10:00:00Z" });
    const view = await mount();
    getVault.mockResolvedValue(newerVault());
    await act(async () => {
      expect(await view.result.current.changePassword(OTHER_PASSWORD, "nowe-zdanie-klucz")).toEqual({ ok: true });
    });
    expect(readAttempts("u1").left).toBe(5);
  });
});

describe("loading, draft and account change", () => {
  const DRAFT = { v: 1, g: 3, iv: "AAAAAAAAAAAAAAAA", ct: "AAAAAAAAAAAAAAAAAAAAAA==" } as const;

  it("a failed first load sets loadFailed, retry() loads", async () => {
    getVault.mockRejectedValueOnce(new Error("siec")).mockResolvedValueOnce({ ok: false, message: "x" });
    const view = await mount();
    expect(view.result.current.loadFailed).toBe(true);
    await act(async () => view.result.current.retry());
    expect(view.result.current.loadFailed).toBe(true);
    await act(async () => view.result.current.retry());
    expect(view.result.current.loadFailed).toBe(false);
    expect(view.result.current.status).toBe("locked");
  });

  it("a failed refresh of a loaded vault is not a load error", async () => {
    const view = await mount();
    getVault.mockRejectedValue(new Error("siec"));
    await act(async () => view.result.current.onStaleGeneration());
    expect(view.result.current.loadFailed).toBe(false);
  });

  it("the draft survives lock() and is gone after reset() and after an unmount", async () => {
    resetVault.mockResolvedValue({ ok: true, cleared: 0 });
    const view = await mount();
    const draft = view.result.current.draft;
    draft.current = DRAFT;
    act(() => view.result.current.lock());
    expect(draft.current).toEqual(DRAFT);
    await act(async () => {
      await view.result.current.reset();
    });
    expect(draft.current).toBeNull();
    draft.current = DRAFT;
    view.unmount();
    expect(draft.current).toBeNull();
  });

  it("the desktop app locks the vault, and an unsaved draft stops it from refreshing the page", async () => {
    let send!: (command: string) => void;
    vi.stubGlobal("rhytmDesktop", { onCommand: (listener: typeof send) => ((send = listener), () => {}) });
    const view = await mount();
    await act(async () => void (await view.result.current.unlock(MASTER_PASSWORD)));
    act(() => send("add-block"));
    expect(view.result.current.status).toBe("unlocked");
    act(() => send("lock-vault"));
    expect(view.result.current.status).toBe("locked");

    const mayLeave = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(mayLeave()).toBe(true);
    view.result.current.draft.current = DRAFT;
    expect(mayLeave()).toBe(false);
    view.unmount();
    expect(mayLeave()).toBe(true);
  });

  it("saveDraft and readDraft: the draft is encrypted, the newest wins, null removes it also during encryption", async () => {
    const view = await mount();
    const v = () => view.result.current;
    await act(async () => void (await v().unlock(MASTER_PASSWORD)));
    // The first encryption ends last
    const realEncrypt = crypto.subtle.encrypt.bind(crypto.subtle);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.spyOn(crypto.subtle, "encrypt").mockImplementationOnce(async (...a) => {
      await gate;
      return realEncrypt(...a);
    });
    const older = v().saveDraft("stary");
    await v().saveDraft("nowy-tekst");
    release();
    await older;
    expect(JSON.stringify(v().draft.current)).not.toContain("nowy-tekst");
    expect(v().draft.current).toMatchObject({ v: 1, g: 3 });
    expect(await v().readDraft()).toBe("nowy-tekst");

    const inProgress = v().saveDraft("po-zapisie");
    await v().saveDraft(null);
    await inProgress;
    expect(v().draft.current).toBeNull();

    v().draft.current = DRAFT;
    expect(await v().readDraft()).toBeNull();
    expect(v().draft.current).toBeNull();
  });

  it("a lock while encrypting the draft keeps the newest, and a later one without the key does not cancel it", async () => {
    const view = await mount();
    const v = () => view.result.current;
    await act(async () => void (await v().unlock(MASTER_PASSWORD)));
    const inProgress = v().saveDraft("ostatni");
    await act(async () => {
      v().lock();
      await Promise.all([inProgress, v().saveDraft("za późno")]);
    });
    expect(v().draft.current).not.toBeNull();
    expect(await v().readDraft()).toBeNull();
    expect(v().draft.current).not.toBeNull();
    await act(async () => void (await v().unlock(MASTER_PASSWORD)));
    expect(await v().readDraft()).toBe("ostatni");
  });

  it("a reset during encryption: the draft of the previous vault does not stay", async () => {
    resetVault.mockResolvedValue({ ok: true, cleared: 0 });
    const view = await mount();
    await act(async () => void (await view.result.current.unlock(MASTER_PASSWORD)));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const realEncrypt = crypto.subtle.encrypt.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "encrypt").mockImplementationOnce(async (...a) => {
      await gate;
      return realEncrypt(...a);
    });
    const inProgress = view.result.current.saveDraft("stary sejf");
    await act(async () => void (await view.result.current.reset()));
    release();
    await act(async () => inProgress);
    expect(view.result.current.draft.current).toBeNull();
  });

  it("another account with the same generation: the previous key and draft are gone, the counter is the new account's", async () => {
    const view = await mount();
    await act(async () => {
      await view.result.current.unlock(MASTER_PASSWORD);
    });
    view.result.current.draft.current = DRAFT;
    localStorage.setItem("rhytm-vault-tries:u2", JSON.stringify({ left: 3, until: null }));
    getVault.mockResolvedValue({ ...newerVault(), userId: "u2" });
    let result: unknown;
    await act(async () => {
      result = await view.result.current.changePassword("zle", "nowe-zdanie-klucz");
    });
    expect(result).toEqual({ ok: false, message: "Sejf został zablokowany. Spróbuj ponownie." });
    expect(view.result.current.status).toBe("locked");
    expect(view.result.current.userId).toBe("u2");
    expect(view.result.current.draft.current).toBeNull();
    expect(view.result.current.attempts.left).toBe(3);
    expect(readAttempts("u1").left).toBe(5);
    await expect(view.result.current.encrypt("x")).rejects.toThrow();
  });

  it("a vault created anew during an attempt: the key of the old generation does not get in", async () => {
    const view = await mount();
    let resolve!: (k: CryptoKey) => void;
    vi.mocked(unwrapDataKey).mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    let promise!: Promise<unknown>;
    await act(async () => {
      promise = view.result.current.unlock(MASTER_PASSWORD);
    });
    getVault.mockResolvedValue({ ...newerVault(), vault: { ...newerVault().vault, generation: 4 } });
    await act(async () => view.result.current.retry());
    let result: unknown;
    await act(async () => {
      resolve(testKey);
      result = await promise;
    });
    expect(result).toMatchObject({ ok: false });
    expect(view.result.current.status).toBe("locked");
    await expect(view.result.current.encrypt("x")).rejects.toThrow();
  });
});

it("signing out in another tab takes the key away", async () => {
  // jsdom cannot reload a tab and only reports that
  const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  const view = await mount();
  await act(async () => void (await view.result.current.unlock(MASTER_PASSWORD)));
  expect(view.result.current.status).toBe("unlocked");
  getVault.mockResolvedValue({ ok: false, signedOut: true });
  await act(async () => view.result.current.retry());
  expect(view.result.current.status).toBe("locked");
  await expect(view.result.current.encrypt("x")).rejects.toThrow();
  errorLog.mockRestore();
});

it("an unlocked tab notices by itself that its session has ended", async () => {
  const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  const view = await mount();
  await act(async () => void (await view.result.current.unlock(MASTER_PASSWORD)));
  getVault.mockResolvedValue({ ok: false });
  await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
  // A server error is not a sign-out
  expect(view.result.current.status).toBe("unlocked");
  getVault.mockResolvedValue({ ok: false, signedOut: true });
  await act(async () => void vi.advanceTimersByTime(60_000));
  expect(view.result.current.status).toBe("locked");
  errorLog.mockRestore();
});

describe("several tabs", () => {
  // A message reaches the other channels of this name, as in a browser
  class Channel {
    static open = new Set<Channel>();
    onmessage: ((e: { data: unknown }) => void) | null = null;
    constructor(public name: string) {
      Channel.open.add(this);
    }
    postMessage(data: unknown) {
      for (const k of Channel.open) if (k !== this && k.name === this.name) k.onmessage?.({ data });
    }
    close() {
      Channel.open.delete(this);
    }
  }
  beforeEach(() => {
    Channel.open.clear();
    vi.stubGlobal("BroadcastChannel", Channel);
  });
  const openTab = async () => {
    const tab = await mount();
    await act(async () => {
      await tab.result.current.unlock(MASTER_PASSWORD);
    });
    expect(tab.result.current.status).toBe("unlocked");
    return tab;
  };

  it("the button locks the vault in all tabs", async () => {
    const [a, b] = [await openTab(), await openTab()];
    act(() => a.result.current.lock());
    expect(a.result.current.status).toBe("locked");
    expect(b.result.current.status).toBe("locked");
    expect(await b.result.current.decrypt({ v: 1, g: 3, iv: "", ct: "" })).toBeNull();
  });

  it("signing out locks the vault in the other tabs", async () => {
    const tab = await openTab();
    act(() => lockVaultTabs());
    expect(tab.result.current.status).toBe("locked");
  });

  it("idleness of one tab does not lock another where someone is working", async () => {
    const a = await openTab();
    await act(async () => void vi.advanceTimersByTime(FIVE_MIN - 2000));
    const b = await openTab();
    await act(async () => void vi.advanceTimersByTime(4000));
    expect(a.result.current.status).toBe("locked");
    expect(b.result.current.status).toBe("unlocked");
  });

  it("a reset in one tab takes the key and the vault away in the other at once", async () => {
    const [a, b] = [await openTab(), await openTab()];
    resetVault.mockResolvedValue({ ok: true, cleared: 0 });
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    await act(async () => {
      await a.result.current.reset();
    });
    await act(async () => {});
    expect(b.result.current.status).toBe("none");
  });

  it("a reset in one tab does not erase an unsaved password in the other", async () => {
    const [a, b] = [await openTab(), await openTab()];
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

  it("a lock during the first load does not leave the tab on \"Wczytywanie…\"", async () => {
    const a = await openTab();
    const answer = await getVault();
    let respond!: (result: unknown) => void;
    getVault.mockReturnValueOnce(new Promise((r) => (respond = r)));
    const b = await mount();
    expect(b.result.current.status).toBe("loading");
    act(() => a.result.current.lock());
    await act(async () => respond(answer));
    await act(async () => {});
    expect(b.result.current.status).toBe("locked");
  });

  it("a page kept in the browser's memory comes back locked", async () => {
    const a = await openTab();
    const hidePage = (persisted: boolean) => act(() => void window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted })));
    hidePage(false);
    expect(a.result.current.status).toBe("unlocked");
    hidePage(true);
    expect(a.result.current.status).toBe("locked");
  });
});
