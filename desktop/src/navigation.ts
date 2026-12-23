function parse(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

// Compares the whole origin: a prefix check would accept https://<app>.evil.com. blob: is left out, because its origin
// is the app's although it is not a page
export function isAppUrl(url: string, appOrigin: string): boolean {
  const parsed = parse(url);
  return parsed !== null && parsed.protocol !== "blob:" && parsed.origin === appOrigin;
}

const EXTERNAL_PROTOCOLS = ["https:", "http:", "mailto:"];

// The address for the default browser, or null. Other protocols could start programs on this computer
export function externalUrl(url: string): string | null {
  const parsed = parse(url);
  return parsed && EXTERNAL_PROTOCOLS.includes(parsed.protocol) ? parsed.href : null;
}

// Google sign-in cannot start in the app window and, begun there, cannot end in the browser: the PKCE verifier is in
// the window's cookies
export function isSignInUrl(url: string): boolean {
  const parsed = parse(url);
  return parsed !== null && parsed.protocol === "https:" && parsed.hostname.endsWith(".supabase.co") && parsed.pathname === "/auth/v1/authorize";
}

// The address of the sign-in code brought back from the browser, or null. Any page or program can call rhytm://, so
// only this one shape is accepted and the page address is built here
export function signInReturnPath(link: string): string | null {
  const code = /^rhytm:\/\/auth\/callback\?code=([\w-]{1,128})$/.exec(link)?.[1];
  return code ? `/auth/callback?code=${code}` : null;
}
