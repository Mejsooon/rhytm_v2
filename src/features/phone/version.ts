// Raise only when older apps can no longer work: they show nothing but "Zaktualizuj aplikację"
export const MIN_APP_VERSION = "0.1.0";

const numbers = (version: string) => version.split(".").map(Number);

// Our app always sends its version, so a missing or broken one counts as too old
export function isTooOld(version: string | null, min = MIN_APP_VERSION): boolean {
  if (!version || !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version)) return true;
  const [a, b] = [numbers(version), numbers(min)];
  const i = a.findIndex((n, at) => n !== b[at]);
  return i !== -1 && a[i] < b[i];
}
