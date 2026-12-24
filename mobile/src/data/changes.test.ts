import type { ChangeResult, PhoneChange } from "@/features/phone/changes";

import type { NewChange } from "./changes";

const mockFiles = new Map<string, string>();
let mockLocked = false;
let mockOwner: string | null = "u1";
let mockOnline = true;
const mockAccountListeners = new Set<() => void>();
const mockNetworkListeners = new Set<() => void>();
const mockRun = jest.fn();

jest.mock("~/auth/storage", () => ({
  storage: {
    getItem: async (name: string) => {
      if (mockLocked) throw new Error("User interaction is not allowed");
      return mockFiles.get(name) ?? null;
    },
    setItem: async (name: string, value: string) => void mockFiles.set(name, value),
    removeAll: async (prefix: string, isKept: (file: { name: string }) => boolean) =>
      [...mockFiles.keys()].filter((name) => name.startsWith(prefix) && !isKept({ name })).forEach((name) => mockFiles.delete(name)),
  },
}));
jest.mock("~/auth/session", () => ({
  run: (...args: unknown[]) => mockRun(...args),
  currentAccount: () => ({ status: mockOwner ? "in" : "out" }),
  accountOwner: () => mockOwner,
  onAccount: (listener: () => void) => (mockAccountListeners.add(listener), () => mockAccountListeners.delete(listener)),
}));
jest.mock("./network", () => ({
  isOnline: () => mockOnline,
  onNetwork: (listener: () => void) => (mockNetworkListeners.add(listener), () => mockNetworkListeners.delete(listener)),
}));

type Changes = typeof import("./changes");
let stop = () => {};
const settle = async () => {
  for (let i = 0; i < 40; i += 1) await Promise.resolve();
};

// A new copy of the module stands for an app opened again
async function openApp(): Promise<Changes> {
  stop();
  let changes!: Changes;
  jest.isolateModules(() => {
    changes = jest.requireActual("./changes");
  });
  stop = changes.watchChanges();
  await settle();
  return changes;
}
const goOnline = async (isOnline: boolean) => {
  mockOnline = isOnline;
  mockNetworkListeners.forEach((listener) => listener());
  await settle();
};
const answer = (result: ChangeResult) => ({ ok: true, result });
const sent = () => mockRun.mock.calls.map(([, change]) => change as PhoneChange);
const saved = () => JSON.parse(mockFiles.get("changes-u1") ?? "[]").map(([, entry]: [string, { target: unknown; savedAt: number | null; conflict: unknown }]) => entry);

const no = { status: null, reason: null } as const;
const done = { status: "done", reason: null } as const;
const partial = { status: "partial", reason: null } as const;
type Status = typeof no | typeof done | typeof partial;
const block = (from: Status, to: Status): NewChange => ({ kind: "block", blockId: "b1", date: "2026-12-24", title: "Bieg", from, to });

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ["queueMicrotask", "nextTick"] });
  mockFiles.clear();
  mockLocked = false;
  mockOwner = "u1";
  mockOnline = true;
  mockRun.mockReset().mockResolvedValue(answer({ outcome: "saved" }));
});
afterEach(() => {
  stop();
  stop = () => {};
  jest.useRealTimers();
});

test("a change without the internet survives closing the app and keeps its moment", async () => {
  mockOnline = false;
  jest.setSystemTime(new Date("2026-12-24T07:00:00Z"));
  (await openApp()).record(block(no, done));
  await settle();
  expect(mockRun).not.toHaveBeenCalled();
  jest.setSystemTime(new Date("2026-12-24T19:00:00Z"));
  await openApp();
  await goOnline(true);
  expect(sent()).toEqual([{ kind: "block", blockId: "b1", date: "2026-12-24", seen: [no], target: done, at: "2026-12-24T07:00:00.000Z" }]);
  expect(saved()).toEqual([expect.objectContaining({ savedAt: expect.any(Number) })]);
});

test("changes of one thing go as one, and an undo before sending sends nothing", async () => {
  mockOnline = false;
  const { record } = await openApp();
  record(block(no, done));
  const undo = record(block(done, partial));
  await goOnline(true);
  expect(sent()).toEqual([expect.objectContaining({ seen: [no], target: partial })]);

  await goOnline(false);
  mockRun.mockClear();
  undo();
  record(block(done, partial));
  await goOnline(true);
  expect(mockRun).not.toHaveBeenCalled();
});

