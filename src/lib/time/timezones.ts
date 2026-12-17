const DEFAULT_ZONE = "Europe/Warsaw";

const ZONES: { value: string; city: string }[] = [
  { value: "Europe/Warsaw", city: "Warszawa" },
  { value: "Europe/Berlin", city: "Berlin" },
  { value: "Europe/London", city: "Londyn" },
  { value: "Europe/Kyiv", city: "Kijów" },
  { value: "America/New_York", city: "Nowy Jork" },
  { value: "Asia/Tokyo", city: "Tokio" },
];

// Does this browser/Node know the zone
function isValid(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// "UTC+01:00" / "UTC−05:00" (the minus is U+2212)
export function utcOffsetLabel(tz: string, at: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    timeZoneName: "longOffset",
  }).formatToParts(at);
  const name = parts.find((c) => c.type === "timeZoneName")?.value ?? "GMT";
  // "GMT+01:00" -> "UTC+01:00"; plain "GMT" -> "UTC+00:00"
  const offset = name.replace("GMT", "") || "+00:00";
  return "UTC" + offset.replace("-", "−");
}

export function timezoneOptions(
  at: Date,
  detected?: string,
): { value: string; city: string; offset: string }[] {
  const list = [...ZONES];
  if (
    detected &&
    isValid(detected) &&
    !list.some((zone) => zone.value === detected)
  ) {
    const city = detected.split("/").pop()!.replace(/_/g, " ");
    list.push({ value: detected, city });
  }
  return list.map((zone) => ({ ...zone, offset: utcOffsetLabel(zone.value, at) }));
}

export function safeTimezone(tz: string | undefined | null): string {
  return tz && isValid(tz) ? tz : DEFAULT_ZONE;
}

// "08:00" (24h) or "8:00 AM" (12h); 24:00 (end of day) is "24:00" or "12:00 AM"
export function formatClockTime(
  h: number,
  m: number,
  clock: "24" | "12",
): string {
  const minutes = String(m).padStart(2, "0");
  if (clock === "12") {
    // Midnight at the end of the day (24:00) is 12:00 AM, not noon
    if (h === 24) return `12:${minutes} AM`;
    return `${h % 12 || 12}:${minutes} ${h < 12 ? "AM" : "PM"}`;
  }
  return `${String(h).padStart(2, "0")}:${minutes}`;
}
