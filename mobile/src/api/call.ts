import { useSyncExternalStore } from "react";

import { PHONE_PATH, VERSION_HEADER, type PhoneFunctions, type RefusalCode } from "@/features/phone/contract";

import app from "../../app.json";

const ORIGIN = process.env.EXPO_PUBLIC_RHYTM_URL ?? "https://rhytm-v2.vercel.app";
const TIMEOUT_MS = 30_000;

// "offline" also covers a lost answer: the server may have saved the change
export type CallResult<Result> = { ok: true; result: Result } | { ok: true; redirect: string } | { ok: false; code: RefusalCode | "offline" };

let tooOld = false;
const listeners = new Set<() => void>();

// The server no longer talks to this version. Nothing undoes it but a new app.
export function requireUpdate() {
  tooOld = true;
  listeners.forEach((listener) => listener());
}

export function useTooOld(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => tooOld,
    () => false,
  );
}

// Runs a function of the web's server as the owner of the token
export async function call<Name extends keyof PhoneFunctions>(
  token: string,
  name: Name,
  ...args: Parameters<PhoneFunctions[Name]>
): Promise<CallResult<ReturnType<PhoneFunctions[Name]>>> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${ORIGIN}${PHONE_PATH}`, {
      method: "POST",
      credentials: "omit",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", [VERSION_HEADER]: app.expo.version },
      body: JSON.stringify({ name, args }),
      signal: abort.signal,
    });
    if (response.status === 426) requireUpdate();
    // An error page of the hosting is not JSON
    const body = await response.json().catch(() => ({ code: "server" }));
    if (!response.ok) return { ok: false, code: body.code ?? "server" };
    return "redirect" in body ? { ok: true, redirect: body.redirect } : "result" in body ? { ok: true, result: body.result } : { ok: false, code: "server" };
  } catch {
    return { ok: false, code: "offline" };
  } finally {
    clearTimeout(timer);
  }
}
