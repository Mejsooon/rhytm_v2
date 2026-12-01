// Dane karty „Subskrypcje miesięcznie” na Dziś: moduł Subskrypcje użytkownika; null, gdy moduł
// jest ukryty, nie istnieje albo nie ma aktywnych subskrypcji (karta wtedy znika).
import { loadPage } from "@/features/pages/load-page";
import { createClient } from "@/lib/supabase/server";
import { summarizeSubscriptions, type TodaySubscriptions } from "./subscriptions-summary";

export async function loadTodaySubscriptions(): Promise<TodaySubscriptions | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("pages")
    .select("id, hidden")
    .eq("template_key", "subscriptions")
    .is("deleted_at", null)
    .maybeSingle();
  if (!data || data.hidden) return null;
  const strona = await loadPage(data.id);
  const tabela = strona?.blocks.find((b) => b.type === "table");
  if (!strona || !tabela) return null;
  return summarizeSubscriptions(tabela.fields, tabela.rows, strona.today);
}
