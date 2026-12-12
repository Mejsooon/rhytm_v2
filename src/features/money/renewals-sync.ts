// Zapis brakujących odnowień jako transakcji w „Stałych płatnościach”, z bieżącą ceną i kontem.
// Wołany przy wejściu do Pieniędzy i przed każdą zmianą subskrypcji.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { Database } from "@/types/database";
import { loadSubscriptions, renewalsBetween, type SubscriptionsData } from "./subscriptions";

export async function syncRenewals(
  supabase: SupabaseClient<Database>,
  userId: string,
  today: IsoDate,
  // już wczytane subskrypcje (ekran Pieniędzy czyta je sam); bez nich wczytuje je stąd
  wczytane?: SubscriptionsData,
): Promise<{ ok: boolean }> {
  const { error: bladStartu } = await supabase.rpc("ensure_money", { p_month: `${today.slice(0, 7)}-01` });
  if (bladStartu) return { ok: false };

  const [dane, ustawienia] = await Promise.all([
    // undefined = błąd odczytu, null = brak strony systemowej; strefa dotyczy tylko createdOn, tu nieużywanego
    wczytane ?? loadSubscriptions(supabase, userId, today, "UTC").catch(() => undefined),
    supabase.from("money_settings").select("default_account_id, renewals_from").eq("user_id", userId).maybeSingle(),
  ]);
  if (dane === undefined || ustawienia.error || !ustawienia.data) return { ok: false };
  // Data zostaje: starsza strona z szablonu może dopiero zostać przejęta jako moduł, razem z odnowieniami
  if (dane === null) return { ok: true };
  const { default_account_id: domyslne, renewals_from: od } = ustawienia.data;

  const odnowienia = renewalsBetween(dane.subs, od, today);
  if (odnowienia.length > 0) {
    const [konta, stale] = await Promise.all([
      supabase.from("money_accounts").select("id").eq("user_id", userId).is("archived_at", null).is("deleted_at", null),
      supabase.from("money_categories").select("id").eq("user_id", userId).eq("system_key", "fixed").maybeSingle(),
    ]);
    if (konta.error || stale.error || !stale.data || !domyslne) return { ok: false };
    const kategoria = stale.data.id;
    const aktywne = new Set((konta.data ?? []).map((k) => k.id));
    // Para subskrypcja i data jest niepowtarzalna, więc zapisane (także usunięte) odnowienia są pomijane
    const { error } = await supabase.from("money_transactions").upsert(
      odnowienia.map(({ sub, date }) => ({
        user_id: userId,
        kind: "expense",
        date,
        // Nazwa wiersza nie ma limitu długości, opis transakcji ma 200 znaków
        description: Array.from(sub.name).slice(0, 200).join(""),
        amount: (sub.price ?? 0) / 100,
        category_id: kategoria,
        account_id: sub.accountId !== null && aktywne.has(sub.accountId) ? sub.accountId : domyslne,
        subscription_row_id: sub.rowId,
        renewal_date: date,
      })),
      { onConflict: "subscription_row_id,renewal_date", ignoreDuplicates: true },
    );
    if (error) return { ok: false };
  }

  // Dopiero po udanym zapisie; nigdy wstecz (np. po zmianie strefy)
  if (od < today) {
    const { error } = await supabase.from("money_settings").update({ renewals_from: today }).eq("user_id", userId);
    if (error) return { ok: false };
  }
  return { ok: true };
}
