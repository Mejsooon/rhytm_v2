import { createServerClient } from "@supabase/ssr";
import { isAuthSessionMissingError, type SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { closedAccountPath, readAccountState } from "@/lib/auth/account-state";
import { bearerToken } from "@/lib/auth/bearer";
import type { Database } from "@/types/database";
import { SHORT_SESSION_COOKIE, sessionCookieOptions } from "./session-cookie";
import { createTokenClient } from "./token-client";

// Remembered for one request, because an action and the page drawn after it create many clients
const closedPaths = new WeakMap<object, Promise<string | null>>();

async function readClosedPath(supabase: SupabaseClient<Database>): Promise<string | null> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (!user) {
    // A guest or an ended session. Any other error leaves the account unknown, and then no action may run.
    if (!error || isAuthSessionMissingError(error) || (error.status && error.status >= 400 && error.status < 429)) return null;
    throw new Error("Account state unknown");
  }
  const state = await readAccountState(supabase, user.id);
  if (state.isOnboarded === null) throw new Error("Account state unknown");
  return closedAccountPath(state);
}

// The proxy checks the account by the address of a page, but a Server Action is chosen by a header or a form field, so
// the account is checked here too. `anyState`: only for signing in and out and the screens of a closed account.
// The phone app is checked by the name of the function (features/phone/handle.ts).
export async function createClient({ anyState = false }: { anyState?: boolean } = {}) {
  const requestHeaders = await headers();
  // Signing in goes through the Next server, so without this GoTrue would save the server's user-agent (node) in
  // auth.sessions, and the settings would list every session as an unknown browser.
  const userAgent = requestHeaders.get("user-agent");
  // The phone app: the token alone says who asks, cookies do not count
  const token = bearerToken(requestHeaders.get("authorization"));
  if (token) return createTokenClient(token, userAgent);

  const cookieStore = await cookies();

  const supabase = createServerClient<Database>(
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

  // Reading a page sends neither of these
  if (!anyState && (requestHeaders.get("next-action") ?? requestHeaders.get("content-type")) !== null) {
    const closedPath = closedPaths.get(requestHeaders) ?? readClosedPath(supabase);
    closedPaths.set(requestHeaders, closedPath);
    const path = await closedPath;
    if (path) redirect(path);
  }
  return supabase;
}
