// Ustawienia kalendarza i warstwy zapisane w profilu (Ustawienia → Kalendarz, chipy warstw w pasku).
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import type { CalendarView } from "./view-range";

export type CalendarSettings = {
  view: CalendarView;
  blockMin: 30 | 60 | 90;
  weekNumbers: boolean;
  showSport: boolean;
  showRenewals: boolean;
  // Daty z kolumn Stron z włączonym „Pokaż w Kalendarzu”
  showPages: boolean;
  // Potwierdzanie bloków (działa na ekranie Dziś)
  confirmAsk: boolean;
  eveningSummary: boolean;
  // Początek trybu wieczornego w minutach od północy (19:00–23:00 co 30 min)
  eveningSummaryMin: number;
  autoRoutines: boolean;
};

export const DOMYSLNE_USTAWIENIA: CalendarSettings = {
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

// Nazwy widoku w bazie
export const WIDOK_W_BAZIE = { dzien: "day", tydzien: "week", miesiac: "month" } as const;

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
  // Błąd (np. kolumny K2 jeszcze bez migracji w trakcie wdrożenia) też daje domyślne, a nie wywraca ekranu
  if (!data) return DOMYSLNE_USTAWIENIA;
  return {
    view: data.calendar_view === "day" ? "dzien" : data.calendar_view === "month" ? "miesiac" : "tydzien",
    blockMin: data.calendar_block_min === 30 ? 30 : data.calendar_block_min === 90 ? 90 : 60,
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
