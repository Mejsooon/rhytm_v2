import { useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

import { withEvent, type AccessEvent } from "@/features/passwords/access-log";
import { afterFailure, attemptsAt, type Attempts } from "@/features/vault/attempts";
import { createVaultMaterial, decryptSecret, encryptSecret, rewrapVault, unwrapDataKey, type SecretValue, type VaultMaterial } from "@/features/vault/crypto";
import type { VaultResponse } from "@/features/vault/get-vault";
import { vaultMaterialSchema } from "@/features/vault/schemas";
import { DEFAULT_VAULT_SETTINGS, type VaultSettings } from "@/features/vault/settings";
import { MASTER_MIN_STRENGTH, masterPasswordStrength } from "@/features/vault/strength";

import { accountOwner, currentAccount, onAccount, run } from "~/auth/session";
import { storage } from "~/auth/storage";
import { markChanged } from "~/data/freshness";
import { isOnline } from "~/data/network";

import { canUseFace, forgetFaceKey, readFaceKey, saveFaceKey } from "./face-key";
import { turnOnCrypto } from "./turn-on-crypto";
import { waitText } from "./wait-text";

// After this long the master password is asked for again, so that it is not forgotten
export const FACE_MS = 14 * 24 * 60 * 60 * 1000;
const VAULT_ERROR = "Nie udało się połączyć z sejfem. Spróbuj ponownie.";
const LOCKED = "Sejf został zablokowany. Spróbuj ponownie.";
const LOST = "Nie wiadomo, czy się zapisało. Sprawdź, gdy wróci internet.";

// "wrong": the attempt was counted, "blocked": five minutes of a break, "exists": there is a vault already
export type Failure = { ok: false; message: string; reason?: "wrong" | "blocked" | "exists" };
export type VaultResult = { ok: true } | Failure;
type LockReason = "button" | "idle" | "left" | "changed";

type Face = { isOn: boolean; savedAt: number | null; generation: number; updatedAt: string };
// Kept on this phone for one account, without anything that opens the vault
type Local = { attempts: Partial<Attempts> | null; face: Face | null; log: string | null };
const NOTHING: Local = { attempts: null, face: null, log: null };

export type VaultState = {
  status: "loading" | "none" | "locked" | "unlocked" | "unsupported";
  settings: VaultSettings;
  attempts: Attempts;
  updatedAt: string | null;
  // Of the vault known now: a copy of the passwords from another one cannot be read with its key
  generation: number | null;
  // `isReady`: a face opens the vault now. It may be on and not ready, until the master password is typed again.
  face: { canUse: boolean; isOn: boolean; isReady: boolean };
  log: string | null;
  lockedBy: LockReason | null;
};

// The key that opens everything. Only here: never in the state, in a file, or in a message to anyone.
let key: CryptoKey | null = null;
let known: { response: VaultResponse; at: number } | null = null;
let owner: string | null = null;
let local = NOTHING;
let deadline = 0;
let lockedBy: LockReason | null = null;
// Grows with every lock and change of the account, so that a slow opening from before does not open it
let epoch = 0;
let draft: SecretValue | null = null;
let isDraftLost = false;
let draftTurn = 0;
let timer: ReturnType<typeof setInterval> | undefined;

const isFaceReady = () => {
  const { face } = local;
  const vault = known?.response.vault;
  if (!face?.isOn || face.savedAt === null || !vault || face.generation !== vault.generation || face.updatedAt !== vault.updated_at) return false;
  return !isFaceOld() && canUseFace();
};
// A clock moved back does not make it last longer
function isFaceOld(): boolean {
  const savedAt = local.face?.savedAt;
  if (!savedAt) return false;
  const age = Date.now() - savedAt;
  return age < 0 || age >= FACE_MS;
}

function describe(): VaultState {
  const response = known?.response;
  return {
    status: !turnOnCrypto() ? "unsupported" : !response ? "loading" : !response.vault ? "none" : key ? "unlocked" : "locked",
    settings: response?.settings ?? DEFAULT_VAULT_SETTINGS,
    attempts: attemptsAt(local.attempts, Date.now()),
    updatedAt: response?.vault?.updated_at ?? null,
    generation: response?.vault?.generation ?? null,
    face: { canUse: canUseFace(), isOn: local.face?.isOn ?? false, isReady: isFaceReady() },
    log: local.log,
    lockedBy,
  };
}

let state: VaultState | null = null;
const listeners = new Set<() => void>();
const currentVault = () => (state ??= describe());
function publish() {
  state = describe();
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useVault = () => useSyncExternalStore(subscribe, currentVault, currentVault);

function keep(patch: Partial<Local>) {
  if (!owner) return;
  local = { ...local, ...patch };
  void storage.setItem(`vault-${owner}`, JSON.stringify(local)).catch(() => {});
  publish();
}

export function lockVault(reason: LockReason) {
  epoch += 1;
  if (!key) return;
  key = null;
  deadline = 0;
  clearInterval(timer);
  lockedBy = reason;
  publish();
}

const lockMs = () => (known?.response.settings ?? DEFAULT_VAULT_SETTINGS).lockMin * 60_000;
const checkTime = () => Date.now() >= deadline && lockVault("idle");
export const timeLeft = () => Math.max(0, deadline - Date.now());

// A finger on the screen or a letter typed
export function touchVault() {
  if (!key) return;
  // After a sleep the touch may come before the timer
  if (Date.now() >= deadline) return lockVault("idle");
  deadline = Date.now() + lockMs();
}

function open(next: CryptoKey) {
  key = next;
  lockedBy = null;
  deadline = Date.now() + lockMs();
  clearInterval(timer);
  timer = setInterval(checkTime, 1000);
  publish();
}

function leaveAccount() {
  lockVault("changed");
  epoch += 1;
  known = null;
  owner = null;
  local = NOTHING;
  draft = null;
  isDraftLost = false;
  lockedBy = null;
}

let entering: Promise<void> = Promise.resolve();
async function enterAccount(userId: string) {
  if (owner === userId) return;
  leaveAccount();
  const saved = await storage.getItem(`vault-${userId}`).catch(() => null);
  owner = userId;
  try {
    local = { ...NOTHING, ...(saved && (JSON.parse(saved) as Partial<Local>)) };
  } catch {
    local = NOTHING;
  }
}

const forgetFace = () => {
  void forgetFaceKey();
  if (local.face) keep({ face: { ...local.face, savedAt: null } });
};

// Every answer of the server and the copy kept on this phone. `at`: when it was asked for, so that an old copy does not
// replace what is known already.
export async function receiveVault(response: VaultResponse, at: number): Promise<void> {
  const isCurrent = () => accountOwner(currentAccount()) === response.userId;
  if (!isCurrent()) return;
  entering = entering.then(() => enterAccount(response.userId));
  await entering;
  if (!isCurrent() || owner !== response.userId || (known && known.at > at)) return;
  const before = known?.response.vault;
  known = { response, at };
  if (before && before.generation !== response.vault?.generation) {
    // Made anew elsewhere: the key opens nothing any more
    if (draft) isDraftLost = true;
    draft = null;
    lockVault("changed");
  }
  const { face } = local;
  if (face?.savedAt && (isFaceOld() || face.generation !== response.vault?.generation || face.updatedAt !== response.vault.updated_at)) forgetFace();
  // A shorter time chosen elsewhere counts at once
  if (key) deadline = Math.min(deadline, Date.now() + lockMs());
  publish();
}

export async function refreshVault(): Promise<boolean> {
  const at = Date.now();
  const answer = await run("vault").catch(() => null);
  if (!answer?.ok || !("result" in answer)) return false;
  await receiveVault(answer.result, at);
  return true;
}

const vaultNow = () => known?.response.vault ?? null;
// What this phone has just changed is newer than any answer on its way
function setVault(vault: VaultResponse["vault"]) {
  if (known) known = { response: { ...known.response, vault }, at: Date.now() };
}

const tooMany = (until: number): Failure => ({ ok: false, reason: "blocked", message: `Za dużo prób. Spróbuj ponownie za ${waitText(until - Date.now())}.` });

// One attempt with the master password. A failure is taken back when the password was changed on another device and it
// fits what the server has now. Without the internet it counts too.
async function tryPassword<Result>(attempt: (material: VaultMaterial) => Promise<Result | null>): Promise<{ ok: true; result: Result } | Failure> {
  const from = epoch;
  const isGood = () => vaultMaterialSchema.safeParse(vaultNow()).success;
  try {
    if (!isGood()) await refreshVault();
    let material = vaultNow();
    if (from !== epoch) return { ok: false, message: LOCKED };
    if (!material || !isGood()) return { ok: false, message: VAULT_ERROR };
    const { until, left } = attemptsAt(local.attempts, Date.now());
    // Shortened after the clock was moved back: saved, or every look would push its end further
    if (until !== null && until !== local.attempts?.until) keep({ attempts: { until, left } });
    if (until !== null) return tooMany(until);

    let result = await attempt(material);
    if (from !== epoch) return { ok: false, message: LOCKED };
    // Counted before asking the server: leaving the app during that wait must not give the attempt back
    if (result === null) keep({ attempts: afterFailure(attemptsAt(local.attempts, Date.now()), Date.now()) });
    if (result === null && isOnline() && (await refreshVault())) {
      const fresh = vaultNow();
      if (from !== epoch || !fresh || !isGood()) return { ok: false, message: LOCKED };
      if (fresh.updated_at !== material.updated_at) {
        material = fresh;
        result = await attempt(fresh);
      }
    }
    if (from !== epoch || material.generation !== vaultNow()?.generation) return { ok: false, message: LOCKED };
    if (result === null) {
      const attempts = attemptsAt(local.attempts, Date.now());
      if (attempts.until !== null) return tooMany(attempts.until);
      return { ok: false, reason: "wrong", message: `To nie to hasło. ${attempts.left === 1 ? "Została 1 próba" : `Zostały ${attempts.left} próby`}.` };
    }
    if (local.attempts) keep({ attempts: null });
    return { ok: true, result };
  } catch {
    return { ok: false, message: VAULT_ERROR };
  }
}

const toText = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const usableKey = (raw: ArrayBuffer | Uint8Array<ArrayBuffer>) => crypto.subtle.importKey("raw", raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);

type SavedKey = { userId: string; generation: number; updatedAt: string; savedAt: number; key: string };
// Right after the master password was typed: the fourteen days start now
async function saveFace(raw: ArrayBuffer): Promise<boolean> {
  const vault = vaultNow();
  const userId = owner;
  if (!vault || !userId) return false;
  const face = { generation: vault.generation, updatedAt: vault.updated_at, savedAt: Date.now() };
  // Android asks for the finger here too
  const isSaved = await whileAsking(() => saveFaceKey(JSON.stringify({ ...face, userId, key: toText(raw) } satisfies SavedKey)));
  // Signed out, or changed while the phone was saving
  if (owner !== userId || vaultNow()?.updated_at !== face.updatedAt || vaultNow()?.generation !== face.generation) {
    void forgetFaceKey();
    return false;
  }
  keep({ face: { ...face, isOn: true, savedAt: isSaved ? face.savedAt : null } });
  return isSaved;
}

export async function unlockVault(password: string): Promise<VaultResult> {
  const from = epoch;
  const wantsFace = !!local.face?.isOn && canUseFace();
  const opened = await tryPassword((material) => unwrapDataKey(password, material, wantsFace));
  if (!opened.ok) return opened;
  if (!wantsFace) {
    open(opened.result);
    return { ok: true };
  }
  const raw = await crypto.subtle.exportKey("raw", opened.result);
  const next = await usableKey(raw);
  if (from !== epoch) return { ok: false, message: LOCKED };
  open(next);
  void saveFace(raw);
  return { ok: true };
}

// On Android the question itself may put the app in the background for a moment, on an iPhone only leaving it does
const MOMENT_MS = 1000;
let isAskingFace = false;
let wasLeftAsking = false;
let askedUntil = 0;
async function whileAsking<Result>(question: () => Promise<Result>): Promise<Result> {
  isAskingFace = true;
  wasLeftAsking = false;
  try {
    return await question();
  } finally {
    isAskingFace = false;
    askedUntil = Date.now();
    if (wasLeftAsking && Platform.OS !== "android") {
      wasLeftAsking = false;
      lockVault("left");
    } else if (wasLeftAsking) setTimeout(() => AppState.currentState === "background" && !isAskingFace && lockVault("left"), MOMENT_MS);
  }
}
function onAppState(next: string) {
  if (next === "background" && isAskingFace) wasLeftAsking = true;
  else if (next === "background") lockVault("left");
  if (next !== "active") return;
  if (wasLeftAsking && !isAskingFace) {
    wasLeftAsking = false;
    // The timer above stood still while the app was away
    if (Date.now() - askedUntil > MOMENT_MS) return lockVault("left");
  }
  if (key) checkTime();
}

// Before showing a password: whoever unlocked with a face may also confirm with it
export async function confirmWithFace(): Promise<boolean> {
  if (isAskingFace || !key || !isFaceReady()) return false;
  const saved = await whileAsking(readFaceKey);
  return typeof saved === "object" && isUnlocked();
}

// "password": the face opens nothing any more, so the master password is needed
export async function unlockWithFace(): Promise<"ok" | "cancelled" | "password"> {
  if (isAskingFace) return "cancelled";
  if (!isFaceReady()) {
    if (isFaceOld()) forgetFace();
    publish();
    return "password";
  }
  const from = epoch;
  const saved = await whileAsking(readFaceKey);
  if (saved === "cancelled" || from !== epoch) return "cancelled";
  const vault = vaultNow();
  try {
    const found = saved === "gone" ? null : (JSON.parse(saved.value) as SavedKey);
    const age = found ? Date.now() - found.savedAt : -1;
    if (found && vault && found.userId === owner && found.generation === vault.generation && found.updatedAt === vault.updated_at && age >= 0 && age < FACE_MS) {
      const next = await usableKey(Uint8Array.from(atob(found.key), (c) => c.charCodeAt(0)));
      if (from !== epoch) return "cancelled";
      open(next);
      // Changed on another device since the last look
      void refreshVault();
      return "ok";
    }
  } catch {
    // Damaged
  }
  forgetFace();
  return "password";
}

export async function setUpVault(password: string, withFace: boolean): Promise<VaultResult> {
  const from = epoch;
  if (masterPasswordStrength(password) < MASTER_MIN_STRENGTH) return { ok: false, message: "Hasło główne jest za słabe." };
  try {
    if (!known && !(await refreshVault())) return { ok: false, message: VAULT_ERROR };
    const { material, key: created } = await createVaultMaterial(password);
    if (from !== epoch) return { ok: false, message: LOCKED };
    const answer = await run("createVault", material);
    if (from !== epoch) return { ok: false, message: LOCKED };
    if (answer.ok && "result" in answer && answer.result.ok) {
      const now = new Date().toISOString();
      markChanged();
      setVault({ ...material, generation: answer.result.generation, created_at: now, updated_at: now });
      open(created);
      // The times of the server, which a change of the password compares
      const isRead = await refreshVault();
      if (withFace && isRead && canUseFace()) {
        const forFace = await unwrapDataKey(password, material, true);
        if (forFace && key) await saveFace(await crypto.subtle.exportKey("raw", forFace));
      }
      return { ok: true };
    }
    // Made on another device, or only the answer got lost: then it has to be opened, not made
    await refreshVault();
    if (from !== epoch) return { ok: false, message: LOCKED };
    if (vaultNow()) return { ok: false, reason: "exists", message: "Sejf już istnieje. Odblokuj go hasłem głównym." };
    return { ok: false, message: answer.ok && "result" in answer && !answer.result.ok ? answer.result.message : VAULT_ERROR };
  } catch {
    return { ok: false, message: VAULT_ERROR };
  }
}

export async function checkPassword(password: string): Promise<VaultResult> {
  const checked = await tryPassword((material) => unwrapDataKey(password, material));
  return checked.ok ? { ok: true } : checked;
}

export async function turnOnFace(password: string): Promise<VaultResult> {
  const opened = await tryPassword((material) => unwrapDataKey(password, material, true));
  if (!opened.ok) return opened;
  if (await saveFace(await crypto.subtle.exportKey("raw", opened.result))) return { ok: true };
  turnOffFace();
  return { ok: false, message: "Telefon nie zapisał klucza. Spróbuj ponownie." };
}

export function turnOffFace() {
  void forgetFaceKey();
  keep({ face: null });
}

export async function changeMasterPassword(before: string, after: string): Promise<VaultResult> {
  if (masterPasswordStrength(after) < MASTER_MIN_STRENGTH) return { ok: false, message: "Hasło główne jest za słabe." };
  let expected = "";
  const rewrapped = await tryPassword((material) => {
    expected = (material as VaultMaterial & { updated_at: string }).updated_at;
    return rewrapVault(before, after, material);
  });
  if (!rewrapped.ok) return rewrapped;
  const vault = vaultNow();
  const userId = owner;
  const answer = await run("rewrapVault", rewrapped.result, expected).catch(() => null);
  if (!answer?.ok || !("result" in answer)) {
    // It may have been saved, and then only the new password opens the vault
    await refreshVault();
    return { ok: false, message: LOST };
  }
  if (!answer.result.ok) return { ok: false, message: answer.result.message };
  if (vault && owner === userId && vaultNow()?.generation === vault.generation) {
    setVault({ ...vault, ...rewrapped.result, updated_at: answer.result.updated_at });
    forgetFace();
    publish();
  }
  return { ok: true };
}

export async function resetVault(): Promise<VaultResult> {
  const answer = await run("resetVault").catch(() => null);
  if (!answer?.ok || !("result" in answer)) {
    await refreshVault();
    return { ok: false, message: LOST };
  }
  if (!answer.result.ok) return { ok: false, message: answer.result.message };
  markChanged();
  void forgetFaceKey();
  draft = null;
  lockVault("changed");
  setVault(null);
  keep(NOTHING);
  return { ok: true };
}

export async function saveVaultSettings(patch: Partial<VaultSettings>): Promise<VaultResult> {
  if (!known) return { ok: false, message: VAULT_ERROR };
  const apply = (settings: VaultSettings) => {
    if (!known) return;
    known = { response: { ...known.response, settings }, at: Date.now() };
    if (key) deadline = Date.now() + lockMs();
    publish();
  };
  const before = known.response.settings;
  const userId = owner;
  apply({ ...before, ...patch });
  const answer = await run("saveVaultSettings", patch).catch(() => null);
  if (answer?.ok && "result" in answer && answer.result.ok) return { ok: true };
  if (owner === userId) apply(before);
  void refreshVault();
  return { ok: false, message: answer?.ok && "result" in answer && !answer.result.ok ? answer.result.message : LOST };
}

export async function encrypt(text: string): Promise<SecretValue> {
  const generation = vaultNow()?.generation;
  if (!key || !generation) throw new Error("locked");
  return encryptSecret(key, text, generation);
}

export const decrypt = async (value: SecretValue) => (key ? decryptSecret(key, value) : null);

export const isUnlocked = () => key !== null;

// The server refused a secret of another generation
export function onStaleVault() {
  lockVault("changed");
  void refreshVault();
}

// An unsaved form outlives a lock, but only encrypted and only in memory. null: saved or thrown away.
export async function saveDraft(text: string | null): Promise<void> {
  // The form disappears with a lock, and its last save is still on the way
  if (text !== null && !key) return;
  const turn = ++draftTurn;
  if (text === null) {
    draft = null;
    return;
  }
  touchVault();
  const generation = vaultNow()?.generation;
  const next = await encrypt(text).catch(() => null);
  if (next && turn === draftTurn && generation === vaultNow()?.generation) draft = next;
}
export const hasDraft = () => draft !== null;
export async function readDraft(): Promise<string | null> {
  const value = draft;
  if (!value) return null;
  const text = await decrypt(value);
  return draft === value ? text : null;
}
// True once after an unsaved form was lost, because the vault was made anew elsewhere
export function takeDraftLoss(): boolean {
  const wasLost = isDraftLost;
  isDraftLost = false;
  return wasLost;
}

export const logAccess = (entryId: string, kind: AccessEvent["kind"]) => keep({ log: withEvent(local.log, entryId, { kind, at: Date.now() }) });

export function watchVault(): () => void {
  const stop = onAccount(() => {
    if (!owner || accountOwner(currentAccount()) === owner) return;
    leaveAccount();
    publish();
  });
  const app = AppState.addEventListener("change", onAppState);
  return () => {
    stop();
    app.remove();
  };
}
