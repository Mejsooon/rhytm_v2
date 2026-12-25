"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { formatDatePl, todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { normalizeValue, type CellValue } from "@/features/pages/fields";
import { purgePageRows } from "@/features/pages/actions";
import { SAVE_ERROR } from "@/features/pages/messages";
import { limitResult } from "@/features/plan/limits";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database, Json } from "@/types/database";
import { syncRenewals } from "./renewals-sync";
import { importUndoSchema, subInputSchema, subUndoSchema } from "./schemas";
import { loadSubscriptions, subscriptionFields, type Subscription, type SubscriptionsData } from "./subscriptions";

const NO_SUBSCRIPTION = "Nie znaleziono subskrypcji.";

export type SubInput = {
  name: string;
  price: number;
  cycle: "month" | "year";
  next: IsoDate;
  kindId: string | null;
  remind: boolean;
  // null = the default account
  accountId: string | null;
};
// The state before the change; at = the moment of the change (ISO, the database's clock)
export type SubUndo = { rowId: string; at: string; values: Record<string, unknown>; remind: boolean; accountId: string | null };

async function authenticate() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

// null = a read error or no module
async function loadData(supabase: SupabaseClient<Database>, userId: string): Promise<{ today: IsoDate; data: SubscriptionsData } | null> {
  const { data: profile, error } = await supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
  if (error) return null;
  const timeZone = safeTimezone(profile?.timezone);
  const today = todayIso(timeZone);
  const data = await loadSubscriptions(supabase, userId, today, timeZone).catch(() => null);
  return data && { today, data };
}

// The start of every change: overdue renewals are saved with the state before it. null = it failed, so no change.
async function loadAndSyncRenewals(supabase: SupabaseClient<Database>, userId: string) {
  const loaded = await loadData(supabase, userId);
  if (!loaded) return null;
  const synced = await syncRenewals(supabase, userId, loaded.today, loaded.data).catch(() => ({ ok: false }));
  return synced.ok ? loaded : null;
}

function refresh() {
  revalidatePath("/pieniadze");
  revalidatePath("/pieniadze/subskrypcje");
  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  // the counter in the sidebar
  revalidatePath("/", "layout");
}

// The chosen account must be active; an archived one may stay only when the subscription already has it
async function checkAccount(supabase: SupabaseClient<Database>, userId: string, accountId: string | null, currentAccountId: string | null): Promise<string | null> {
  if (accountId === null) return null;
  const { data, error } = await supabase
    .from("money_accounts")
    .select("archived_at")
    .eq("id", accountId)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return SAVE_ERROR;
  return data && (data.archived_at === null || accountId === currentAccountId) ? null : "Wybierz aktywne konto.";
}

const dateError = (today: IsoDate) => `Data od jutra, np. ${formatDatePl(addDays(today, 1))}.`;

async function saveChange(
  supabase: SupabaseClient<Database>,
  userId: string,
  data: SubscriptionsData,
  sub: Subscription,
  values: Record<string, CellValue>,
  remind: boolean,
  accountId: string | null,
): Promise<ActionResult & { undo?: SubUndo }> {
  const { error } = await supabase.rpc("save_money_subscription", {
    p_row: sub.rowId,
    p_block: null,
    p_values: values as Json,
    p_remind: remind,
    p_account: accountId,
  });
  if (error) return { ok: false, message: error.message === "row_not_found" ? NO_SUBSCRIPTION : SAVE_ERROR };
  refresh();

  // The moment of the change from the database's clock, because renewals' created_at is compared with it; without it
  // there is no undo
  const { data: row } = await supabase.from("page_rows").select("updated_at").eq("id", sub.rowId).eq("user_id", userId).maybeSingle();
  if (!row?.updated_at) return { ok: true };
  const before = data.rows.find((r) => r.id === sub.rowId)?.values ?? {};
  return {
    ok: true,
    undo: {
      rowId: sub.rowId,
      at: row.updated_at,
      values: Object.fromEntries(Object.keys(values).map((id) => [id, before[id] ?? null])),
      remind: sub.remind,
      accountId: sub.accountId,
    },
  };
}

