"use server";

import { createClient } from "@/lib/supabase/server";
import { todayIso } from "@/components/controls/calendar-math";
import { startInsight, type StartInsight } from "@/features/today/insight-model";
import { buildTodayBlocks } from "@/features/today/status-model";
import { loadCalendar, loadCalendarProfile, minutesNow } from "./load-calendar";
import { expandOccurrences } from "./occurrences";
import { addDays } from "./view-range";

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
    const from = addDays(today, -27);
    const calendar = await loadCalendar(supabase, user.id, { from, to: today }, profile, today, {
      withStatuses: true,
    });
    const blocks = buildTodayBlocks({
      occurrences: expandOccurrences(calendar.blocks, calendar.exceptions, from, today),
      tasks: calendar.tasks,
      statuses: calendar.statuses,
      today,
      nowMin: minutesNow(profile.timezone),
      since: calendar.statusSince,
    });
    return { ok: true, insight: startInsight(blocks, today) };
  } catch (e) {
    console.error("loadBlockInsight", e);
    return { ok: false };
  }
}
