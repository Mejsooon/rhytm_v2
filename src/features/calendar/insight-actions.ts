"use server";

import { createClient } from "@/lib/supabase/server";
import { todayIso } from "@/components/controls/calendar-math";
import { startInsight, type StartInsight } from "@/features/today/insight-model";
import { loadCalendarProfile } from "./load-calendar";
import { loadInsightBlocks } from "./load-insight-blocks";

// The time of day warning in the block dialog: the same insight as on Today, from occurrences with statuses in the last
// 28 days in the profile time zone
export async function loadBlockInsight(): Promise<{ ok: true; insight: StartInsight } | { ok: false }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false };
    const profile = await loadCalendarProfile(supabase, user.id);
    const today = todayIso(profile.timezone);
    return { ok: true, insight: startInsight(await loadInsightBlocks(supabase, user.id, today, profile), today) };
  } catch (e) {
    console.error("loadBlockInsight", e);
    return { ok: false };
  }
}
