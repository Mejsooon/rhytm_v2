"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { SAVE_ERROR } from "@/features/pages/messages";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import { toCents } from "./model";
import { syncRenewals } from "./renewals-sync";
import { idSchema, importRangeSchema, importRowsSchema, INVALID_DATE } from "./schemas";
import { descriptionKey, type ImportRow, type KnownTx } from "./statement";

const READ_ERROR = "Nie udało się sprawdzić zapisanych transakcji. Spróbuj ponownie.";

async function authenticate() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function refresh() {
  revalidatePath("/pieniadze");
  revalidatePath("/pieniadze/subskrypcje");
  // An undone import could already be assigned to a trip
  revalidatePath("/podroze", "layout");
  revalidatePath("/dzis");
}

// Entries from the file's range ± 3 days, imported ones also when deleted or re-dated later, and outside the range the
// latest expense per description (category hint). Saves nothing.
export async function loadKnown(from: IsoDate, to: IsoDate): Promise<{ ok: true; known: KnownTx[] } | { ok: false; message: string }> {
  const { supabase, userId } = await authenticate();
  if (!importRangeSchema.safeParse({ from, to }).success) return { ok: false, message: READ_ERROR };
  const [start, end] = [addDays(from, -3), addDays(to, 3)];

  const known: KnownTx[] = [];
  const descriptions = new Set<string>();
  // shortcut: reads the whole history, because descriptions outside the range give categories; with tens of thousands
  // of entries move the selection to SQL
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("money_transactions")
      .select("kind, date, description, amount, category_id, account_id, to_account_id, renewal_date, import_key, deleted_at")
      .eq("user_id", userId)
      // Payments of trips outside money are known only when they came from a statement: the same file must not add them
      // twice
      .or("outside.eq.false,import_key.not.is.null")
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + 999);
    if (error) return { ok: false, message: READ_ERROR };
    for (const t of data) {
      const fromBank = t.import_key?.split("|");
      const inRange = (t.date >= start && t.date <= end) || (fromBank !== undefined && fromBank[0] >= from && fromBank[0] <= to);
      const ownDescriptions = t.category_id === null || t.deleted_at !== null ? [] : [descriptionKey(t.description), ...(fromBank ? [fromBank.slice(2).join("|")] : [])];
      const isNewDescription = ownDescriptions.some((d) => !descriptions.has(d));
      ownDescriptions.forEach((d) => descriptions.add(d));
      if (!inRange && !isNewDescription) continue;
      known.push({
        kind: t.kind as KnownTx["kind"],
        date: t.date,
        amount: toCents(t.amount),
        description: t.description,
        accountId: t.account_id,
        toAccountId: t.to_account_id,
        renewal: t.renewal_date !== null,
        importKey: t.import_key,
        categoryId: t.category_id,
        deleted: t.deleted_at !== null,
      });
    }
    if (data.length < 1000) return { ok: true, known };
  }
}

// All rows in one write. Minus = expense, plus = income, and with a second account a transfer the way of the sign.
export async function importStatement(
  accountId: string,
  rows: (ImportRow & { categoryId: string | null; transferAccountId: string | null; incomeOther?: boolean })[],
  // The dialog generates it once per preview: a repeated save after a lost response does not duplicate rows
  importId: string,
): Promise<ActionResult & { importId?: string; count?: number }> {
  const { supabase, userId } = await authenticate();
  const parsed = importRowsSchema.safeParse(rows);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  if (!idSchema.safeParse(importId).success) return { ok: false, message: SAVE_ERROR };
  const { count: alreadySaved, error: checkError } = await supabase
    .from("money_transactions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("import_id", importId);
  if (checkError) return { ok: false, message: SAVE_ERROR };
  if (alreadySaved) {
    refresh();
    return { ok: true, importId, count: alreadySaved };
  }
  const [profile, accounts, categories] = await Promise.all([
    supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle(),
    supabase.from("money_accounts").select("id").eq("user_id", userId).is("archived_at", null).is("deleted_at", null),
    supabase.from("money_categories").select("id").eq("user_id", userId).is("deleted_at", null),
  ]);
  if (profile.error || accounts.error || categories.error) return { ok: false, message: SAVE_ERROR };
  const today = todayIso(safeTimezone(profile.data?.timezone));
  if (parsed.data.some((r) => r.date > today)) return { ok: false, message: INVALID_DATE };
  const activeIds = new Set(accounts.data.map((a) => a.id));
  if (!activeIds.has(accountId) || parsed.data.some((r) => r.transferAccountId !== null && (r.transferAccountId === accountId || !activeIds.has(r.transferAccountId)))) {
    return { ok: false, message: "Wybierz aktywne konto." };
  }
  const liveIds = new Set(categories.data.map((c) => c.id));
  if (parsed.data.some((r) => r.amount < 0 && r.transferAccountId === null && !liveIds.has(r.categoryId ?? ""))) {
    return { ok: false, message: "Wybierz kategorię." };
  }
  // A dialog open since yesterday: today's renewal is saved before the statement
  const synced = await syncRenewals(supabase, userId, today).catch(() => ({ ok: false }));
  if (!synced.ok) return { ok: false, message: SAVE_ERROR };

  const { error } = await supabase.from("money_transactions").insert(
    parsed.data.map((r) => {
      const otherAccount = r.transferAccountId;
      const kind = otherAccount !== null ? "transfer" : r.amount < 0 ? "expense" : "income";
      const incoming = otherAccount !== null && r.amount > 0;
      return {
        user_id: userId,
        kind,
        date: r.date,
        description: r.description,
        amount: Math.abs(r.amount) / 100,
        category_id: kind === "expense" ? r.categoryId : null,
        income_other: kind === "income" && r.incomeOther === true,
        account_id: incoming ? otherAccount : accountId,
        to_account_id: incoming ? accountId : otherAccount,
        import_id: importId,
        import_key: r.key,
      };
    }),
  );
  if (error) return { ok: false, message: SAVE_ERROR };
  refresh();
  return { ok: true, importId, count: parsed.data.length };
}

// For good, because soft-deleted ones would count as duplicates and the same file would not go in
export async function undoImport(importId: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(importId).success) return { ok: false, message: SAVE_ERROR };
  const { error } = await supabase.from("money_transactions").delete().eq("user_id", userId).eq("import_id", importId);
  if (error) return { ok: false, message: SAVE_ERROR };
  refresh();
  return { ok: true };
}
