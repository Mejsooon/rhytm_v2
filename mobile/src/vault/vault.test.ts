import { webcrypto } from "node:crypto";
import { AppState } from "react-native";

import { createVaultMaterial, rewrapVault, type VaultMaterial } from "@/features/vault/crypto";
import type { VaultResponse } from "@/features/vault/get-vault";

const PASSWORD = "Lawa7 kwadrat#zebra Mgla";
const NEXT = "Wrona9 trojkat&sowa Piach";
const DAY = 24 * 60 * 60 * 1000;

const mockFiles = new Map<string, string>();
const mockRun = jest.fn();
const mockFace: { saved: string | null; next: "read" | "cancelled" | "gone"; canUse: boolean } = { saved: null, next: "read", canUse: true };
let mockAccount: object;
let mockOnline: boolean;
const mockWatchers = new Set<() => void>();
jest.mock("./turn-on-crypto", () => ({ turnOnCrypto: () => true }));
jest.mock("~/data/freshness", () => ({ markChanged: () => {} }));
jest.mock("~/data/network", () => ({ isOnline: () => mockOnline }));
jest.mock("~/auth/storage", () => ({ storage: { getItem: async (name: string) => mockFiles.get(name) ?? null, setItem: async (name: string, value: string) => void mockFiles.set(name, value) } }));
jest.mock("~/auth/session", () => ({
  run: (...args: unknown[]) => mockRun(...args),
  currentAccount: () => mockAccount,
  accountOwner: (account: { userId?: string }) => account.userId ?? null,
  onAccount: (listener: () => void) => (mockWatchers.add(listener), () => mockWatchers.delete(listener)),
}));
jest.mock("./face-key", () => ({
  canUseFace: () => mockFace.canUse,
  forgetFaceKey: async () => void (mockFace.saved = null),
  saveFaceKey: async (value: string) => ((mockFace.saved = value), true),
  readFaceKey: async () => (mockFace.next !== "read" ? mockFace.next : mockFace.saved ? { value: mockFace.saved } : "gone"),
}));

let vault: typeof import("./vault");
let stop: () => void;
let leave: (state: string) => void;
let material: VaultMaterial;
let server: VaultResponse;
const settings = { lockMin: 5 as const, clearClipboard: true, askOnReveal: false };
const receive = () => vault.receiveVault(structuredClone(server), Date.now());
const later = (ms: number) => jest.setSystemTime(Date.now() + ms);
let state: () => ReturnType<typeof vault.useVault>;

beforeAll(async () => {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true, writable: true });
  ({ material } = await createVaultMaterial(PASSWORD));
});

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date("2026-12-25T10:00:00Z"), doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
  mockFiles.clear();
  mockWatchers.clear();
  Object.assign(mockFace, { saved: null, next: "read", canUse: true });
  mockAccount = { userId: "u1" };
  mockOnline = true;
  server = { ok: true, userId: "u1", settings, vault: { ...material, generation: 3, created_at: "a", updated_at: "v1" } };
  mockRun.mockReset().mockImplementation(async (name: string) => (name === "vault" ? { ok: true, result: structuredClone(server) } : { ok: true, result: { ok: true } }));
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    leave = listener as never;
    return { remove: () => {} } as never;
  });
  jest.isolateModules(() => {
    jest.doMock("react", () => ({ ...jest.requireActual("react"), useSyncExternalStore: (_: unknown, get: () => unknown) => get() }));
    vault = require("./vault");
  });
  state = vault.useVault;
  stop = vault.watchVault();
  await receive();
});
afterEach(() => {
  vault.lockVault("button");
  stop();
  jest.useRealTimers();
});

