import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";

import { bearerToken } from "@/lib/auth/bearer";
import type { Database } from "@/types/database";
import { SHORT_SESSION_COOKIE, sessionCookieOptions } from "./session-cookie";
import { createTokenClient } from "./token-client";

export async function createClient() {
  const requestHeaders = await headers();
  // Signing in goes through the Next server, so without this GoTrue would save the server's user-agent (node) in
  // auth.sessions, and the settings would list every session as an unknown browser.
  const userAgent = requestHeaders.get("user-agent");
  // The phone app: the token alone says who asks, cookies do not count
  const token = bearerToken(requestHeaders.get("authorization"));
  if (token) return createTokenClient(token, userAgent);

  const cookieStore = await cookies();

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
