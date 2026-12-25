import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso } from "@/components/controls/calendar-math";
import { isUnlimited } from "@/features/plan/limits";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { loadDraft } from "./load-draft";
import { HEALTH_GOALS, resumeStep } from "./model";

// Where the account stopped, for the web's wizard and the phone
export async function loadOnboarding(supabase: SupabaseClient<Database>, profile: Database["public"]["Tables"]["profiles"]["Row"]) {
  const hasHealth = profile.health_consent !== false;
  const goals = (profile.goals ?? []).filter((g) => hasHealth || !(HEALTH_GOALS as string[]).includes(g));
  const timeZone = safeTimezone(profile.timezone);
  const today = todayIso(timeZone);
  // The day of step 2 comes from the saved blocks, not from the time of the refresh: a plan made at 19:30 does not
  // disappear after 20:00
  const { data: blocks } = await supabase
    .from("blocks")
    .select("id, title, start_local, duration_min, categories(name)")
    .eq("user_id", profile.user_id)
    .gte("start_local", `${today}T00:00:00`)
    .order("start_local");
  return {
    hasHealth,
    // Steps the user has not saved yet cannot be skipped
    reached: resumeStep(profile.onboarding_step, goals),
    timeZone,
    today,
    savedDay: blocks?.[0]?.start_local.slice(0, 10) ?? null,
    isFree: !isUnlimited(profile.plan),
    draft: loadDraft({ ...profile, goals }, blocks ?? []),
  };
}
