import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { loadChat } from "@/features/assistant/load-chat";
import type { Database } from "@/types/database";
import type { PhoneAssistant } from "./contract";

// null = the account does not have the assistant. Throws on a read error.
export async function loadPhoneAssistant(supabase: SupabaseClient<Database>, userId: string): Promise<PhoneAssistant | null> {
  const [chat, consent] = await Promise.all([loadChat(supabase, userId), supabase.from("profiles").select("health_consent").eq("user_id", userId).maybeSingle()]);
  if (consent.error) throw new Error(`Phone assistant: ${consent.error.code}`);
  return chat && { ...chat, hasHealth: consent.data?.health_consent !== false };
}
