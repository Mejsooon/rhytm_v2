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
import { toGrosze, type Account } from "./model";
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
  ZLA_DATA,
  ZLA_KWOTA,
} from "./schemas";

const BRAK_TRANSAKCJI = "Nie znaleziono transakcji.";
const ZWROT = "Zwroty tej rezerwacji byłyby większe niż jej wpłaty. Najpierw usuń albo zmniejsz zwrot.";
const BRAK_KONTA = "Nie znaleziono konta.";
const ZAJETE_KONTO = "Masz już konto o tej nazwie.";
const ZAJETA_KATEGORIA = "Taka kategoria już jest.";
const LIMIT_PODROZY = "Podróże mają budżet wyjazdu zamiast limitu miesiąca.";
const OSTATNIE_KONTO = "To ostatnie konto, musi zostać.";

export type TxInput = {
  kind: "expense" | "income" | "transfer";
  // ujemna tylko przy edycji zwrotu z wyjazdu
  amount: number;
  date: IsoDate;
  description: string;
  categoryId: string | null;
  incomeOther: boolean;
  accountId: string;
  toAccountId: string | null;
  // liczy się tylko przy kategorii „Podróże”
  tripId: string | null;
};

// Wpis limitu sprzed zmiany; entry null = w tym miesiącu go nie było, amount null = bez limitu
export type LimitUndo = { month: string; entry: { amount: number | null } | null };

async function zaloguj() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

// Dziś w strefie profilu; null przy błędzie odczytu (akcja zwraca wtedy błąd, zamiast liczyć w strefie serwera)
async function todayFor(supabase: SupabaseClient<Database>, userId: string): Promise<IsoDate | null> {
  const { data, error } = await supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
  return error ? null : todayIso(safeTimezone(data?.timezone));
}

function odswiez() {
  revalidatePath("/ustawienia/kosz");
  revalidatePath("/pieniadze");
  revalidatePath("/pieniadze/subskrypcje");
  // Zapłaty wyjazdów są transakcjami
  revalidatePath("/podroze", "layout");
  revalidatePath("/dzis");
}

// ---------- Transakcje ----------

// Wspólne dla dodania i edycji: walidacja, data do dziś, żywe konta, kategoria i wyjazd. Zwraca kolumny do zapisu.
// obecnyWyjazd: wyjazd, który wpis już ma; może zostać, także gdy leży w Koszu
async function sprawdzTransakcje(supabase: SupabaseClient<Database>, userId: string, input: TxInput, nowa: boolean, obecnyWyjazd: string | null) {
  const parsed = txInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const t = parsed.data;
  const idKont = t.toAccountId === null ? [t.accountId] : [t.accountId, t.toAccountId];
  const [dzis, konta, kategoria, wyjazd] = await Promise.all([
    todayFor(supabase, userId),
    supabase.from("money_accounts").select("id, archived_at").eq("user_id", userId).in("id", idKont).is("deleted_at", null),
    t.categoryId === null
      ? null
      : supabase.from("money_categories").select("id, system_key").eq("user_id", userId).eq("id", t.categoryId).is("deleted_at", null).maybeSingle(),
    t.tripId === null || t.tripId === obecnyWyjazd
      ? null
      : supabase.from("trips").select("in_money").eq("user_id", userId).eq("id", t.tripId).is("deleted_at", null).maybeSingle(),
  ]);
  if (dzis === null || konta.error || kategoria?.error || wyjazd?.error) return { ok: false as const, message: BLAD_ZAPISU };
  if (t.date > dzis) return { ok: false as const, message: ZLA_DATA };
  // Edycja przyjmuje też konto z archiwum: wpis może na nim zostać, a „Cofnij” może do niego wrócić
  if (konta.data.length < idKont.length || (nowa && konta.data.some((k) => k.archived_at !== null))) {
    return { ok: false as const, message: "Wybierz aktywne konto." };
  }
  if (kategoria && !kategoria.data) return { ok: false as const, message: "Wybierz kategorię." };
  const podroz = kategoria?.data?.system_key === "trip";
  if (podroz && wyjazd && !wyjazd.data) return { ok: false as const, message: "Nie znaleziono wyjazdu." };
  // Płatności takiego wyjazdu Pieniądze nie pokazują, więc wpis zniknąłby zaraz po zapisie
  if (podroz && wyjazd?.data?.in_money === false) return { ok: false as const, message: "Ten wyjazd jest poza Pieniędzmi." };
  return {
    ok: true as const,
    kolumny: {
      kind: t.kind,
      date: t.date,
      description: t.description,
      amount: t.amount / 100,
      category_id: t.categoryId,
      income_other: t.incomeOther,
      account_id: t.accountId,
      to_account_id: t.toAccountId,
      trip_id: podroz ? t.tripId : null,
    },
  };
}

