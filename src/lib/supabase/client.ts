import { createBrowserClient, parseCookieHeader, serializeCookieHeader } from "@supabase/ssr";

import type { Database } from "@/types/database";
import { SHORT_SESSION_COOKIE, sessionCookieOptions } from "./session-cookie";

// Own cookie handling only so that a token refresh does not extend a session that should end with the browser.
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return parseCookieHeader(document.cookie).map(({ name, value }) => ({ name, value: value ?? "" }));
        },
        setAll(cookiesToSet) {
          const shortSession = parseCookieHeader(document.cookie).some((c) => c.name === SHORT_SESSION_COOKIE && c.value);
          for (const { name, value, options } of cookiesToSet) {
            document.cookie = serializeCookieHeader(name, value, sessionCookieOptions(options, shortSession));
          }
        },
      },
    },
  );
}
