// The desktop app adds this to its user agent (desktop/src/main.ts)
import { APP_NAME } from "@/lib/brand";

export function isDesktopApp(ua: string | null): boolean {
  return ua?.includes("RhytmDesktop/") ?? false;
}

// The phone app sends "RhytmPhone/<version> (iPhone)" or "(Android)" (PHONE_AGENT in features/phone/contract.ts)
const isPhoneApp = (ua: string) => ua.startsWith("RhytmPhone/");

export function describeUserAgent(ua: string | null): {
  label: string;
  mobile: boolean;
} {
  const text = ua ?? "";

  // Order matters: Edge and Opera also contain "Chrome/", and Chrome contains "Safari/"
  let browser = "Przeglądarka";
  if (isDesktopApp(ua) || isPhoneApp(text)) browser = APP_NAME;
  else if (text.includes("Edg/")) browser = "Edge";
  else if (text.includes("OPR/")) browser = "Opera";
  else if (text.includes("Firefox/") || text.includes("FxiOS"))
    browser = "Firefox";
  else if (text.includes("CriOS") || text.includes("Chrome/"))
    browser = "Chrome";
  else if (text.includes("Safari/")) browser = "Safari";

  // Android also contains "Linux", iPhone and iPad "Mac OS X", so check phones before computers
  let system = "nieznany system";
  if (text.includes("iPhone")) system = "iPhone";
  else if (text.includes("iPad")) system = "iPad";
  else if (text.includes("Android")) system = "Android";
  else if (text.includes("Windows")) system = "Windows";
  else if (text.includes("Macintosh")) system = "macOS";
  else if (text.includes("CrOS")) system = "ChromeOS";
  else if (text.includes("Linux")) system = "Linux";

  return {
    label: `${browser} · ${system}`,
    mobile: system === "iPhone" || system === "iPad" || system === "Android",
  };
}
