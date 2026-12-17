import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  RECOVERY_COOKIE,
  RECOVERY_TTL_S,
  createResetMarker,
  resetMarkerMatches,
} from "./recovery";

const SECRET = "sekret-testowy-do-hmac";
const NOW = Date.UTC(2026, 10, 16, 12, 0, 0);
const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";

describe("password reset marker (HMAC)", () => {
  beforeEach(() => vi.stubEnv("RECOVERY_COOKIE_SECRET", SECRET));
  afterEach(() => vi.unstubAllEnvs());

  it("cookie name and 15 minutes of validity", () => {
    expect(RECOVERY_COOKIE).toBe("rhytm_recovery");
    expect(RECOVERY_TTL_S).toBe(900);
  });

  it("format: userId.expires.signature (base64url HMAC-SHA256 of userId.expires)", () => {
    const value = createResetMarker(U1, NOW);
    const [id, expires, signature] = value.split(".");
    expect(id).toBe(U1);
    expect(Number(expires)).toBe(NOW / 1000 + 900);
    expect(signature).toBe(
      createHmac("sha256", SECRET)
        .update(`${U1}.${expires}`)
        .digest("base64url"),
    );
  });

  it("a valid marker for the same user before it expires → true", () => {
    const value = createResetMarker(U1, NOW);
    expect(resetMarkerMatches(value, U1, NOW + 899_000)).toBe(true);
  });

  it("a forged or unsigned marker → false", () => {
    expect(resetMarkerMatches("1", U1, NOW)).toBe(false);
    expect(resetMarkerMatches(undefined, U1, NOW)).toBe(false);
    expect(resetMarkerMatches("", U1, NOW)).toBe(false);
    const expires = NOW / 1000 + 900;
    expect(resetMarkerMatches(`${U1}.${expires}`, U1, NOW)).toBe(false);
    expect(resetMarkerMatches(`${U1}.${expires}.zlypodpis`, U1, NOW)).toBe(
      false,
    );
    // Signature made with another secret
    const forged = createHmac("sha256", "inny")
      .update(`${U1}.${expires}`)
      .digest("base64url");
    expect(resetMarkerMatches(`${U1}.${expires}.${forged}`, U1, NOW)).toBe(
      false,
    );
    // A later expiry with the old signature
    const [, , signature] = createResetMarker(U1, NOW).split(".");
    expect(
      resetMarkerMatches(`${U1}.${expires + 3600}.${signature}`, U1, NOW),
    ).toBe(false);
  });

  it("a marker of another user → false", () => {
    const value = createResetMarker(U2, NOW);
    expect(resetMarkerMatches(value, U1, NOW)).toBe(false);
  });

  it("an expired marker → false", () => {
    const value = createResetMarker(U1, NOW);
    expect(resetMarkerMatches(value, U1, NOW + 901_000)).toBe(false);
  });

  it("no RECOVERY_COOKIE_SECRET → a clear error (no fallback secret)", () => {
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "");
    expect(() => createResetMarker(U1, NOW)).toThrow(
      /RECOVERY_COOKIE_SECRET/,
    );
    expect(() => resetMarkerMatches("a.b.c", U1, NOW)).toThrow(
      /RECOVERY_COOKIE_SECRET/,
    );
  });
});
