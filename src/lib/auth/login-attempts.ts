import { createHmac, timingSafeEqual } from "node:crypto";

// Failed logins in this browser, in a cookie signed with HMAC-SHA256 and the server secret. Value:
// `${count}.${lockedUntil}.${lastAttempt}.${signature}` (times in ms). This is a convenience (the countdown), not a
// protection: the cookie can be deleted, so Turnstile and the Supabase limits guard against password guessing.
// Server-only module.

export const ATTEMPTS_COOKIE = "rhytm_proby";
export const MAX_ATTEMPTS = 5;
export const LOCK_S = 5 * 60;
// The counter starts over this many seconds after the last attempt
export const ATTEMPTS_TTL_S = 15 * 60;

export type Attempts = { count: number; lockedUntil: number };
const ZERO: Attempts = { count: 0, lockedUntil: 0 };

// Own prefix: a counter signature does not fit the reset cookie, and the other way round
const sign = (payload: string, secret: string) => createHmac("sha256", secret).update(`proby:${payload}`).digest();

// Without the secret (locally) there is no counter, and signing in still works
export function readAttempts(value: string | undefined, now: number = Date.now()): Attempts {
  const secret = process.env.RECOVERY_COOKIE_SECRET;
  const parts = (value ?? "").split(".");
  if (!secret || parts.length !== 4) return ZERO;
  const [count, until, lastAttempt, received] = parts;
  const expected = sign(`${count}.${until}.${lastAttempt}`, secret);
  const bytes = Buffer.from(received, "base64url");
  if (bytes.length !== expected.length || !timingSafeEqual(bytes, expected)) return ZERO;
  const lockedUntil = Number(until);
  // Start over after a lock and after a long break
  if ((lockedUntil > 0 && lockedUntil <= now) || Number(lastAttempt) + ATTEMPTS_TTL_S * 1000 <= now) return ZERO;
  return { count: Number(count), lockedUntil };
}

// `value` goes to the cookie (null without the secret)
export function addAttempt(before: Attempts, now: number = Date.now()): Attempts & { value: string | null } {
  const count = before.count + 1;
  const lockedUntil = count >= MAX_ATTEMPTS ? now + LOCK_S * 1000 : 0;
  const secret = process.env.RECOVERY_COOKIE_SECRET;
  if (!secret) return { ...ZERO, value: null };
  const payload = `${count}.${lockedUntil}.${now}`;
  return { count, lockedUntil, value: `${payload}.${sign(payload, secret).toString("base64url")}` };
}

export const lockSeconds = (a: Attempts, now: number = Date.now()) => Math.max(0, Math.ceil((a.lockedUntil - now) / 1000));
