import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso } from "@/components/controls/calendar-math";
import { loadPlan } from "@/features/plan/load-plan";
import { loadSport, loadSportProfile } from "@/features/sport/load-sport";
import { shiftPeriod } from "@/features/sport/overview-model";
import type { Database } from "@/types/database";
import type { PhoneSport } from "./contract";

// How far the calendar of the phone goes without asking again
const MONTHS_AHEAD = 3;

// The whole history at once, so that the phone counts everything by itself, also without the internet
export async function loadPhoneSport(supabase: SupabaseClient<Database>, userId: string): Promise<PhoneSport> {
  const [profile, plan = null, consent] = await Promise.all([
    loadSportProfile(supabase, userId),
    loadPlan(supabase, userId),
    supabase.from("profiles").select("health_consent").eq("user_id", userId).maybeSingle(),
  ]);
  if (consent.error) throw new Error(consent.error.message);
  const lastMonth = shiftPeriod("month", todayIso(profile.timezone), MONTHS_AHEAD).slice(0, 7);
  if (consent.data?.health_consent === false) {
    return { hasHealth: false, lastMonth, plan, profile, items: [], exercises: [], setsHistory: [], templates: [], activityKinds: [], draft: null };
  }
  const { items, exercises, setsHistory, templates, activityKinds, draft } = await loadSport(supabase, userId, lastMonth);
  return { hasHealth: true, lastMonth, plan, profile, items, exercises, setsHistory, templates, activityKinds, draft };
}
