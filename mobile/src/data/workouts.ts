import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

import type { PhoneWorkout } from "@/features/phone/workout";

import { accountOwner, currentAccount, onAccount, run } from "~/auth/session";
import { storage } from "~/auth/storage";
import { type Gym, hasContent } from "~/screens/sport/gym-model";

import { tellStale } from "./changes";
import { isOnline, onNetwork } from "./network";

// The gym workout that is open on this phone, and the finished ones on their way to the server
// `heldUntil`: "Cofnij" is still on the screen
// `isTried`: sent without a sure answer, so the server may have it
// `isRefused`: the server surely does not have it, and `gym` can be opened to correct it
type Finished = { workout: PhoneWorkout; savedAt: number | null; heldUntil?: number; gym?: Gym | null; isTried?: boolean; isRefused?: boolean };
type State = { gym: Gym | null; finished: Finished[] };

const RETRY_MS = 60_000;
const HELD_MS = 6500;
// Screens loaded before the save still need it for a while
const KEPT_MS = 24 * 60 * 60 * 1000;
const EMPTY: State = { gym: null, finished: [] };
const fileOf = (userId: string) => `workouts-${userId}`;

let owner: string | null = null;
// Saving earlier would replace what is on the disk
let isLoaded = false;
let state = EMPTY;
const listeners = new Set<() => void>();
const problemListeners = new Set<(message: string) => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function set(next: State) {
  state = next;
  listeners.forEach((listener) => listener());
}

let isSaving = false;
let isSaveAsked = false;
// The last state wins: a key pressed during a save does not wait for its own turn
async function save(): Promise<void> {
  isSaveAsked = true;
  if (isSaving) return;
  isSaving = true;
  while (isSaveAsked && owner && isLoaded) {
    isSaveAsked = false;
    await storage.setItem(fileOf(owner), JSON.stringify(state)).catch(() => {});
  }
  isSaving = false;
}

export function changeGym(change: (gym: Gym) => Gym) {
  if (!state.gym) return;
  set({ ...state, gym: change(state.gym) });
  void save();
}
export function setGym(gym: Gym | null) {
  set({ ...state, gym });
  void save();
}

// The open workout ends and starts waiting in one step, so a closed app loses neither. The answer takes it back.
export function finishGym(workout: PhoneWorkout): () => boolean {
  const { gym } = state;
  set({ gym: null, finished: [...state.finished.filter((one) => one.workout.id !== workout.id), { workout, savedAt: null, heldUntil: Date.now() + HELD_MS, gym }] });
  void save();
  setTimeout(() => void sendWorkouts(), HELD_MS + 10);
  return () => {
    if (state.gym || !canDropWorkout(workout.id)) return false;
    set({ gym, finished: state.finished.filter((one) => one.workout.id !== workout.id) });
    void save();
    return true;
  };
}

const find = (id: string) => state.finished.find((one) => one.workout.id === id);
const change = (id: string, next: Partial<Finished>) => {
  set({ ...state, finished: state.finished.map((one) => (one.workout.id === id ? { ...one, ...next } : one)) });
  void save();
};
export function canDropWorkout(id: string): boolean {
  const one = find(id);
  return one !== undefined && isWaiting(one) && !one.isTried;
}

// The server did not take it: opened again to be corrected
export function reopenWorkout(id: string): boolean {
  const one = find(id);
  if (!one?.isRefused || !one.gym || !canDropWorkout(id) || state.gym) return false;
  set({ gym: { ...one.gym, mode: "later", minutes: one.workout.log.durationMin, rest: null, stopwatch: null }, finished: state.finished.filter((other) => other !== one) });
  void save();
  return true;
}

// Deleted before it reached the server. The answer brings it back.
export function dropWorkout(id: string): () => void {
  const dropped = state.finished.filter((one) => one.workout.id === id);
  set({ ...state, finished: state.finished.filter((one) => one.workout.id !== id) });
  void save();
  return () => {
    set({ ...state, finished: [...state.finished, ...dropped] });
    void save();
    void sendWorkouts();
  };
}

