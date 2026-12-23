import { NextResponse, type NextRequest } from "next/server";

import { findLinkType } from "@/lib/auth/link-types";

// Link from an email (templates in supabase/templates). It only opens the screen with a button: the token is used after
// the click (confirmLink), so mail scanners and link previews do not use it up.
export function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = findLinkType(searchParams.get("type"));

  // The "Link wygasł" screen; only signup and recovery can be sent again
  if (!tokenHash || !type) {
    return NextResponse.redirect(new URL(`/link-wygasl?type=${type === "recovery" ? "recovery" : "signup"}`, origin));
  }
  const target = new URL("/potwierdz", origin);
  target.searchParams.set("token_hash", tokenHash);
  target.searchParams.set("type", type);
  return NextResponse.redirect(target);
}
