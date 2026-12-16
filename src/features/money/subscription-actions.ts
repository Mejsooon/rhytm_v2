"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { formatDatePl, todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { normalizeValue, type CellValue } from "@/features/pages/fields";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import { limitResult } from "@/features/plan/limits";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database, Json } from "@/types/database";
import { syncRenewals } from "./renewals-sync";
import { subInputSchema, subUndoSchema } from "./schemas";
import { loadSubscriptions, subscriptionFields, type Subscription, type SubscriptionsData } from "./subscriptions";

const BRAK_SUBSKRYPCJI = "Nie znaleziono subskrypcji.";

export type SubInput = {
  name: string;
  price: number;
  cycle: "month" | "year";
  next: IsoDate;
  kindId: string | null;
  remind: boolean;
  // null = konto domyślne
  accountId: string | null;
};
// Stan sprzed zmiany; at = chwila zmiany (ISO, zegar bazy)
export type SubUndo = { rowId: string; at: string; values: Record<string, unknown>; remind: boolean; accountId: string | null };

async function zaloguj() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

// Wczytane subskrypcje i dziś ze strefy profilu; null = błąd odczytu albo brak modułu
async function wczytaj(supabase: SupabaseClient<Database>, userId: string): Promise<{ today: IsoDate; dane: SubscriptionsData } | null> {
  const { data: profil, error } = await supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
  if (error) return null;
  const strefa = safeTimezone(profil?.timezone);
  const today = todayIso(strefa);
  const dane = await loadSubscriptions(supabase, userId, today, strefa).catch(() => null);
  return dane && { today, dane };
}

// Początek każdej zmiany: zaległe odnowienia zapisują się ze stanem sprzed niej. null = nie udało się, więc bez zmiany.
async function wczytajIZapiszOdnowienia(supabase: SupabaseClient<Database>, userId: string) {
  const w = await wczytaj(supabase, userId);
  if (!w) return null;
  const zapis = await syncRenewals(supabase, userId, w.today, w.dane).catch(() => ({ ok: false }));
  return zapis.ok ? w : null;
}

function odswiez() {
  revalidatePath("/pieniadze");
  revalidatePath("/pieniadze/subskrypcje");
  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  // licznik w pasku bocznym
  revalidatePath("/", "layout");
}

// Wybrane konto musi być aktywne; z archiwum może zostać tylko to, które subskrypcja już ma
async function bladKonta(supabase: SupabaseClient<Database>, userId: string, accountId: string | null, obecne: string | null): Promise<string | null> {
  if (accountId === null) return null;
  const { data, error } = await supabase
    .from("money_accounts")
    .select("archived_at")
    .eq("id", accountId)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return BLAD_ZAPISU;
  return data && (data.archived_at === null || accountId === obecne) ? null : "Wybierz aktywne konto.";
}

const bladDaty = (today: IsoDate) => `Data od jutra, np. ${formatDatePl(addDays(today, 1))}.`;

// Zapis zmiany istniejącej subskrypcji; undo ma poprzednie wartości tylko zmienianych pól
async function zapiszZmiane(
  supabase: SupabaseClient<Database>,
  userId: string,
  dane: SubscriptionsData,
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
  if (error) return { ok: false, message: error.message === "row_not_found" ? BRAK_SUBSKRYPCJI : BLAD_ZAPISU };
  odswiez();

  // Chwila zmiany z zegara bazy, bo z nim porównujemy created_at odnowień; bez niej nie ma „Cofnij”
  const { data: wiersz } = await supabase.from("page_rows").select("updated_at").eq("id", sub.rowId).eq("user_id", userId).maybeSingle();
  if (!wiersz?.updated_at) return { ok: true };
  const przed = dane.rows.find((r) => r.id === sub.rowId)?.values ?? {};
  return {
    ok: true,
    undo: {
      rowId: sub.rowId,
      at: wiersz.updated_at,
      values: Object.fromEntries(Object.keys(values).map((id) => [id, przed[id] ?? null])),
      remind: sub.remind,
      accountId: sub.accountId,
    },
  };
}

