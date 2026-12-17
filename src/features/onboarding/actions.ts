"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { todayIso } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { createHabit } from "@/features/habits/actions";
import { limitResult } from "@/features/plan/limits";
import { onboardingStepSchemas } from "@/features/profile/schemas";
import { ACTIVITY_COLORS, activityKinds } from "@/features/sport/activities";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Json } from "@/types/database";
import { CATEGORY_COLORS, categoriesForGoals, hhmm, modulesForGoals, type CategoryName, type GoalKey, type Sport, type Step } from "./model";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

// The step number comes from the client, so it is checked before anything is saved
const stepSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);

export type StepResult = { ok: true } | { ok: false; message: string };

type Supabase = Awaited<ReturnType<typeof createClient>>;

// Icons of the suggested habits (others get the default one)
const ICONS = { Czytanie: "book", Woda: "water", "Bez telefonu": "phone", Rozciąganie: "act", Spacer: "leaf", Plan: "pen", Zapisać: "pen" } as const;

// Adds missing categories (by name) and returns ids by name; null = error. The blocks of step 2 need categories before
// the wizard ends.
async function ensureCategories(supabase: Supabase, userId: string, goals: GoalKey[], used: CategoryName[] = []) {
  const { data: existing, error } = await supabase.from("categories").select("id, name, position").eq("user_id", userId);
  if (error) return null;
  const missing = [...new Set([...categoriesForGoals(goals), ...used])].filter((n) => !existing.some((c) => c.name === n));
  const nextPosition = Math.max(-1, ...existing.map((c) => c.position)) + 1;
  if (missing.length === 0) return new Map(existing.map((c) => [c.name, c.id]));
  const created = await supabase
    .from("categories")
    .insert(missing.map((name, i) => ({ name, color: CATEGORY_COLORS[name], is_system: false, user_id: userId, position: nextPosition + i })))
    .select("id, name");
  if (created.error) return null;
  return new Map([...existing, ...created.data].map((c) => [c.name, c.id]));
}

// Sports from step 1: what "Twój sport" tracks (profiles.tracked_sports) and the missing activity kinds. null = error.
// Without the "train" goal or a chosen sport the default running and gym stay.
async function saveSports(supabase: Supabase, userId: string, sports: Sport[]) {
  if (sports.length === 0) return { tracked_sports: {} as Json, km_goal_on: true, workouts_goal_on: true };
  const others = sports.filter((s) => s !== "Bieganie" && s !== "Siłownia");
  if (others.length > 0) {
    const { data: existing, error } = await supabase.from("activity_kinds").select("name").eq("user_id", userId);
    if (error) return null;
    const known = activityKinds([]);
    const newKinds = others
      .filter((s) => !existing.some((k) => k.name.toLowerCase() === s.toLowerCase()))
      .map((s, i) => {
        const match = known.find((k) => k.name === s);
        return { user_id: userId, name: s, color: match?.color ?? ACTIVITY_COLORS[i % ACTIVITY_COLORS.length], has_distance: match?.hasDistance ?? false };
      });
    if (newKinds.length > 0) {
      const { error: insertError } = await supabase.from("activity_kinds").insert(newKinds);
      // 23505: the same kind added in parallel (such as a second click), so the goal is met
      if (insertError && insertError.code !== "23505") return null;
    }
  }
  const running = sports.includes("Bieganie");
  const gym = sports.includes("Siłownia");
  return {
    tracked_sports: {
      run: { on: running, goal: null },
      gym: { on: gym, goal: null },
      ...Object.fromEntries(others.map((s) => [s.toLowerCase(), { on: true, goal: null }])),
    } as Json,
    // The database requires at least one training goal
    ...(running || gym ? { km_goal_on: running, workouts_goal_on: gym } : {}),
  };
}

