import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { FIRST_DAY } from "@/features/calendar/view-range";
import { loadHabitNotes, loadHabitsPage } from "@/features/habits/load-habits";
import { loadPlan } from "@/features/plan/load-plan";
import type { Database } from "@/types/database";
import type { PhoneHabits } from "./contract";

// The whole history at once: the list, the details of every habit and the archive also open without the internet
export async function loadPhoneHabits(supabase: SupabaseClient<Database>, userId: string): Promise<PhoneHabits> {
  const [page, notes, plan] = await Promise.all([loadHabitsPage(supabase, userId, FIRST_DAY), loadHabitNotes(supabase, userId), loadPlan(supabase, userId)]);
  const checks = new Map<string, string[]>();
  for (const { habitId, date } of page.checks) {
    const dates = checks.get(habitId);
    if (dates) dates.push(date);
    else checks.set(habitId, [date]);
  }
  const { timezone, weekStart, clock, today, habits, progress, series } = page;
  return { profile: { timezone, weekStart, clock }, today, habits, checks: [...checks], progress, notes, series, plan: plan ?? null };
}
