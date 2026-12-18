"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database, Json } from "@/types/database";
import { toCents, type Account } from "./model";
import {
  accountInputSchema,
  accountUndoSchema,
  categoryInputSchema,
  categoryUndoSchema,
  idSchema,
  limitSchema,
  limitUndoSchema,
  rowIdsSchema,
  txInputSchema,
  INVALID_DATE,
  INVALID_AMOUNT,
} from "./schemas";

const NO_TRANSACTION = "Nie znaleziono transakcji.";
const REFUND_TOO_BIG = "Zwroty tej rezerwacji byłyby większe niż jej wpłaty. Najpierw usuń albo zmniejsz zwrot.";
const NO_ACCOUNT = "Nie znaleziono konta.";
const ACCOUNT_TAKEN = "Masz już konto o tej nazwie.";
const CATEGORY_TAKEN = "Taka kategoria już jest.";
const NO_TRAVEL_LIMIT = "Podróże mają budżet wyjazdu zamiast limitu miesiąca.";
const LAST_ACCOUNT = "To ostatnie konto, musi zostać.";

export type TxInput = {
  kind: "expense" | "income" | "transfer";
  // negative only when editing a trip refund
  amount: number;
  date: IsoDate;
  description: string;
  categoryId: string | null;
  incomeOther: boolean;
  accountId: string;
  toAccountId: string | null;
  // counts only with the "Podróże" category
  tripId: string | null;
};

// The limit entry from before the change; entry null = there was none that month, amount null = no limit
export type LimitUndo = { month: string; entry: { amount: number | null } | null };

async function authenticate() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

// null on a read error: the action then returns an error instead of counting in the server's time zone
async function todayFor(supabase: SupabaseClient<Database>, userId: string): Promise<IsoDate | null> {
  const { data, error } = await supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
  return error ? null : todayIso(safeTimezone(data?.timezone));
}

function refresh() {
  revalidatePath("/ustawienia/kosz");
  revalidatePath("/pieniadze");
  revalidatePath("/pieniadze/subskrypcje");
  // Trip payments are transactions
  revalidatePath("/podroze", "layout");
  revalidatePath("/dzis");
}


// currentTripId: the trip the entry already has; it may stay even when it is in the trash
async function checkTransaction(supabase: SupabaseClient<Database>, userId: string, input: TxInput, isNew: boolean, currentTripId: string | null) {
  const parsed = txInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const t = parsed.data;
  const accountIds = t.toAccountId === null ? [t.accountId] : [t.accountId, t.toAccountId];
  const [today, accounts, category, trip] = await Promise.all([
    todayFor(supabase, userId),
    supabase.from("money_accounts").select("id, archived_at").eq("user_id", userId).in("id", accountIds).is("deleted_at", null),
    t.categoryId === null
      ? null
      : supabase.from("money_categories").select("id, system_key").eq("user_id", userId).eq("id", t.categoryId).is("deleted_at", null).maybeSingle(),
    t.tripId === null || t.tripId === currentTripId
      ? null
      : supabase.from("trips").select("in_money").eq("user_id", userId).eq("id", t.tripId).is("deleted_at", null).maybeSingle(),
  ]);
  if (today === null || accounts.error || category?.error || trip?.error) return { ok: false as const, message: BLAD_ZAPISU };
  if (t.date > today) return { ok: false as const, message: INVALID_DATE };
  // An edit also accepts an archived account: the entry may stay on it, and undo may return to it
  if (accounts.data.length < accountIds.length || (isNew && accounts.data.some((a) => a.archived_at !== null))) {
    return { ok: false as const, message: "Wybierz aktywne konto." };
  }
  if (category && !category.data) return { ok: false as const, message: "Wybierz kategorię." };
  const isTravel = category?.data?.system_key === "trip";
  if (isTravel && trip && !trip.data) return { ok: false as const, message: "Nie znaleziono wyjazdu." };
  // Money does not show payments of such a trip, so the entry would vanish right after saving
  if (isTravel && trip?.data?.in_money === false) return { ok: false as const, message: "Ten wyjazd jest poza Pieniędzmi." };
  return {
    ok: true as const,
    columns: {
      kind: t.kind,
      date: t.date,
      description: t.description,
      amount: t.amount / 100,
      category_id: t.categoryId,
      income_other: t.incomeOther,
      account_id: t.accountId,
      to_account_id: t.toAccountId,
      trip_id: isTravel ? t.tripId : null,
    },
  };
}