// Saves one step of the wizard and raises onboarding_step (never lowers it). Step 3 ends onboarding and leads to /dzis.
export async function saveOnboardingStep(requestedStep: Step, payload: unknown): Promise<StepResult> {
  const parsedStep = stepSchema.safeParse(requestedStep);
  if (!parsedStep.success) return { ok: false, message: SAVE_ERROR };
  const step = parsedStep.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = onboardingStepSchemas[step].safeParse(payload);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Sprawdź dane i spróbuj ponownie." };
  const failure = { ok: false as const, message: SAVE_ERROR };

  // A tab opened before onboarding ended must not overwrite anything, let alone replace blocks
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("onboarded_at, goals, timezone, pending_pages, first_steps")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profileError || !profile) return failure;
  if (profile.onboarded_at) redirect("/dzis");
  const goals = (profile.goals ?? []) as GoalKey[];

  if (step === 1) {
    const d = parsed.data as z.infer<(typeof onboardingStepSchemas)[1]>;
    const sportFields = await saveSports(supabase, user.id, d.goals.includes("train") ? d.sports : []);
    if (!sportFields) return failure;
    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: d.display_name,
        goals: d.goals,
        modules: modulesForGoals(d.goals),
        timezone: d.timezone,
        week_start: d.week_start,
        clock: d.clock,
        ...sportFields,
      })
      .eq("user_id", user.id);
    if (error) return limitResult(error) ? { ok: false, message: "W planie Free wybierasz 3 moduły. Odznacz jeden z celów." } : failure;
  } else if (step === 2) {
    const d = parsed.data as z.infer<(typeof onboardingStepSchemas)[2]>;
    const timeZone = safeTimezone(profile.timezone);
    const today = todayIso(timeZone);
    // Yesterday too: "Dalej" clicked just after midnight saves the day that was on the screen
    const yesterday = addDays(today, -1);
    if (d.date < yesterday || d.date > addDays(today, 1)) return failure;
    // Also the categories of blocks whose goal was unchecked after the day was planned
    const categories = await ensureCategories(supabase, user.id, goals, d.blocks.map((b) => b.category));
    if (!categories) return failure;
    // Saving the step again replaces its blocks: first the new ones go in, then the old ones are removed, so that an
    // error halfway loses nothing. Before onboarding ends the account has no other blocks; ones older than yesterday (a
    // return after a few days) stay.
    const { data: previous, error: readError } = await supabase
      .from("blocks")
      .select("id")
      .eq("user_id", user.id)
      .gte("start_local", `${yesterday}T00:00:00`);
    if (readError) return failure;
    if (d.blocks.length > 0) {
      const { error } = await supabase.from("blocks").insert(
        d.blocks.map((b) => ({
          user_id: user.id,
          title: b.title,
          category_id: categories.get(b.category) ?? null,
          start_local: `${d.date}T${hhmm(b.start)}:00`,
          duration_min: b.end - b.start,
          timezone: timeZone,
          recurrence: null,
          note: "",
          remind: true,
        })),
      );
      if (error) return failure;
    }
    if (previous.length > 0) {
      const { error } = await supabase.from("blocks").delete().eq("user_id", user.id).in("id", previous.map((b) => b.id));
      if (error) return failure;
    }
  } else {
    const { habit } = parsed.data as z.infer<(typeof onboardingStepSchemas)[3]>;
    if (habit) {
      // A retry after an error later in this step does not create the same habit again
      const { data: existing, error } = await supabase.from("habits").select("id").eq("user_id", user.id).eq("name", habit.name).limit(1);
      if (error) return failure;
      if (existing.length === 0) {
        const result = await createHabit(
          {
            name: habit.name,
            schedule:
              habit.frequency === "daily"
                ? { type: "daily", weekdays: [], timesPerWeek: null }
                : habit.frequency === "workdays"
                  ? { type: "weekdays", weekdays: [1, 2, 3, 4, 5], timesPerWeek: null }
                  : { type: "times_per_week", weekdays: [], timesPerWeek: 3 },
            remindAt: hhmm(habit.time),
            showOnToday: true,
            icon: Object.entries(ICONS).find(([p]) => habit.name.startsWith(p))?.[1],
          },
          { fitToday: true },
        );
        if (!result.ok) return { ok: false, message: result.message };
      }
      // The habit has a time, so its reminders are on (under the bell; push only after the browser's consent)
      const { error: remindersError } = await supabase
        .from("notification_settings")
        .upsert({ user_id: user.id, habits_enabled: true }, { onConflict: "user_id" });
      if (remindersError) return failure;
    }
    const { count, error } = await supabase.from("blocks").select("id", { count: "exact", head: true }).eq("user_id", user.id);
    if (error) return failure;
    if (!(await ensureCategories(supabase, user.id, goals))) return failure;
    // "Pierwsze kroki" on /dzis leave out what is already there, and the workout when nobody chose training
    const skip = [...((count ?? 0) > 0 ? ["blok"] : []), ...(habit ? ["nawyk"] : []), ...(goals.includes("train") ? [] : ["trening"])];
    // Subscriptions are always there (data of the money module); they show only once the account has the module
    const pages = profile.pending_pages ?? [];
    const { error: profileSaveError } = await supabase
      .from("profiles")
      .update({
        first_steps: { ...(profile.first_steps as Record<string, Json>), pomin: skip },
        pending_pages: pages.includes("Subscriptions") ? pages : [...pages, "Subscriptions"],
      })
      .eq("user_id", user.id);
    if (profileSaveError) return failure;
    const { error: finishError } = await supabase.rpc("complete_onboarding", { p_categories: [] });
    if (finishError) return failure;
    redirect("/dzis");
  }

  // Progress: onboarding_step = step + 1, only when the current one is lower (never back)
  const { error: progressError } = await supabase
    .from("profiles")
    .update({ onboarding_step: step + 1 })
    .eq("user_id", user.id)
    .lt("onboarding_step", step + 1);
  return progressError ? failure : { ok: true };
}
