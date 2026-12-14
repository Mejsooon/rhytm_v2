// Zegar ekranu Dziś w trakcie wyjazdu (Podróże, r. 30). Akcje sprawdzają datę w strefie profilu, a o ten zegar
// pytają dopiero, gdy miałyby ją odrzucić: u celu może już (albo jeszcze) być inny dzień.
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { loadTodayTrip } from "@/features/travel/load-travel";
import type { Database } from "@/types/database";

// null = ekran Dziś liczy w strefie profilu; błąd odczytu też, więc zostaje zwykła odmowa
export async function awayClock(supabase: SupabaseClient<Database>, userId: string): Promise<{ today: IsoDate; nowMin: number } | null> {
  const wyjazd = await loadTodayTrip(supabase, userId).catch(() => null);
  return wyjazd?.trip.away ? { today: wyjazd.trip.today, nowMin: wyjazd.trip.nowMin } : null;
}

// Czy data jest w przyszłości i w strefie profilu, i na ekranie Dziś
export async function isFutureDay(supabase: SupabaseClient<Database>, userId: string, date: IsoDate, timezone: string): Promise<boolean> {
  return date > todayIso(timezone) && date > ((await awayClock(supabase, userId))?.today ?? "");
}
