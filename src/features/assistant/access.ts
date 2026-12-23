import type { SupabaseClient } from "@supabase/supabase-js";

import type { IsoDate } from "@/components/controls/calendar-math";
import { MODULE_KEYS, type AccountModule } from "@/features/modules/model";
import { isPlan, type Plan } from "@/features/plan/limits";
import type { Database } from "@/types/database";
import type { AddressForm } from "./instructions";
import { allowedSources, changeableModules, offeredModules, type ChangeModule, type SourceKey } from "./sources";

// Grows with every change of what the consent text promises; an older consent has to be given again
export const CONSENT_VERSION = 7;

export type Access = {
  enabled: boolean;
  // There is a row of assistant_settings, also without a consent
  hasSettings: boolean;
  plan: Plan;
  consentedAt: string | null;
  consentVersion: number | null;
  readModules: string[];
  accountModules: AccountModule[];
  // Empty without a current consent
  sources: SourceKey[];
  // What it may change, only among the modules it may read. Empty without a current consent
  changeModules: ChangeModule[];
  // It may search the web. false without a current consent
  webSearch: boolean;
  addressForm: AddressForm;
  // The three switches of Settings. All false without a current consent
  returnsOn: boolean;
  habitReviewOn: boolean;
  memoryOn: boolean;
  // The day the last card of the daily screen was prepared
  lastCardOn: IsoDate | null;
};

export const hasConsent = ({ consentedAt, consentVersion }: Pick<Access, "consentedAt" | "consentVersion">) =>
  consentedAt !== null && (consentVersion ?? 0) >= CONSENT_VERSION;

// Given to an older text, so it has to be given again
export const isOutdated = (access: Pick<Access, "consentedAt" | "consentVersion">) => access.consentedAt !== null && !hasConsent(access);

// Throws on a read error: loadModules returns every module then, and here that would open data without a consent
export async function loadAccess(supabase: SupabaseClient<Database>, userId: string): Promise<Access> {
  const [profile, settings] = await Promise.all([
    supabase.from("profiles").select("assistant_enabled, plan, modules, address_form, health_consent").eq("user_id", userId).maybeSingle(),
    supabase.from("assistant_settings").select("consented_at, consent_version, read_modules, change_modules, web_search, returns_on, habit_review_on, memory_on, last_card_on").eq("user_id", userId).maybeSingle(),
  ]);
  const error = profile.error ?? settings.error;
  if (error) throw new Error(`Assistant access: ${error.code}`);
  if (!profile.data || !isPlan(profile.data.plan)) throw new Error("Assistant access: no profile or an unknown plan");

  const { assistant_enabled, plan, modules, address_form: form, health_consent } = profile.data;
  const consent = { consentedAt: settings.data?.consented_at ?? null, consentVersion: settings.data?.consent_version ?? null };
  const readModules = settings.data?.read_modules ?? [];
  const accountModules = MODULE_KEYS.filter((key) => modules.includes(key) && !(key === "odzywianie" && health_consent === false));
  const isCurrent = hasConsent(consent);
  // Without the consent to health data Sport and food are out, and habits lose sleep
  const readable = isCurrent ? offeredModules(accountModules).filter((key) => readModules.includes(key) && !(key === "sport" && health_consent === false)) : [];
  return {
    enabled: assistant_enabled === true,
    hasSettings: settings.data !== null,
    plan,
    ...consent,
    readModules,
    accountModules,
    sources: allowedSources(readable, accountModules).filter((key) => key !== "sleep" || health_consent !== false),
    changeModules: changeableModules(readable).filter((key) => settings.data?.change_modules.includes(key)),
    webSearch: isCurrent && settings.data?.web_search === true,
    addressForm: form === "m" || form === "f" ? form : "neutral",
    returnsOn: isCurrent && settings.data?.returns_on === true,
    habitReviewOn: isCurrent && settings.data?.habit_review_on === true,
    // Memory holds a person's own words, health included, and cannot be split, so it rests without that consent
    memoryOn: isCurrent && settings.data?.memory_on === true && health_consent !== false,
    lastCardOn: settings.data?.last_card_on ?? null,
  };
}
