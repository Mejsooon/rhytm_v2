// The clock of the Today screen during a trip. Actions check the date in the profile time zone and ask for this clock
// only when they would reject it: at the destination it may already (or still) be another day.
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { loadTodayTrip } from "@/features/travel/load-travel";
import type { Database } from "@/types/database";

// null = the Today screen uses the profile time zone; also on a read error, so the usual rejection stays
export async function awayClock(supabase: SupabaseClient<Database>, userId: string): Promise<{ today: IsoDate; nowMin: number } | null> {
  const trip = await loadTodayTrip(supabase, userId).catch(() => null);
  return trip?.trip.away ? { today: trip.trip.today, nowMin: trip.trip.nowMin } : null;
}

export async function isFutureDay(supabase: SupabaseClient<Database>, userId: string, date: IsoDate, timezone: string): Promise<boolean> {
  return date > todayIso(timezone) && date > ((await awayClock(supabase, userId))?.today ?? "");
}
