import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { RestoreAccount } from "@/features/settings/restore-account";
import { APP_NAME } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";

export const metadata: Metadata = { title: `Konto czeka na usunięcie — ${APP_NAME}` };

// The proxy lets in only a signed-in user with a deletion request; without one we go back to the app
async function Screen() {
  await connection();
  const supabase = await createClient({ anyState: true });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("deletion_requested_at, timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  // Read error: stay on the screen (without the date), so as not to bounce between the proxy and /dzis
  if (!error && !profile?.deletion_requested_at) redirect("/dzis");

  return (
    <RestoreAccount
      email={user.email ?? ""}
      requestedAt={profile?.deletion_requested_at ?? ""}
      timeZone={safeTimezone(profile?.timezone)}
    />
  );
}

export default function AccountDeletedPage() {
  return (
    <Suspense fallback={null}>
      <Screen />
    </Suspense>
  );
}
