// Access history of entries on this device: localStorage holds only the entry id, kind and time, separately for each
// account.
import { todayIso } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";

const KINDS = ["revealed", "copied", "changed"] as const;
export type AccessEvent = { kind: (typeof KINDS)[number]; at: number };

const PER_ENTRY = 5;
const TOTAL = 200;
const storageKey = (userId: string) => `rhytm-vault-log:${userId}`;

// Unavailable storage, damaged JSON and a foreign shape mean an empty history
function readLog(userId: string): Map<string, AccessEvent[]> {
  const log = new Map<string, AccessEvent[]>();
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey(userId)) ?? "{}");
    for (const [id, list] of Object.entries(stored ?? {})) {
      if (!Array.isArray(list)) continue;
      log.set(
        id,
        list.flatMap((event: unknown) => {
          if (!Array.isArray(event)) return [];
          const kind = KINDS.find((r) => r === event[0]);
          return kind && Number.isFinite(event[1]) ? [{ kind, at: event[1] as number }] : [];
        }),
      );
    }
  } catch {}
  return log;
}

// Newest first
export function readAccessLog(userId: string, entryId: string): AccessEvent[] {
  return (readLog(userId).get(entryId) ?? []).slice(0, PER_ENTRY);
}

export function logAccess(userId: string, entryId: string, kind: AccessEvent["kind"], at = Date.now()): void {
  const log = readLog(userId);
  log.set(entryId, [{ kind, at }, ...(log.get(entryId) ?? [])].sort((a, b) => b.at - a.at).slice(0, PER_ENTRY));
  // Without a prototype, so that a forged "__proto__" key is an ordinary key
  const stored: Record<string, [AccessEvent["kind"], number][]> = Object.create(null);
  [...log]
    .flatMap(([id, list]) => list.map((event) => ({ id, ...event })))
    .sort((a, b) => b.at - a.at)
    .slice(0, TOTAL)
    .forEach((event) => (stored[event.id] ??= []).push([event.kind, event.at]));
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(stored));
  } catch {
    // Without browser storage there is simply no history
  }
}

export function clearAccessLog(userId: string): void {
  try {
    localStorage.removeItem(storageKey(userId));
  } catch {}
}

// "dziś, 21:32" · "wczoraj, 18:05" · "14.11, 09:41"
export function accessTime(at: number, now: number, timezone: string): string {
  const day = todayIso(timezone, new Date(at));
  const today = todayIso(timezone, new Date(now));
  const when = day === today ? "dziś" : day === addDays(today, -1) ? "wczoraj" : `${day.slice(8)}.${day.slice(5, 7)}`;
  return `${when}, ${new Intl.DateTimeFormat("pl-PL", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at)}`;
}
