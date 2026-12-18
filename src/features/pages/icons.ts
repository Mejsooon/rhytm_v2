// The stored icon of a page, row and callout: `lucide:<name>#<color 0–5>`, `emoji:<character>`, `own:<path>` or empty.
// The database checks the same formats (pages_icon_format, page_rows_icon_format).

// The index on this list is stored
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

// Old page color → the closest icon color; the rest are graphite
const LEGACY_COLORS: Record<string, number> = { "#5b3b8c": 4, "#0e7490": 2, "#9a3412": 3, "#2f5239": 1, "#2643a8": 2 };

// null = no icon or an unknown format. `pageColor`: the page color from before 16.12.2026, for icons stored without a
// color.
export function parseIcon(text: string | null | undefined, pageColor?: string): Icon | null {
  if (!text || !ICON_FORMAT.test(text)) return null;
  const content = text.slice(text.indexOf(":") + 1);
  if (text.startsWith("emoji:")) return { kind: "emoji", char: content };
  if (text.startsWith("own:")) return { kind: "own", path: content };
  const [name, color] = content.split("#");
  return { kind: "lucide", name, color: color === undefined ? (LEGACY_COLORS[pageColor?.toLowerCase() ?? ""] ?? 0) : Number(color) };
}

export function formatIcon(icon: Icon | null): string {
  if (!icon) return "";
  if (icon.kind === "lucide") return `lucide:${icon.name}#${icon.color}`;
  return icon.kind === "emoji" ? `emoji:${icon.char}` : `own:${icon.path}`;
}
