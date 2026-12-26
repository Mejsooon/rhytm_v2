import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";

import { LinkExpired } from "@/features/auth/link-expired";
import { NewPasswordForm } from "@/features/auth/new-password-form";
import { RECOVERY_COOKIE, resetMarkerMatches } from "@/lib/auth/recovery";
import { APP_NAME } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: `Nowe hasło — ${APP_NAME}` };

// The form needs a session and the signed rhytm_recovery cookie (set by the link from the email in /auth/confirm; HMAC,
// the same user, at most 15 minutes). Without them (expired link, address typed by hand, an ordinary signed-in session,
// a forged cookie) "Link wygasł" is shown.
async function Screen() {
  // Reading the Supabase session uses Date.now(): wait for the request, so Next does not treat it as a prerender
  await connection();
  const marker = (await cookies()).get(RECOVERY_COOKIE)?.value;
  const supabase = await createClient({ anyState: true });
  const {
    data: { user },
  } = marker ? await supabase.auth.getUser() : { data: { user: null } };
  const fromReset = user != null && resetMarkerMatches(marker, user.id);

  return fromReset ? <NewPasswordForm email={user.email ?? ""} /> : <LinkExpired type="recovery" />;
}

export default function NewPasswordPage() {
  return (
    <Suspense fallback={null}>
      <Screen />
    </Suspense>
  );
}
