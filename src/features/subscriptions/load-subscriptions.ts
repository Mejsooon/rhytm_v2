// Moduł Subskrypcje: strona systemowa użytkownika (przejęta albo założona przy pierwszym wejściu).
import { ensureSubscriptionsPage } from "@/features/money/subscriptions";
import { loadPage, type LoadedPage } from "@/features/pages/load-page";
import { createClient } from "@/lib/supabase/server";

// null, gdy nie ma sesji albo nie udało się utworzyć lub wczytać strony
export async function loadSubscriptionsModule(): Promise<LoadedPage | null> {
  const supabase = await createClient();
  const { data: id, error } = await ensureSubscriptionsPage(supabase);
  if (error || !id) return null;
  return loadPage(id);
}
