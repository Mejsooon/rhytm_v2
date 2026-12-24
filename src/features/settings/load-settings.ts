import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso } from "@/components/controls/calendar-math";
import { DEFAULT_KCAL, type GoalKind } from "@/features/food/goals";
import { mapHabits } from "@/features/habits/load-habits";
import { archivedSince, scheduleOn } from "@/features/habits/model";
import { describeSchedule } from "@/features/habits/text";
import { FLAG_KEYS } from "@/features/notifications/kinds";
import { getAvatarUrl } from "@/features/profile/avatar-url";
import { activityKinds } from "@/features/sport/activities";
import { trackedWithDefaults } from "@/features/today/model";
import { safeTimezone } from "@/lib/time/timezones";
import { describeUserAgent } from "@/lib/user-agent";
import type { Database } from "@/types/database";

type Db = SupabaseClient<Database>;
const CURRENCIES = ["PLN", "EUR", "USD", "GBP"] as const;
const decimalText = (value: number | null | undefined) => (value != null ? String(value).replace(".", ",") : "");

// Profile, goals, sport and appearance. Read by the settings of the web and of the phone.
export async function loadGeneralSettings(supabase: Db, userId: string) {
  const [{ data: profile, error: profileError }, { data: kinds, error: kindsError }, { data: foodGoal, error: goalError }] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "display_name, avatar_path, timezone, weight_kg, height_cm, sleep_goal_min, workouts_goal_on, km_goal_on, weekly_workouts_goal, weekly_km_goal, currency, week_start, sleep_bedtime, tracked_sports, clock, learn_goal_hours, health_consent",
      )
      .eq("user_id", userId)
      .maybeSingle(),
    // The user's own activity kinds; the sport card adds them to the built-in ones
    supabase.from("activity_kinds").select("name, color, has_distance").eq("user_id", userId).order("name"),
    // The current food goal is the last saved one. An error here or above goes to the error boundary: defaults shown instead
    // of the user's own values could be saved over them.
    supabase.from("food_goals").select("base_kcal, goal, own, protein_g, fat_g").eq("user_id", userId).order("valid_from", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const failed = profileError ?? kindsError ?? goalError;
  if (failed) throw new Error(failed.message);
  return {
    hasHealth: profile?.health_consent !== false,
    clock: profile?.clock === "12" ? ("12" as const) : ("24" as const),
    currency: CURRENCIES.find((currency) => currency === profile?.currency) ?? "PLN",
    avatarUrl: await getAvatarUrl(supabase, profile?.avatar_path),
    weightKg: profile?.weight_kg ?? null,
    profile: { name: profile?.display_name ?? "", tz: safeTimezone(profile?.timezone), kg: decimalText(profile?.weight_kg), cm: decimalText(profile?.height_cm) },
    goals: {
      sleep: profile?.sleep_goal_min ?? 480,
      bed: (profile?.sleep_bedtime ?? "23:00").slice(0, 5),
      workoutsOn: profile?.workouts_goal_on ?? true,
      // No workout count (accounts older than the workout goal) = 3
      workouts: profile?.weekly_workouts_goal ?? 3,
      week: profile?.week_start === "sun" ? ("sun" as const) : ("mon" as const),
      learn: profile?.learn_goal_hours ?? 5,
    },
    food: {
      kcal: foodGoal?.base_kcal ?? DEFAULT_KCAL,
      goal: (foodGoal?.goal as GoalKind | undefined) ?? "keep",
      ownMacro: foodGoal?.own ?? false,
      // Without saved numbers "Własne" starts from the ones in the mockup
      protein: foodGoal?.protein_g ?? 130,
      fat: foodGoal?.fat_g ?? 70,
    },
    sports: trackedWithDefaults(profile?.tracked_sports),
    run: { kmOn: profile?.km_goal_on ?? true, km: profile?.weekly_km_goal ?? 25 },
    sportKinds: activityKinds(kinds ?? []).map(({ name, color }) => ({ name, color })),
  };
}

export async function loadCategorySettings(supabase: Db, userId: string) {
  const { data, error } = await supabase.from("categories").select("id, name, color, position, is_system, hidden, blocks(count)").eq("user_id", userId).order("position", { ascending: true });
  if (error) throw new Error(error.message);
  // The database counts the blocks, so PostgREST's 1000-row limit does not lower the number
  return data.map(({ blocks, ...category }) => ({ ...category, count: blocks[0]?.count ?? 0 }));
}

