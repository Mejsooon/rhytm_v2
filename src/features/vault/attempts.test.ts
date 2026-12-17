import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addFailure, clearAttempts, LOCK_MS, MAX_TRIES, readAttempts } from "./attempts";

const NOW = 1_800_000_000_000;
const FULL = { left: MAX_TRIES, until: null };
let memory: Map<string, string>;

beforeEach(() => {
  memory = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

const fail = (userId: string, count: number, now = NOW) => {
  for (let i = 0; i < count; i++) addFailure(userId, now);
};

describe("attempt counter", () => {
  it("5 failures lock for 5 minutes, then there are 5 attempts again", () => {
    expect(readAttempts("u", NOW)).toEqual(FULL);
    expect([1, 2, 3, 4].map(() => addFailure("u", NOW).left)).toEqual([4, 3, 2, 1]);
    expect(addFailure("u", NOW)).toEqual({ left: 0, until: NOW + LOCK_MS });
    expect(readAttempts("u", NOW + LOCK_MS - 1)).toEqual({ left: 0, until: NOW + LOCK_MS });
    expect(readAttempts("u", NOW + LOCK_MS)).toEqual(FULL);
    expect(addFailure("u", NOW + LOCK_MS)).toEqual({ left: 4, until: null });
  });

  it("a failure during the lock (an attempt from another tab) does not extend it", () => {
    fail("u", 5);
    expect(addFailure("u", NOW + 60_000)).toEqual({ left: 0, until: NOW + LOCK_MS });
  });

  it("accounts are counted separately, clearing affects one", () => {
    fail("u1", 5);
    fail("u2", 2);
    clearAttempts("u1");
    expect(readAttempts("u1", NOW)).toEqual(FULL);
    expect(readAttempts("u2", NOW)).toEqual({ left: 3, until: null });
  });

  it("a second tab sees the failures of the first and keeps counting", async () => {
    fail("u", 3);
    vi.resetModules();
    const secondTab = await import("./attempts");
    expect(secondTab.readAttempts("u", NOW)).toEqual({ left: 2, until: null });
    secondTab.addFailure("u", NOW);
    expect(readAttempts("u", NOW)).toEqual({ left: 1, until: null });
  });

  it("clock moved back by a day: the lock takes at most 5 minutes from now", () => {
    fail("u", 5);
    const yesterday = NOW - 86_400_000;
    expect(readAttempts("u", yesterday)).toEqual({ left: 0, until: yesterday + LOCK_MS });
    // Further reads do not move the end
    expect(readAttempts("u", yesterday + 60_000)).toEqual({ left: 0, until: yesterday + LOCK_MS });
    expect(readAttempts("u", yesterday + LOCK_MS)).toEqual(FULL);
  });

  it("a past lock does not come back after the clock is moved back", () => {
    fail("u", 5);
    expect(readAttempts("u", NOW + LOCK_MS)).toEqual(FULL);
    expect(readAttempts("u", NOW)).toEqual(FULL);
  });

  it.each(["{", "null", "[]", '"x"', '{"left":0,"until":null}', '{"left":-3,"until":null}', '{"left":99,"until":null}', '{"left":0,"until":"x"}'])(
    "a damaged record %s means all attempts, not an endless lock",
    (stored) => {
      memory.set("rhytm-vault-tries:u", stored);
      expect(readAttempts("u", NOW)).toEqual(FULL);
    },
  );

  it("throwing localStorage: the counter stays in the tab's memory", () => {
    const throwing = () => {
      throw new Error("SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: throwing, setItem: throwing, removeItem: throwing });
    fail("m", 4);
    expect(readAttempts("m", NOW)).toEqual({ left: 1, until: null });
    fail("m", 1);
    expect(readAttempts("m", NOW)).toEqual({ left: 0, until: NOW + LOCK_MS });
    clearAttempts("m");
    expect(readAttempts("m", NOW)).toEqual(FULL);
  });

  it("full browser storage (writes throw, reads work): attempts still count", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {},
    });
    fail("q", 5);
    expect(readAttempts("q", NOW)).toEqual({ left: 0, until: NOW + LOCK_MS });
    clearAttempts("q");
  });
});
