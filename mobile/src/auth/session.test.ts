import { createHash } from "crypto";

import type { PhoneSession } from "@/features/phone/contract";

const mockValues = new Map<string, string>();
let mockLocked = false;
jest.mock("./storage", () => ({
  removeSharedFiles: jest.fn(),
  storage: {
    getItem: async (name: string) => {
      if (mockLocked) throw new Error("User interaction is not allowed");
      return mockValues.get(name) ?? null;
    },
    setItem: async (name: string, value: string) => void mockValues.set(name, value),
    removeItem: async (name: string) => void mockValues.delete(name),
    removeAll: async (prefix: string) => [...mockValues.keys()].filter((name) => name.startsWith(prefix)).forEach((name) => mockValues.delete(name)),
  },
}));

const mockForgetFaceKey = jest.fn(async () => {});
jest.mock("~/vault/face-key", () => ({ forgetFaceKey: () => mockForgetFaceKey() }));

jest.mock("expo-crypto", () => {
  const { createHash, randomBytes } = jest.requireActual("crypto");
  return { getRandomBytes: (count: number) => new Uint8Array(randomBytes(count)), digestStringAsync: async (_: string, text: string) => createHash("sha256").update(text).digest("base64"), CryptoDigestAlgorithm: {}, CryptoEncoding: {} };
});

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = (id: string, seconds: number) => `${encode({ alg: "HS256" })}.${encode({ sub: "u1", id, exp: Math.floor(Date.now() / 1000) + seconds })}.${encode({ s: 1 })}`;
const FRESH = token("fresh", 3600);
const user = { id: "u1", email: "mejson@example.com" };
const saveSession = (access: string, seconds = 3600) =>
  mockValues.set("session", JSON.stringify({ access_token: access, refresh_token: "r1", token_type: "bearer", expires_in: seconds, expires_at: Math.floor(Date.now() / 1000) + seconds, user }));

const active = { stage: "active", deletionRequestedAt: null, isOnboarded: true };
const OFFLINE = Symbol();
type Reply = [number, unknown] | typeof OFFLINE;
let holdLogout: Promise<void> | null = null;
let replies: { server: Reply[]; refresh: Reply; user: Reply };
const calls: { path: string; token: string | null }[] = [];

function load() {
  let session!: typeof import("./session");
  jest.isolateModules(() => {
    session = require("./session");
  });
  return session;
}

beforeEach(() => {
  mockValues.clear();
  calls.length = 0;
  replies = { server: [[200, { result: active }]], refresh: [200, { access_token: FRESH, refresh_token: "r2", token_type: "bearer", expires_in: 3600, user }], user: [200, user] };
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    calls.push({ path, token: new Headers(init?.headers).get("authorization") });
    const reply = path === "/auth/v1/token" ? replies.refresh : path === "/auth/v1/user" ? replies.user : path === "/auth/v1/logout" ? ([204, null] as Reply) : replies.server.length > 1 ? replies.server.shift()! : replies.server[0];
    if (path === "/auth/v1/logout") await holdLogout;
    if (reply === OFFLINE) throw new TypeError("Network request failed");
    return new Response(reply[1] === null ? null : JSON.stringify(reply[1]), { status: reply[0], headers: { "content-type": "application/json" } });
  }) as typeof fetch;
});

test("without a saved session the phone asks to sign in, and does not call anyone", async () => {
  const { startSession, currentAccount } = load();
  await startSession();
  expect(currentAccount()).toEqual({ status: "out" });
  expect(calls).toEqual([]);
});

test("without the internet the last known account opens the app", async () => {
  saveSession(token("old", 3600));
  mockValues.set("account", JSON.stringify({ email: user.email, ...active }));
  replies.server = [OFFLINE];
  const { startSession, currentAccount } = load();
  await startSession();
  expect(currentAccount()).toMatchObject({ status: "in", stage: "active", greeting: null });
  expect(mockValues.has("session")).toBe(true);
});

test("an outage does not sign out", async () => {
  saveSession(token("old", 3600));
  replies.server = [[503, { code: "unavailable" }]];
  const { startSession, currentAccount } = load();
  await startSession();
  expect(currentAccount()).toEqual({ status: "unknown" });
  expect(mockValues.has("session")).toBe(true);
});