export async function addSubscription(input: SubInput): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const parsed = subInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  const s = parsed.data;
  const loaded = await loadAndSyncRenewals(supabase, userId);
  if (!loaded) return { ok: false, message: SAVE_ERROR };
  if (s.next <= loaded.today) return { ok: false, message: dateError(loaded.today) };
  const { titleField, amountField, renewalField, categoryField, activeField } = subscriptionFields(loaded.data.fields);
  const kind = categoryField ? normalizeValue(categoryField, s.kindId) : null;
  // A kind outside the field's options (deleted in another tab) is an error, not a silently missing kind
  if (!titleField || !amountField || !renewalField || kind !== s.kindId) return { ok: false, message: SAVE_ERROR };
  const accountError = await checkAccount(supabase, userId, s.accountId, null);
  if (accountError) return { ok: false, message: accountError };

  const values: Record<string, CellValue> = {
    [titleField.id]: normalizeValue(titleField, s.name),
    [amountField.id]: normalizeValue(amountField, { amount: s.price / 100, cycle: s.cycle }),
    [renewalField.id]: normalizeValue(renewalField, s.next),
  };
  if (categoryField) values[categoryField.id] = kind;
  if (activeField) values[activeField.id] = true;
  const { data, error } = await supabase.rpc("save_money_subscription", {
    p_row: null,
    p_block: loaded.data.blockId,
    p_values: values as Json,
    p_remind: s.remind,
    p_account: s.accountId,
  });
  if (error || !data) return limitResult(error) ?? { ok: false, message: SAVE_ERROR };
  refresh();
  return { ok: true, id: data };
}

export async function updateSubscription(rowId: string, input: SubInput): Promise<ActionResult & { undo?: SubUndo }> {
  const { supabase, userId } = await authenticate();
  const parsed = subInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  const s = parsed.data;
  const loaded = await loadAndSyncRenewals(supabase, userId);
  if (!loaded) return { ok: false, message: SAVE_ERROR };
  const sub = loaded.data.subs.find((x) => x.rowId === rowId);
  if (!sub) return { ok: false, message: NO_SUBSCRIPTION };
  // The saved date stays as the anchor of renewals, so it must be in the future also when only the cycle changes
  const newAnchor = s.next !== sub.next || s.cycle !== sub.cycle;
  if (newAnchor && s.next <= loaded.today) return { ok: false, message: dateError(loaded.today) };
  const { titleField, amountField, renewalField, categoryField } = subscriptionFields(loaded.data.fields);
  const kind = categoryField ? normalizeValue(categoryField, s.kindId) : null;
  // A kind outside the field's options (deleted in another tab) is an error, not a silently missing kind
  if (!titleField || !amountField || !renewalField || kind !== s.kindId) return { ok: false, message: SAVE_ERROR };
  const accountError = await checkAccount(supabase, userId, s.accountId, sub.accountId);
  if (accountError) return { ok: false, message: accountError };

  const values: Record<string, CellValue> = {
    [titleField.id]: normalizeValue(titleField, s.name),
    [amountField.id]: normalizeValue(amountField, { amount: s.price / 100, cycle: s.cycle }),
  };
  if (categoryField) values[categoryField.id] = kind;
  // Without a date or cycle change the anchor stays, otherwise a payment on the 31st would move to the 28th for good
  if (newAnchor) values[renewalField.id] = normalizeValue(renewalField, s.next);
  return saveChange(supabase, userId, loaded.data, sub, values, s.remind, s.accountId);
}

export async function setSubscriptionActive(rowId: string, active: boolean): Promise<ActionResult & { undo?: SubUndo }> {
  const { supabase, userId } = await authenticate();
  if (typeof active !== "boolean") return { ok: false, message: SAVE_ERROR };
  const loaded = await loadAndSyncRenewals(supabase, userId);
  const activeField = loaded && subscriptionFields(loaded.data.fields).activeField;
  if (!loaded || !activeField) return { ok: false, message: SAVE_ERROR };
  const sub = loaded.data.subs.find((x) => x.rowId === rowId);
  if (!sub) return { ok: false, message: NO_SUBSCRIPTION };
  return saveChange(supabase, userId, loaded.data, sub, { [activeField.id]: active }, sub.remind, sub.accountId);
}