// An edit is saved at once or not at all. The screens show it until they load it.
export function showSaved(workout: PhoneWorkout) {
  set({ gym: state.gym?.id === workout.id ? null : state.gym, finished: [...state.finished.filter((one) => one.workout.id !== workout.id), { workout, savedAt: Date.now() }] });
  void save();
}

const isWaiting = ({ savedAt }: Finished) => savedAt === null;
let sending: Promise<void> | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;

export function sendWorkouts(): Promise<void> {
  sending ??= send().finally(() => {
    sending = null;
    clearTimeout(retry);
    if (isOnline() && state.finished.some(isWaiting)) retry = setTimeout(() => void sendWorkouts(), RETRY_MS);
  });
  return sending;
}

const tell = (message: string) => problemListeners.forEach((listener) => listener(message));

async function send() {
  const sender = owner;
  const failed = new Set<string>();
  while (sender && isLoaded && sender === owner && isOnline()) {
    const next = state.finished.find((one) => isWaiting(one) && (one.heldUntil ?? 0) <= Date.now() && !failed.has(one.workout.id));
    if (!next) return;
    const { workout } = next;
    change(workout.id, { isTried: true });
    const answer = await run("saveWorkout", workout);
    if (sender !== owner) return;
    // Nothing is dropped after a refusal: what somebody lifted is only here
    const result = answer.ok && "result" in answer ? answer.result : null;
    const refusal = result ? (result.ok || result.saved ? null : result.message) : !answer.ok && answer.code === "arguments" ? "serwer nie przyjął treningu. Otwórz go i popraw serie." : null;
    if (result && !result.ok && result.saved) tell(result.message);
    if (refusal !== null) {
      // Said once, not every minute
      if (!next.isRefused) tell(`${workout.title}: ${refusal}`);
      change(workout.id, { isTried: false, isRefused: true });
    }
    if (!result || refusal !== null) {
      failed.add(workout.id);
      continue;
    }
    change(workout.id, { savedAt: Date.now(), gym: null });
    tellStale();
  }
}

export const isWorkoutWaiting = (id: string) => state.finished.some((one) => isWaiting(one) && one.workout.id === id);

export function onProblem(listener: (message: string) => void): () => void {
  problemListeners.add(listener);
  return () => void problemListeners.delete(listener);
}

async function open(userId: string) {
  let saved: string | null;
  try {
    // Another account's workouts go away together with that account
    await storage.removeAll("workouts-", ({ name }) => name === fileOf(userId));
    saved = await storage.getItem(fileOf(userId));
  } catch {
    // The keychain does not open now. Tried again when the app comes back.
    return;
  }
  if (owner !== userId || isLoaded) return;
  const old = saved ? (JSON.parse(saved) as State) : EMPTY;
  const oldest = Date.now() - KEPT_MS;
  isLoaded = true;
  set({ gym: state.gym ?? old.gym, finished: [...old.finished.filter((one) => (one.savedAt ?? Infinity) > oldest && !state.finished.some(({ workout }) => workout.id === one.workout.id)), ...state.finished] });
  void save();
  void sendWorkouts();
}

export function watchWorkouts(): () => void {
  const follow = () => {
    const account = currentAccount();
    const next = account.status === "out" ? null : (accountOwner(account) ?? owner);
    if (next === owner) return;
    owner = next;
    isLoaded = false;
    set(EMPTY);
    if (next) void open(next);
  };
  follow();
  const stops = [onAccount(follow), onNetwork(() => void sendWorkouts())];
  const app = AppState.addEventListener("change", (next) => {
    if (next === "active") void (owner && !isLoaded ? open(owner) : sendWorkouts());
  });
  return () => {
    stops.forEach((stop) => stop());
    app.remove();
  };
}

const gymNow = () => state.gym;
const finishedNow = () => state.finished;
export const currentGym = gymNow;
export const useGym = () => useSyncExternalStore(subscribe, gymNow, gymNow);
export const useFinished = () => useSyncExternalStore(subscribe, finishedNow, finishedNow);
export const useUnsentWorkouts = () => {
  const gym = useGym();
  const isOpen = gym !== null && hasContent(gym);
  return useFinished().filter(isWaiting).length + (isOpen ? 1 : 0);
};
export const isWorkoutsLoaded = () => isLoaded;
