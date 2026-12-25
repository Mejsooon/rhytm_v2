import { GoTrueClient, isAuthRetryableFetchError } from "@supabase/auth-js";
import * as Crypto from "expo-crypto";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

import type { AccountStage, PhoneFunctions, PhoneSession } from "@/features/phone/contract";

import { AGENT, APP_HEADERS, call, type CallResult, ORIGIN, requireUpdate } from "~/api/call";

import { forgetFaceKey } from "~/vault/face-key";

import { removeSharedFiles, storage } from "./storage";

// Public by design, the web sends the same key to every browser. RLS guards the data.
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "https://yazntcoocfxfxqqevxoh.supabase.co";
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? "sb_publishable_ACO0yl-Qu_-C-s5HKTPX2Q_TUEVNIHK";
const SESSION = "session";
const ACCOUNT = "account";
// The half of a code from Google or Apple that never leaves this phone (PKCE)
const VERIFIER = "sign-in";

type Known = { userId: string; email: string; stage: AccountStage; deletionRequestedAt: string | null; isOnboarded: boolean };
// Shown once before the app opens
export type Greeting = "today" | "noHealth" | "restored" | "notify";
export type Account =
  | { status: "loading" }
  | { status: "out" }
  // Signed in, but the server has not yet said how far the account is
  | { status: "unknown" }
  | ({ status: "in"; greeting: Greeting | null } & Known);

// The library ends the session at a 429 of a refresh, though many phones share one address. As a 503 it tries later.
const patientFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  return response.status === 429 ? new Response("{}", { status: 503 }) : response;
};

// Refreshes the session, ends it, and signs in with Google and Apple. An e-mail and a password go through the rhytm server.
const auth = new GoTrueClient({
  url: `${SUPABASE_URL}/auth/v1`,
  headers: { apikey: SUPABASE_KEY, "User-Agent": AGENT },
  storage,
  storageKey: SESSION,
  detectSessionInUrl: false,
  fetch: patientFetch,
});

let account: Account = { status: "loading" };
// Grows when a session begins or ends, so that a late answer of the previous one changes nothing
let generation = 0;
const listeners = new Set<() => void>();

function set(next: Account) {
  account = next;
  listeners.forEach((listener) => listener());
}

export const currentAccount = () => account;

// Empty until the server or the saved account says whose phone this is
export const accountOwner = (of: Account) => (of.status === "in" && of.userId ? of.userId : null);

