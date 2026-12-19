// Usage is counted the same way as in the database: check_plan_limit
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso } from "@/components/controls/calendar-math";
import { loadRecipeCount } from "@/features/food/load-food";
import { mapHabits } from "@/features/habits/load-habits";
import { archivedSince } from "@/features/habits/model";
import { loadTripCount } from "@/features/travel/load-travel";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { isPlan, type LimitKind, type Plan } from "./limits";

// undefined = unknown (an error or a database before the migration); the card and the badge are hidden then
export async function loadPlan(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<Plan | undefined> {
  const { data } = await supabase.from("profiles").select("plan").eq("user_id", userId).maybeSingle();
  return isPlan(data?.plan) ? data.plan : undefined;
}

// false on an error or a database before the assistant migration (the column is missing)
export async function loadAssistantEnabled(supabase: SupabaseClient<Database>, userId: string): Promise<boolean> {
  const { data } = await supabase.from("profiles").select("assistant_enabled").eq("user_id", userId).maybeSingle();
  return data?.assistant_enabled === true;
}

export async function loadUsage(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<Record<LimitKind, number>> {
  const profile = await supabase.from("profiles").select("timezone, modules").eq("user_id", userId).maybeSingle();
  const today = todayIso(safeTimezone(profile.data?.timezone));
  const moduleRows = (template: "subscriptions" | "passwords") =>
    supabase
      .from("page_rows")
      .select("id, page_blocks!inner(deleted_at, pages!inner(is_system, deleted_at))", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("deleted_at", null)
      .is("page_blocks.deleted_at", null)
      .is("page_blocks.pages.deleted_at", null)
      .eq("page_blocks.pages.is_system", true)
      .eq("page_blocks.pages.template_key", template);
  const countOnly = { count: "exact", head: true } as const;
  const [databases, habits, schedules, templates, subscriptions, passwords, books, courses, projects, recipes, trips] = await Promise.all([
    // Live databases in Pages, also inside the content of rows
    supabase
      .from("page_blocks")
      .select("id, pages!inner(id)", countOnly)
      .eq("user_id", userId)
      .eq("type", "table")
      .is("deleted_at", null)
      .is("pages.deleted_at", null)
      .eq("pages.is_system", false)
      .or("template_key.is.null,template_key.not.in.(books,projects,websites)", { referencedTable: "pages" }),
    supabase.from("habits").select("*").eq("user_id", userId),
    supabase.from("habit_schedules").select("*").eq("user_id", userId).order("valid_from", { ascending: true }),
    supabase.from("workout_templates").select("id", countOnly).eq("user_id", userId),
    moduleRows("subscriptions"),
    moduleRows("passwords"),
    supabase.from("learn_books").select("id", countOnly).eq("user_id", userId).is("deleted_at", null).in("status", ["want", "now"]),
    supabase.from("learn_courses").select("id", countOnly).eq("user_id", userId).is("deleted_at", null).neq("status", "fin"),
    supabase.from("projects").select("id", countOnly).eq("user_id", userId).is("deleted_at", null).neq("status", "done"),
    loadRecipeCount(supabase, userId),
    loadTripCount(supabase, userId, today),
  ]);
  for (const r of [databases, habits, schedules, templates, subscriptions, passwords, books, courses, projects]) if (r.error) throw new Error(r.error.message);
  return {
    modules: profile.data?.modules.length ?? 0,
    subscriptions: subscriptions.count ?? 0,
    learn: (books.count ?? 0) + (courses.count ?? 0),
    projects: projects.count ?? 0,
    passwords: passwords.count ?? 0,
    recipes,
    trips,
    pages: databases.count ?? 0,
    habits: mapHabits(habits.data ?? [], schedules.data ?? []).filter((h) => archivedSince(h, today) === null).length,
    templates: templates.count ?? 0,
  };
}
