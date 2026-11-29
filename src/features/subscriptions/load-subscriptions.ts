// Moduł Subskrypcje: strona systemowa użytkownika (przejęta albo założona przy pierwszym wejściu).
import type { SupabaseClient } from "@supabase/supabase-js";

import { loadPage, type LoadedPage } from "@/features/pages/load-page";
import { rowsLabel } from "@/features/pages/rows-label";
import { subscriptionCards } from "@/features/pages/table/subscription-cards";
import { buildTemplateBlocks } from "@/features/pages/templates";
import { createClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/types/database";

// Zwraca id modułu; bloki z szablonu idą na wypadek, gdyby trzeba go było założyć od zera
export function ensureSubscriptionsPage(supabase: SupabaseClient<Database>) {
  return supabase.rpc("ensure_subscriptions_page", {
    p_blocks: buildTemplateBlocks("subscriptions", () => crypto.randomUUID()) as unknown as Json,
  });
}

// null, gdy nie ma sesji albo nie udało się utworzyć lub wczytać strony
export async function loadSubscriptionsModule(): Promise<LoadedPage | null> {
  const supabase = await createClient();
  const { data: id, error } = await ensureSubscriptionsPage(supabase);
  if (error || !id) return null;
  return loadPage(id);
}

// Podpis wiersza modułu na liście stron telefonu („7 wierszy · 195,30 zł/mies.”); niczego nie zakłada
export async function subscriptionsSummary(): Promise<string | undefined> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("pages")
    .select("id")
    .eq("is_system", true)
    .eq("template_key", "subscriptions")
    .maybeSingle();
  const strona = data ? await loadPage(data.id) : null;
  const tabela = strona?.blocks.find((b) => b.type === "table");
  if (!strona || !tabela) return undefined;
  const miesiecznie = subscriptionCards(tabela.fields, tabela.rows, strona.today)[0].value;
  return `${rowsLabel(tabela.rows.length)} · ${miesiecznie}/mies.`;
}
