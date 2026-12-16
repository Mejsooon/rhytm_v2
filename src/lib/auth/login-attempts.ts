import { createHmac, timingSafeEqual } from "node:crypto";

// Licznik nieudanych logowań w tej przeglądarce: ciasteczko podpisane HMAC-SHA256 sekretem serwera.
// Wartość: `${ile}.${blokadaDo}.${ostatniaProba}.${podpis}` (czasy w ms).
// To wygoda (karta z odliczaniem), nie zabezpieczenie: ciasteczko można skasować, więc przed zgadywaniem haseł
// chronią Turnstile i limity Supabase. Moduł wyłącznie serwerowy.

export const ATTEMPTS_COOKIE = "rhytm_proby";
export const MAX_ATTEMPTS = 5;
export const LOCK_S = 5 * 60;
// Licznik zaczyna się od nowa po tylu sekundach od ostatniej próby
export const ATTEMPTS_TTL_S = 15 * 60;

export type Attempts = { count: number; lockedUntil: number };
const ZERO: Attempts = { count: 0, lockedUntil: 0 };

// Osobny prefiks: podpis licznika nie pasuje do ciasteczka resetu i odwrotnie
const podpis = (tresc: string, sekret: string) => createHmac("sha256", sekret).update(`proby:${tresc}`).digest();

// Bez sekretu (lokalnie) licznika po prostu nie ma, a logowanie działa dalej
export function readAttempts(value: string | undefined, now: number = Date.now()): Attempts {
  const sekret = process.env.RECOVERY_COOKIE_SECRET;
  const czesci = (value ?? "").split(".");
  if (!sekret || czesci.length !== 4) return ZERO;
  const [ile, doKiedy, kiedy, otrzymany] = czesci;
  const oczekiwany = podpis(`${ile}.${doKiedy}.${kiedy}`, sekret);
  const bajty = Buffer.from(otrzymany, "base64url");
  if (bajty.length !== oczekiwany.length || !timingSafeEqual(bajty, oczekiwany)) return ZERO;
  const lockedUntil = Number(doKiedy);
  // Po blokadzie i po długiej przerwie liczymy od nowa
  if ((lockedUntil > 0 && lockedUntil <= now) || Number(kiedy) + ATTEMPTS_TTL_S * 1000 <= now) return ZERO;
  return { count: Number(ile), lockedUntil };
}

// Kolejna nieudana próba; `value` do ciasteczka (null bez sekretu)
export function addAttempt(before: Attempts, now: number = Date.now()): Attempts & { value: string | null } {
  const count = before.count + 1;
  const lockedUntil = count >= MAX_ATTEMPTS ? now + LOCK_S * 1000 : 0;
  const sekret = process.env.RECOVERY_COOKIE_SECRET;
  if (!sekret) return { ...ZERO, value: null };
  const tresc = `${count}.${lockedUntil}.${now}`;
  return { count, lockedUntil, value: `${tresc}.${podpis(tresc, sekret).toString("base64url")}` };
}

export const lockSeconds = (a: Attempts, now: number = Date.now()) => Math.max(0, Math.ceil((a.lockedUntil - now) / 1000));
