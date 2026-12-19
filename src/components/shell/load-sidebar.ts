// Every count is read on its own: zero or a read error means no count, and never breaks the sidebar.
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { hasAssistant } from "@/features/assistant/load-chat";
import { loadCalendar, minutesNow } from "@/features/calendar/load-calendar";
import { expandOccurrences } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import { loadRecipeCount } from "@/features/food/load-food";
import { dueToday } from "@/features/habits/overview-model";
import { mapHabits } from "@/features/habits/load-habits";
import { archivedSince, canCheck, currentStreak, type Checks } from "@/features/habits/model";
import { loadLearnCount } from "@/features/learn/load-learn";
import { CURRENCY_SYMBOLS } from "@/features/money/model";
import { loadSubscriptions, subsTotals } from "@/features/money/subscriptions";
import { loadProjectCount } from "@/features/projects/load-projects";
import { sportStatus } from "@/features/sport/model";
import { weekStart } from "@/features/today/model";
import { loadTripCount } from "@/features/travel/load-travel";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";

export type SidebarData = {
  counts: { kalendarz?: number; sport?: number; nawyki?: string; pieniadze?: number; hasla?: number; nauka?: number; projekty?: number; podroze?: number; odzywianie?: number };
  // streak: value from currentStreak (days or weeks); scheduledToday = can be checked today
  pinned: { id: string; name: string; streak: number; doneToday: boolean; scheduledToday: boolean }[];
  // All habits that are not archived (empty = there are none); null = failed to load. They carry today's data so that a
  // newly pinned habit does not wait for the server.
  habits: { id: string; name: string; pinned: boolean; doneToday: boolean; scheduledToday: boolean }[] | null;
  // today in the user's time zone
  today: IsoDate;
  // The account has the assistant (false also after a failed read)
  assistant: boolean;
};

