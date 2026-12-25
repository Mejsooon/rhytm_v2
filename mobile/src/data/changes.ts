import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

import { type BlockChange, type BlockState, type ChangeState, type HabitChange, type HabitState, isSameState, type PhoneChange, type TaskChange, type TaskState } from "@/features/phone/changes";

import { accountOwner, currentAccount, onAccount, run } from "~/auth/session";
import { storage } from "~/auth/storage";

import { isOnline, onNetwork } from "./network";

type Thing = Pick<HabitChange, "kind" | "habitId" | "date"> | Pick<TaskChange, "kind" | "id"> | Pick<BlockChange, "kind" | "blockId" | "date">;
type Step<State> = { from: State; to: State };
// `title` and `unit` are for questions about it later, when its screen may not be open
type Described = { title: string; unit?: string };
export type NewChange = Described &
  ((Pick<HabitChange, "kind" | "habitId" | "date"> & Step<HabitState>) | (Pick<TaskChange, "kind" | "id"> & Step<TaskState>) | (Pick<BlockChange, "kind" | "blockId" | "date"> & Step<BlockState>));

export type Entry = Described & {
  thing: Thing;
  // Every state that may be on the server: the one the user saw, and those sent without an answer. An undo after a lost
  // answer has to be sent too, and must not look like a conflict.
  seen: ChangeState[];
  target: ChangeState;
  at: string;
  // Set when nothing is left to send. The entry still covers a screen loaded before that moment.
  savedAt: number | null;
  // What another device saved in the meantime. Waits for the user.
  conflict: ChangeState | null;
};
type Entries = ReadonlyMap<string, Entry>;

const MOST_SEEN = 10;
const RETRY_MS = 60_000;
const KEPT_MS = 30 * 24 * 60 * 60 * 1000;
const fileOf = (userId: string) => `changes-${userId}`;

export function keyOf(thing: Thing): string {
  if (thing.kind === "task") return `task:${thing.id}`;
  return thing.kind === "habit" ? `habit:${thing.habitId}:${thing.date}` : `block:${thing.blockId}:${thing.date}`;
}

let owner: string | null = null;
// Saving earlier would replace the unsent changes on the disk
let isLoaded = false;
let entries: Entries = new Map();
const listeners = new Set<() => void>();
// Changes that will never be saved
export type Loss = { title: string; reason: string | null };
const lossListeners = new Set<(losses: Loss[]) => void>();
const staleListeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function set(next: Entries) {
  entries = next;
  listeners.forEach((listener) => listener());
}

// Without room on the phone the change still lives until the app closes
const save = () => (owner && isLoaded ? storage.setItem(fileOf(owner), JSON.stringify([...entries])).catch(() => {}) : Promise.resolve());

function put(key: string, entry: Entry | null): Promise<void> {
  const next = new Map(entries);
  if (entry) next.set(key, entry);
  else next.delete(key);
  set(next);
  return save();
}

const isWaiting = (entry: Entry) => entry.savedAt === null;
const canSend = (entry: Entry) => isWaiting(entry) && !entry.conflict;

// The only way to check something off. Shows at once and is sent as soon as possible. Returns the undo.
export function record({ title, unit, from, to, ...thing }: NewChange): () => void {
  const key = keyOf(thing as Thing);
  const old = entries.get(key);
  const waiting = old && isWaiting(old) ? old : null;
  const seen = waiting?.seen ?? [from];
  const isBack = seen.length === 1 && !waiting?.conflict && isSameState(seen[0], to);
  void put(key, { thing: thing as Thing, title, unit, seen, target: to, at: new Date().toISOString(), savedAt: isBack ? Date.now() : null, conflict: waiting?.conflict ?? null });
  if (owner && !isLoaded) void open(owner);
  void sendChanges();
  return () => void record({ title, unit, from: to, to: from, ...thing } as NewChange);
}

// For a button of a notification, when the app may be closed and nobody has opened the queue. False when
// the change could not be kept on this phone.
export async function recordAndSend(change: NewChange): Promise<boolean> {
  const stop = watchChanges();
  if (owner && !isLoaded) await open(owner);
  const isKept = owner !== null && isLoaded;
  if (isKept) {
    record(change);
    // The system may stop the app during the sending
    await save();
    await sendChanges();
  }
  stop();
  return isKept;
}

// The user picks a version after a conflict
export function resolve(key: string, isMine: boolean) {
  const entry = entries.get(key);
  if (!entry?.conflict) return;
  // The other version may have changed again since, so the screens ask for it
  void put(key, isMine ? { ...entry, seen: [entry.conflict], conflict: null } : null);
  if (!isMine) tellStale();
  void sendChanges();
}

let sending: Promise<void> | null = null;
let isAskedAgain = false;
let retry: ReturnType<typeof setTimeout> | undefined;

export function sendChanges(): Promise<void> {
  // The running one may have just finished looking
  if (sending) isAskedAgain = true;
  sending ??= send().finally(() => {
    sending = null;
    clearTimeout(retry);
    if (isAskedAgain) {
      isAskedAgain = false;
      return sendChanges();
    }
    // The phone has the internet, but the server did not take everything
    if (isOnline() && [...entries.values()].some(canSend)) retry = setTimeout(() => void sendChanges(), RETRY_MS);
  });
  return sending;
}

