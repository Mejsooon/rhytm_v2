"use server";

// Import wyciągu z banku: znane wpisy do podglądu, zapis zaznaczonych wierszy i cofnięcie całego importu.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import { toGrosze } from "./model";
import { syncRenewals } from "./renewals-sync";
import { idSchema, importRangeSchema, importRowsSchema, ZLA_DATA } from "./schemas";
import { opisKey, type ImportRow, type KnownTx } from "./statement";

const BLAD_ODCZYTU = "Nie udało się sprawdzić zapisanych transakcji. Spróbuj ponownie.";

async function zaloguj() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function odswiez() {
  revalidatePath("/pieniadze");
  revalidatePath("/pieniadze/subskrypcje");
  // Cofnięty import mógł być już przypisany do wyjazdu
  revalidatePath("/podroze", "layout");
  revalidatePath("/dzis");
}

// Wpisy z zakresu pliku ± 3 dni, z importu także usunięte i te, którym potem zmieniono datę, a spoza zakresu
// po jednym najnowszym wydatku na opis (podpowiedź kategorii). Nic nie zapisuje.
export async function loadKnown(from: IsoDate, to: IsoDate): Promise<{ ok: true; known: KnownTx[] } | { ok: false; message: string }> {
  const { supabase, userId } = await zaloguj();
  if (!importRangeSchema.safeParse({ from, to }).success) return { ok: false, message: BLAD_ODCZYTU };
  const [od, doDnia] = [addDays(from, -3), addDays(to, 3)];

  const known: KnownTx[] = [];
  const opisy = new Set<string>();
  // shortcut: czyta całą historię, bo opisy spoza zakresu dają kategorie; przy dziesiątkach tysięcy wpisów przenieść wybór do SQL
  for (let pierwszy = 0; ; pierwszy += 1000) {
    const { data, error } = await supabase
      .from("money_transactions")
      .select("kind, date, description, amount, category_id, account_id, to_account_id, renewal_date, import_key, deleted_at")
      .eq("user_id", userId)
      // Płatności wyjazdów „poza Pieniędzmi” zna tylko, gdy same przyszły z wyciągu: ten sam plik nie może ich dodać drugi raz
      .or("outside.eq.false,import_key.not.is.null")
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(pierwszy, pierwszy + 999);
    if (error) return { ok: false, message: BLAD_ODCZYTU };
    for (const t of data) {
      const zBanku = t.import_key?.split("|");
      const wZakresie = (t.date >= od && t.date <= doDnia) || (zBanku !== undefined && zBanku[0] >= from && zBanku[0] <= to);
      const jegoOpisy = t.category_id === null || t.deleted_at !== null ? [] : [opisKey(t.description), ...(zBanku ? [zBanku.slice(2).join("|")] : [])];
      const nowyOpis = jegoOpisy.some((o) => !opisy.has(o));
      jegoOpisy.forEach((o) => opisy.add(o));
      if (!wZakresie && !nowyOpis) continue;
      known.push({
        kind: t.kind as KnownTx["kind"],
        date: t.date,
        amount: toGrosze(t.amount),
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

// Wszystkie wiersze jednym zapisem. Minus = wydatek, plus = przychód, a z drugim kontem przelew w stronę zgodną ze znakiem.
export async function importStatement(
  accountId: string,
  rows: (ImportRow & { categoryId: string | null; transferAccountId: string | null })[],
  // Losuje go okno raz na podgląd: ponowiony zapis po zgubionej odpowiedzi nie dubluje wierszy
  importId: string,
): Promise<ActionResult & { importId?: string; count?: number }> {
  const { supabase, userId } = await zaloguj();
  const parsed = importRowsSchema.safeParse(rows);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  if (!idSchema.safeParse(importId).success) return { ok: false, message: BLAD_ZAPISU };
  const { count: juzZapisane, error: bladSprawdzenia } = await supabase
    .from("money_transactions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("import_id", importId);
  if (bladSprawdzenia) return { ok: false, message: BLAD_ZAPISU };
  if (juzZapisane) {
    odswiez();
    return { ok: true, importId, count: juzZapisane };
  }
  const [profil, konta, kategorie] = await Promise.all([
    supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle(),
    supabase.from("money_accounts").select("id").eq("user_id", userId).is("archived_at", null).is("deleted_at", null),
    supabase.from("money_categories").select("id").eq("user_id", userId).is("deleted_at", null),
  ]);
  if (profil.error || konta.error || kategorie.error) return { ok: false, message: BLAD_ZAPISU };
  const dzis = todayIso(safeTimezone(profil.data?.timezone));
  if (parsed.data.some((w) => w.date > dzis)) return { ok: false, message: ZLA_DATA };
  const aktywne = new Set(konta.data.map((k) => k.id));
  if (!aktywne.has(accountId) || parsed.data.some((w) => w.transferAccountId !== null && (w.transferAccountId === accountId || !aktywne.has(w.transferAccountId)))) {
    return { ok: false, message: "Wybierz aktywne konto." };
  }
  const zywe = new Set(kategorie.data.map((k) => k.id));
  if (parsed.data.some((w) => w.amount < 0 && w.transferAccountId === null && !zywe.has(w.categoryId ?? ""))) {
    return { ok: false, message: "Wybierz kategorię." };
  }
  // Okno otwarte od wczoraj: dzisiejsze odnowienie zapisuje się przed wyciągiem
  const odnowienia = await syncRenewals(supabase, userId, dzis).catch(() => ({ ok: false }));
  if (!odnowienia.ok) return { ok: false, message: BLAD_ZAPISU };

  const { error } = await supabase.from("money_transactions").insert(
    parsed.data.map((w) => {
      const drugie = w.transferAccountId;
      const kind = drugie !== null ? "transfer" : w.amount < 0 ? "expense" : "income";
      const wplyw = drugie !== null && w.amount > 0;
      return {
        user_id: userId,
        kind,
        date: w.date,
        description: w.description,
        amount: Math.abs(w.amount) / 100,
        category_id: kind === "expense" ? w.categoryId : null,
        income_other: false,
        account_id: wplyw ? drugie : accountId,
        to_account_id: wplyw ? accountId : drugie,
        import_id: importId,
        import_key: w.key,
      };
    }),
  );
  if (error) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true, importId, count: parsed.data.length };
}

// Na stałe, bo usunięte miękko liczyłyby się jako powtórzenia i ten sam plik by nie wszedł
export async function undoImport(importId: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(importId).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.from("money_transactions").delete().eq("user_id", userId).eq("import_id", importId);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}