test("the master password opens the vault, and leaving the app closes it", async () => {
  expect(state().status).toBe("locked");
  expect(await vault.unlockVault(PASSWORD)).toEqual({ ok: true });
  const secret = await vault.encrypt("tajne");
  expect(secret.g).toBe(3);
  expect(await vault.decrypt(secret)).toBe("tajne");
  leave("inactive");
  expect(state().status).toBe("unlocked");
  leave("background");
  expect(state()).toMatchObject({ status: "locked", lockedBy: "left" });
  expect(await vault.decrypt(secret)).toBeNull();
});

test("a lock while the password is being checked wins", async () => {
  const opening = vault.unlockVault(PASSWORD);
  leave("background");
  expect((await opening).ok).toBe(false);
  expect(state().status).toBe("locked");
});

test("five wrong passwords stop the vault for five minutes, also after a new start and without the internet", async () => {
  mockOnline = false;
  for (const left of [4, 3, 2]) expect(await vault.unlockVault("nie to")).toMatchObject({ reason: "wrong", message: `To nie to hasło. Zostały ${left} próby.` });
  expect(await vault.unlockVault("nie to")).toMatchObject({ message: "To nie to hasło. Została 1 próba." });
  expect(await vault.unlockVault("nie to")).toMatchObject({ reason: "blocked", message: "Za dużo prób. Spróbuj ponownie za 5 minut." });
  expect(await vault.unlockVault(PASSWORD)).toMatchObject({ reason: "blocked" });
  expect(JSON.parse(mockFiles.get("vault-u1")!).attempts).toEqual({ left: 0, until: Date.now() + 300_000 });
  later(300_000);
  expect(await vault.unlockVault(PASSWORD)).toEqual({ ok: true });
});

test("leaving the app while the server is asked does not give an attempt back", async () => {
  mockRun.mockImplementation(() => new Promise(() => {}));
  void vault.unlockVault("nie to");
  while (mockRun.mock.calls.length === 0) await new Promise(setImmediate);
  leave("background");
  expect(state().attempts.left).toBe(4);
  expect(JSON.parse(mockFiles.get("vault-u1")!).attempts.left).toBe(4);
});

test("a password changed on another device does not take an attempt", async () => {
  const changed = (await rewrapVault(PASSWORD, NEXT, material))!;
  server.vault = { ...server.vault!, ...changed, updated_at: "v2" };
  expect(await vault.unlockVault(NEXT)).toEqual({ ok: true });
  expect(state().attempts).toEqual({ left: 5, until: null });
});

describe("a face", () => {
  const turnOn = async () => {
    expect(await vault.turnOnFace(PASSWORD)).toEqual({ ok: true });
    vault.lockVault("button");
  };

  test("opens the vault for fourteen days, and then the master password starts them again", async () => {
    await turnOn();
    later(14 * DAY - 1);
    expect(await vault.unlockWithFace()).toBe("ok");
    vault.lockVault("button");
    later(1);
    expect(await vault.unlockWithFace()).toBe("password");
    expect(mockFace.saved).toBeNull();
    expect(state().face).toEqual({ canUse: true, isOn: true, isReady: false });
    await vault.unlockVault(PASSWORD);
    await new Promise(setImmediate);
    vault.lockVault("button");
    expect(await vault.unlockWithFace()).toBe("ok");
  });

  test("the clock moved back does not make it last longer", async () => {
    await turnOn();
    later(-DAY);
    expect(await vault.unlockWithFace()).toBe("password");
  });

  test("the key is gone after a new face, a changed password, a reset, and when it is turned off", async () => {
    await turnOn();
    mockFace.next = "gone";
    expect(await vault.unlockWithFace()).toBe("password");
    expect(state().face.isReady).toBe(false);

    mockFace.next = "read";
    await turnOn();
    server.vault = { ...server.vault!, updated_at: "v2" };
    later(1);
    await receive();
    expect(mockFace.saved).toBeNull();

    await turnOn();
    await vault.resetVault();
    expect(mockFace.saved).toBeNull();
    expect(state()).toMatchObject({ status: "none", face: { isOn: false } });

    later(1);
    await receive();
    await turnOn();
    vault.turnOffFace();
    expect(mockFace.saved).toBeNull();
  });

  test("leaving the app during the question closes the vault", async () => {
    await turnOn();
    await vault.unlockVault(PASSWORD);
    await new Promise(setImmediate);
    const asking = vault.confirmWithFace();
    leave("background");
    leave("active");
    expect(await asking).toBe(false);
    expect(state().status).toBe("locked");
  });

  test("a cancelled question changes nothing", async () => {
    await turnOn();
    mockFace.next = "cancelled";
    expect(await vault.unlockWithFace()).toBe("cancelled");
    expect(state().face.isReady).toBe(true);
  });
});

