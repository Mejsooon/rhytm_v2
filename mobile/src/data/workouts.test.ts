import type { PhoneWorkout } from "@/features/phone/workout";

import type { Gym } from "~/screens/sport/gym-model";

const mockFiles = new Map<string, string>();
let mockOwner: string | null = "u1";
let mockOnline = true;
const mockAccountListeners = new Set<() => void>();
const mockNetworkListeners = new Set<() => void>();
const mockRun = jest.fn();
jest.mock("~/auth/storage", () => ({
  storage: {
    getItem: async (name: string) => mockFiles.get(name) ?? null,
    setItem: async (name: string, value: string) => void mockFiles.set(name, value),
    removeAll: async (prefix: string, isKept: (file: { name: string }) => boolean) => [...mockFiles.keys()].filter((name) => name.startsWith(prefix) && !isKept({ name })).forEach((name) => mockFiles.delete(name)),
  },
}));
jest.mock("~/auth/session", () => ({
  run: (...args: unknown[]) => mockRun(...args),
  currentAccount: () => ({ status: mockOwner ? "in" : "out" }),
  accountOwner: () => mockOwner,
  onAccount: (listener: () => void) => (mockAccountListeners.add(listener), () => mockAccountListeners.delete(listener)),
}));
jest.mock("./changes", () => ({ tellStale: jest.fn() }));
jest.mock("./network", () => ({ isOnline: () => mockOnline, onNetwork: (listener: () => void) => (mockNetworkListeners.add(listener), () => mockNetworkListeners.delete(listener)) }));

type Store = typeof import("./workouts");
let stop = () => {};
const settle = async () => {
  for (let i = 0; i < 40; i += 1) await Promise.resolve();
};
async function openApp(): Promise<Store> {
  stop();
  let store!: Store;
  jest.isolateModules(() => {
    store = jest.requireActual("./workouts");
  });
  stop = store.watchWorkouts();
  await settle();
  return store;
}
const gym = { id: "w1", exercises: [] } as unknown as Gym;
const workout = { id: "w1", title: "Push", log: { durationMin: 45 } } as PhoneWorkout;
const pass = async (ms: number) => {
  jest.advanceTimersByTime(ms);
  await settle();
};
const saved = () => JSON.parse(mockFiles.get("workouts-u1")!) as { gym: Gym | null; finished: { workout: PhoneWorkout; savedAt: number | null }[] };

beforeEach(() => {
  jest.useFakeTimers();
  mockFiles.clear();
  mockRun.mockReset().mockResolvedValue({ ok: true, result: { ok: true, id: "w1" } });
  mockOwner = "u1";
  mockOnline = true;
});

it("has the open workout again after the app was closed", async () => {
  (await openApp()).setGym(gym);
  await settle();
  expect((await openApp()).currentGym()).toEqual(gym);
});

it("sends a finished workout once its undo is gone", async () => {
  const store = await openApp();
  store.setGym(gym);
  store.finishGym(workout);
  await pass(3000);
  expect(mockRun).not.toHaveBeenCalled();
  await pass(4000);
  expect(mockRun).toHaveBeenCalledTimes(1);
  expect(saved()).toMatchObject({ gym: null, finished: [{ savedAt: expect.any(Number) }] });
});

it("brings the open workout back on undo and sends nothing", async () => {
  const store = await openApp();
  store.setGym(gym);
  const undo = store.finishGym(workout);
  expect(undo()).toBe(true);
  await pass(10_000);
  expect(store.currentGym()).toEqual(gym);
  expect(mockRun).not.toHaveBeenCalled();
});

it("keeps a workout finished without the internet until it is back, also in a closed app", async () => {
  mockOnline = false;
  (await openApp()).finishGym(workout);
  await pass(10_000);
  const store = await openApp();
  expect(mockRun).not.toHaveBeenCalled();
  expect(store.isWorkoutWaiting("w1")).toBe(true);
  mockOnline = true;
  mockNetworkListeners.forEach((listener) => listener());
  await settle();
  expect(mockRun).toHaveBeenCalledWith("saveWorkout", workout);
  expect(store.isWorkoutWaiting("w1")).toBe(false);
});

it("never drops a refused workout, says why and tries again", async () => {
  mockRun.mockResolvedValueOnce({ ok: true, result: { ok: false, message: "Nie udało się." } });
  const store = await openApp();
  const problem = jest.fn();
  store.onProblem(problem);
  store.finishGym(workout);
  await pass(7000);
  expect(problem).toHaveBeenCalledWith("Push: Nie udało się.");
  expect(store.isWorkoutWaiting("w1")).toBe(true);
  await pass(61_000);
  expect(store.isWorkoutWaiting("w1")).toBe(false);
});

it("opens a workout the server does not understand, to correct it", async () => {
  mockRun.mockResolvedValue({ ok: false, code: "arguments" });
  const store = await openApp();
  const problem = jest.fn();
  store.onProblem(problem);
  store.setGym(gym);
  store.finishGym(workout);
  await pass(7000);
  await pass(61_000);
  expect(problem).toHaveBeenCalledTimes(1);
  expect(store.reopenWorkout("w1")).toBe(true);
  expect(store.currentGym()).toMatchObject({ id: "w1", mode: "later", minutes: 45 });
  expect(store.isWorkoutWaiting("w1")).toBe(false);
});

it("does not let a workout go whose answer was lost, as the server may have it", async () => {
  mockRun.mockResolvedValue({ ok: false, code: "offline" });
  const store = await openApp();
  store.finishGym(workout);
  expect(store.canDropWorkout("w1")).toBe(true);
  await pass(7000);
  expect(store.canDropWorkout("w1")).toBe(false);
  expect(store.reopenWorkout("w1")).toBe(false);
});

it("does not show the workout of another account", async () => {
  (await openApp()).setGym(gym);
  await settle();
  mockOwner = "u2";
  expect((await openApp()).currentGym()).toBeNull();
  expect(mockFiles.has("workouts-u1")).toBe(false);
});

it("does not bring back a deleted waiting workout, unless undone", async () => {
  mockOnline = false;
  const store = await openApp();
  store.finishGym(workout);
  const undo = store.dropWorkout("w1");
  expect(store.isWorkoutWaiting("w1")).toBe(false);
  undo();
  expect(store.isWorkoutWaiting("w1")).toBe(true);
});