async function loadTransaction(
  supabase: SupabaseClient<Database>,
  userId: string,
  id: string,
): Promise<{ ok: true; tx: TxInput; bookingId: string | null } | { ok: false; message: string }> {
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_TRANSACTION };
  const { data, error } = await supabase
    .from("money_transactions")
    .select("kind, date, description, amount, category_id, income_other, account_id, to_account_id, trip_id, booking_id, trip_bookings(deleted_at)")
    .eq("id", id)
    .eq("user_id", userId)
    .eq("outside", false)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: NO_TRANSACTION };
  if (data.kind === "correction") return { ok: false, message: "Korekty salda nie można zmienić." };
  return {
    ok: true,
    // A payment left after a deleted booking is a regular trip expense
    bookingId: data.trip_bookings?.deleted_at === null ? data.booking_id : null,
    tx: {
      kind: data.kind as TxInput["kind"],
      amount: toCents(data.amount),
      date: data.date,
      description: data.description,
      categoryId: data.category_id,
      incomeOther: data.income_other,
      accountId: data.account_id,
      toAccountId: data.to_account_id,
      tripId: data.trip_id,
    },
  };
}

async function insertTransaction(supabase: SupabaseClient<Database>, userId: string, input: TxInput, currentTripId: string | null): Promise<ActionResult> {
  const checked = await checkTransaction(supabase, userId, input, true, currentTripId);
  if (!checked.ok) return checked;
  // Refunds are created only in Travel, where the sum of payments guards them
  if (checked.columns.amount < 0) return { ok: false, message: INVALID_AMOUNT };

  const { data, error } = await supabase
    .from("money_transactions")
    .insert({ user_id: userId, ...checked.columns })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: BLAD_ZAPISU };
  refresh();
  return { ok: true, id: data.id };
}

export async function addTransaction(input: TxInput): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  return insertTransaction(supabase, userId, input, null);
}

// Leaves alone the creation date (the balance depends on it), the renewal, the booking and the import. Undo = saving
// `before`.
export async function updateTransaction(id: string, input: TxInput): Promise<ActionResult & { before?: TxInput }> {
  const { supabase, userId } = await authenticate();
  const stored = await loadTransaction(supabase, userId, id);
  if (!stored.ok) return stored;
  const previous = stored.tx;
  const checked = await checkTransaction(supabase, userId, input, false, previous.tripId);
  if (!checked.ok) return checked;
  const next = checked.columns;
  if (next.amount < 0 !== previous.amount < 0) return { ok: false, message: INVALID_AMOUNT };
  if (
    (stored.bookingId !== null || previous.amount < 0) &&
    (next.kind !== "expense" || next.category_id !== previous.categoryId || next.trip_id !== previous.tripId)
  ) {
    return { ok: false, message: "Płatność rezerwacji i zwrot zostają w swoim wyjeździe i kategorii." };
  }

  // An expense moved elsewhere must not return to a deleted booking when that is restored
  const moved = next.trip_id !== previous.tripId;
  const { error } = await supabase
    .from("money_transactions")
    .update({ ...next, ...(moved && { booking_id: null }) })
    .eq("id", id)
    .eq("user_id", userId);
  // The database guards that booking refunds do not exceed the payments
  if (error) return { ok: false, message: error.message === "refund_too_big" ? REFUND_TOO_BIG : BLAD_ZAPISU };
  refresh();
  return { ok: true, before: previous };
}

async function setDeletedAt(ids: string[], deletedAt: string | null): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const parsed = rowIdsSchema.safeParse(ids);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const { error } = await supabase
    .from("money_transactions")
    .update({ deleted_at: deletedAt })
    .eq("user_id", userId)
    .in("id", parsed.data);
  if (error) return { ok: false, message: error.message === "refund_too_big" ? REFUND_TOO_BIG : BLAD_ZAPISU };
  refresh();
  return { ok: true };
}

export async function deleteTransactions(ids: string[]): Promise<ActionResult> {
  return setDeletedAt(ids, new Date().toISOString());
}

// Undo of adding and copying: gone at once, without the trash
export async function discardTransaction(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.from("money_transactions").delete().eq("id", id).eq("user_id", userId);
  if (error) return { ok: false, message: error.message === "refund_too_big" ? REFUND_TOO_BIG : BLAD_ZAPISU };
  refresh();
  return { ok: true };
}

export async function restoreTransactions(ids: string[]): Promise<ActionResult> {
  return setDeletedAt(ids, null);
}

// The copy is a regular entry in the same trip, not linked to a subscription, booking or import
export async function duplicateTransaction(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const stored = await loadTransaction(supabase, userId, id);
  if (!stored.ok) return stored;
  const today = await todayFor(supabase, userId);
  if (today === null) return { ok: false, message: BLAD_ZAPISU };
  return insertTransaction(supabase, userId, { ...stored.tx, date: today }, stored.tx.tripId);
}