test("an undo after a lost answer is sent with both states", async () => {
  mockRun.mockResolvedValueOnce({ ok: false, code: "offline" });
  const { record } = await openApp();
  const undo = record(block(no, done));
  await settle();
  undo();
  await settle();
  expect(sent()[1]).toMatchObject({ seen: [no, done], target: no });
});

test("a change made during sending goes after it, based on what was sent", async () => {
  let finish!: (value: unknown) => void;
  mockRun.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const { record } = await openApp();
  record(block(no, done));
  await settle();
  record(block(done, partial));
  await settle();
  expect(mockRun).toHaveBeenCalledTimes(1);
  finish(answer({ outcome: "saved" }));
  await settle();
  expect(sent()[1]).toMatchObject({ seen: [done], target: partial });
  expect(mockRun).toHaveBeenCalledTimes(2);
});

test("a conflict waits for the user, who can keep either version", async () => {
  mockRun.mockResolvedValueOnce(answer({ outcome: "conflict", current: partial }));
  const { record, resolve, sendChanges, onStale } = await openApp();
  record(block(no, done));
  await settle();
  await sendChanges();
  expect(mockRun).toHaveBeenCalledTimes(1);
  resolve("block:b1:2026-12-24", true);
  await settle();
  expect(sent()[1]).toMatchObject({ seen: [partial], target: done });

  mockRun.mockResolvedValueOnce(answer({ outcome: "conflict", current: partial }));
  record(block(done, no));
  await settle();
  mockRun.mockClear();
  const stale = jest.fn();
  onStale(stale);
  resolve("block:b1:2026-12-24", false);
  await settle();
  expect(mockRun).not.toHaveBeenCalled();
  expect(stale).toHaveBeenCalledTimes(1);
  expect(saved()).toEqual([]);
});

test("a thing that is gone leaves the queue and says so, the rest goes on", async () => {
  mockOnline = false;
  const { record, onLoss } = await openApp();
  const lost = jest.fn();
  onLoss(lost);
  record(block(no, done));
  record({ kind: "task", id: "t1", title: "Buty", from: { done: false }, to: { done: true } });
  mockRun.mockResolvedValueOnce(answer({ outcome: "gone" }));
  await goOnline(true);
  expect(lost).toHaveBeenCalledWith([{ title: "Bieg", reason: null }]);
  expect(mockRun).toHaveBeenCalledTimes(2);
  expect(saved()).toHaveLength(1);
});

test("a server that fails is asked again after a minute, not at once", async () => {
  mockRun.mockResolvedValueOnce({ ok: false, code: "server" });
  (await openApp()).record(block(no, done));
  await settle();
  expect(mockRun).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(60_000);
  await settle();
  expect(mockRun).toHaveBeenCalledTimes(2);
});

test("another account neither sees nor sends the changes", async () => {
  mockOnline = false;
  (await openApp()).record(block(no, done));
  await settle();
  mockOwner = "u2";
  mockAccountListeners.forEach((listener) => listener());
  await settle();
  await goOnline(true);
  expect(mockRun).not.toHaveBeenCalled();
  expect(mockFiles.has("changes-u1")).toBe(false);
});

test("a keychain that does not open now does not cost the waiting changes", async () => {
  mockOnline = false;
  (await openApp()).record(block(no, done));
  await settle();
  mockLocked = true;
  const { record } = await openApp();
  record({ kind: "task", id: "t1", title: "Buty", from: { done: false }, to: { done: true } });
  await settle();
  expect(saved()).toEqual([expect.objectContaining({ target: done })]);
  record(block(done, partial));
  mockLocked = false;
  record({ kind: "task", id: "t2", title: "Klucze", from: { done: false }, to: { done: true } });
  await settle();
  expect(saved()).toEqual([expect.objectContaining({ target: partial, seen: [no, done], savedAt: null }), expect.anything(), expect.anything()]);
});

test("areSent waits for the queue and says when something is still left", async () => {
  const { record, areSent } = await openApp();
  const thing = { kind: "block", blockId: "b1", date: "2026-12-24" } as const;
  record(block(no, done));
  const isSent = areSent([thing]);
  await settle();
  expect(await isSent).toBe(true);
  mockRun.mockResolvedValue({ ok: false, code: "offline" });
  record(block(done, partial));
  const isLeft = areSent([thing]);
  await settle();
  expect(await isLeft).toBe(false);
  expect(await areSent([{ kind: "task", id: "other" }])).toBe(true);
});
