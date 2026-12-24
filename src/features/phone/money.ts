import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { loadMoney, readTransactions } from "@/features/money/load-money";
import type { MoneyData } from "@/features/money/model";
import { nameKey } from "@/features/travel/airports";
import type { Database } from "@/types/database";
import type { PhoneMoneySearch } from "./contract";

export const MOST_FOUND = 300;

export async function loadPhoneMoney(supabase: SupabaseClient<Database>, userId: string, month: string | null): Promise<MoneyData> {
  const data = await loadMoney(supabase, userId, month ?? undefined);
  // The same rows are already read into subscriptions
  return { ...data, subs: { ...data.subs, rows: [] } };
}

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
