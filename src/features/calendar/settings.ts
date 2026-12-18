import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import type { CalendarView } from "./view-range";

export type CalendarSettings = {
  view: CalendarView;
  blockMin: 30 | 45 | 60 | 90;
  weekNumbers: boolean;
  showSport: boolean;
  showRenewals: boolean;
  showPages: boolean;
  // Asking to confirm finished blocks, on the Today screen
  confirmAsk: boolean;
  eveningSummary: boolean;
  // Minutes from midnight (19:00–23:00 every 30 min)
  eveningSummaryMin: number;
  autoRoutines: boolean;
};

export const DEFAULT_SETTINGS: CalendarSettings = {
  view: "tydzien",
  blockMin: 60,
  weekNumbers: true,
  showSport: true,
  showRenewals: true,
  showPages: true,
  confirmAsk: true,
  eveningSummary: true,
  eveningSummaryMin: 1260,
  autoRoutines: true,
};

// The keys are address values (`?widok=`), the values are stored in the database
export const DB_VIEW = { dzien: "day", tydzien: "week", miesiac: "month" } as const;

export async function loadCalendarSettings(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<CalendarSettings> {
  const { data } = await supabase
    .from("profiles")
    .select(
      "calendar_view, calendar_block_min, calendar_week_numbers, calendar_show_sport, calendar_show_renewals, calendar_show_pages, confirm_ask, evening_summary, evening_summary_min, auto_routines",
    )
    .eq("user_id", userId)
    .maybeSingle();
  // An error also gives the defaults instead of breaking the screen
  if (!data) return DEFAULT_SETTINGS;
  return {
    view: data.calendar_view === "day" ? "dzien" : data.calendar_view === "month" ? "miesiac" : "tydzien",
    blockMin: ([30, 45, 90] as const).find((m) => m === data.calendar_block_min) ?? 60,
    weekNumbers: data.calendar_week_numbers,
    showSport: data.calendar_show_sport,
    showRenewals: data.calendar_show_renewals,
    showPages: data.calendar_show_pages,
    confirmAsk: data.confirm_ask,
    eveningSummary: data.evening_summary,
    eveningSummaryMin: data.evening_summary_min,
    autoRoutines: data.auto_routines,
  };
}
