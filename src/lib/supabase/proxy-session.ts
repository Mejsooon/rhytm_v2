import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import type { Database } from "@/types/database";
import { SHORT_SESSION_COOKIE, sessionCookieOptions } from "./session-cookie";

// Return this response from the proxy, or copy its cookies and no-cache headers.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  // No-cache headers that Supabase gives with the session cookies. The library passes them only to the first setAll,
  // while the response is created again on each call, so collect them here. Without them a CDN could store a response
  // with one user's cookies and serve it to another.
  const noCacheHeaders: Record<string, string> = {};
  // GoTrue overwrites the session's user_agent on a token refresh. Without the browser's User-Agent it would save the
  // server's, and after about an hour every session in the settings would show an unknown browser (as in
  // lib/supabase/server.ts)
  const userAgent = request.headers.get("user-agent");

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: userAgent ? { headers: { "User-Agent": userAgent } } : undefined,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          const shortSession = Boolean(request.cookies.get(SHORT_SESSION_COOKIE)?.value);
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, sessionCookieOptions(options, shortSession)),
          );
          Object.assign(noCacheHeaders, headers);
          Object.entries(noCacheHeaders).forEach(([key, value]) =>
            response.headers.set(key, value),
          );
        },
      },
    },
  );

  // No code between createServerClient and getUser(), or sessions could get lost.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { response, user, supabase };
}
