import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { StartForm } from "@/features/health/start-form";
import { pathAfterLogin } from "@/lib/auth/next-path";
import { APP_NAME } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: `Zanim zaczniesz — ${APP_NAME}` };

async function Screen() {
  await connection();
  const supabase = await createClient({ anyState: true });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("onboarded_at, deletion_requested_at, age_confirmed_at")
    .eq("user_id", user.id)
    .maybeSingle();
  // Read error: stay on the screen, saving reports the problem
  if (!error) {
    const path = pathAfterLogin(profile);
    if (path !== "/zanim-zaczniesz") redirect(path);
  }
  return <StartForm isOnboarded={profile?.onboarded_at != null} />;
}

export default function StartPage() {
  return (
    <Suspense fallback={null}>
      <Screen />
    </Suspense>
  );
}