export function onAccount(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useAccount = () => useSyncExternalStore(onAccount, currentAccount, currentAccount);

let leaving: Promise<void> = Promise.resolve();

async function forget(keepChanges: boolean) {
  const saved = await storage.getItem(SESSION).catch(() => null);
  removeSharedFiles();
  await Promise.allSettled([storage.removeItem(SESSION), storage.removeItem(ACCOUNT), storage.removeItem(VERIFIER), storage.removeAll("screen-"), storage.removeAll("vault-"), forgetFaceKey(), ...(keepChanges ? [] : [storage.removeAll("changes-"), storage.removeAll("workouts-")])]);
  // The server hears about it when it can. Nobody waits for that.
  if (saved) void auth.admin.signOut((JSON.parse(saved) as { access_token: string }).access_token, "local").catch(() => {});
}

// Also without the internet: the session leaves this phone at once. `keepChanges`: the session ended by itself, so
// nobody was warned about unsent changes. They wait for the same account (data/changes.ts).
export function signOut({ keepChanges = false } = {}): Promise<void> {
  generation += 1;
  set({ status: "out" });
  leaving = forget(keepChanges);
  return leaving;
}

// "offline": the session may be good, it just cannot be refreshed now
async function getToken(): Promise<{ token: string } | "none" | "offline"> {
  // A keychain that does not open now says nothing about the session
  const found = await auth.getSession().catch(() => null);
  if (!found) return "offline";
  const { data, error } = found;
  if (data.session) return { token: data.session.access_token };
  return error && isAuthRetryableFetchError(error) ? "offline" : "none";
}

export async function getAccessToken(): Promise<string | null> {
  const found = await getToken();
  return typeof found === "string" ? null : found.token;
}

// After the server refused the token. "session": the account has changed in the meantime, "none": the session has ended
async function renew(current: number): Promise<{ token: string } | "session" | "none" | "offline"> {
  const refreshed = await auth.refreshSession().catch(() => null);
  if (current !== generation) return "session";
  if (!refreshed) return "offline";
  const { data, error } = refreshed;
  if (error && isAuthRetryableFetchError(error)) return "offline";
  return data.session ? { token: data.session.access_token } : "none";
}

const READ_MS = 30_000;
// The routes of the web that are not a function: the conversations, whose answers come as a stream. Throws when there is
// no connection. A question has no time limit, because its answer can take minutes. Bytes are a voice message.
export async function request(path: string, question?: object | Uint8Array<ArrayBuffer>, signal?: AbortSignal): Promise<Response> {
  const current = generation;
  const end = async (reason: string): Promise<never> => {
    if (reason === "none" && current === generation) await signOut({ keepChanges: true });
    throw new Error(reason);
  };
  const ask = async (token: string) => {
    const abort = new AbortController();
    const timer = question ? undefined : setTimeout(() => abort.abort(), READ_MS);
    const isSound = question instanceof Uint8Array;
    const response = await fetch(`${ORIGIN}${path}`, {
      method: question ? "POST" : "GET",
      credentials: "omit",
      headers: { ...APP_HEADERS, Authorization: `Bearer ${token}`, ...(question && { "Content-Type": isSound ? "audio/wav" : "application/json" }) },
      ...(question && { body: isSound ? question : JSON.stringify(question) }),
      signal: signal ?? abort.signal,
    }).finally(() => clearTimeout(timer));
    if (response.status === 426) requireUpdate();
    if (current !== generation) throw new Error("session");
    return response;
  };
  const found = await getToken();
  if (typeof found === "string") return end(found);
  const response = await ask(found.token);
  if (response.status !== 401) return response;
  const renewed = await renew(current);
  return typeof renewed === "string" ? end(renewed) : ask(renewed.token);
}

// Calls the server as the signed-in user. A session that has really ended signs the phone out; an outage does not.
export async function run<Name extends keyof PhoneFunctions>(name: Name, ...args: Parameters<PhoneFunctions[Name]>): Promise<CallResult<ReturnType<PhoneFunctions[Name]>>> {
  const current = generation;
  const end = async () => {
    if (current === generation) await signOut({ keepChanges: true });
  };
  const found = await getToken();
  if (found === "offline") return { ok: false, code: "offline" };
  if (found === "none") {
    await end();
    return { ok: false, code: "session" };
  }
  let answer = await call(found.token, name, ...args);
  if (current !== generation) return { ok: false, code: "session" };
  if (!answer.ok && answer.code === "session") {
    const renewed = await renew(current);
    // Never repeated as the next account
    if (renewed === "session" || renewed === "offline") return { ok: false, code: renewed };
    if (renewed !== "none") answer = await call(renewed.token, name, ...args);
    if (!answer.ok && answer.code === "session") await end();
  }
  // The account changed on another device
  if (!answer.ok && (answer.code === "start" || answer.code === "onboarding" || answer.code === "deleting")) void refreshAccount();
  return answer;
}

// Asks the server how far the account is. Without an answer the last known state stays.
export async function refreshAccount(greeting: Greeting | null = null): Promise<void> {
  const current = generation;
  const answer = await run("accountState");
  if (current !== generation) return;
  if (!answer.ok || !("result" in answer)) {
    if (account.status !== "out" && account.status !== "in") set({ status: "unknown" });
    return;
  }
  const { data } = await auth.getSession();
  const user = data.session?.user;
  // The token may have expired in between, and the owner of the unsent changes must not be forgotten
  const before = account.status === "in" ? account : null;
  const known: Known = { ...answer.result, userId: user?.id ?? before?.userId ?? "", email: user?.email ?? before?.email ?? "" };
  if (current !== generation) return;
  await storage.setItem(ACCOUNT, JSON.stringify(known)).catch(() => {});
  if (current !== generation) return storage.removeItem(ACCOUNT);
  const shown = account.status === "in" ? account.greeting : null;
  set({ status: "in", ...known, greeting: known.stage === "active" ? (greeting ?? shown) : null });
}

let entering: Promise<unknown> = Promise.resolve();

// Returns false when the session did not open. One at a time: a late answer of Google must not replace the account that
// was opened with an e-mail meanwhile.
function enter(open: () => Promise<{ error: unknown }>): Promise<boolean> {
  const turn = entering.then(() => enterNow(open));
  entering = turn.catch(() => {});
  return turn;
}

async function enterNow(open: () => Promise<{ error: unknown }>): Promise<boolean> {
  // The previous account clears the same files
  await leaving;
  if (account.status === "in" || account.status === "unknown") return true;
  const opened = await open().catch(() => null);
  if (!opened || opened.error) return false;
  generation += 1;
  set({ status: "unknown" });
  void storage.removeItem(VERIFIER).catch(() => {});
  await refreshAccount("today");
  return true;
}

export const openSession = ({ accessToken, refreshToken }: PhoneSession) => enter(() => auth.setSession({ access_token: accessToken, refresh_token: refreshToken }));
export const openWithAppleToken = (token: string, nonce: string) => enter(() => auth.signInWithIdToken({ provider: "apple", token, nonce }));

const withTimeLimit = () => {
  const abort = new AbortController();
  setTimeout(() => abort.abort(), READ_MS);
  return abort.signal;
};

// Where the user confirms who they are. The verifier is made here, because the library falls back to Math.random and
// sends it openly where there is no WebCrypto, as on a phone.
export async function providerPage(provider: "google" | "apple", redirectTo: string): Promise<string> {
  const verifier = Array.from(Crypto.getRandomBytes(48), (byte) => byte.toString(16).padStart(2, "0")).join("");
  await storage.setItem(VERIFIER, verifier);
  const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 });
  const challenge = hash.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return `${SUPABASE_URL}/auth/v1/authorize?${new URLSearchParams({ provider, redirect_to: redirectTo, code_challenge: challenge, code_challenge_method: "s256" })}`;
}

