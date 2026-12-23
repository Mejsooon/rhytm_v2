"use client";

// Copies a secret to the clipboard and clears it after 30 s, when the vault locks and when the screen is left
import { useLayoutEffect, useRef } from "react";
import { toast } from "sonner";

import { desktopBridge } from "@/lib/desktop";
import { CLIPBOARD_MS } from "./clipboard-timeout";
import { useVault } from "./vault-provider";

const NOT_COPIED = "Nie udało się skopiować.";

// `read` gives the text only on demand: null = dropped silently, an exception = it cannot be read. `done` completes
// "Skopiowano …". The result true = the text is in the clipboard. The screen shows the message through `announce`,
// because the text may hold an entry name that must disappear after a lock.
export function useSecretClipboard(announce: (text: string) => void): (read: () => Promise<string | null>, done: string) => Promise<boolean> {
  const { status, settings } = useVault();
  // The vault is unlocked and the screen visible; read after an await
  const open = useRef(false);
  // The clearing plan does not hold the copied text
  const cleanupRef = useRef<{ timer: ReturnType<typeof setTimeout>; clear: (afterTimeout?: boolean) => void } | null>(null);
  const latestRequest = useRef(0);

  // The cleanup runs on a lock, an unmount and when the screen is hidden in <Activity>. A new number also drops copying
  // in progress, so that it does not finish after the return to the screen.
  useLayoutEffect(() => {
    if (status !== "unlocked") return;
    open.current = true;
    return () => {
      open.current = false;
      latestRequest.current += 1;
      cleanupRef.current?.clear();
    };
  }, [status]);

  // The clipboard can be written only with focus, so without it the clearing waits once for the return to the tab. What
  // is in it is not checked (readText needs a permission), so it is overwritten unconditionally. false = the vault
  // locked or the screen disappeared during the write (cleared at once). The desktop app needs no focus and clears only
  // the secret itself.
  function scheduleClear(): boolean {
    if (cleanupRef.current) clearTimeout(cleanupRef.current.timer);
    // "Czyść schowek" turned off: nothing is planned (after a lock during copying it is cleared anyway)
    if (!settings.clearClipboard && open.current) {
      cleanupRef.current = null;
      return true;
    }
    const desktop = desktopBridge();
    void desktop?.secretCopied().catch(() => {});
    const plan = {
      timer: setTimeout(() => plan.clear(true), CLIPBOARD_MS),
      clear: (afterTimeout = false) => {
        clearTimeout(plan.timer);
        if (cleanupRef.current === plan) cleanupRef.current = null;
        if (desktop) {
          void desktop.clearSecret().then(
            (cleared) => cleared && afterTimeout && toast("Schowek wyczyszczony"),
            () => {},
          );
          return;
        }
        const writeEmpty = async () => {
          try {
            await navigator.clipboard.writeText("");
            if (afterTimeout) toast("Schowek wyczyszczony");
          } catch {
            // The clipboard is not available: nothing more can be done
          }
        };
        if (document.hasFocus()) void writeEmpty();
        else window.addEventListener("focus", () => void writeEmpty(), { once: true });
      },
    };
    cleanupRef.current = plan;
    if (!open.current) plan.clear();
    return open.current;
  }

  return async (read, done) => {
    const requestId = ++latestRequest.current;
    // A newer copy wins, also when the older one takes longer to decrypt
    const isCurrent = () => requestId === latestRequest.current && open.current;
    try {
      const text = await read();
      if (text === null || !isCurrent()) return false;
      await navigator.clipboard.writeText(text);
    } catch {
      if (isCurrent()) toast.error(NOT_COPIED);
      return false;
    }
    if (!scheduleClear()) return false;
    announce(`Skopiowano ${done}${settings.clearClipboard ? " · schowek wyczyścimy za 30 s" : ""}`);
    return true;
  };
}