test("the vault closes after five minutes without a touch", async () => {
  await vault.unlockVault(PASSWORD);
  jest.advanceTimersByTime(299_000);
  vault.touchVault();
  jest.advanceTimersByTime(299_000);
  expect(state().status).toBe("unlocked");
  jest.advanceTimersByTime(1_000);
  expect(state()).toMatchObject({ status: "locked", lockedBy: "idle" });
});

test("an unsaved form comes back after a lock, and is lost with a vault made anew", async () => {
  await vault.unlockVault(PASSWORD);
  await vault.saveDraft("szkic");
  vault.lockVault("left");
  expect(await vault.readDraft()).toBeNull();
  await vault.unlockVault(PASSWORD);
  expect(await vault.readDraft()).toBe("szkic");
  server.vault = { ...server.vault!, generation: 4, updated_at: "v2" };
  later(1);
  await receive();
  expect(state().status).toBe("locked");
  expect(vault.hasDraft()).toBe(false);
  expect(vault.takeDraftLoss()).toBe(true);
});

test("an older copy does not bring back what has changed since", async () => {
  await vault.unlockVault(PASSWORD);
  await vault.resetVault();
  await vault.receiveVault(server, Date.now() - 1000);
  expect(state().status).toBe("none");
});

test("a new vault is opened at once, and a lost answer asks to open it", async () => {
  server.vault = null;
  later(1);
  await receive();
  expect(state().status).toBe("none");
  let made: VaultMaterial | null = null;
  mockRun.mockImplementation(async (name: string, input: VaultMaterial) => {
    if (name === "createVault") server.vault = { ...(made = input), generation: 5, created_at: "a", updated_at: "v5" };
    return name === "createVault" ? { ok: true, result: { ok: true, generation: 5 } } : { ok: true, result: structuredClone(server) };
  });
  expect(await vault.setUpVault("slabe", true)).toMatchObject({ ok: false });
  expect(await vault.setUpVault(PASSWORD, true)).toEqual({ ok: true });
  expect(made).not.toBeNull();
  expect(state()).toMatchObject({ status: "unlocked", updatedAt: "v5", face: { isReady: true } });

  vault.lockVault("button");
  mockRun.mockImplementation(async (name: string) => (name === "createVault" ? { ok: false, code: "offline" } : { ok: true, result: structuredClone(server) }));
  expect(await vault.setUpVault(NEXT, false)).toMatchObject({ reason: "exists" });
});

test("a refused setting goes back", async () => {
  mockRun.mockImplementation(async (name: string) => (name === "saveVaultSettings" ? { ok: true, result: { ok: false, message: "Nie" } } : { ok: false, code: "offline" }));
  const saving = vault.saveVaultSettings({ lockMin: 60 });
  expect(state().settings.lockMin).toBe(60);
  expect(await saving).toEqual({ ok: false, message: "Nie" });
  expect(state().settings.lockMin).toBe(5);
});

test("nothing of one account is left for the next", async () => {
  await vault.unlockVault(PASSWORD);
  await vault.saveDraft("szkic");
  mockAccount = {};
  mockWatchers.forEach((listener) => listener());
  expect(state().status).toBe("loading");
  expect(vault.hasDraft()).toBe(false);
  await receive();
  expect(state().status).toBe("loading");
});
