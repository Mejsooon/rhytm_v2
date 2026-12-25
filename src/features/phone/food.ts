import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { loadFood, loadFoodProfile } from "@/features/food/load-food";
import { MAX_WEEKS_AHEAD, weekDays, type FoodData } from "@/features/food/model";
import type { Database } from "@/types/database";
import type { FoodWeek, PhoneFood } from "./contract";

type Client = SupabaseClient<Database>;

async function hasConsent(supabase: Client, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from("profiles").select("health_consent").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.health_consent !== false;
}

export async function loadPhoneFood(supabase: Client, userId: string): Promise<PhoneFood> {
  if (await hasConsent(supabase, userId)) return { hasHealth: true, ...(await loadFood(supabase, userId, { weeksAhead: MAX_WEEKS_AHEAD })) };
  const profile = await loadFoodProfile(supabase, userId);
  return { hasHealth: false, ...profile, week: 0, goals: [], products: [], recipes: [], gone: { products: [], recipes: [] }, entries: [], trainings: {}, shopping: [] };
}

export async function loadFoodWeek(supabase: Client, userId: string, week: number): Promise<FoodWeek> {
  if (!(await hasConsent(supabase, userId))) return { from: "", entries: [], trainings: {} };
  const data: FoodData = await loadFood(supabase, userId, { week });
  const days = weekDays(data.today, data.weekStart, week);
  return { from: days[0], entries: data.entries.filter(({ date }) => days.includes(date)), trainings: Object.fromEntries(days.flatMap((day) => (data.trainings[day] ? [[day, data.trainings[day]]] : []))) };
}
