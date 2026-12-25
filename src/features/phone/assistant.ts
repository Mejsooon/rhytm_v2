import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { loadRecentRows, toView } from "@/features/assistant/changes/change-store";
import { loadChat, loadEnabledAccess } from "@/features/assistant/load-chat";
import { loadHistorySummary, loadUsage } from "@/features/assistant/load-conversations";
import { loadMemories } from "@/features/assistant/memory/memory-store";
import { loadTripProfile } from "@/features/travel/load-travel";
import type { Database } from "@/types/database";
import type { PhoneAssistant, PhoneAssistantSettings } from "./contract";

type Db = SupabaseClient<Database>;

async function hasHealth(supabase: Db, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from("profiles").select("health_consent").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`Phone assistant: ${error.code}`);
  return data?.health_consent !== false;
}

// null = the account does not have the assistant. Both throw on a read error.
export async function loadPhoneAssistant(supabase: Db, userId: string): Promise<PhoneAssistant | null> {
  const [chat, health] = await Promise.all([loadChat(supabase, userId), hasHealth(supabase, userId)]);
  return chat && { ...chat, hasHealth: health };
}

export async function loadPhoneAssistantSettings(supabase: Db, userId: string): Promise<PhoneAssistantSettings | null> {
  const access = await loadEnabledAccess(supabase, userId);
  if (!access) return null;
  const [usage, history, recent, memories, { timezone, today, clock }, health] = await Promise.all([
    loadUsage(supabase),
    loadHistorySummary(supabase, userId),
    loadRecentRows(supabase, userId),
    loadMemories(supabase, userId),
    loadTripProfile(supabase, userId),
    hasHealth(supabase, userId),
  ]);
  return { access, usage, history, recent: recent.map(toView), memories, clock: { timezone, today, clock }, hasHealth: health };
}
