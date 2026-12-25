import { ATTEMPTS_TTL_S, LOCK_S, MAX_ATTEMPTS } from "@/lib/auth/attempt-rules";

// Failed logins on this phone. A convenience, like the web's cookie: Turnstile and the Supabase limits guard against
// password guessing, so closing the app may start the count over.
let count = 0;
let last = 0;
let lockedUntil = 0;

export const lockedFor = (now = Date.now()) => Math.max(0, Math.ceil((lockedUntil - now) / 1000));

export function clearAttempts() {
  count = last = lockedUntil = 0;
}

// Attempts left before the lock; 0 = locked
export function addAttempt(now = Date.now()): number {
  if (now - last >= ATTEMPTS_TTL_S * 1000 || (lockedUntil > 0 && lockedUntil <= now)) clearAttempts();
  count += 1;
  last = now;
  if (count >= MAX_ATTEMPTS) lockedUntil = now + LOCK_S * 1000;
  return MAX_ATTEMPTS - count;
}