async function send() {
  const losses: Loss[] = [];
  await sendAll(losses);
  if (losses.length === 0) return;
  lossListeners.forEach((listener) => listener(losses));
  tellStale();
}

async function sendAll(losses: Loss[]) {
  const sender = owner;
  const failed = new Set<string>();
  while (sender && isLoaded && sender === owner && isOnline()) {
    const found = [...entries].find(([key, entry]) => canSend(entry) && !failed.has(key));
    if (!found) return;
    const [key, before] = found;
    const isListed = before.seen.some((state) => isSameState(state, before.target));
    const sent: Entry = isListed ? before : { ...before, seen: [...before.seen, before.target].slice(-MOST_SEEN) };
    // On the disk first: a closed app must know what the server may have received
    if (!isListed) await put(key, sent);
    if (sender !== owner || entries.get(key) !== sent) continue;

    const answer = await run("saveChange", { ...sent.thing, seen: before.seen, target: sent.target, at: sent.at } as PhoneChange);
    if (sender !== owner) return;
    const now = entries.get(key);
    if (!now) continue;
    // "arguments": a server older than this app may be back to normal later
    if (!answer.ok && answer.code !== "server" && answer.code !== "arguments") return;
    if (!answer.ok || !("result" in answer) || answer.result.outcome === "failed") {
      failed.add(key);
      continue;
    }
    const { result } = answer;
    if (result.outcome === "gone" || result.outcome === "refused") {
      losses.push({ title: now.title, reason: result.outcome === "refused" ? result.message : null });
      await put(key, null);
    } else if (result.outcome === "conflict") await put(key, { ...now, conflict: result.current });
    // Changed again while it was being sent: what is on the server now is known
    else if (now === sent || isSameState(now.target, sent.target)) await put(key, { ...now, seen: [now.target], savedAt: Date.now() });
    else await put(key, { ...now, seen: [sent.target] });
  }
}

// The server reads some of these things while it saves something else, so they have to be there first
export async function areSent(things: Thing[]): Promise<boolean> {
  const isLeft = () => things.some((thing) => {
    const entry = entries.get(keyOf(thing));
    return entry !== undefined && isWaiting(entry);
  });
  if (isLeft()) await sendChanges();
  return !isLeft();
}

// The same for every waiting day of a habit
export const isHabitSent = (habitId: string) => areSent([...entries.values()].flatMap(({ thing }) => (thing.kind === "habit" && thing.habitId === habitId ? [thing] : [])));

export function onLoss(listener: (losses: Loss[]) => void): () => void {
  lossListeners.add(listener);
  return () => void lossListeners.delete(listener);
}

// The server knows something newer than the screens
export function onStale(listener: () => void): () => void {
  staleListeners.add(listener);
  return () => void staleListeners.delete(listener);
}

export const tellStale = () => staleListeners.forEach((listener) => listener());

// Until then nobody knows whether something waits on the disk
export const isQueueLoaded = () => isLoaded;

async function open(userId: string) {
  let saved: string | null;
  try {
    // Another account's changes go away together with that account
    await storage.removeAll("changes-", ({ name }) => name === fileOf(userId));
    saved = await storage.getItem(fileOf(userId));
  } catch {
    // The keychain does not open now. Tried again when the app comes back.
    return;
  }
  if (owner !== userId || isLoaded) return;
  const old = Date.now() - KEPT_MS;
  const loaded = saved ? (JSON.parse(saved) as [string, Entry][]).filter(([, { savedAt }]) => savedAt === null || savedAt > old) : [];
  const all = new Map(loaded);
  for (const [key, entry] of entries) {
    const waiting = all.get(key);
    all.set(key, waiting && isWaiting(waiting) ? { ...entry, seen: [...waiting.seen, ...entry.seen].slice(-MOST_SEEN), savedAt: null, conflict: waiting.conflict } : entry);
  }
  const hasNew = entries.size > 0;
  isLoaded = true;
  set(all);
  if (hasNew) await save();
  void sendChanges();
}

export function watchChanges(): () => void {
  const follow = () => {
    const account = currentAccount();
    const next = account.status === "out" ? null : (accountOwner(account) ?? owner);
    if (next === owner) return;
    owner = next;
    isLoaded = false;
    set(new Map());
    if (next) void open(next);
  };
  follow();
  const stops = [onAccount(follow), onNetwork(() => void sendChanges())];
  const app = AppState.addEventListener("change", (state) => {
    if (state === "active") void (owner && !isLoaded ? open(owner) : sendChanges());
  });
  return () => {
    stops.forEach((stop) => stop());
    app.remove();
  };
}

export const useEntries = () =>
  useSyncExternalStore(
    subscribe,
    () => entries,
    () => entries,
  );

// What to show for a thing whose state a screen loaded at `loadedAt`
export function useShown<State extends ChangeState>(thing: Thing, loaded: State, loadedAt: number): State {
  const entry = useEntries().get(keyOf(thing));
  return entry && (isWaiting(entry) || entry.savedAt! >= loadedAt) ? (entry.target as State) : loaded;
}

export const useUnsent = () => [...useEntries()].filter(([, entry]) => isWaiting(entry)).length;
export const useConflicts = () => [...useEntries()].filter(([, entry]) => isWaiting(entry) && entry.conflict);
