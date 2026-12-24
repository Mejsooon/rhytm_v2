import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { hasConsent } from "@/features/assistant/access";
import { loadEnabledAccess } from "@/features/assistant/load-chat";
import { loadCalendarSettings } from "@/features/calendar/settings";
import { loadModules } from "@/features/modules/load-modules";
import { loadTrash } from "@/features/pages/actions";
import { LIMIT_INFO, LIMIT_KINDS } from "@/features/plan/limits";
import { loadPlan, loadUsage } from "@/features/plan/load-plan";
import { loadCategorySettings, loadGeneralSettings, loadNotificationSettings } from "@/features/settings/load-settings";
import { trashItems } from "@/features/settings/trash-model";
import { timezoneOptions } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import type { PhoneSettings } from "./contract";

type Db = SupabaseClient<Database>;

async function fullLimits(supabase: Db, userId: string, hasHealth: boolean): Promise<string[]> {
  const usage = await loadUsage(supabase, userId);
  return LIMIT_KINDS.filter((kind) => usage[kind] >= LIMIT_INFO[kind].limit && (hasHealth || (kind !== "templates" && kind !== "recipes"))).map((kind) => LIMIT_INFO[kind].module);
}

async function countTrash(clock: "12" | "24"): Promise<number> {
  const trash = await loadTrash();
  if (!trash.ok) throw new Error(trash.message);
  return trashItems(trash, { symbol: "", clock }).length;
}

// Notes on the first screen: a failed one does not close the settings
const orNull = <Value>(name: string, value: Promise<Value>): Promise<Value | null> =>
  value.catch((error) => {
    console.error(`Phone settings: ${name}`, (error as Error)?.name);
    return null;
  });

export async function loadPhoneSettings(supabase: Db, userId: string, now = new Date()): Promise<PhoneSettings> {
  const [general, calendar, categories, notifications, modules, plan, access] = await Promise.all([
    loadGeneralSettings(supabase, userId),
    loadCalendarSettings(supabase, userId),
    loadCategorySettings(supabase, userId),
    loadNotificationSettings(supabase, userId),
    loadModules(supabase, userId),
    loadPlan(supabase, userId),
    orNull("assistant", loadEnabledAccess(supabase, userId)),
  ]);
  const [limits, trash] = await Promise.all([plan === "free" ? orNull("limits", fullLimits(supabase, userId, general.hasHealth)) : null, orNull("trash", countTrash(general.clock))]);
  return {
    ...general,
    timezones: timezoneOptions(now, general.profile.tz),
    calendar,
    categories,
    notifications: { settings: notifications.settings, habits: notifications.habits, devices: notifications.devicesLoadError ? null : notifications.devices },
    modules,
    plan: plan ?? null,
    fullLimits: limits ?? [],
    trash,
    assistant: access && { hasConsent: hasConsent(access) },
  };
}
