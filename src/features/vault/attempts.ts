// Counter of wrong master passwords: shared by the tabs of this browser, separate for each account, without any
// secrets. It guards against guessing at this computer; whoever has a copy of the encrypted data can get around it.
export const MAX_TRIES = 5;
export const LOCK_MS = 300_000;

export type Attempts = { left: number; until: number | null };

// What a saved state means now. After the clock is moved back a lock lasts at most 5 minutes from now.
export function attemptsAt(state: Partial<Attempts> | null | undefined, now: number): Attempts {
  if (typeof state?.until === "number") return state.until > now ? { left: 0, until: Math.min(state.until, now + LOCK_MS) } : { left: MAX_TRIES, until: null };
  return { left: Number.isInteger(state?.left) && state!.left! > 0 && state!.left! < MAX_TRIES ? state!.left! : MAX_TRIES, until: null };
}

// A failure during the lock does not extend it
export function afterFailure(state: Attempts, now: number): Attempts {
  if (state.until !== null) return state;
  return state.left > 1 ? { left: state.left - 1, until: null } : { left: 0, until: now + LOCK_MS };
}

const storageKey = (userId: string) => `rhytm-vault-tries:${userId}`;
// Used when localStorage refuses a write; it goes first, because the storage then holds an older state
const memory = new Map<string, Attempts>();

function save(userId: string, state: Attempts): Attempts {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(state));
    memory.delete(userId);
  } catch {
    memory.set(userId, state);
  }
  return state;
}

export function readAttempts(userId: string, now = Date.now()): Attempts {
  let state: Partial<Attempts> | null | undefined = memory.get(userId);
  if (!state) {
    try {
      state = JSON.parse(localStorage.getItem(storageKey(userId)) ?? "null");
    } catch {}
  }
  const current = attemptsAt(state, now);
  if (typeof state?.until === "number" && state.until !== current.until) {
    // A past lock is removed at once, so that it does not return after the clock is moved back. A shortened one must be
    // saved, otherwise every read would push its end further.
    if (current.until === null) clearAttempts(userId);
    else save(userId, current);
  }
  return current;
}

export function addFailure(userId: string, now = Date.now()): Attempts {
  const state = readAttempts(userId, now);
  return state.until !== null ? state : save(userId, afterFailure(state, now));
}

export function clearAttempts(userId: string): void {
  memory.delete(userId);
  try {
    localStorage.removeItem(storageKey(userId));
  } catch {}
}
