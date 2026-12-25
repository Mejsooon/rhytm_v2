// The same error has the same code on every phone, so two reports of it can be put together
export function codeOf(error: Error): string {
  let hash = 0x811c9dc5;
  for (const char of `${error.name}: ${error.message}`) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  const hex = hash.toString(16).padStart(8, "0");
  return `${hex.slice(0, 4)}-${hex.slice(4)}`;
}

const SCREENS: [string, string][] = [
  ["/moduly/ustawienia", "Ustawienia"],
  ["/moduly/kosz", "Kosz"],
  ["/moduly/pomoc", "Pomoc i opinie"],
  ["/moduly", "Moduły"],
  ["/kalendarz", "Kalendarz"],
  ["/nawyki", "Nawyki i sen"],
  ["/asystent", "Asystent"],
];
export const screenOf = (pathname: string) => SCREENS.find(([path]) => pathname.startsWith(path))?.[1] ?? "Dziś";
