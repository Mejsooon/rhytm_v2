import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { loadCalendarProfile } from "@/features/calendar/load-calendar";
import { loadNotifications } from "@/features/notifications/load-inbox";
import type { Database } from "@/types/database";
import type { PhoneNotifications } from "./contract";

// `ref` of a question about a block, written by add_module_notifications
const ASK_REF = /^([0-9a-f-]{36}):(\d{4}-\d{2}-\d{2})$/;

export async function loadPhoneNotifications(supabase: SupabaseClient<Database>, userId: string): Promise<PhoneNotifications> {
  const [profile, entries] = await Promise.all([loadCalendarProfile(supabase, userId), loadNotifications(supabase, userId)]);
  return {
    timezone: profile.timezone,
    clock: profile.clock,
    items: entries.map(({ id, kind, ref, title, body, url, created_at, read_at }) => {
      const ask = kind === "ask" ? ref.match(ASK_REF) : null;
      return { id, kind, title, body, url, createdAt: created_at, isRead: read_at !== null, block: ask && { blockId: ask[1], date: ask[2] } };
    }),
  };
}
