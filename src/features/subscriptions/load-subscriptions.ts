// Moduł Subskrypcje: strona systemowa użytkownika (przejęta albo założona przy pierwszym wejściu).
import type { SupabaseClient } from "@supabase/supabase-js";

import { loadPage, type LoadedPage } from "@/features/pages/load-page";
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
