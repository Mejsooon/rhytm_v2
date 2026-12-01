// Dane karty „Subskrypcje miesięcznie” na Dziś: moduł Subskrypcje użytkownika. null = moduł jest ukryty
// albo nie istnieje (karta znika); „empty” = moduł jest, ale nie ma aktywnych subskrypcji (pusty stan z „Dodaj”).
import { loadPage } from "@/features/pages/load-page";
import { createClient } from "@/lib/supabase/server";
import { summarizeSubscriptions, type TodaySubscriptions } from "./subscriptions-summary";

export async function loadTodaySubscriptions(): Promise<TodaySubscriptions | "empty" | null> {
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
  return summarizeSubscriptions(tabela.fields, tabela.rows, strona.today) ?? "empty";
}
