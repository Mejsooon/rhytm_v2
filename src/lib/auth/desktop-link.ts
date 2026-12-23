// The sign-in begun in the desktop app ends in the browser, so the code goes back through the app's own protocol. The
// code alone is useless: the PKCE verifier is in the app window's cookies.
export function desktopLink(code: unknown): string | null {
  return typeof code === "string" && /^[\w-]{1,128}$/.test(code) ? `rhytm://auth/callback?code=${code}` : null;
}