export async function loadNotificationSettings(supabase: Db, userId: string) {
  const [profileRes, settingsRes, devicesRes, habitsRes, schedulesRes] = await Promise.all([
    supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle(),
    supabase.from("notification_settings").select("*").eq("user_id", userId).maybeSingle(),
    // Without device keys (p256dh, auth); the endpoint only recognizes this browser ("TO")
    supabase.from("push_subscriptions").select("id, endpoint, label, enabled, created_at, last_seen_at").eq("user_id", userId).order("created_at", { ascending: true }),
    // Habits in the order of the habits module
    supabase.from("habits").select("*").eq("user_id", userId).order("created_at", { ascending: true }).order("id", { ascending: true }),
    supabase.from("habit_schedules").select("*").eq("user_id", userId).order("valid_from", { ascending: true }),
  ]);
  // A habit read error goes to the route's error boundary instead of showing an empty list
  const failed = settingsRes.error ?? habitsRes.error ?? schedulesRes.error;
  if (failed) throw new Error(failed.message);

  const timeZone = safeTimezone(profileRes.data?.timezone);
  const today = todayIso(timeZone);
  // No settings row = column defaults (habits off, block 5 min, renewals on, quiet hours 23:00–07:00)
  const settings = settingsRes.data;
  // Archived habits send no reminders, so they are not on the list of hours
  const habits = mapHabits(habitsRes.data ?? [], schedulesRes.data ?? [])
    .filter((h) => archivedSince(h, today) === null)
    .map((h) => {
      // The schedule valid today; when all are in the future, the first one
      const schedule = scheduleOn(h, today) ?? h.schedules[0];
      return { id: h.id, name: h.name, icon: h.icon, color: h.color, schedule: schedule ? describeSchedule(schedule) : "", remindAt: h.remindAt };
    });
  return {
    timeZone,
    settings: {
      habits: settings?.habits_enabled ?? false,
      block: settings ? settings.before_block_min !== null : true,
      renewals: settings?.renewals_enabled ?? true,
      quiet: settings?.quiet_enabled ?? false,
      // Time columns come back as 'HH:MM:SS'
      quietFrom: settings?.quiet_from?.slice(0, 5) ?? "23:00",
      quietTo: settings?.quiet_to?.slice(0, 5) ?? "07:00",
      // No row = column defaults
      ...(Object.fromEntries(FLAG_KEYS.map((k) => [k, settings ? settings[`${k}_enabled`] : !["summary", "week", "renewed", "bedtime"].includes(k)])) as Record<(typeof FLAG_KEYS)[number], boolean>),
    },
    // An old database without the push_subscriptions table → a message in the devices card, the rest works
    devicesLoadError: !!devicesRes.error,
    devices: (devicesRes.data ?? []).map((d) => ({
      id: d.id,
      endpoint: d.endpoint,
      label: d.label,
      // The label "{Przeglądarka} · {System}" comes from describeUserAgent: phones and tablets are recognized by the
      // system name
      mobile: /· (iPhone|iPad|Android)$/.test(d.label),
      enabled: d.enabled,
      lastSeenAt: d.last_seen_at,
      createdAt: d.created_at,
    })),
    habits,
  };
}

export async function loadAccountSettings(supabase: Db, userId: string) {
  const [{ data: auth }, { data: profile }, { data: passwordSet, error: passwordError }, { data: sessions, error: sessionsError }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("profiles").select("timezone, health_consent, health_consent_at, health_hold").eq("user_id", userId).maybeSingle(),
    supabase.rpc("my_has_password"),
    supabase.rpc("list_my_sessions"),
  ]);
  const user = auth.user;
  const hasIdentity = (provider: string) => (user?.identities ?? []).some((identity) => identity.provider === provider);
  return {
    email: user?.email ?? "",
    newEmail: user?.new_email ?? null,
    passwordChangedAt: typeof user?.user_metadata?.password_changed_at === "string" ? user.user_metadata.password_changed_at : null,
    // Does the account have a password: from the database (a Google account can set one with a link, without an "email"
    // identity); an old database without the function → the "email" identity
    hasPassword: passwordError ? hasIdentity("email") : passwordSet === true,
    hasGoogle: hasIdentity("google"),
    timeZone: safeTimezone(profile?.timezone),
    // An old database without the function or an error → only the current session, from the header
    sessionsLoadError: !!sessionsError,
    sessions: (sessionsError ? [] : (sessions ?? [])).map((s) => {
      const device = describeUserAgent(s.user_agent);
      return { id: s.id, label: device.label, mobile: device.mobile, lastActiveAt: s.last_active_at, current: s.is_current };
    }),
    // A read error hides the card instead of showing a wrong state
    health: profile && { consent: profile.health_consent !== false, decidedAt: profile.health_consent_at, isWaiting: profile.health_hold !== null },
  };
}
