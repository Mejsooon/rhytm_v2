import type { SupabaseClient } from "@supabase/supabase-js";

import { loadTripProfile } from "@/features/travel/load-travel";
import type { Database } from "@/types/database";
import { loadAccess, type Access } from "./access";
import type { ChatClock } from "./conversation-groups";
import { loadConversations, loadUsage, type AssistantUsage, type ConversationSummary } from "./load-conversations";
import { isSimpleAgentOn } from "./simple/is-on";

type Db = SupabaseClient<Database>;
export type ChatData = { access: Access; conversations: ConversationSummary[]; usage: AssistantUsage; clock: ChatClock };

// For links to the assistant. A database without the column or a failed read counts as "no".
export async function hasAssistant(supabase: Db, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from("profiles").select("assistant_enabled").eq("user_id", userId).maybeSingle();
  return !error && data?.assistant_enabled === true;
}

// null = the account does not have the assistant. Throws on a read error.
export async function loadEnabledAccess(supabase: Db, userId: string): Promise<Access | null> {
  const access = await loadAccess(supabase, userId).catch((error: Error) => {
    // A database from before the migration has no column assistant_enabled
    if (error.message.endsWith("42703")) return null;
    throw error;
  });
  return access?.enabled ? access : null;
}

// Everything around the open conversation. null = the account does not have the assistant. Throws on a read error.
export async function loadChat(supabase: Db, userId: string): Promise<ChatData | null> {
  const access = await loadEnabledAccess(supabase, userId);
  if (!access) return null;
  const [conversations, usage, { timezone, today, weekStart, clock }] = await Promise.all([loadConversations(supabase, userId), loadUsage(supabase), loadTripProfile(supabase, userId)]);
  return { access: { ...access, hasOneModel: isSimpleAgentOn() }, conversations, usage, clock: { timezone, today, weekStart, clock } };
}
