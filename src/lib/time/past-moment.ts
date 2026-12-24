const OLDEST_MS = 7 * 24 * 60 * 60 * 1000;

// When the user decided, for a change that the phone sends later. A wrong clock or a week without the internet must not
// lose the change, so a moment outside the last 7 days moves to the nearest allowed one.
export function pastMoment(at: string | undefined, now = Date.now()): string {
  const wanted = at === undefined ? now : Date.parse(at);
  return new Date(Math.min(now, Math.max(now - OLDEST_MS, wanted))).toISOString();
}