export async function addSubscription(input: SubInput): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = subInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const s = parsed.data;
  const w = await wczytajIZapiszOdnowienia(supabase, userId);
  if (!w) return { ok: false, message: BLAD_ZAPISU };
  if (s.next <= w.today) return { ok: false, message: bladDaty(w.today) };
  const { tytul, kwota, odnowienie, kategoria, aktywna } = subscriptionFields(w.dane.fields);
  const rodzaj = kategoria ? normalizeValue(kategoria, s.kindId) : null;
  // Rodzaj spoza opcji pola (usunięty w innej karcie) to błąd, nie cichy brak rodzaju
  if (!tytul || !kwota || !odnowienie || rodzaj !== s.kindId) return { ok: false, message: BLAD_ZAPISU };
  const zleKonto = await bladKonta(supabase, userId, s.accountId, null);
  if (zleKonto) return { ok: false, message: zleKonto };

  const values: Record<string, CellValue> = {
    [tytul.id]: normalizeValue(tytul, s.name),
    [kwota.id]: normalizeValue(kwota, { amount: s.price / 100, cycle: s.cycle }),
    [odnowienie.id]: normalizeValue(odnowienie, s.next),
  };
  if (kategoria) values[kategoria.id] = rodzaj;
  if (aktywna) values[aktywna.id] = true;
  const { data, error } = await supabase.rpc("save_money_subscription", {
    p_row: null,
    p_block: w.dane.blockId,
    p_values: values as Json,
    p_remind: s.remind,
    p_account: s.accountId,
  });
  if (error || !data) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true, id: data };
}

export async function updateSubscription(rowId: string, input: SubInput): Promise<ActionResult & { undo?: SubUndo }> {
  const { supabase, userId } = await zaloguj();
  const parsed = subInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const s = parsed.data;
  const w = await wczytajIZapiszOdnowienia(supabase, userId);
  if (!w) return { ok: false, message: BLAD_ZAPISU };
  const sub = w.dane.subs.find((x) => x.rowId === rowId);
  if (!sub) return { ok: false, message: BRAK_SUBSKRYPCJI };
  // Zapisana data zostaje bazą odnowień, więc musi być przyszła także przy zmianie samego cyklu
  const nowaBaza = s.next !== sub.next || s.cycle !== sub.cycle;
  if (nowaBaza && s.next <= w.today) return { ok: false, message: bladDaty(w.today) };
  const { tytul, kwota, odnowienie, kategoria } = subscriptionFields(w.dane.fields);
  const rodzaj = kategoria ? normalizeValue(kategoria, s.kindId) : null;
  // Rodzaj spoza opcji pola (usunięty w innej karcie) to błąd, nie cichy brak rodzaju
  if (!tytul || !kwota || !odnowienie || rodzaj !== s.kindId) return { ok: false, message: BLAD_ZAPISU };
  const zleKonto = await bladKonta(supabase, userId, s.accountId, sub.accountId);
  if (zleKonto) return { ok: false, message: zleKonto };

  const values: Record<string, CellValue> = {
    [tytul.id]: normalizeValue(tytul, s.name),
    [kwota.id]: normalizeValue(kwota, { amount: s.price / 100, cycle: s.cycle }),
  };
  if (kategoria) values[kategoria.id] = rodzaj;
  // Bez zmiany daty i cyklu baza zostaje, inaczej płatność z 31. przeszłaby na stałe na 28.
  if (nowaBaza) values[odnowienie.id] = normalizeValue(odnowienie, s.next);
  return zapiszZmiane(supabase, userId, w.dane, sub, values, s.remind, s.accountId);
}

