// Counter of wrong master passwords: shared by the tabs of this browser, separate for each account, without any
// secrets. It guards against guessing at this computer; whoever has a copy of the encrypted data can get around it.
export const MAX_TRIES = 5;
export const LOCK_MS = 300_000;

export type Attempts = { left: number; until: number | null };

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
  if (typeof state?.until === "number") {
    if (state.until > now) {
      // Clock moved back: the new end must be saved, otherwise every read would push it further
      return state.until > now + LOCK_MS ? save(userId, { left: 0, until: now + LOCK_MS }) : { left: 0, until: state.until };
    }
    // A past lock is removed at once, so that it does not return after the clock is moved back
    clearAttempts(userId);
  } else if (Number.isInteger(state?.left) && state!.left! > 0 && state!.left! < MAX_TRIES) {
    return { left: state!.left!, until: null };
  }
  return { left: MAX_TRIES, until: null };
}

export function addFailure(userId: string, now = Date.now()): Attempts {
  const state = readAttempts(userId, now);
  if (state.until !== null) return state;
  return save(userId, state.left > 1 ? { left: state.left - 1, until: null } : { left: 0, until: now + LOCK_MS });
}

export function clearAttempts(userId: string): void {
  memory.delete(userId);
  try {
    localStorage.removeItem(storageKey(userId));
  } catch {}
}