// Zapisana transakcja jako dane okna; korekty okno nie zna
async function wczytajTransakcje(
  supabase: SupabaseClient<Database>,
  userId: string,
  id: string,
): Promise<{ ok: true; tx: TxInput; bookingId: string | null } | { ok: false; message: string }> {
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_TRANSAKCJI };
  const { data, error } = await supabase
    .from("money_transactions")
    .select("kind, date, description, amount, category_id, income_other, account_id, to_account_id, trip_id, booking_id, trip_bookings(deleted_at)")
    .eq("id", id)
    .eq("user_id", userId)
    .eq("outside", false)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_TRANSAKCJI };
  if (data.kind === "correction") return { ok: false, message: "Korekty salda nie można zmienić." };
  return {
    ok: true,
    // Zapłata po usuniętej rezerwacji to zwykły wydatek wyjazdu
    bookingId: data.trip_bookings?.deleted_at === null ? data.booking_id : null,
    tx: {
      kind: data.kind as TxInput["kind"],
      amount: toGrosze(data.amount),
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

async function dodaj(supabase: SupabaseClient<Database>, userId: string, input: TxInput, obecnyWyjazd: string | null): Promise<ActionResult> {
  const dane = await sprawdzTransakcje(supabase, userId, input, true, obecnyWyjazd);
  if (!dane.ok) return dane;
  // Zwrot powstaje tylko w Podróżach, gdzie pilnuje go suma wpłat
  if (dane.kolumny.amount < 0) return { ok: false, message: ZLA_KWOTA };

  const { data, error } = await supabase
    .from("money_transactions")
    .insert({ user_id: userId, ...dane.kolumny })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true, id: data.id };
}

export async function addTransaction(input: TxInput): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  return dodaj(supabase, userId, input, null);
}

// Nie rusza daty utworzenia (zależy od niej saldo), odnowienia, rezerwacji ani importu. „Cofnij” = zapis `before`.
export async function updateTransaction(id: string, input: TxInput): Promise<ActionResult & { before?: TxInput }> {
  const { supabase, userId } = await zaloguj();
  const zapisana = await wczytajTransakcje(supabase, userId, id);
  if (!zapisana.ok) return zapisana;
  const stara = zapisana.tx;
  const dane = await sprawdzTransakcje(supabase, userId, input, false, stara.tripId);
  if (!dane.ok) return dane;
  const nowa = dane.kolumny;
  if (nowa.amount < 0 !== stara.amount < 0) return { ok: false, message: ZLA_KWOTA };
  if (
    (zapisana.bookingId !== null || stara.amount < 0) &&
    (nowa.kind !== "expense" || nowa.category_id !== stara.categoryId || nowa.trip_id !== stara.tripId)
  ) {
    return { ok: false, message: "Płatność rezerwacji i zwrot zostają w swoim wyjeździe i kategorii." };
  }

  // Wydatek przeniesiony gdzie indziej nie wróci już do usuniętej rezerwacji po jej przywróceniu
  const przeniesiona = nowa.trip_id !== stara.tripId;
  const { error } = await supabase
    .from("money_transactions")
    .update({ ...nowa, ...(przeniesiona && { booking_id: null }) })
    .eq("id", id)
    .eq("user_id", userId);
  // Że zwroty rezerwacji nie przekroczą wpłat, pilnuje baza
  if (error) return { ok: false, message: error.message === "refund_too_big" ? ZWROT : BLAD_ZAPISU };
  odswiez();
  return { ok: true, before: stara };
}

async function ustawUsuniecie(ids: string[], deletedAt: string | null): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = rowIdsSchema.safeParse(ids);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const { error } = await supabase
    .from("money_transactions")
    .update({ deleted_at: deletedAt })
    .eq("user_id", userId)
    .in("id", parsed.data);
  if (error) return { ok: false, message: error.message === "refund_too_big" ? ZWROT : BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}

export async function deleteTransactions(ids: string[]): Promise<ActionResult> {
  return ustawUsuniecie(ids, new Date().toISOString());
}

