import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addAttempt, lockSeconds, readAttempts } from "./login-attempts";

const T = 1_800_000_000_000;

describe("failed login counter", () => {
  beforeEach(() => vi.stubEnv("RECOVERY_COOKIE_SECRET", "sekret-testowy"));
  afterEach(() => vi.unstubAllEnvs());

  it("the fifth attempt locks for 5 minutes, then the counter starts over", () => {
    let state = readAttempts(undefined, T);
    let value: string | null = null;
    for (let i = 0; i < 4; i++) ({ value, ...state } = addAttempt(state, T));
    expect(readAttempts(value!, T)).toEqual({ count: 4, lockedUntil: 0 });
    ({ value, ...state } = addAttempt(state, T));
    expect(lockSeconds(readAttempts(value!, T + 1000), T + 1000)).toBe(299);
    expect(readAttempts(value!, T + 300_000)).toEqual({ count: 0, lockedUntil: 0 });
  });

  it("a 15-minute break resets the counter", () => {
    const { value } = addAttempt({ count: 2, lockedUntil: 0 }, T);
    expect(readAttempts(value!, T + 14 * 60_000).count).toBe(3);
    expect(readAttempts(value!, T + 15 * 60_000).count).toBe(0);
  });

  it("ignores a changed value and a foreign signature", () => {
    const { value } = addAttempt({ count: 3, lockedUntil: 0 }, T);
    expect(readAttempts(value!.replace(/^4/, "1"), T).count).toBe(0);
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "inny");
    expect(readAttempts(value!, T).count).toBe(0);
  });

  it("without the secret there is no counter and no lock", () => {
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "");
    expect(addAttempt({ count: 4, lockedUntil: 0 }, T)).toEqual({ count: 0, lockedUntil: 0, value: null });
  });
});