// null: nobody on this phone is waiting for a code, so it is old or from a stranger
export async function openWithCode(code: string): Promise<boolean | null> {
  const verifier = await storage.getItem(VERIFIER).catch(() => null);
  if (!verifier) return null;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=pkce`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "User-Agent": AGENT, "Content-Type": "application/json" },
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
    signal: withTimeLimit(),
  }).catch(() => null);
  if (!response?.ok) return false;
  await storage.removeItem(VERIFIER);
  const { access_token: accessToken, refresh_token: refreshToken } = (await response.json()) as { access_token: string; refresh_token: string };
  return openSession({ ok: true, accessToken, refreshToken });
}

// Throws without the internet
export async function isProviderOn(provider: "google" | "apple"): Promise<boolean> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY }, signal: withTimeLimit() });
  if (!response.ok) throw new Error("settings");
  return ((await response.json()) as { external?: Record<string, boolean> }).external?.[provider] === true;
}

export function finishGreeting(next: Greeting | null = null) {
  if (account.status === "in") set({ ...account, greeting: next });
}

// The last known account opens the app at once, also without the internet, and the server corrects it
export async function startSession(): Promise<void> {
  removeSharedFiles();
  // A phone that cannot open its keychain right now has not lost the session
  const read = await Promise.all([storage.getItem(SESSION), storage.getItem(ACCOUNT)]).catch(() => null);
  if (!read) return set({ status: "unknown" });
  const [session, saved] = read;
  if (!session) {
    // An iPhone keeps its keychain after the app was removed
    void forgetFaceKey();
    return set({ status: "out" });
  }
  if (saved) set({ status: "in", greeting: null, ...(JSON.parse(saved) as Known) });
  await refreshAccount();
}

// Timers stop in the background, so the session is refreshed on return
export function watchApp() {
  const subscription = AppState.addEventListener("change", (state) => {
    if (state !== "active") return void auth.stopAutoRefresh();
    void auth.startAutoRefresh();
    if (account.status === "in" || account.status === "unknown") void refreshAccount();
  });
  return () => subscription.remove();
}