// „Cofnij” dodania i kopii: znika od razu, bez Kosza
export async function discardTransaction(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.from("money_transactions").delete().eq("id", id).eq("user_id", userId);
  if (error) return { ok: false, message: error.message === "refund_too_big" ? ZWROT : BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}

export async function restoreTransactions(ids: string[]): Promise<ActionResult> {
  return ustawUsuniecie(ids, null);
}

// Kopia z dzisiejszą datą: zwykły wpis w tym samym wyjeździe, bez powiązania z subskrypcją, rezerwacją i importem
export async function duplicateTransaction(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const zapisana = await wczytajTransakcje(supabase, userId, id);
  if (!zapisana.ok) return zapisana;
  const dzis = await todayFor(supabase, userId);
  if (dzis === null) return { ok: false, message: BLAD_ZAPISU };
  return dodaj(supabase, userId, { ...zapisana.tx, date: dzis }, zapisana.tx.tripId);
}

// ---------- Limity ----------

// „Podróże” nie mają limitu; null przy błędzie odczytu
async function bezLimitu(supabase: SupabaseClient<Database>, userId: string, categoryId: string): Promise<boolean | null> {
  const { data, error } = await supabase.from("money_categories").select("system_key").eq("user_id", userId).eq("id", categoryId).maybeSingle();
  return error ? null : data?.system_key === "trip";
}

// Limit od bieżącego miesiąca; null = bez limitu
export async function saveLimit(
  categoryId: string,
  amount: number | null,
): Promise<ActionResult & { before?: LimitUndo }> {
  const { supabase, userId } = await zaloguj();
  const kwota = limitSchema.safeParse(amount);
  if (!kwota.success) return { ok: false, message: kwota.error.issues[0]?.message ?? BLAD_ZAPISU };
  const dzis = await todayFor(supabase, userId);
  if (!idSchema.safeParse(categoryId).success || dzis === null) return { ok: false, message: BLAD_ZAPISU };
  const podroze = await bezLimitu(supabase, userId, categoryId);
  if (podroze !== false) return { ok: false, message: podroze ? LIMIT_PODROZY : BLAD_ZAPISU };
  const month = dzis.slice(0, 7);

  const { data: wpis, error: bladOdczytu } = await supabase
    .from("money_limits")
    .select("amount")
    .eq("user_id", userId)
    .eq("category_id", categoryId)
    .eq("month", `${month}-01`)
    .maybeSingle();
  if (bladOdczytu) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase
    .from("money_limits")
    .upsert(
      { user_id: userId, category_id: categoryId, month: `${month}-01`, amount: kwota.data === null ? null : kwota.data / 100 },
      { onConflict: "category_id,month" },
    );
  if (error) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true, before: { month, entry: wpis && { amount: wpis.amount === null ? null : toGrosze(wpis.amount) } } };
}

// Cofa wpis miesiąca, w którym go zapisano, także po przełomie miesiąca
export async function undoLimit(categoryId: string, before: LimitUndo): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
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
  odswiez();
  return { ok: true };
}

// ---------- Konta ----------

// balance to „Saldo teraz”: pierwsze zostaje kwotą startową z dnia startDate, kolejne zapisuje różnicę jako korektę
export async function saveAccount(i: {
  id?: string;
  name: string;
  kind: Account["kind"];
  bank: string;
  isDefault: boolean;
  balance: number | null;
  startDate: IsoDate | null;
}): Promise<ActionResult & { undo?: Json }> {
  const { supabase, userId } = await zaloguj();
  const parsed = accountInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const k = parsed.data;
  const dzis = await todayFor(supabase, userId);
  if (dzis === null) return { ok: false, message: BLAD_ZAPISU };
  if (k.startDate !== null && k.startDate > dzis) return { ok: false, message: ZLA_DATA };

  const { data, error } = await supabase.rpc("save_money_account", {
    p_id: k.id ?? null,
    p_name: k.name,
    p_kind: k.kind,
    p_bank: k.bank,
    p_default: k.isDefault,
    p_balance: k.balance === null ? null : k.balance / 100,
    p_start_date: k.startDate ?? dzis,
    p_today: dzis,
  });
  if (error) {
    if (error.code === "23505") return { ok: false, message: ZAJETE_KONTO };
    return { ok: false, message: error.message === "account_not_found" ? BRAK_KONTA : BLAD_ZAPISU };
  }
  odswiez();
  return { ok: true, id: (data as { id: string }).id, undo: data };
}

// Konto z transakcjami, także usuniętymi, idzie do archiwum (archived), puste znika. „Cofnij” = undoAccount.
export async function removeAccount(id: string): Promise<ActionResult & { undo?: Json; archived?: boolean }> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_KONTA };
  const { data, error } = await supabase.rpc("remove_money_account", { p_id: id });
  if (error) {
    if (error.message === "last_account") return { ok: false, message: OSTATNIE_KONTO };
    return { ok: false, message: error.message === "account_not_found" ? BRAK_KONTA : BLAD_ZAPISU };
  }
  odswiez();
  // deleted_at, nie archived_at: puste konto z archiwum ma oba
  const { data: konto } = await supabase.from("money_accounts").select("deleted_at").eq("id", id).eq("user_id", userId).maybeSingle();
  return { ok: true, undo: data, archived: konto ? konto.deleted_at === null : undefined };
}

