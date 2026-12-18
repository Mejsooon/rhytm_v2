import { NextResponse, type NextRequest } from "next/server";

import {
  RECOVERY_COOKIE,
  RECOVERY_TTL_S,
  createResetMarker,
} from "@/lib/auth/recovery";
import { createClient } from "@/lib/supabase/server";

// Allowed types of email links: only these reach verifyOtp (no arbitrary values from the address)
const LINK_TYPES = ["signup", "email", "recovery", "email_change"] as const;
type LinkType = (typeof LINK_TYPES)[number];

const TARGETS: Record<LinkType, string> = {
  signup: "/potwierdzono",
  email: "/potwierdzono",
  recovery: "/nowe-haslo",
  email_change: "/ustawienia/konto?email=potwierdzono",
};

// Link from an email (templates in supabase/templates): exchanges token_hash for a session
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = LINK_TYPES.find((t) => t === searchParams.get("type"));

  // The "Link wygasł" screen; only signup and recovery can be sent again
  const failure = NextResponse.redirect(
    new URL(
      `/link-wygasl?type=${type === "recovery" ? "recovery" : "signup"}`,
      origin,
    ),
  );
  if (!tokenHash || !type) return failure;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({
    type,
    token_hash: tokenHash,
  });
  if (error) return failure;

  if (type !== "recovery") {
    return NextResponse.redirect(new URL(TARGETS[type], origin));
  }

  // Recovery: a signed marker (HMAC, tied to the user id, valid for 15 minutes). Only with it /nowe-haslo lets the user
  // change the password without the old one; an ordinary signed-in session is not enough.
  const userId = data?.user?.id;
  if (!userId) return failure;
  const response = NextResponse.redirect(new URL(TARGETS.recovery, origin));
  response.cookies.set(RECOVERY_COOKIE, createResetMarker(userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: RECOVERY_TTL_S,
    path: "/",
  });
  return response;
}
