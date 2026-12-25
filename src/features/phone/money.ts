import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { saveCalendarSettings } from "@/features/calendar/settings-actions";
import { loadMoney, readTransactions } from "@/features/money/load-money";
import type { Tx } from "@/features/money/model";
import { loadSubscriptions, subscriptionFields } from "@/features/money/subscriptions";
import { updateField } from "@/features/pages/actions";
import { monthBounds } from "@/features/today/model";
import type { ActionResult } from "@/lib/action-result";
import { nameKey } from "@/features/travel/airports";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import type { PhoneMoney, PhoneMoneySearch } from "./contract";

export const MOST_FOUND = 300;

export async function loadPhoneMoney(supabase: SupabaseClient<Database>, userId: string, month: string | null): Promise<PhoneMoney> {
  const [data, profile] = await Promise.all([loadMoney(supabase, userId, month ?? undefined), supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle()]);
  if (profile.error) throw new Error(profile.error.message);
  // The same rows are already read into subscriptions
  return { ...data, subs: { ...data.subs, rows: [] }, timezone: safeTimezone(profile.data?.timezone) };
}

// The list under the month on the screen needs only these
export const loadMonthTransactions = (supabase: SupabaseClient<Database>, userId: string, month: string): Promise<Tx[]> => readTransactions(supabase, userId, monthBounds(month));

// By the description, the category and the trip, also without Polish letters, which the database cannot do
export async function searchPhoneMoney(supabase: SupabaseClient<Database>, userId: string, query: string): Promise<PhoneMoneySearch> {
  const wanted = nameKey(query);
  const [txs, categories, trips] = await Promise.all([
    readTransactions(supabase, userId),
    supabase.from("money_categories").select("id, name").eq("user_id", userId).is("deleted_at", null),
    supabase.from("trips").select("id, title").eq("user_id", userId).is("deleted_at", null),
  ]);
  if (categories.error || trips.error) throw new Error((categories.error ?? trips.error)?.message);
  const fits = (text: string) => nameKey(text).includes(wanted);
  const ids = new Set([...categories.data.filter(({ name }) => fits(name)), ...trips.data.filter(({ title }) => fits(title))].map(({ id }) => id));
  const found = txs.filter((tx) => fits(tx.description) || ids.has(tx.categoryId ?? "") || ids.has(tx.tripId ?? ""));
  return { txs: found.slice(0, MOST_FOUND), isCut: found.length > MOST_FOUND };
}

// A column hidden by its old menu hides renewals and their notifications whatever the setting says
export async function showRenewals(supabase: SupabaseClient<Database>, userId: string, on: boolean): Promise<ActionResult> {
  if (on) {
    // The day does not matter here, only the columns
    const page = await loadSubscriptions(supabase, userId, "2000-01-01", "Europe/Warsaw");
    const field = page && subscriptionFields(page.fields).renewalField;
    if (field?.config.show_in_calendar === false) {
      const result = await updateField(field.id, { config: { ...field.config, show_in_calendar: true } });
      if (!result.ok) return result;
    }
  }
  return saveCalendarSettings({ showRenewals: on });
}
