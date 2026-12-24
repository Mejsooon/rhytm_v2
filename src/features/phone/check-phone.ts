// Who sends a request with a token, and how far that account is. Used by the proxy (existing /api routes) and by
// /api/telefon.
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { readAccountState } from "@/lib/auth/account-state";
import { bearerToken } from "@/lib/auth/bearer";
import { createTokenClient } from "@/lib/supabase/token-client";
import type { Database } from "@/types/database";
import type { AccountStage, RefusalCode } from "./contract";

const STATUS: Record<RefusalCode, number> = {
  session: 401,
  start: 403,
  onboarding: 403,
  deleting: 403,
  missing: 404,
  arguments: 400,
  version: 426,
  unavailable: 503,
  server: 500,
};

export const NO_STORE = { "Cache-Control": "no-store" };
export const refuse = (code: RefusalCode) => NextResponse.json({ code }, { status: STATUS[code], headers: NO_STORE });

export type PhoneAccount = { supabase: SupabaseClient<Database>; userId: string; stage: AccountStage; deletionRequestedAt: string | null };

export async function checkPhone(headers: Headers): Promise<PhoneAccount | RefusalCode> {
  const token = bearerToken(headers.get("authorization"));
  if (!token) return "session";
  const supabase = createTokenClient(token, headers.get("user-agent"));
  const { data, error } = await supabase.auth.getUser();
  if (!data.user) {
    // Only a clear answer that the token is bad may sign the phone out, not an outage or a rate limit
    const status = error?.status ?? 0;
    return status >= 400 && status < 500 && status !== 429 ? "session" : "unavailable";
  }
  const state = await readAccountState(supabase, data.user.id);
  if (state.isOnboarded === null) return "unavailable";
  const stage = state.deletionRequestedAt ? "deleting" : state.needsStart ? "start" : state.isOnboarded ? "active" : "onboarding";
  return { supabase, userId: data.user.id, stage, deletionRequestedAt: state.deletionRequestedAt };
}
