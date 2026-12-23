import { NextResponse, type NextRequest } from "next/server";

import { resolveRoute } from "@/lib/auth/route-guard";
import { updateSession } from "@/lib/supabase/proxy-session";

export async function proxy(request: NextRequest) {
  // Without the Supabase configuration (for example a local build) there is nothing to refresh, so let it through
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  ) {
    return NextResponse.next();
  }

  const { response, user, supabase } = await updateSession(request);

  // The onboarding status and the deletion request come from one query, only for a signed-in user. A query error =
  // unknown state (null): then onboarding does not redirect.
  let isOnboarded: boolean | null = false;
  let deletionRequestedAt: string | null = null;
  let needsStart = false;
  if (user) {
    const { data, error } = await supabase
      .from("profiles")
      .select("onboarded_at, deletion_requested_at, age_confirmed_at")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error?.code === "42703") {
      // An old database without the deletion_requested_at column: onboarding only, the account is not being deleted
      const { data: legacyProfile, error: legacyError } = await supabase
        .from("profiles")
        .select("onboarded_at")
        .eq("user_id", user.id)
        .maybeSingle();
      isOnboarded = legacyError ? null : legacyProfile?.onboarded_at != null;
    } else {
      isOnboarded = error ? null : data?.onboarded_at != null;
      deletionRequestedAt = error ? null : (data?.deletion_requested_at ?? null);
      needsStart = !error && data?.age_confirmed_at === null;
    }
  }

  const decision = resolveRoute({
    pathname: request.nextUrl.pathname,
    isLoggedIn: user != null,
    isOnboarded,
    deletionRequestedAt,
    needsStart,
  });

  if (!decision) {
    return response;
  }

  // The redirect must carry the session cookies set by updateSession and its no-cache headers
  const redirect = NextResponse.redirect(
    new URL(decision.redirect, request.url),
  );
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  for (const header of ["Cache-Control", "Expires", "Pragma"]) {
    const value = response.headers.get(header);
    if (value) redirect.headers.set(header, value);
  }
  return redirect;
}

export const config = {
  matcher: [
    // Skips static files, image optimization, favicon, icons, the manifest, the service worker and cron routes
    // (/api/cron/* called without a session by pg_net; the route itself checks the secret)
    "/((?!_next/static|_next/image|favicon.ico|icons/|landscape/|manifest.webmanifest|sw.js|api/cron/).*)",
  ],
};
