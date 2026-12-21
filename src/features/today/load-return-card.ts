import type { SupabaseClient } from "@supabase/supabase-js";

import type { IsoDate } from "@/components/controls/calendar-math";
import { loadEnabledAccess } from "@/features/assistant/load-chat";
import { loadShownCard, mayPrepare, type DailyCard } from "@/features/assistant/returns/daily-card";
import { loadTripProfile } from "@/features/travel/load-travel";
import type { Database } from "@/types/database";

export type ReturnCardData = { today: IsoDate; card: DailyCard | null; mayPrepare: boolean };

// null = no assistant on the account, or it cannot be read now. Never throws: the screen works without the card.
export async function loadReturnCard(supabase: SupabaseClient<Database>, userId: string): Promise<ReturnCardData | null> {
  try {
    const access = await loadEnabledAccess(supabase, userId);
    // The switches are off without a consent
    if (!access || !(access.returnsOn || access.habitReviewOn)) return null;
    // The day at home, as in the route that prepares the card; the screen itself can be on the time of a trip
    const { today } = await loadTripProfile(supabase, userId);
    return { today, card: await loadShownCard(supabase, userId, access, today), mayPrepare: mayPrepare(access, today) };
  } catch (error) {
    console.error("Assistant card not loaded", error instanceof Error && error.message.startsWith("Assistant") ? error.message : (error as Error)?.name);
    return null;
  }
}
