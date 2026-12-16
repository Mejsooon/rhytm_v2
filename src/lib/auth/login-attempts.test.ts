import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addAttempt, lockSeconds, readAttempts } from "./login-attempts";

const T = 1_800_000_000_000;

describe("licznik nieudanych logowań", () => {
  beforeEach(() => vi.stubEnv("RECOVERY_COOKIE_SECRET", "sekret-testowy"));
  afterEach(() => vi.unstubAllEnvs());

  it("piąta próba blokuje na 5 minut, potem licznik zaczyna od nowa", () => {
    let stan = readAttempts(undefined, T);
    let value: string | null = null;
    for (let i = 0; i < 4; i++) ({ value, ...stan } = addAttempt(stan, T));
    expect(readAttempts(value!, T)).toEqual({ count: 4, lockedUntil: 0 });
    ({ value, ...stan } = addAttempt(stan, T));
    expect(lockSeconds(readAttempts(value!, T + 1000), T + 1000)).toBe(299);
    expect(readAttempts(value!, T + 300_000)).toEqual({ count: 0, lockedUntil: 0 });
  });

  it("15 minut przerwy zeruje licznik", () => {
    const { value } = addAttempt({ count: 2, lockedUntil: 0 }, T);
    expect(readAttempts(value!, T + 14 * 60_000).count).toBe(3);
    expect(readAttempts(value!, T + 15 * 60_000).count).toBe(0);
  });

  it("zmieniona wartość i cudzy podpis są ignorowane", () => {
    const { value } = addAttempt({ count: 3, lockedUntil: 0 }, T);
    expect(readAttempts(value!.replace(/^4/, "1"), T).count).toBe(0);
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "inny");
    expect(readAttempts(value!, T).count).toBe(0);
  });

  it("bez sekretu nie ma licznika ani blokady", () => {
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "");
    expect(addAttempt({ count: 4, lockedUntil: 0 }, T)).toEqual({ count: 0, lockedUntil: 0, value: null });
  });
});
