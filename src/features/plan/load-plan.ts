// Plan konta i wykorzystanie limitów (liczone tak samo jak w bazie: check_plan_limit).
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso } from "@/components/controls/calendar-math";
import { loadRecipeCount } from "@/features/food/load-food";
import { mapHabits } from "@/features/habits/load-habits";
import { archivedSince } from "@/features/habits/model";
import { loadTripCount } from "@/features/travel/load-travel";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import type { LimitKind } from "./limits";

// undefined = nie wiadomo (błąd albo baza sprzed migracji) — wtedy nie pokazujemy karty ani plakietki
export async function loadPlan(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<"free" | "pro" | undefined> {
  const { data } = await supabase.from("profiles").select("plan").eq("user_id", userId).maybeSingle();
  return data?.plan === "free" || data?.plan === "pro" ? data.plan : undefined;
}

export async function loadUsage(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<Record<LimitKind, number>> {
  const profil = await supabase.from("profiles").select("timezone, modules").eq("user_id", userId).maybeSingle();
  const dzis = todayIso(safeTimezone(profil.data?.timezone));
  // Wiersze strony modułu (Subskrypcje, Hasła)
  const wierszeModulu = (template: "subscriptions" | "passwords") =>
    supabase
      .from("page_rows")
      .select("id, page_blocks!inner(deleted_at, pages!inner(is_system, deleted_at))", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("deleted_at", null)
      .is("page_blocks.deleted_at", null)
      .is("page_blocks.pages.deleted_at", null)
      .eq("page_blocks.pages.is_system", true)
      .eq("page_blocks.pages.template_key", template);
  const ile = { count: "exact", head: true } as const;
  const [bazy, nawyki, wersje, szablony, subskrypcje, hasla, ksiazki, kursy, projekty, recipes, trips] = await Promise.all([
    // Żywe bazy danych w Stronach, także w treści wierszy
    supabase
      .from("page_blocks")
      .select("id, pages!inner(id)", ile)
      .eq("user_id", userId)
      .eq("type", "table")
      .is("deleted_at", null)
      .is("pages.deleted_at", null)
      .eq("pages.is_system", false)
      .or("template_key.is.null,template_key.not.in.(books,projects,websites)", { referencedTable: "pages" }),
    supabase.from("habits").select("*").eq("user_id", userId),
    supabase.from("habit_schedules").select("*").eq("user_id", userId).order("valid_from", { ascending: true }),
    supabase.from("workout_templates").select("id", ile).eq("user_id", userId),
    wierszeModulu("subscriptions"),
    wierszeModulu("passwords"),
    supabase.from("learn_books").select("id", ile).eq("user_id", userId).is("deleted_at", null).in("status", ["want", "now"]),
    supabase.from("learn_courses").select("id", ile).eq("user_id", userId).is("deleted_at", null).neq("status", "fin"),
    supabase.from("projects").select("id", ile).eq("user_id", userId).is("deleted_at", null).neq("status", "done"),
    loadRecipeCount(supabase, userId),
    loadTripCount(supabase, userId, dzis),
  ]);
  for (const w of [bazy, nawyki, wersje, szablony, subskrypcje, hasla, ksiazki, kursy, projekty]) if (w.error) throw new Error(w.error.message);
  return {
    modules: profil.data?.modules.length ?? 0,
    subscriptions: subskrypcje.count ?? 0,
    learn: (ksiazki.count ?? 0) + (kursy.count ?? 0),
    projects: projekty.count ?? 0,
    passwords: hasla.count ?? 0,
    recipes,
    trips,
    pages: bazy.count ?? 0,
    habits: mapHabits(nawyki.data ?? [], wersje.data ?? []).filter((h) => archivedSince(h, dzis) === null).length,
    templates: szablony.count ?? 0,
  };
}
