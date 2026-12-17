import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";

import type { Database } from "@/types/database";
import { SHORT_SESSION_COOKIE, sessionCookieOptions } from "./session-cookie";

export async function createClient() {
  const cookieStore = await cookies();
  // Signing in goes through the Next server, so without this GoTrue would save the server's user-agent (node) in
  // auth.sessions, and the settings would list every session as an unknown browser.
  const userAgent = (await headers()).get("user-agent");

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: userAgent ? { headers: { "User-Agent": userAgent } } : undefined,
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            const shortSession = Boolean(cookieStore.get(SHORT_SESSION_COOKIE)?.value);
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, sessionCookieOptions(options, shortSession)),
            );
          } catch {
            // Called from a Server Component, where cookies are read-only. The proxy refreshes sessions, so this can be
            // ignored.
          }
        },
      },
    },
  );
}
