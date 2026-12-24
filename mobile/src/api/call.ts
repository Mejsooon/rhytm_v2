import { Platform } from "react-native";
import { useSyncExternalStore } from "react";

import { PHONE_ACCOUNT_PATH, PHONE_AGENT, PHONE_PATH, VERSION_HEADER, type PhoneAccountFunctions, type PhoneFunctions, type RefusalCode } from "@/features/phone/contract";

import app from "../../app.json";

export const ORIGIN = process.env.EXPO_PUBLIC_RHYTM_URL ?? "https://rhytm-v2.vercel.app";
const TIMEOUT_MS = 30_000;

// The web shows it on the list of sessions
export const AGENT = `${PHONE_AGENT}${app.expo.version} (${Platform.OS === "ios" ? "iPhone" : "Android"})`;
export const APP_HEADERS = { [VERSION_HEADER]: app.expo.version, "User-Agent": AGENT };

// "offline" also covers a lost answer: the server may have saved the change
type Refused = { ok: false; code: RefusalCode | "offline" };
export type CallResult<Result> = { ok: true; result: Result } | { ok: true; redirect: string } | Refused;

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

async function send(path: string, token: string | null, name: string, args: unknown[]): Promise<CallResult<unknown>> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${ORIGIN}${path}`, {
      method: "POST",
      credentials: "omit",
      headers: { ...APP_HEADERS, "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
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

// Runs a function of the web's server as the owner of the token. Screens use run() from auth/session.ts.
export const call = <Name extends keyof PhoneFunctions>(token: string, name: Name, ...args: Parameters<PhoneFunctions[Name]>) =>
  send(PHONE_PATH, token, name, args) as Promise<CallResult<ReturnType<PhoneFunctions[Name]>>>;

// Signing in and registration, before there is a token
export const callAccount = <Name extends keyof PhoneAccountFunctions>(name: Name, ...args: Parameters<PhoneAccountFunctions[Name]>) =>
  send(PHONE_ACCOUNT_PATH, null, name, args) as Promise<{ ok: true; result: ReturnType<PhoneAccountFunctions[Name]> } | Refused>;
