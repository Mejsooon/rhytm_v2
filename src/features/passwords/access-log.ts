// Historia dostępu do wpisów na tym urządzeniu: w localStorage tylko id wpisu, rodzaj i godzina, osobno dla konta.
import { todayIso } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";

const RODZAJE = ["revealed", "copied", "changed"] as const;
export type AccessEvent = { kind: (typeof RODZAJE)[number]; at: number };

const NA_WPIS = 5;
const LACZNIE = 200;
const klucz = (userId: string) => `rhytm-vault-log:${userId}`;

// Niedostępna pamięć, uszkodzony JSON i obcy kształt znaczą pustą historię
function readLog(userId: string): Map<string, AccessEvent[]> {
  const log = new Map<string, AccessEvent[]>();
  try {
    const zapis: unknown = JSON.parse(localStorage.getItem(klucz(userId)) ?? "{}");
    for (const [id, lista] of Object.entries(zapis ?? {})) {
      if (!Array.isArray(lista)) continue;
      log.set(
        id,
        lista.flatMap((z: unknown) => {
          if (!Array.isArray(z)) return [];
          const kind = RODZAJE.find((r) => r === z[0]);
          return kind && Number.isFinite(z[1]) ? [{ kind, at: z[1] as number }] : [];
        }),
      );
    }
  } catch {}
  return log;
}

// Najnowsze pierwsze
export function readAccessLog(userId: string, entryId: string): AccessEvent[] {
  return (readLog(userId).get(entryId) ?? []).slice(0, NA_WPIS);
}

export function logAccess(userId: string, entryId: string, kind: AccessEvent["kind"], at = Date.now()): void {
  const log = readLog(userId);
  log.set(entryId, [{ kind, at }, ...(log.get(entryId) ?? [])].sort((a, b) => b.at - a.at).slice(0, NA_WPIS));
  // Bez prototypu, żeby podrobiony klucz „__proto__” był zwykłym kluczem
  const zapis: Record<string, [AccessEvent["kind"], number][]> = Object.create(null);
  [...log]
    .flatMap(([id, lista]) => lista.map((z) => ({ id, ...z })))
    .sort((a, b) => b.at - a.at)
    .slice(0, LACZNIE)
    .forEach((z) => (zapis[z.id] ??= []).push([z.kind, z.at]));
  try {
    localStorage.setItem(klucz(userId), JSON.stringify(zapis));
  } catch {
    // Bez pamięci przeglądarki historii po prostu nie ma
  }
}

export function clearAccessLog(userId: string): void {
  try {
    localStorage.removeItem(klucz(userId));
  } catch {}
}

// „dziś, 21:32” · „wczoraj, 18:05” · „14.11, 09:41”
export function accessTime(at: number, now: number, timezone: string): string {
  const dzien = todayIso(timezone, new Date(at));
  const dzis = todayIso(timezone, new Date(now));
  const kiedy = dzien === dzis ? "dziś" : dzien === addDays(dzis, -1) ? "wczoraj" : `${dzien.slice(8)}.${dzien.slice(5, 7)}`;
  return `${kiedy}, ${new Intl.DateTimeFormat("pl-PL", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at)}`;
}