// null on a read error
async function hasNoLimit(supabase: SupabaseClient<Database>, userId: string, categoryId: string): Promise<boolean | null> {
  const { data, error } = await supabase.from("money_categories").select("system_key").eq("user_id", userId).eq("id", categoryId).maybeSingle();
  return error ? null : data?.system_key === "trip";
}

// null = no limit
export async function saveLimit(
  categoryId: string,
  amount: number | null,
): Promise<ActionResult & { before?: LimitUndo }> {
  const { supabase, userId } = await authenticate();
  const parsed = limitSchema.safeParse(amount);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const today = await todayFor(supabase, userId);
  if (!idSchema.safeParse(categoryId).success || today === null) return { ok: false, message: BLAD_ZAPISU };
  const noLimit = await hasNoLimit(supabase, userId, categoryId);
  if (noLimit !== false) return { ok: false, message: noLimit ? NO_TRAVEL_LIMIT : BLAD_ZAPISU };
  const month = today.slice(0, 7);

  const { data: entry, error: readError } = await supabase
    .from("money_limits")
    .select("amount")
    .eq("user_id", userId)
    .eq("category_id", categoryId)
    .eq("month", `${month}-01`)
    .maybeSingle();
  if (readError) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase
    .from("money_limits")
    .upsert(
      { user_id: userId, category_id: categoryId, month: `${month}-01`, amount: parsed.data === null ? null : parsed.data / 100 },
      { onConflict: "category_id,month" },
    );
  if (error) return { ok: false, message: BLAD_ZAPISU };
  refresh();
  return { ok: true, before: { month, entry: entry && { amount: entry.amount === null ? null : toCents(entry.amount) } } };
}

// Undoes the entry of the month it was saved in, also after the month turns
export async function undoLimit(categoryId: string, before: LimitUndo): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  const parsed = limitUndoSchema.safeParse(before);
  if (!idSchema.safeParse(categoryId).success || !parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const { entry } = parsed.data;
  const month = `${parsed.data.month}-01`;
  const { error } =
    entry === null
      ? await supabase.from("money_limits").delete().eq("user_id", userId).eq("category_id", categoryId).eq("month", month)
      : await supabase
          .from("money_limits")
          .upsert(
            { user_id: userId, category_id: categoryId, month, amount: entry.amount === null ? null : entry.amount / 100 },
            { onConflict: "category_id,month" },
          );
  if (error) return { ok: false, message: BLAD_ZAPISU };
  refresh();
  return { ok: true };
}


// The first balance stays as the opening amount from startDate, later ones save the difference as a correction
export async function saveAccount(i: {
  id?: string;
  name: string;
  kind: Account["kind"];
  bank: string;
  isDefault: boolean;
  balance: number | null;
  startDate: IsoDate | null;
}): Promise<ActionResult & { undo?: Json }> {
  const { supabase, userId } = await authenticate();
  const parsed = accountInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const input = parsed.data;
  const today = await todayFor(supabase, userId);
  if (today === null) return { ok: false, message: BLAD_ZAPISU };
  if (input.startDate !== null && input.startDate > today) return { ok: false, message: INVALID_DATE };

  const { data, error } = await supabase.rpc("save_money_account", {
    p_id: input.id ?? null,
    p_name: input.name,
    p_kind: input.kind,
    p_bank: input.bank,
    p_default: input.isDefault,
    p_balance: input.balance === null ? null : input.balance / 100,
    p_start_date: input.startDate ?? today,
    p_today: today,
  });
  if (error) {
    if (error.code === "23505") return { ok: false, message: ACCOUNT_TAKEN };
    return { ok: false, message: error.message === "account_not_found" ? NO_ACCOUNT : BLAD_ZAPISU };
  }
  refresh();
  return { ok: true, id: (data as { id: string }).id, undo: data };
}

// An account with transactions, deleted ones included, goes to the archive (archived), an empty one is gone. Undo =
// undoAccount.
export async function removeAccount(id: string): Promise<ActionResult & { undo?: Json; archived?: boolean }> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_ACCOUNT };
  const { data, error } = await supabase.rpc("remove_money_account", { p_id: id });
  if (error) {
    if (error.message === "last_account") return { ok: false, message: LAST_ACCOUNT };
    return { ok: false, message: error.message === "account_not_found" ? NO_ACCOUNT : BLAD_ZAPISU };
  }
  refresh();
  // deleted_at, not archived_at: an empty archived account has both
  const { data: account } = await supabase.from("money_accounts").select("deleted_at").eq("id", id).eq("user_id", userId).maybeSingle();
  return { ok: true, undo: data, archived: account ? account.deleted_at === null : undefined };
}

