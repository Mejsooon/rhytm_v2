import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { loadPlan } from "@/features/plan/load-plan";
import { loadTravel } from "@/features/travel/load-travel";
import type { Database } from "@/types/database";
import type { PhoneTravel } from "./contract";

export async function loadPhoneTravel(supabase: SupabaseClient<Database>, userId: string): Promise<PhoneTravel> {
  const [travel, plan = null] = await Promise.all([loadTravel(supabase, userId, undefined, true), loadPlan(supabase, userId)]);
  return { ...travel, plan };
}