// „Cofnij” = undoAccount: wraca ta sama data archiwizacji, także gdy konto nie ma już transakcji
export async function unarchiveAccount(id: string): Promise<ActionResult & { undo?: Json }> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_KONTA };
  const konto = await supabase.from("money_accounts").select("*").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  if (konto.error) return { ok: false, message: BLAD_ZAPISU };
  if (!konto.data) return { ok: false, message: BRAK_KONTA };

  const { error } = await supabase.from("money_accounts").update({ archived_at: null }).eq("id", id).eq("user_id", userId);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  // Konto domyślne się nie zmieniło, więc cofnięcie go nie rusza
  return { ok: true, undo: { id, created: false, before: konto.data, correction_id: null, default_before: null } };
}

export async function undoAccount(undo: Json): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  if (!accountUndoSchema.safeParse(undo).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_money_account", { p_undo: undo });
  if (error) {
    if (error.code === "23503") return { ok: false, message: "Nie można cofnąć: są już z nim transakcje." };
    if (error.code === "23505") return { ok: false, message: ZAJETE_KONTO };
    return { ok: false, message: error.message === "last_account" ? OSTATNIE_KONTO : BLAD_ZAPISU };
  }
  odswiez();
  return { ok: true };
}

// ---------- Kategorie ----------

// Razem z limitem od bieżącego miesiąca; nazwy stałych kategorii baza nie zmienia
export async function saveCategory(i: {
  id?: string;
  name: string;
  color: string;
  limit: number | null;
}): Promise<ActionResult & { undo?: Json }> {
  const { supabase, userId } = await zaloguj();
  const parsed = categoryInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const k = parsed.data;
  const dzis = await todayFor(supabase, userId);
  if (dzis === null) return { ok: false, message: BLAD_ZAPISU };
  if (k.id !== undefined && k.limit !== null) {
    const podroze = await bezLimitu(supabase, userId, k.id);
    if (podroze !== false) return { ok: false, message: podroze ? LIMIT_PODROZY : BLAD_ZAPISU };
  }

  const { data, error } = await supabase.rpc("save_money_category", {
    p_id: k.id ?? null,
    p_name: k.name,
    p_color: k.color,
    p_limit: k.limit === null ? null : k.limit / 100,
    p_month: `${dzis.slice(0, 7)}-01`,
  });
  if (error) return { ok: false, message: error.code === "23505" ? ZAJETA_KATEGORIA : BLAD_ZAPISU };
  odswiez();
  return { ok: true, id: (data as { id: string }).id, undo: data };
}

export async function undoCategory(undo: Json): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  if (!categoryUndoSchema.safeParse(undo).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_money_category", { p_undo: undo });
  if (error) {
    if (error.code === "23503") return { ok: false, message: "Nie można cofnąć: są już z nią transakcje." };
    return { ok: false, message: error.code === "23505" ? ZAJETA_KATEGORIA : BLAD_ZAPISU };
  }
  odswiez();
  return { ok: true };
}

// Transakcje przechodzą do toId; moved wraca do restoreCategory
export async function deleteCategory(id: string, toId: string): Promise<ActionResult & { moved?: string[] }> {
  const { supabase } = await zaloguj();
  if (!idSchema.safeParse(id).success || !idSchema.safeParse(toId).success) return { ok: false, message: BLAD_ZAPISU };
  const { data, error } = await supabase.rpc("delete_money_category", { p_id: id, p_to: toId });
  if (error) {
    if (error.message === "category_not_deletable") return { ok: false, message: "Tej kategorii nie można usunąć." };
    return { ok: false, message: error.message === "category_target" ? "Wybierz inną kategorię dla transakcji." : BLAD_ZAPISU };
  }
  odswiez();
  return { ok: true, moved: data };
}

export async function restoreCategory(id: string, moved: string[], fromId: string): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  if (!idSchema.safeParse(id).success || !idSchema.safeParse(fromId).success || !z.array(idSchema).safeParse(moved).success) {
    return { ok: false, message: BLAD_ZAPISU };
  }
  const { error } = await supabase.rpc("restore_money_category", { p_id: id, p_moved: moved, p_from: fromId });
  if (error) return { ok: false, message: error.code === "23505" ? ZAJETA_KATEGORIA : BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}
