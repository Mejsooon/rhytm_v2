import { parseIcon } from "./icons";

type IconKind = "lucide" | "emoji";
const storageKey = (kind: IconKind) => `rhytm:ostatnie-ikony:${kind}`;
const MAX_RECENT = 18;

export function recentIcons(kind: IconKind): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey(kind)) ?? "[]");
    return Array.isArray(stored) ? stored.filter((id) => typeof id === "string" && parseIcon(`${kind}:${id}`)).slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export function rememberIcon(kind: IconKind, id: string): void {
  try {
    localStorage.setItem(storageKey(kind), JSON.stringify([id, ...recentIcons(kind).filter((x) => x !== id)].slice(0, MAX_RECENT)));
  } catch {
    // Without localStorage the icon is still chosen, it just does not become a recent one
  }
}
