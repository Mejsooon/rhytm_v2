import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export async function loadNotifications(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase
    .from("notifications")
    .select("id, kind, ref, title, body, url, created_at, read_at")
    .eq("user_id", userId)
    // Cron cleans up older entries; the filter is for when it is not running
    .gte("created_at", new Date(Date.now() - THIRTY_DAYS_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return data;
}
