// Saves missing renewals as transactions with the current price and account. Called on entering Money and before every
// subscription change.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { Database } from "@/types/database";
import { loadSubscriptions, renewalsBetween, type SubscriptionsData } from "./subscriptions";

export async function syncRenewals(
  supabase: SupabaseClient<Database>,
  userId: string,
  today: IsoDate,
  // already loaded subscriptions (the Money screen reads them itself)
  preloaded?: SubscriptionsData,
): Promise<{ ok: boolean }> {
  const { error: ensureError } = await supabase.rpc("ensure_money", { p_month: `${today.slice(0, 7)}-01` });
  if (ensureError) return { ok: false };

  const [loaded, settings] = await Promise.all([
    // undefined = read error, null = no system page; the time zone concerns only createdOn, unused here
    preloaded ?? loadSubscriptions(supabase, userId, today, "UTC").catch(() => undefined),
    supabase.from("money_settings").select("default_account_id, renewals_from").eq("user_id", userId).maybeSingle(),
  ]);
  if (loaded === undefined || settings.error || !settings.data) return { ok: false };
  // The date stays: an older page from a template may yet be taken over as the module, together with its renewals
  if (loaded === null) return { ok: true };
  const { default_account_id: defaultAccountId, renewals_from: renewalsFrom } = settings.data;

  // The user can write any date there
  const oldest = addDays(today, -5 * 366);
  const renewals = renewalsBetween(loaded.subs, renewalsFrom > oldest ? renewalsFrom : oldest, today);
  if (renewals.length > 0) {
    const [accounts, fixedCategory] = await Promise.all([
      supabase.from("money_accounts").select("id").eq("user_id", userId).is("archived_at", null).is("deleted_at", null),
      supabase.from("money_categories").select("id").eq("user_id", userId).eq("system_key", "fixed").maybeSingle(),
    ]);
    if (accounts.error || fixedCategory.error || !fixedCategory.data || !defaultAccountId) return { ok: false };
    const categoryId = fixedCategory.data.id;
    const activeIds = new Set((accounts.data ?? []).map((a) => a.id));
    // The pair of subscription and date is unique, so saved renewals (deleted ones too) are skipped
    const { error } = await supabase.from("money_transactions").upsert(
      renewals.map(({ sub, date }) => ({
        user_id: userId,
        kind: "expense",
        date,
        // A row's name has no length limit, a transaction's description has 200 characters
        description: Array.from(sub.name).slice(0, 200).join(""),
        amount: (sub.price ?? 0) / 100,
        category_id: categoryId,
        account_id: sub.accountId !== null && activeIds.has(sub.accountId) ? sub.accountId : defaultAccountId,
        subscription_row_id: sub.rowId,
        renewal_date: date,
      })),
      { onConflict: "subscription_row_id,renewal_date", ignoreDuplicates: true },
    );
    if (error) return { ok: false };
  }

  // Only after a successful save; never back (for example after a time zone change)
  if (renewalsFrom < today) {
    const { error } = await supabase.from("money_settings").update({ renewals_from: today }).eq("user_id", userId);
    if (error) return { ok: false };
  }
  return { ok: true };
}
