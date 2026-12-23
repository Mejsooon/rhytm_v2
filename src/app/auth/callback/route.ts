import { NextResponse, type NextRequest } from "next/server";

import { pathAfterLogin } from "@/lib/auth/next-path";
import { createClient } from "@/lib/supabase/server";

// Return from Google: exchanges the code for a session, then redirects based on the profile
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const failure = NextResponse.redirect(new URL("/logowanie?blad=oauth", origin));

  const code = searchParams.get("code");
  if (!code) return failure;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return failure;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("onboarded_at, deletion_requested_at, age_confirmed_at")
    .eq("user_id", data.user.id)
    .maybeSingle();
  // An old database without the deletion_requested_at column (42703): onboarding only
  let targetProfile: Parameters<typeof pathAfterLogin>[0] = profile;
  if (profileError?.code === "42703") {
    const { data: legacyProfile } = await supabase
      .from("profiles")
      .select("onboarded_at")
      .eq("user_id", data.user.id)
      .maybeSingle();
    targetProfile = legacyProfile;
  }

  return NextResponse.redirect(
    new URL(pathAfterLogin(targetProfile), origin),
  );
}
