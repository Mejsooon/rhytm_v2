// „Ostatnie” w okienku ikony: pamięta przeglądarka, osobno ikony Lucide (nazwy) i emoji (znaki), najnowsze na początku
import { parseIcon } from "./icons";

type Rodzaj = "lucide" | "emoji";
const klucz = (rodzaj: Rodzaj) => `rhytm:ostatnie-ikony:${rodzaj}`;
// Dwa rzędy po 9
const ILE = 18;

export function recentIcons(rodzaj: Rodzaj): string[] {
  try {
    const zapis: unknown = JSON.parse(localStorage.getItem(klucz(rodzaj)) ?? "[]");
    return Array.isArray(zapis) ? zapis.filter((id) => typeof id === "string" && parseIcon(`${rodzaj}:${id}`)).slice(0, ILE) : [];
  } catch {
    return [];
  }
}

export function rememberIcon(rodzaj: Rodzaj, id: string): void {
  try {
    localStorage.setItem(klucz(rodzaj), JSON.stringify([id, ...recentIcons(rodzaj).filter((x) => x !== id)].slice(0, ILE)));
  } catch {
    // Bez localStorage ikona i tak się wybiera, tylko nie trafia do „Ostatnie”
  }
}