test("a refused token is refreshed once and the call repeated", async () => {
  saveSession(token("old", 3600));
  replies.server = [[401, { code: "session" }], [200, { result: active }]];
  const { startSession, currentAccount } = load();
  await startSession();
  expect(currentAccount()).toMatchObject({ status: "in", email: user.email });
  expect(calls.at(-1)!.token).toBe(`Bearer ${FRESH}`);
});

test("a session ended on another device signs this phone out", async () => {
  saveSession(token("old", 3600));
  mockValues.set("account", JSON.stringify({ email: user.email, ...active }));
  replies.server = [[401, { code: "session" }]];
  replies.refresh = [400, { error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" }];
  const { startSession, currentAccount } = load();
  await startSession();
  expect(currentAccount()).toEqual({ status: "out" });
  expect(mockValues.size).toBe(0);
});

test("a refused token without the internet to refresh it stays", async () => {
  saveSession(token("old", 3600));
  replies.server = [[401, { code: "session" }]];
  replies.refresh = OFFLINE;
  const { startSession, currentAccount } = load();
  jest.useFakeTimers();
  const start = startSession();
  await jest.advanceTimersByTimeAsync(60_000);
  await start;
  jest.useRealTimers();
  expect(currentAccount()).toEqual({ status: "unknown" });
  expect(mockValues.has("session")).toBe(true);
});

test("a keychain that does not open now does not sign out, and the next try works", async () => {
  saveSession(token("old", 3600));
  mockLocked = true;
  const { startSession, refreshAccount, currentAccount } = load();
  await startSession();
  await refreshAccount();
  expect(currentAccount()).toEqual({ status: "unknown" });
  mockLocked = false;
  await refreshAccount();
  expect(currentAccount()).toMatchObject({ status: "in" });
});

test("signing in saves the session and greets, signing out leaves nothing, also after a late answer", async () => {
  const { openSession, currentAccount, finishGreeting, signOut, refreshAccount } = load();
  const session: PhoneSession = { ok: true, accessToken: FRESH, refreshToken: "r1" };
  expect(await openSession(session)).toBe(true);
  expect(currentAccount()).toEqual({ status: "in", userId: user.id, email: user.email, ...active, greeting: "today" });
  finishGreeting();
  expect(currentAccount()).toMatchObject({ greeting: null });
  const late = refreshAccount();
  await signOut();
  await late;
  expect(currentAccount()).toEqual({ status: "out" });
  expect(mockValues.size).toBe(0);
});

test("a crowded sign-in server does not sign out", async () => {
  saveSession(token("old", 3600));
  replies.server = [[401, { code: "session" }]];
  replies.refresh = [429, { error_code: "over_request_rate_limit", msg: "Too many requests" }];
  const { startSession, currentAccount } = load();
  jest.useFakeTimers();
  const start = startSession();
  await jest.advanceTimersByTimeAsync(60_000);
  await start;
  jest.useRealTimers();
  expect(currentAccount()).toEqual({ status: "unknown" });
  expect(mockValues.has("session")).toBe(true);
});

test("a slow goodbye to the server does not touch the next account", async () => {
  const { openSession, signOut, currentAccount } = load();
  await openSession({ ok: true, accessToken: token("a", 3600), refreshToken: "a" });
  let release = () => {};
  holdLogout = new Promise((resolve) => (release = resolve));
  void signOut();
  expect(await openSession({ ok: true, accessToken: token("b", 3600), refreshToken: "b" })).toBe(true);
  release();
  await new Promise((resolve) => setTimeout(resolve, 10));
  holdLogout = null;
  expect(JSON.parse(mockValues.get("session")!).refresh_token).toBe("b");
  expect(currentAccount()).toMatchObject({ status: "in" });
});

test("a call of the previous account is never repeated as the next one", async () => {
  const { openSession, signOut, run } = load();
  await openSession({ ok: true, accessToken: token("a", 3600), refreshToken: "a" });
  let answerLate = () => {};
  const server = global.fetch;
  global.fetch = jest.fn(() => new Promise<Response>((resolve) => (answerLate = () => resolve(new Response('{"code":"session"}', { status: 401 })))));
  const late = run("accountState");
  await new Promise((resolve) => setTimeout(resolve, 10));
  global.fetch = server;
  await signOut();
  await openSession({ ok: true, accessToken: token("b", 3600), refreshToken: "b" });
  const before = calls.length;
  answerLate();
  expect(await late).toEqual({ ok: false, code: "session" });
  expect(calls).toHaveLength(before);
});

test("a session that ended by itself keeps unsent changes, signing out does not", async () => {
  const files = () => [...mockValues.keys()].filter((name) => /^(changes|screen)-/.test(name));
  const open = async () => {
    saveSession(token("old", 3600));
    mockValues.set("changes-u1", "[]");
    mockValues.set("screen-1", "{}");
    const session = load();
    await session.startSession();
    return session;
  };
  replies.server = [[401, { code: "session" }]];
  replies.refresh = [400, { error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" }];
  await open();
  expect(files()).toEqual(["changes-u1"]);

  replies.server = [[200, { result: active }]];
  const session = await open();
  await session.signOut();
  expect(files()).toEqual([]);
});

test("a question refused for its token is asked once more with a new one", async () => {
  saveSession(token("old", 3600));
  const { startSession, request } = load();
  await startSession();
  calls.length = 0;
  replies.server = [[401, { code: "session" }], [200, { fine: true }]];
  const response = await request("/api/rozmowy", { kind: "new" });
  expect(await response.json()).toEqual({ fine: true });
  expect(calls.filter(({ path }) => path === "/api/rozmowy").map((made) => made.token)).toEqual([expect.any(String), `Bearer ${FRESH}`]);
});

test("a question without a connection fails and signs nobody out", async () => {
  saveSession(token("old", 3600));
  const { startSession, request, currentAccount } = load();
  await startSession();
  replies.server = [OFFLINE];
  await expect(request("/api/rozmowy")).rejects.toThrow();
  expect(currentAccount().status).toBe("in");
});

test("a code from Google opens a session only with the half kept on this phone, and only once", async () => {
  const { providerPage, openWithCode, currentAccount } = load();
  expect(await openWithCode("from-a-stranger")).toBeNull();
  expect(calls).toEqual([]);

  const page = new URL(await providerPage("google", "pl.rhytm.app://konto"));
  const verifier = mockValues.get("sign-in")!;
  expect(verifier).toMatch(/^[0-9a-f]{96}$/);
  expect(page.href).not.toContain(verifier);
  expect(page.searchParams.get("code_challenge")).toBe(createHash("sha256").update(verifier).digest("base64url"));

  expect(await openWithCode("code")).toBe(true);
  const sent = jest.mocked(global.fetch).mock.calls.find(([url]) => String(url).endsWith("grant_type=pkce"))!;
  expect(JSON.parse(sent[1]!.body as string)).toEqual({ auth_code: "code", code_verifier: verifier });
  expect(currentAccount()).toMatchObject({ status: "in", greeting: "today" });
  expect(mockValues.has("sign-in")).toBe(false);
});

test("a refused code signs nobody in", async () => {
  const { providerPage, openWithCode, startSession, currentAccount } = load();
  await startSession();
  await providerPage("google", "pl.rhytm.app://konto");
  replies.refresh = [400, { error_code: "bad_code_verifier" }];
  expect(await openWithCode("code")).toBe(false);
  expect(currentAccount()).toEqual({ status: "out" });
});

test("a late code does not replace the account that was opened meanwhile, and signing out forgets it", async () => {
  const { providerPage, openWithCode, openSession, signOut, currentAccount } = load();
  await providerPage("google", "pl.rhytm.app://konto");
  const late = openWithCode("late");
  await openSession({ ok: true, accessToken: FRESH, refreshToken: "mail" });
  await late;
  expect(currentAccount()).toMatchObject({ status: "in" });
  expect(calls.filter(({ path }) => path === "/api/telefon")).toHaveLength(1);
  await providerPage("google", "pl.rhytm.app://konto");
  await signOut();
  expect(await openWithCode("later")).toBeNull();
});