export async function setSubscriptionRemind(rowId: string, remind: boolean): Promise<ActionResult & { undo?: SubUndo }> {
  const { supabase, userId } = await authenticate();
  if (typeof remind !== "boolean") return { ok: false, message: SAVE_ERROR };
  const loaded = await loadAndSyncRenewals(supabase, userId);
  if (!loaded) return { ok: false, message: SAVE_ERROR };
  const sub = loaded.data.subs.find((x) => x.rowId === rowId);
  if (!sub) return { ok: false, message: NO_SUBSCRIPTION };
  return saveChange(supabase, userId, loaded.data, sub, {}, remind, sub.accountId);
}

// The fields, reminder and account return, and renewals saved after the change are gone, in one write
export async function undoSubscription(undo: SubUndo): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const parsed = subUndoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const u = parsed.data;
  const loaded = await loadData(supabase, userId);
  if (!loaded) return { ok: false, message: SAVE_ERROR };
  if (!loaded.data.rows.some((r) => r.id === u.rowId)) return { ok: false, message: NO_SUBSCRIPTION };

  const fields = loaded.data.fields.filter((f) => f.id in u.values);
  const { error } = await supabase.rpc("undo_money_subscription", {
    p_row: u.rowId,
    p_values: Object.fromEntries(fields.map((f) => [f.id, normalizeValue(f, u.values[f.id])])) as Json,
    p_remind: u.remind,
    p_account: u.accountId,
    p_at: u.at,
  });
  if (error) return { ok: false, message: error.message === "row_not_found" ? NO_SUBSCRIPTION : SAVE_ERROR };
  refresh();
  return { ok: true };
}

// Deletes for good a row added a moment ago, together with a renewal if one got saved (undo after midnight)
export async function undoAddSubscription(rowId: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const loaded = await loadData(supabase, userId);
  if (!loaded) return { ok: false, message: SAVE_ERROR };
  // Only a row of the module's table, never of another page
  if (!loaded.data.rows.some((r) => r.id === rowId)) return { ok: false, message: NO_SUBSCRIPTION };
  const { error: renewalsError } = await supabase.from("money_transactions").delete().eq("user_id", userId).eq("subscription_row_id", rowId);
  if (renewalsError) return { ok: false, message: SAVE_ERROR };
  const { error } = await supabase.from("page_rows").delete().eq("id", rowId).eq("block_id", loaded.data.blockId).eq("user_id", userId);
  if (error) return { ok: false, message: SAVE_ERROR };
  refresh();
  return { ok: true };
}

// Undo of a CSV import: its rows for good, with the renewals saved since, and the kinds it added.
// options: ids of the new options by field
export async function undoImportSubscriptions(rowIds: string[], options: Record<string, string[]>): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const parsed = importUndoSchema.safeParse({ rowIds, options });
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const loaded = await loadData(supabase, userId);
  if (!loaded) return { ok: false, message: SAVE_ERROR };
  // In parts, because the ids go in the address of the request
  for (let offset = 0; offset < parsed.data.rowIds.length; offset += 100) {
    const { error } = await supabase
      .from("money_transactions")
      .delete()
      .eq("user_id", userId)
      .in("subscription_row_id", parsed.data.rowIds.slice(offset, offset + 100));
    if (error) return { ok: false, message: SAVE_ERROR };
  }
  const purged = await purgePageRows(loaded.data.blockId, parsed.data.rowIds, [], parsed.data.options);
  if (!purged.ok) return { ok: false, message: purged.message };
  refresh();
  return { ok: true };
}

// To the trash; undo = restoreRow
export async function deleteSubscription(rowId: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const loaded = await loadAndSyncRenewals(supabase, userId);
  if (!loaded) return { ok: false, message: SAVE_ERROR };
  if (!loaded.data.subs.some((x) => x.rowId === rowId)) return { ok: false, message: NO_SUBSCRIPTION };
  const { error } = await supabase
    .from("page_rows")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", rowId)
    .eq("user_id", userId);
  if (error) return { ok: false, message: SAVE_ERROR };
  refresh();
  return { ok: true };
}

// It is a profile setting and no subscription changes, so renewals are not saved
export async function setTodayRenewals(on: boolean): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (typeof on !== "boolean") return { ok: false, message: SAVE_ERROR };
  const { error } = await supabase.from("profiles").update({ today_show_renewals: on }).eq("user_id", userId);
  if (error) return { ok: false, message: SAVE_ERROR };
  refresh();
  return { ok: true };
}
