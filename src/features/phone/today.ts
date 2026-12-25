import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { loadCalendarProjects } from "@/features/projects/load-calendar-projects";
import { sportStatus } from "@/features/sport/model";
import { loadReturnCard } from "@/features/today/load-return-card";
import { loadToday } from "@/features/today/load-today";
import type { Database } from "@/types/database";
import type { PhoneToday } from "./contract";

// The day as data, not as finished texts: the phone counts it with the same files as the web, also without the internet
export async function loadPhoneToday(supabase: SupabaseClient<Database>, userId: string, now = new Date()): Promise<PhoneToday> {
  const [data, { projectTasks }, consent, returnCard] = await Promise.all([
    loadToday(supabase, userId, now),
    loadCalendarProjects(supabase, userId, addDays(todayIso("UTC", now), -63)),
    supabase.from("profiles").select("health_consent").eq("user_id", userId).maybeSingle(),
    loadReturnCard(supabase, userId),
  ]);
  if (consent.error) throw new Error(consent.error.message);
  const { today, nowMin } = data;
  const { timezone, weekStart, clock, currency, displayName, sleepGoalMin, sleepBedtime, confirmAsk, eveningSummary, eveningSummaryMin, autoRoutines } = data.profile;
  return {
    profile: { timezone, weekStart, clock, currency, displayName, sleepGoalMin, sleepBedtime, confirmAsk, eveningSummary, eveningSummaryMin, autoRoutines },
    hasHealth: consent.data?.health_consent !== false,
    today,
    trip: data.trip,
    firstSteps: data.firstSteps,
    hasStats: data.hasStats,
    categories: data.categories,
    tasks: data.tasks,
    taskProjects: Object.fromEntries([...(projectTasks ?? [])].map(([id, { project }]) => [id, project.title])),
    occurrences: data.occurrences,
    statuses: data.statuses,
    statusSince: data.statusSince,
    habits: data.habits,
    checks: [...data.checks].map(([habitId, dates]) => [habitId, [...dates]]),
    progress: data.progress ?? [],
    sleepLogs: data.sleepLogs,
    // Workouts take up time when a new slot is proposed
    busy: data.sportItems
      .filter((item) => item.date >= today && sportStatus(item, { today, nowMin }) !== "missed")
      .map((item) => ({ day: item.date, startMin: item.startMin, endMin: item.startMin + item.durationMin })),
    renewals: data.renewals?.due ?? [],
    meals: data.meals.length,
    mealList: data.meals,
    templates: data.templates,
    kinds: data.activityKinds,
    returnCard,
  };
}