// Undo = undoAccount: the same archive date returns, also when the account has no transactions left
export async function unarchiveAccount(id: string): Promise<ActionResult & { undo?: Json }> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_ACCOUNT };
  const account = await supabase.from("money_accounts").select("*").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  if (account.error) return { ok: false, message: BLAD_ZAPISU };
  if (!account.data) return { ok: false, message: NO_ACCOUNT };

  const { error } = await supabase.from("money_accounts").update({ archived_at: null }).eq("id", id).eq("user_id", userId);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  refresh();
  // The default account did not change, so undo leaves it alone
  return { ok: true, undo: { id, created: false, before: account.data, correction_id: null, default_before: null } };
}

export async function undoAccount(undo: Json): Promise<ActionResult> {
  const { supabase } = await authenticate();
  if (!accountUndoSchema.safeParse(undo).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_money_account", { p_undo: undo });
  if (error) {
    if (error.code === "23503") return { ok: false, message: "Nie można cofnąć: są już z nim transakcje." };
    if (error.code === "23505") return { ok: false, message: ACCOUNT_TAKEN };
    return { ok: false, message: error.message === "last_account" ? LAST_ACCOUNT : BLAD_ZAPISU };
  }
  refresh();
  return { ok: true };
}


// The database does not change the names of built-in categories
export async function saveCategory(i: {
  id?: string;
  name: string;
  color: string;
  limit: number | null;
}): Promise<ActionResult & { undo?: Json }> {
  const { supabase, userId } = await authenticate();
  const parsed = categoryInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const input = parsed.data;
  const today = await todayFor(supabase, userId);
  if (today === null) return { ok: false, message: BLAD_ZAPISU };
  if (input.id !== undefined && input.limit !== null) {
    const noLimit = await hasNoLimit(supabase, userId, input.id);
    if (noLimit !== false) return { ok: false, message: noLimit ? NO_TRAVEL_LIMIT : BLAD_ZAPISU };
  }

  const { data, error } = await supabase.rpc("save_money_category", {
    p_id: input.id ?? null,
    p_name: input.name,
    p_color: input.color,
    p_limit: input.limit === null ? null : input.limit / 100,
    p_month: `${today.slice(0, 7)}-01`,
  });
  if (error) return { ok: false, message: error.code === "23505" ? CATEGORY_TAKEN : BLAD_ZAPISU };
  refresh();
  return { ok: true, id: (data as { id: string }).id, undo: data };
}

export async function undoCategory(undo: Json): Promise<ActionResult> {
  const { supabase } = await authenticate();
  if (!categoryUndoSchema.safeParse(undo).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_money_category", { p_undo: undo });
  if (error) {
    if (error.code === "23503") return { ok: false, message: "Nie można cofnąć: są już z nią transakcje." };
    return { ok: false, message: error.code === "23505" ? CATEGORY_TAKEN : BLAD_ZAPISU };
  }
  refresh();
  return { ok: true };
}

// Transactions move to toId; moved goes back to restoreCategory
export async function deleteCategory(id: string, toId: string): Promise<ActionResult & { moved?: string[] }> {
  const { supabase } = await authenticate();
  if (!idSchema.safeParse(id).success || !idSchema.safeParse(toId).success) return { ok: false, message: BLAD_ZAPISU };
  const { data, error } = await supabase.rpc("delete_money_category", { p_id: id, p_to: toId });
  if (error) {
    if (error.message === "category_not_deletable") return { ok: false, message: "Tej kategorii nie można usunąć." };
    return { ok: false, message: error.message === "category_target" ? "Wybierz inną kategorię dla transakcji." : BLAD_ZAPISU };
  }
  refresh();
  return { ok: true, moved: data };
}

export async function restoreCategory(id: string, moved: string[], fromId: string): Promise<ActionResult> {
  const { supabase } = await authenticate();
  if (!idSchema.safeParse(id).success || !idSchema.safeParse(fromId).success || !z.array(idSchema).safeParse(moved).success) {
    return { ok: false, message: BLAD_ZAPISU };
  }
  const { error } = await supabase.rpc("restore_money_category", { p_id: id, p_moved: moved, p_from: fromId });
  if (error) return { ok: false, message: error.code === "23505" ? CATEGORY_TAKEN : BLAD_ZAPISU };
  refresh();
  return { ok: true };
}
