// Set when "Nie wylogowuj mnie na tym urządzeniu" is unchecked: the Supabase session cookies then get no expiry and
// disappear with the browser, like this marker. Not httpOnly, because the browser client refreshes the token too.
export const SHORT_SESSION_COOKIE = "rhytm_krotka_sesja";

type Cookies = { getAll(): { name: string }[]; delete(name: string): unknown };

// Signs this browser out without the Supabase server
export function dropSessionCookies(cookies: Cookies) {
  for (const { name } of cookies.getAll()) if (name.startsWith("sb-")) cookies.delete(name);
}

export function sessionCookieOptions<T extends { maxAge?: number; expires?: Date }>(options: T, short: boolean): T {
  // maxAge 0 deletes the cookie and must stay
  if (!short || options.maxAge === 0) return options;
  const result = { ...options };
  delete result.maxAge;
  delete result.expires;
  return result;
}
