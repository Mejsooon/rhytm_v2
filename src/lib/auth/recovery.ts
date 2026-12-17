import { createHmac, timingSafeEqual } from "node:crypto";

// Marks a session that came from a password reset link: a cookie signed with HMAC-SHA256 and the server secret. Value:
// `${userId}.${expiresS}.${signature}`, signature = base64url(HMAC(secret, `${userId}.${expiresS}`)). Without the
// secret nobody can forge or extend it, and the userId keeps it from working for someone else. (The amr claim in the
// JWT is not enough: for verifyOtp from a link GoTrue writes "otp", not "recovery".) Server-only module.

export const RECOVERY_COOKIE = "rhytm_recovery";
// How long after clicking the link a new password can be set without the old one
export const RECOVERY_TTL_S = 15 * 60;

function secret(): string {
  const value = process.env.RECOVERY_COOKIE_SECRET;
  if (!value) {
    throw new Error(
      "Brak RECOVERY_COOKIE_SECRET — ustaw sekret (np. `openssl rand -base64 32`) w zmiennych środowiskowych",
    );
  }
  return value;
}

export function createResetMarker(
  userId: string,
  now: number = Date.now(),
): string {
  const expires = Math.floor(now / 1000) + RECOVERY_TTL_S;
  const signature = createHmac("sha256", secret())
    .update(`${userId}.${expires}`)
    .digest("base64url");
  return `${userId}.${expires}.${signature}`;
}

// `userId` is the current user's id from getUser()
export function resetMarkerMatches(
  value: string | undefined,
  userId: string,
  now: number = Date.now(),
): boolean {
  const key = secret();
  const parts = (value ?? "").split(".");
  if (parts.length !== 3) return false;
  const [id, expires, signature] = parts;

  const expected = createHmac("sha256", key)
    .update(`${id}.${expires}`)
    .digest();
  const received = Buffer.from(signature, "base64url");
  // timingSafeEqual needs equal lengths; a constant-time comparison does not reveal how many bytes match
  if (
    received.length !== expected.length ||
    !timingSafeEqual(received, expected)
  )
    return false;

  return id === userId && Number(expires) > now / 1000;
}
