// Plan konta i wykorzystanie limitów (liczone tak samo jak w bazie: check_plan_limit).
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso } from "@/components/controls/calendar-math";
import { mapHabits } from "@/features/habits/load-habits";
import { archivedSince } from "@/features/habits/model";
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

// Strony, które zajmują miejsce w planie Free
export const countPages = (supabase: SupabaseClient<Database>, userId: string) =>
  supabase
    .from("pages")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("deleted_at", null)
    .eq("is_system", false)
    .or("template_key.is.null,template_key.not.in.(books,projects,websites)");

export async function loadUsage(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<Record<LimitKind, number>> {
  const [strony, nawyki, wersje, szablony, profil] = await Promise.all([
    countPages(supabase, userId),
    supabase.from("habits").select("*").eq("user_id", userId),
    supabase.from("habit_schedules").select("*").eq("user_id", userId).order("valid_from", { ascending: true }),
    supabase.from("workout_templates").select("id", { count: "exact", head: true }).eq("user_id", userId),
    supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle(),
  ]);
  const blad = strony.error ?? nawyki.error ?? wersje.error ?? szablony.error;
  if (blad) throw new Error(blad.message);
  const dzis = todayIso(safeTimezone(profil.data?.timezone));
  return {
    pages: strony.count ?? 0,
    habits: mapHabits(nawyki.data ?? [], wersje.data ?? []).filter((h) => archivedSince(h, dzis) === null).length,
    templates: szablony.count ?? 0,
  };
}