export async function loadSidebar(
  supabase: SupabaseClient<Database>,
  userId: string,
  now: Date = new Date(),
): Promise<SidebarData> {
  const counts: SidebarData["counts"] = {};
  const pinned: SidebarData["pinned"] = [];
  let habits: SidebarData["habits"] = null;

  const { data: p } = await supabase
    .from("profiles")
    .select("timezone, week_start, clock, currency")
    .eq("user_id", userId)
    .maybeSingle();
  const profile = {
    timezone: safeTimezone(p?.timezone),
    weekStart: (p?.week_start === "sun" ? "sun" : "mon") as "mon" | "sun",
    clock: (p?.clock === "12" ? "12" : "24") as "12" | "24",
    currency: CURRENCY_SYMBOLS[p?.currency ?? "PLN"] ?? "zł",
  };
  const today = todayIso(profile.timezone, now);
  const weekEnd = addDays(weekStart(today, profile.weekStart), 6);

  const [calendar, habitsRes, versionsRes, checksRes, subscriptions, passwordsRes, learnCount, projectCount, recipeCount, tripCount, assistant] = await Promise.all([
    loadCalendar(supabase, userId, { from: today, to: weekEnd }, profile, today, { allWorkouts: true }).catch(
      () => null,
    ),
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase.from("habit_schedules").select("*").eq("user_id", userId).order("valid_from", { ascending: true }),
    // checks from the start of the week, for weekly goals; the streak history of pinned habits is read below
    supabase.from("habit_checks").select("habit_id, date").eq("user_id", userId).gte("date", weekStart(today, profile.weekStart)).lte("date", today),
    loadSubscriptions(supabase, userId, today, profile.timezone).catch(() => null),
    // only the number of entries, without values
    supabase
      .from("pages")
      .select("page_blocks(page_rows(count))")
      .eq("user_id", userId)
      .eq("template_key", "passwords")
      .eq("is_system", true)
      .is("deleted_at", null)
      .is("page_blocks.deleted_at", null)
      .is("page_blocks.page_rows.deleted_at", null),
    loadLearnCount(supabase, userId).catch(() => 0),
    loadProjectCount(supabase, userId).catch((e) => {
      console.error("Pasek: nie udało się policzyć projektów", e);
      return 0;
    }),
    loadRecipeCount(supabase, userId).catch((e) => {
      console.error("Pasek: nie udało się policzyć przepisów", e);
      return 0;
    }),
    loadTripCount(supabase, userId, today).catch((e) => {
      console.error("Pasek: nie udało się policzyć wyjazdów", e);
      return 0;
    }),
    hasAssistant(supabase, userId).catch(() => false),
  ]);

  if (calendar) {
    const blocks = expandOccurrences(calendar.blocks, calendar.exceptions, today, today).length;
    if (blocks > 0) counts.kalendarz = blocks;
    // Only workouts that are ahead, in progress or to be confirmed count
    const nowMin = minutesNow(profile.timezone, now);
    const workouts = calendar.sport.filter(
      (s) =>
        s.date >= today &&
        s.date <= weekEnd &&
        ["planned", "live", "toConfirm"].includes(sportStatus(s, { today, nowMin })),
    ).length;
    if (workouts > 0) counts.sport = workouts;
  }

  if (!habitsRes.error && !versionsRes.error && !checksRes.error) {
    const checks: Checks = new Map();
    for (const c of checksRes.data ?? []) {
      const dates = checks.get(c.habit_id) ?? new Set<IsoDate>();
      dates.add(c.date);
      checks.set(c.habit_id, dates);
    }
    const activeHabits = mapHabits(habitsRes.data ?? [], versionsRes.data ?? []).filter(
      (h) => archivedSince(h, today) === null,
    );
    const dueHabits = activeHabits.filter((h) => dueToday(h, checks, today, profile.weekStart));
    if (dueHabits.length > 0) counts.nawyki = `${dueHabits.filter((h) => checks.get(h.id)?.has(today)).length}/${dueHabits.length}`;
    habits = activeHabits.map((h) => ({
      id: h.id,
      name: h.name,
      pinned: h.pinned === true,
      doneToday: checks.get(h.id)?.has(today) ?? false,
      scheduledToday: canCheck(h, today, today),
    }));
    const pinnedHabits = activeHabits.filter((h) => h.pinned);
    if (pinnedHabits.length > 0) {
      // PostgREST cuts a response at 1000 rows, shared by all pinned habits, so read in pages
      const history: { habit_id: string; date: IsoDate }[] = [];
      let historyFailed = false;
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("habit_checks")
          .select("habit_id, date")
          .eq("user_id", userId)
          .in("habit_id", pinnedHabits.map((h) => h.id))
          .gte("date", addDays(today, -366))
          .lte("date", today)
          .order("date", { ascending: true })
          .order("habit_id", { ascending: true })
          .range(from, from + 999);
        if (error) {
          historyFailed = true;
          break;
        }
        history.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      const streakChecks: Checks = new Map();
      for (const c of historyFailed ? [] : history) {
        const dates = streakChecks.get(c.habit_id) ?? new Set<IsoDate>();
        dates.add(c.date);
        streakChecks.set(c.habit_id, dates);
      }
      for (const h of pinnedHabits) {
        pinned.push({
          id: h.id,
          name: h.name,
          streak: currentStreak(h, streakChecks, today, profile.weekStart).value,
          doneToday: checks.get(h.id)?.has(today) ?? false,
          scheduledToday: canCheck(h, today, today),
        });
      }
    }
  }

  const activeSubscriptions = subscriptions ? subsTotals(subscriptions.subs).active : 0;
  if (activeSubscriptions > 0) counts.pieniadze = activeSubscriptions;
  const passwordCount = (passwordsRes.data ?? [])
    .flatMap((page) => page.page_blocks)
    .flatMap((block) => block.page_rows)
    .reduce((sum, row) => sum + row.count, 0);
  if (passwordCount > 0) counts.hasla = passwordCount;
  if (learnCount > 0) counts.nauka = learnCount;
  if (projectCount > 0) counts.projekty = projectCount;
  if (tripCount > 0) counts.podroze = tripCount;
  if (recipeCount > 0) counts.odzywianie = recipeCount;

  return { counts, pinned, habits, today, assistant };
}
