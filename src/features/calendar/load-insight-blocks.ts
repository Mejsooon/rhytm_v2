import type { SupabaseClient } from "@supabase/supabase-js";

import type { IsoDate } from "@/components/controls/calendar-math";
import { buildTodayBlocks, type TodayBlock } from "@/features/today/status-model";
import type { Database } from "@/types/database";
import { loadCalendar, minutesNow, type CalendarProfile } from "./load-calendar";
import { expandOccurrences } from "./occurrences";
import { addDays } from "./view-range";

// The occurrences of the last 28 days with their statuses, as the time of day insight counts them. Throws on a read error.
export async function loadInsightBlocks(supabase: SupabaseClient<Database>, userId: string, today: IsoDate, profile: CalendarProfile): Promise<TodayBlock[]> {
  const from = addDays(today, -27);
  const calendar = await loadCalendar(supabase, userId, { from, to: today }, profile, today, { withStatuses: true });
  return buildTodayBlocks({
    occurrences: expandOccurrences(calendar.blocks, calendar.exceptions, from, today),
    tasks: calendar.tasks,
    statuses: calendar.statuses,
    today,
    nowMin: minutesNow(profile.timezone),
    since: calendar.statusSince,
  });
}
