import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

export type AccountState = {
  // null = unknown (the query failed)
  isOnboarded: boolean | null;
  deletionRequestedAt: string | null;
  needsStart: boolean;
};

// The only screen open to an account marked for deletion or without the age confirmed; null = the app is open
export function closedAccountPath({ deletionRequestedAt, needsStart }: AccountState): "/konto-usuniete" | "/zanim-zaczniesz" | null {
  if (deletionRequestedAt) return "/konto-usuniete";
  return needsStart ? "/zanim-zaczniesz" : null;
}

export async function readAccountState(supabase: SupabaseClient<Database>, userId: string): Promise<AccountState> {
  const { data, error } = await supabase
    .from("profiles")
    .select("onboarded_at, deletion_requested_at, age_confirmed_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error?.code === "42703") {
    // An old database without the deletion_requested_at column: onboarding only, the account is not being deleted
    const { data: legacyProfile, error: legacyError } = await supabase.from("profiles").select("onboarded_at").eq("user_id", userId).maybeSingle();
    return { isOnboarded: legacyError ? null : legacyProfile?.onboarded_at != null, deletionRequestedAt: null, needsStart: false };
  }
  if (error) return { isOnboarded: null, deletionRequestedAt: null, needsStart: false };
  return {
    isOnboarded: data?.onboarded_at != null,
    deletionRequestedAt: data?.deletion_requested_at ?? null,
    needsStart: data?.age_confirmed_at === null,
  };
}
