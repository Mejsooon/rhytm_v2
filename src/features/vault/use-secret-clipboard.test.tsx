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

const MASTER_PASSWORD = "jawne-haslo-A";
const readPassword = async () => MASTER_PASSWORD;

// A clipboard with a stubbed write and window focus
function clipboard(focus = true) {
  const writeText = vi.fn<(t: string) => Promise<void>>(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  vi.spyOn(document, "hasFocus").mockReturnValue(focus);
  return writeText;
}
// A result of decryption or of a write that arrives when the test says so
function deferred<T>() {
  let resolve!: (t: T) => void;
  return { promise: new Promise<T>((r) => (resolve = r)), resolve };
}
function lock(rerender: () => void) {
  vault.status = "locked";
  rerender();
}

describe("useSecretClipboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vault.status = "unlocked";
    vault.settings = { clearClipboard: true };
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("copies, announces the clearing and clears the clipboard after 30 s; the message has no plain text", async () => {
    const writeText = clipboard();
    vi.useFakeTimers();
    const { result } = renderHook(() => useSecretClipboard(toast));
    await act(async () => expect(await result.current(readPassword, "hasło do GitHub")).toBe(true));
    expect(writeText).toHaveBeenCalledWith(MASTER_PASSWORD);
    expect(toast).toHaveBeenCalledExactlyOnceWith("Skopiowano hasło do GitHub · schowek wyczyścimy za 30 s");
    act(() => vi.advanceTimersByTime(29_000));
    expect(writeText).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTime(1_000));
    expect(writeText).toHaveBeenLastCalledWith("");
    expect(toast).toHaveBeenLastCalledWith("Schowek wyczyszczony");
  });

  it("in the desktop app the program clears only the secret, also without focus", async () => {
    const writeText = clipboard(false);
    const clearSecret = vi.fn(async () => true);
    const secretCopied = vi.fn(async () => {});
    vi.stubGlobal("rhytmDesktop", { secretCopied, clearSecret });
    vi.useFakeTimers();
    const { result, rerender } = renderHook(() => useSecretClipboard(toast));
    await act(async () => void (await result.current(readPassword, "hasło")));
    expect(secretCopied).toHaveBeenCalledOnce();
    await act(async () => vi.advanceTimersByTime(30_000));
    expect(clearSecret).toHaveBeenCalledOnce();
    expect(toast).toHaveBeenLastCalledWith("Schowek wyczyszczony");

    // Something else was copied in the meantime: no message
    clearSecret.mockResolvedValue(false);
    await act(async () => void (await result.current(readPassword, "hasło")));
    toast.mockClear();
    lock(rerender);
    await act(async () => {});
    expect(clearSecret).toHaveBeenCalledTimes(2);
    expect(toast).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalledWith("");
  });

  it("clearing turned off: the message does not promise it, and the clipboard stays also after a lock", async () => {
    vault.settings = { clearClipboard: false };
    const writeText = clipboard();
    vi.useFakeTimers();
    const { result, rerender } = renderHook(() => useSecretClipboard(toast));
    await act(async () => void (await result.current(readPassword, "login")));
    expect(toast).toHaveBeenCalledExactlyOnceWith("Skopiowano login");
    act(() => vi.advanceTimersByTime(60_000));
    lock(rerender);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(MASTER_PASSWORD);
  });

  it("a lock during decryption: nothing reaches the clipboard", async () => {
    const writeText = clipboard();
    const { promise, resolve } = deferred<string | null>();
    const { result, rerender } = renderHook(() => useSecretClipboard(toast));
    const outcome = result.current(() => promise, "hasło");
    lock(rerender);
    await act(async () => resolve(MASTER_PASSWORD));
    expect(await outcome).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([true, false])("a lock while writing to the clipboard clears it at once, without a message (clearing: %s)", async (clearClipboard) => {
    vault.settings = { clearClipboard };
    const writeText = clipboard();
    const { promise, resolve } = deferred<void>();
    writeText.mockReturnValueOnce(promise);
    const { result, rerender } = renderHook(() => useSecretClipboard(toast));
    let outcome!: Promise<boolean>;
    await act(async () => void (outcome = result.current(readPassword, "hasło")));
    expect(writeText).toHaveBeenCalledWith(MASTER_PASSWORD);
    lock(rerender);
    await act(async () => resolve());
    expect(await outcome).toBe(false);
    expect(writeText).toHaveBeenLastCalledWith("");
    expect(toast).not.toHaveBeenCalled();
  });

  it("a lock and an unmount before 30 s clear the clipboard at once", async () => {
    const writeText = clipboard();
    const { result, rerender } = renderHook(() => useSecretClipboard(toast));
    await act(async () => void (await result.current(readPassword, "hasło")));
    lock(rerender);
    expect(writeText.mock.calls).toEqual([[MASTER_PASSWORD], [""]]);

    vault.status = "unlocked";
    const second = renderHook(() => useSecretClipboard(toast));
    await act(async () => void (await second.result.current(readPassword, "hasło")));
    second.unmount();
    expect(writeText.mock.calls).toEqual([[MASTER_PASSWORD], [""], [MASTER_PASSWORD], [""]]);
  });

  // Next hides a left route in <Activity>: the same hook disappears and comes back
  it("leaving the screen and coming back: the clipboard is cleared, copying in progress is dropped, and the next one works", async () => {
    const writeText = clipboard();
    let mode: "visible" | "hidden" = "visible";
    const outcome = { copy: (() => {}) as unknown as ReturnType<typeof useSecretClipboard> };
    const Harness = () => {
      const copy = useSecretClipboard(toast);
      useEffect(() => {
        outcome.copy = copy;
      });
      return null;
    };
    const tree = () => (
      <Activity mode={mode}>
        <Harness />
      </Activity>
    );
    const { rerender } = render(tree());
    const toggle = (m: typeof mode) => {
      mode = m;
      rerender(tree());
    };
    await act(async () => void (await outcome.copy(readPassword, "hasło")));
    const { promise, resolve } = deferred<string | null>();
    const inProgress = outcome.copy(() => promise, "hasło");
    toggle("hidden");
    expect(writeText.mock.calls).toEqual([[MASTER_PASSWORD], [""]]);
    toggle("visible");
    await act(async () => resolve(MASTER_PASSWORD));
    expect(await inProgress).toBe(false);
    expect(writeText).toHaveBeenCalledTimes(2);
    await act(async () => expect(await outcome.copy(readPassword, "hasło")).toBe(true));
    expect(writeText).toHaveBeenLastCalledWith(MASTER_PASSWORD);
  });

  it("without window focus clearing waits for the return to the tab", async () => {
    const writeText = clipboard(false);
    vi.useFakeTimers();
    const { result } = renderHook(() => useSecretClipboard(toast));
    await act(async () => void (await result.current(readPassword, "hasło")));
    act(() => vi.advanceTimersByTime(30_000));
    expect(writeText).toHaveBeenCalledTimes(1);
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(writeText).toHaveBeenLastCalledWith("");
  });

  it("a slower earlier copy does not overwrite a newer one", async () => {
    const writeText = clipboard();
    const { promise, resolve } = deferred<string | null>();
    const { result } = renderHook(() => useSecretClipboard(toast));
    const first = result.current(() => promise, "hasło do A");
    await act(async () => void (await result.current(async () => "hasło-B", "hasło do B")));
    await act(async () => resolve(MASTER_PASSWORD));
    expect(await first).toBe(false);
    expect(writeText).toHaveBeenCalledExactlyOnceWith("hasło-B");
  });

  it("a decryption or clipboard error: a message without the error's content", async () => {
    const writeText = clipboard();
    const { result } = renderHook(() => useSecretClipboard(toast));
    await act(async () => expect(await result.current(() => Promise.reject(new Error(MASTER_PASSWORD)), "hasło")).toBe(false));
    expect(writeText).not.toHaveBeenCalled();
    writeText.mockRejectedValueOnce(new Error(MASTER_PASSWORD));
    await act(async () => expect(await result.current(readPassword, "hasło")).toBe(false));
    expect(toast.error.mock.calls).toEqual([["Nie udało się skopiować."], ["Nie udało się skopiować."]]);
    expect(toast).not.toHaveBeenCalled();
  });
});
