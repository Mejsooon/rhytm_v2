import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import { MODULE_KEYS, type AccountModule } from "./model";

// Moduły na koncie. Błąd odczytu pokazuje wszystkie: lepiej zobaczyć za dużo niż stracić dane z oczu.
export async function loadModules(supabase: SupabaseClient<Database>, userId: string): Promise<AccountModule[]> {
  const { data, error } = await supabase.from("profiles").select("modules").eq("user_id", userId).maybeSingle();
  if (error || !data) {
    if (error) console.error("Moduły na koncie: błąd odczytu", error);
    return MODULE_KEYS;
  }
  return MODULE_KEYS.filter((k) => data.modules.includes(k));
}
