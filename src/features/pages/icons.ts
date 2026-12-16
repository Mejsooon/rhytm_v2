// Zapis ikony strony, wiersza i wyróżnienia (r. 20): `lucide:<nazwa>#<kolor 0–5>`, `emoji:<znak>`, `own:<ścieżka>` albo pusty.
// Te same formaty sprawdza baza (pages_icon_format, page_rows_icon_format).

// Kolory ikon Lucide; numer na liście trafia do zapisu
export const ICON_COLORS: { color: string; name: string }[] = [
  { color: "#3f3f46", name: "Grafitowy" },
  { color: "#3f7350", name: "Zielony" },
  { color: "#2643a8", name: "Niebieski" },
  { color: "#c2410c", name: "Pomarańczowy" },
  { color: "#6d4bb3", name: "Fioletowy" },
  { color: "#b42318", name: "Czerwony" },
];

export type Icon = { kind: "lucide"; name: string; color: number } | { kind: "emoji"; char: string } | { kind: "own"; path: string };

export const ICON_FORMAT = /^(lucide:[a-z0-9]+(-[a-z0-9]+)*(#[0-5])?|emoji:.{1,32}|own:[0-9a-f-]{36}\/[0-9a-f-]{36}\.png)?$/u;

// Dawny kolor strony → najbliższy kolor ikony; reszta grafitowa
const DAWNE_KOLORY: Record<string, number> = { "#5b3b8c": 4, "#0e7490": 2, "#9a3412": 3, "#2f5239": 1, "#2643a8": 2 };

// null = brak ikony albo zapis, którego nie znamy. `pageColor`: kolor strony sprzed 16.12, dla ikon zapisanych bez koloru.
export function parseIcon(text: string | null | undefined, pageColor?: string): Icon | null {
  if (!text || !ICON_FORMAT.test(text)) return null;
  const tresc = text.slice(text.indexOf(":") + 1);
  if (text.startsWith("emoji:")) return { kind: "emoji", char: tresc };
  if (text.startsWith("own:")) return { kind: "own", path: tresc };
  const [name, color] = tresc.split("#");
  return { kind: "lucide", name, color: color === undefined ? (DAWNE_KOLORY[pageColor?.toLowerCase() ?? ""] ?? 0) : Number(color) };
}

export function formatIcon(icon: Icon | null): string {
  if (!icon) return "";
  if (icon.kind === "lucide") return `lucide:${icon.name}#${icon.color}`;
  return icon.kind === "emoji" ? `emoji:${icon.char}` : `own:${icon.path}`;
}