export async function setSubscriptionActive(rowId: string, active: boolean): Promise<ActionResult & { undo?: SubUndo }> {
  const { supabase, userId } = await zaloguj();
  if (typeof active !== "boolean") return { ok: false, message: BLAD_ZAPISU };
  const w = await wczytajIZapiszOdnowienia(supabase, userId);
  const aktywna = w && subscriptionFields(w.dane.fields).aktywna;
  if (!w || !aktywna) return { ok: false, message: BLAD_ZAPISU };
  const sub = w.dane.subs.find((x) => x.rowId === rowId);
  if (!sub) return { ok: false, message: BRAK_SUBSKRYPCJI };
  return zapiszZmiane(supabase, userId, w.dane, sub, { [aktywna.id]: active }, sub.remind, sub.accountId);
}

export async function setSubscriptionRemind(rowId: string, remind: boolean): Promise<ActionResult & { undo?: SubUndo }> {
  const { supabase, userId } = await zaloguj();
  if (typeof remind !== "boolean") return { ok: false, message: BLAD_ZAPISU };
  const w = await wczytajIZapiszOdnowienia(supabase, userId);
  if (!w) return { ok: false, message: BLAD_ZAPISU };
  const sub = w.dane.subs.find((x) => x.rowId === rowId);
  if (!sub) return { ok: false, message: BRAK_SUBSKRYPCJI };
  return zapiszZmiane(supabase, userId, w.dane, sub, {}, remind, sub.accountId);
}

// Pola, przypomnienie i konto wracają, a odnowienia zapisane po zmianie znikają, w jednym zapisie
export async function undoSubscription(undo: SubUndo): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = subUndoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const u = parsed.data;
  const w = await wczytaj(supabase, userId);
  if (!w) return { ok: false, message: BLAD_ZAPISU };
  if (!w.dane.rows.some((r) => r.id === u.rowId)) return { ok: false, message: BRAK_SUBSKRYPCJI };

  const pola = w.dane.fields.filter((f) => f.id in u.values);
  const { error } = await supabase.rpc("undo_money_subscription", {
    p_row: u.rowId,
    p_values: Object.fromEntries(pola.map((f) => [f.id, normalizeValue(f, u.values[f.id])])) as Json,
    p_remind: u.remind,
    p_account: u.accountId,
    p_at: u.at,
  });
  if (error) return { ok: false, message: error.message === "row_not_found" ? BRAK_SUBSKRYPCJI : BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}

// Kasuje na stałe wiersz dodany przed chwilą, razem z odnowieniem, jeśli zdążyło się zapisać („Cofnij” po północy)
export async function undoAddSubscription(rowId: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const w = await wczytaj(supabase, userId);
  if (!w) return { ok: false, message: BLAD_ZAPISU };
  // Tylko wiersz tabeli modułu, nigdy innej strony
  if (!w.dane.rows.some((r) => r.id === rowId)) return { ok: false, message: BRAK_SUBSKRYPCJI };
  const { error: bladOdnowien } = await supabase.from("money_transactions").delete().eq("user_id", userId).eq("subscription_row_id", rowId);
  if (bladOdnowien) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.from("page_rows").delete().eq("id", rowId).eq("block_id", w.dane.blockId).eq("user_id", userId);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}

// Do Kosza; „Cofnij” = restoreRow
export async function deleteSubscription(rowId: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const w = await wczytajIZapiszOdnowienia(supabase, userId);
  if (!w) return { ok: false, message: BLAD_ZAPISU };
  if (!w.dane.subs.some((x) => x.rowId === rowId)) return { ok: false, message: BRAK_SUBSKRYPCJI };
  const { error } = await supabase
    .from("page_rows")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", rowId)
    .eq("user_id", userId);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}

// Karta odnowień na Dziś; to ustawienie profilu, żadna subskrypcja się nie zmienia, więc bez zapisu odnowień
export async function setTodayRenewals(on: boolean): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (typeof on !== "boolean") return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.from("profiles").update({ today_show_renewals: on }).eq("user_id", userId);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}
